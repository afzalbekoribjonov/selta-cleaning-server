import { Router } from "express";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "../lib/admin";
import { computeDueDate, isValidTransition, isValidItemTransition, type ServiceType } from "../lib/pipeline";
import { loadTariffs, tariffDays } from "../lib/tariffs";
import { ApiError, sendError, withAuth, requireAdmin, type AuthedRequest } from "../lib/authz";
import { notifyDepartment, notifyEmployee, notifyLater } from "../lib/notifications";
import { isValidActionId } from "../lib/idempotency";
import { computeItems, type ItemInput } from "../lib/pricing";
import { computeOrderItemsSummary, summaryItemOf, type SummaryItemInput } from "../lib/orderSummary";
import { logDailyActivity, itemActivityRefs } from "../lib/dailyActivity";
import { prepaidCredit, prepaidToApply } from "../lib/prepayments";
import { prepareCompletionBonus } from "../lib/bonus";
import { paymentSummaryIncrements } from "../lib/paymentSummary";
import { resolveOnsitePayment } from "../lib/onsitePayment";
import { businessDateString } from "../lib/businessTime";
import { diffItem, itemSnapshot, recordItemEvent } from "../lib/itemHistory";
import { deleteImageKitFiles } from "../lib/imagekit";
import { photoFileIdsOf } from "../lib/itemPhotos";
import { SUPERVISOR, canManageWorkflow } from "../lib/roles";
import { issueWarning, rewashWarningText } from "../lib/warnings";

/**
 * Buyurtma butunlay tugagach ("done") itemlar tahrirlanmaydi. Pickup
 * buyurtmalarida item o'zining ITEM_PIPELINE bosqichi bo'yicha qulflanadi
 * — "pending"/"washing"da hali erkin tahrirlanadi/o'chiriladi (dastavchik
 * mijoz oldida yoki ishchi "Sexga keldi"da aniqlashtiradi), "packing"dan
 * boshlab (ishlov jarayoniga kirgach) endi tahrirlab bo'lmaydi.
 */
const ITEM_STILL_EDITABLE_STATUSES = new Set(["pending", "washing"]);

function assertItemsEditable(
  order: Record<string, unknown>,
  role: string,
  employeeId: string,
  item?: Record<string, unknown> | null,
) {
  if (order.status === "done") {
    throw new ApiError(412, "failed-precondition", "Buyurtma yakunlangan — mahsulotlarni endi tahrirlab bo'lmaydi");
  }
  const isTeamMember =
    order.serviceType === "onsite" && Array.isArray(order.assignedTeam) && (order.assignedTeam as string[]).includes(employeeId);
  // Sotuv menejeri buyurtmani olib ketilgunga qadar (holati "Yangi") to'liq
  // tahrirlay oladi — mijoz telefonda mahsulotni qo'shsa yoki o'zgartirsa.
  // Olib ketilgandan keyin mahsulotlar sexda, ular endi ishchilarniki.
  const isDispatcherOnNew = role === "dispatcher" && order.status === "new";
  if (!["worker", "delivery", "admin", SUPERVISOR].includes(role) && !isTeamMember && !isDispatcherOnNew) {
    throw new ApiError(403, "permission-denied", "Bu amal uchun ruxsatingiz yo'q");
  }
  if (item && order.serviceType === "pickup" && !ITEM_STILL_EDITABLE_STATUSES.has(item.status as string)) {
    throw new ApiError(412, "failed-precondition", "Bu mahsulot allaqachon ishlov jarayonida — endi tahrirlab bo'lmaydi");
  }
}

export const ordersRouter = Router();

/**
 * Sotuv menejerining "Yangi buyurtma" formasi (talab #3): Ism familiya,
 * Telefon, Mo'ljal, Xizmat turi. Olib kelish (pickup) buyurtmalarida
 * mahsulotlar SHU YERDA, tashkil etilgan ro'yxat sifatida qo'shiladi —
 * har biri O'ZINING tarifiga ega (order-level tarif endi pickup uchun
 * ishlatilmaydi). Joyida yuvish (onsite) buyurtmalar o'zgarishsiz —
 * order-level tarif majburiy, mahsulotlar keyinroq jamoa tashrifida
 * qo'shiladi.
 *
 * `orderNumber` counters/orders hujjatida tranzaksion ravishda 1 dan
 * ketma-ket ajratiladi (talab #7).
 */
ordersRouter.post("/createOrder", withAuth, async (req: AuthedRequest, res) => {
  try {
    const role = req.auth!.role!;
    const employeeId = req.auth!.employeeId ?? req.auth!.uid;
    // Talab: "Buyurtma yaratish huquqi" — sotuv menejeri/admin'dan
    // tashqari, admin panelda shu huquq alohida berilgan xodim ham
    // (masalan mijoz do'konga o'zi kelganda) buyurtma ocha oladi.
    let canCreate = role === "dispatcher" || canManageWorkflow(role);
    if (!canCreate) {
      const empSnap = await db.collection("employees").doc(employeeId).get();
      canCreate = empSnap.data()?.canCreateOrders === true;
    }
    if (!canCreate) {
      throw new ApiError(403, "permission-denied", "Yangi buyurtma yaratish huquqingiz yo'q");
    }

    const { customerName, phone, location, serviceType, tariff, gpsCoords, items, notedItems, estimatedPrice, source, walkIn, actorName, orderId: proposedId } =
      req.body ?? {};
    // Ilova oflayn yaratgan buyurtmaga O'ZI ID beradi va shu ID bilan
    // yuboradi: ekrandagi vaqtinchalik buyurtma serverdagisi bilan bir xil
    // hujjat bo'ladi (keyingi oflayn amallar ham shu ID'ga murojaat qiladi),
    // takroriy yuborish esa ikkinchi buyurtma yaratmaydi.
    if (proposedId !== undefined && !isValidActionId(proposedId)) {
      throw new ApiError(400, "invalid-argument", "Buyurtma ID'si noto'g'ri");
    }
    if (!customerName?.trim() || !phone?.trim() || !location?.trim()) {
      throw new ApiError(400, "invalid-argument", "Ism, telefon va mo'ljal majburiy");
    }
    if (serviceType !== "pickup" && serviceType !== "onsite") {
      throw new ApiError(400, "invalid-argument", "Xizmat turi noto'g'ri");
    }
    const isOnsite = serviceType === "onsite";
    if (isOnsite && !tariff) {
      throw new ApiError(400, "invalid-argument", "Tarif tanlanishi shart");
    }
    // Talab: "O'zi keldi" — mijoz do'konga o'zi kelganda, dastavchik
    // bosqichisiz to'g'ridan-to'g'ri "Sexga keldi"ga (ishchilar
    // navbatiga) tushadi. Faqat "Olib kelish" turida mazmunli.
    const isWalkIn = isOnsite ? false : walkIn === true;

    // Talab: onsite buyurtmada mijoz aytgan mahsulot nomlarini va
    // taxminiy summani ixtiyoriy ravishda yozib qo'yish — jamoa mijoz
    // uyida haqiqiy mahsulotlarni aniqlashtirib qo'shguncha ma'lumot
    // uchun. Ikkalasi ham majburiy emas.
    const cleanNotedItems =
      Array.isArray(notedItems)
        ? notedItems.map((s) => String(s).trim()).filter((s) => s.length > 0)
        : [];
    const cleanEstimatedPrice = typeof estimatedPrice === "number" && estimatedPrice > 0 ? estimatedPrice : null;

    // Talab: "Manba" — marketing statistikasi uchun, ixtiyoriy. Admin
    // panelda dinamik ravishda boshqariladigan (orderSources kolleksiyasi)
    // hujjat ID'si — bu yerda faqat oddiy shakl tekshiruvi, chunki har
    // safar yaratishda alohida Firestore o'qish shart emas (client faqat
    // o'zining jonli ro'yxatidan tanlagan qiymatni yuboradi).
    const cleanSource = typeof source === "string" && source.trim().length > 0 && source.length <= 100 ? source.trim() : null;

    let computedItems: Awaited<ReturnType<typeof computeItems>> = [];
    if (!isOnsite && Array.isArray(items) && items.length > 0) {
      for (const it of items as ItemInput[]) {
        if (!it.tariff) throw new ApiError(400, "invalid-argument", "Har bir mahsulot uchun tarif tanlanishi shart");
      }
      computedItems = await computeItems(items as ItemInput[]);
    }

    // Talab: mijoz avval buyurtma bergan bo'lsa, uning GPS manzili
    // avtomatik yangi buyurtmaga ko'chiriladi (dastavchik qulayligi
    // uchun) — eng oxirgi GPS'li buyurtma tanlanadi. Faqat teng qiymat
    // filtri (orderBy'siz) qo'shimcha kompozit indeks talab qilmasligi
    // uchun; kichik ro'yxat xotirada saralanadi.
    //
    // Mobil ilova mijozni o'zi aniqlab GPS'ni aniq yuboradi: `null` —
    // "eski GPS kerak emas" (masalan mijoz manzili o'zgargan). Kalit
    // umuman bo'lmasa (veb, eski ilova) avvalgidek ko'chiriladi.
    let resolvedGpsCoords: string | null = typeof gpsCoords === "string" && gpsCoords.trim() ? gpsCoords.trim() : null;
    if (!resolvedGpsCoords && gpsCoords !== null) {
      const priorSnap = await db.collection("orders").where("phone", "==", phone.trim()).limit(20).get();
      const withGps = priorSnap.docs
        .map((d) => d.data())
        .filter((d) => typeof d.gpsCoords === "string" && d.gpsCoords)
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      if (withGps.length > 0) resolvedGpsCoords = withGps[0].gpsCoords as string;
    }

    const counterRef = db.collection("counters").doc("orders");
    const orderRef = proposedId ? db.collection("orders").doc(proposedId) : db.collection("orders").doc();
    const tariffs = await loadTariffs();

    let alreadyCreated = false;
    const orderNumber = await db.runTransaction(async (tx) => {
      const [counterSnap, existingSnap] = await Promise.all([tx.get(counterRef), tx.get(orderRef)]);
      // Shu ID bilan buyurtma allaqachon bor — oldingi urinish yozilgan,
      // javobi esa yo'lda yo'qolgan. Ikkinchi marta yaratilmaydi.
      if (existingSnap.exists) {
        // Faqat O'Z buyurtmasining takrori — begona hujjat ID'si bilan
        // kelgan so'rov rad etiladi.
        if (existingSnap.data()!.createdBy !== employeeId) {
          throw new ApiError(409, "aborted", "Buyurtma ID'si band");
        }
        alreadyCreated = true;
        return (existingSnap.data()!.orderNumber as number) ?? 0;
      }
      const next = (counterSnap.data()?.value ?? 0) + 1;
      tx.set(counterRef, { value: next }, { merge: true });

      const now = new Date();
      let totalArea = 0;
      let totalPrice = 0;

      tx.set(orderRef, {
        orderNumber: next,
        customerName: customerName.trim(),
        phone: phone.trim(),
        location: location.trim(),
        gpsCoords: resolvedGpsCoords,
        serviceType,
        tariff: isOnsite ? tariff : null,
        status: isWalkIn ? "brought_in" : "new",
        assignedTeam: [],
        totalArea: 0,
        totalPrice: 0,
        createdBy: employeeId,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        dueDate: isOnsite ? computeDueDate(now, tariffDays(tariffs, tariff)) : null,
        notedItems: cleanNotedItems,
        estimatedPrice: cleanEstimatedPrice,
        source: cleanSource,
        intakeMethod: isWalkIn ? "walk_in" : null,
        // Talab: "O'zi keldi" buyurtmasi "Sexga olib keldi" statistikasida
        // ham hisobga olinsin — mijoz o'zi olib kelgani uchun buyurtmani
        // ochgan xodim xuddi dastavchik kabi "olib keldi" deb belgilanadi.
        ...(isWalkIn
          ? {
              pickedUpBy: employeeId,
              pickedUpAt: FieldValue.serverTimestamp(),
              ...(typeof actorName === "string" && actorName.trim() ? { pickedUpByName: actorName.trim() } : {}),
            }
          : {}),
      });

      tx.set(orderRef.collection("statusHistory").doc(), {
        fromStatus: null,
        toStatus: isWalkIn ? "brought_in" : "new",
        changedBy: employeeId,
        changedAt: FieldValue.serverTimestamp(),
        note: isWalkIn ? "Mijoz o'zi keldi" : null,
      });

      let itemNumber = 1;
      const summaryItems: SummaryItemInput[] = [];
      for (const [index, item] of computedItems.entries()) {
        const dueDate = item.tariff ? computeDueDate(now, tariffDays(tariffs, item.tariff)) : null;
        // Ilova oflayn ko'rsatgan mahsulotlar aynan shu ID'larda — server
        // nusxasi kelganda ekranda dublikat paydo bo'lmaydi.
        const itemRef = proposedId ? orderRef.collection("items").doc(`${proposedId}-${index}`) : orderRef.collection("items").doc();
        const itemData = {
          itemNumber: itemNumber++,
          ...item,
          status: "pending",
          dueDate,
          qcStatus: "pending",
          addedBy: employeeId,
          addedByDepartment: role,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };
        tx.set(itemRef, itemData);
        recordItemEvent(tx, orderRef, {
          type: "created",
          itemId: itemRef.id,
          itemNumber: itemData.itemNumber,
          itemName: item.name,
          employeeId,
          role,
          snapshot: itemSnapshot(itemData as unknown as Record<string, unknown>),
        });
        summaryItems.push({ ...itemData, id: itemRef.id });
        totalArea += item.area;
        totalPrice += item.price;
      }
      // Mahsulotsiz buyurtmada ham — bo'sh nusxa (itemsMirror: []) bilan.
      // Avval faqat mahsulot bo'lganda yozilardi: nusxasiz buyurtmada ilova
      // mahsulotlarni alohida kuzatib, keshdagi bo'sh natijadan keyin server
      // tasdig'ini abadiy kutib qolardi va "Qo'shish" tugmasi chiqmasdi.
      tx.update(orderRef, { totalArea, totalPrice, ...computeOrderItemsSummary(summaryItems) });

      return next;
    });

    if (serviceType === "pickup" && !alreadyCreated) {
      if (isWalkIn) {
        notifyLater(notifyDepartment("worker", "Yangi ish", `#${orderNumber} — aniqlashtirish/yuvish kerak`, { orderId: orderRef.id }));
      } else {
        notifyLater(
          notifyDepartment("delivery", "Yangi buyurtma", `#${orderNumber} — olib ketish kerak`, { orderId: orderRef.id }),
        );
      }
    }
    // Onsite uchun alohida bildirishnoma shart emas — jamoa biriktirish
    // endi to'liq sotuv menejeriga tegishli (talab #5), buyurtmani
    // yaratgan xodimning o'zi buni allaqachon biladi.

    res.json({ orderId: orderRef.id, orderNumber });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Dispetcher buyurtma ma'lumotlarini tahrirlashi (talab #11) — mijoz
 * ma'lumotlari, mo'ljal, tarif. Status bu yerdan o'zgarmaydi (faqat
 * changeOrderStatus orqali) — tarif o'zgarsa dueDate qayta hisoblanadi.
 */
ordersRouter.post("/updateOrder", withAuth, async (req: AuthedRequest, res) => {
  try {
    const role = req.auth!.role;
    if (role !== "dispatcher" && !canManageWorkflow(role)) {
      throw new ApiError(403, "permission-denied", "Faqat dispetcher buyurtmani tahrirlay oladi");
    }

    const { orderId, customerName, phone, location, tariff, gpsCoords, source, notedItems, estimatedPrice } = req.body ?? {};
    if (!orderId) throw new ApiError(400, "invalid-argument", "orderId talab qilinadi");
    if (!customerName?.trim() || !phone?.trim() || !location?.trim()) {
      throw new ApiError(400, "invalid-argument", "Ism, telefon va mo'ljal majburiy");
    }

    const orderRef = db.collection("orders").doc(orderId);
    const employeeId = req.auth!.employeeId ?? req.auth!.uid;
    const tariffs = await loadTariffs();

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
      const order = snap.data()!;

      const update: Record<string, unknown> = {
        customerName: customerName.trim(),
        phone: phone.trim(),
        location: location.trim(),
        gpsCoords: gpsCoords ?? order.gpsCoords ?? null,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: employeeId,
      };

      // "Yangi" holatda (olib ketilmagan / jamoa biriktirilmagan) qolgan
      // maydonlar ham tahrirlanadi: manba va joyida yuvish uchun mijoz
      // aytgan mahsulotlar hamda taxminiy summa. Ishga kirishilgach ular
      // tarixiy ma'lumot — o'zgartirilmaydi.
      if (order.status === "new") {
        if (source !== undefined) {
          update.source = typeof source === "string" && source.trim() && source.length <= 100 ? source.trim() : null;
        }
        if (order.serviceType === "onsite" && Array.isArray(notedItems)) {
          update.notedItems = notedItems.map((s: unknown) => String(s).trim()).filter((s: string) => s.length > 0);
        }
        if (order.serviceType === "onsite" && estimatedPrice !== undefined) {
          update.estimatedPrice = typeof estimatedPrice === "number" && estimatedPrice > 0 ? estimatedPrice : null;
        }
      }

      // Pickup buyurtmalarda tarif endi item-darajasida — order-level
      // tarifni bu yerdan o'zgartirish faqat onsite uchun ma'noli.
      if (order.serviceType === "onsite" && tariff && tariff !== order.tariff) {
        update.tariff = tariff;
        const createdAt = order.createdAt?.toDate?.() ?? new Date();
        update.dueDate = computeDueDate(createdAt, tariffDays(tariffs, tariff));
      }

      tx.update(orderRef, update);
    });

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Har bir qo'lda bosiladigan status o'tishi qaysi bo'lim tomonidan
 * qilinishi mumkinligi. Pickup buyurtmalarida faqat item'lar mavjud
 * bo'lishidan OLDINGI ikkita o'tish shu yerda — "brought_in"dan keyingi
 * butun jarayon (yuvish/upakovka/yetkazish) endi ITEM-darajasida,
 * changeItemStatus orqali (talab: har bir mahsulot mustaqil pipeline).
 */
const MANUAL_TRANSITIONS: Record<ServiceType, Record<string, string[]>> = {
  pickup: {
    // Talab: dastavchik mijozdan olgach, alohida "Qabul qilindi"
    // bosqichisiz to'g'ridan-to'g'ri "brought_in"ga o'tadi ("Qabul
    // qilindi" filteri qo'shimcha ish talab qilgani uchun olib
    // tashlandi). "picked_up->brought_in" faqat eski (bu o'zgarishdan
    // oldin yaratilgan) "picked_up" holatidagi buyurtmalar uchun saqlanadi.
    "new->brought_in": ["delivery"],
    "picked_up->brought_in": ["delivery"],
  },
  onsite: {
    // Jamoa biriktirish endi to'liq sotuv menejeriga tegishli (talab #5) —
    // "qc" bo'limi olib tashlangan.
    "new->team_assigned": ["dispatcher"],
    "team_assigned->in_progress": ["worker", "delivery"],
    "in_progress->done": ["worker", "delivery"],
  },
};

ordersRouter.post("/changeOrderStatus", withAuth, async (req: AuthedRequest, res) => {
  try {
    const { orderId, toStatus, note, collectedAmount, cashAmount, cardAmount, kind, gpsCoords, actorName } = req.body ?? {};
    const role = req.auth!.role!;
    const employeeId = req.auth!.employeeId ?? req.auth!.uid;

    const orderRef = db.collection("orders").doc(orderId);
    const paymentRef = db.collection("payments").doc();
    let orderNumber = 0;
    // Kunlik jurnal uchun bitta payt — tranzaksiya qayta urinsa ham
    // hodisa kuni siljib ketmasligi uchun shu yerda ushlab turiladi.
    const now = new Date();

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");

      const order = snap.data()!;
      orderNumber = order.orderNumber;
      const fromStatus = order.status as string;
      const serviceType = order.serviceType as ServiceType;

      if (!isValidTransition(serviceType, fromStatus, toStatus)) {
        throw new ApiError(412, "failed-precondition", `${fromStatus} -> ${toStatus} o'tishi ruxsat etilmagan`);
      }

      const allowedRoles = MANUAL_TRANSITIONS[serviceType][`${fromStatus}->${toStatus}`] ?? [];
      const isOnsiteTeamMember =
        serviceType === "onsite" && Array.isArray(order.assignedTeam) && order.assignedTeam.includes(employeeId);
      if (role !== "admin" && !allowedRoles.includes(role) && !isOnsiteTeamMember) {
        throw new ApiError(403, "permission-denied", "Bu o'tish uchun ruxsatingiz yo'q");
      }

      // Maosh hisob-kitobi uchun (talab #13) — qaysi xodim buyurtmani olib
      // ketgani/yetkazgani shu holat o'tishlari orqali qayd etiladi.
      // `pickedUpByName` — faqat ko'rsatish uchun, mijozdan kelgan (comments'
      // `authorName`'i bilan bir xil ishonch darajasi: haqiqiy `pickedUpBy`
      // har doim server tomonidan tasdiqlangan `employeeId`dan olinadi).
      const attributionUpdate: Record<string, unknown> = {};
      if (fromStatus === "new" && toStatus === "brought_in") {
        attributionUpdate.pickedUpBy = employeeId;
        attributionUpdate.pickedUpAt = FieldValue.serverTimestamp();
        if (typeof actorName === "string" && actorName.trim()) {
          attributionUpdate.pickedUpByName = actorName.trim();
        }
        // Dastavchik mijoz manzilida bo'lgan chog'da GPS majburiy — keyinroq
        // "Yo'lga chiqish" tugmasi shu koordinata orqali marshrut tuzadi.
        // "lat,lng" ko'rinishidagi satr sifatida saqlanadi (order.gpsCoords
        // bilan bir xil format — admin_web/mobile Order modeli string kutadi).
        if (typeof gpsCoords !== "string" || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(gpsCoords.trim())) {
          throw new ApiError(400, "invalid-argument", "GPS manzilini saqlash majburiy");
        }
        attributionUpdate.gpsCoords = gpsCoords.trim();
      }
      if (toStatus === "done") {
        attributionUpdate.deliveredBy = employeeId;
        attributionUpdate.deliveredByEmployees = FieldValue.arrayUnion(employeeId);
        // Maosh hisob-kitobida (payroll.ts) OY ANIQLASH uchun ishlatiladi —
        // `updatedAt`dan farqli o'laroq bu maydon FAQAT shu yerda, bir marta
        // yoziladi va boshqa hech qanday amal (masalan keyinroq mijoz
        // ma'lumotini tahrirlash) uni qayta o'zgartirmaydi. Aks holda
        // buyurtma tugagandan keyin tahrirlansa, maosh boshqa oyga
        // "ko'chib ketardi" (qayta hisoblanganda ikki marta yoki
        // umuman hisobga olinmay qolishi mumkin edi).
        attributionUpdate.doneAt = FieldValue.serverTimestamp();
      }

      // Yakunlashda olinadigan summa. Berilmasa — buyurtma summasi, undan
      // oldindan to'langani ayiriladi (u pul olingan kuni kassaga tushgan,
      // ikkinchi marta sanalmasligi kerak). Oldindan to'lov to'liq yopgan
      // bo'lsa aniq 0 yoziladi: `null` kunlik hisobda "butun narx" degani.
      const orderPrice = (order.totalPrice as number | undefined) ?? 0;
      const credit = prepaidCredit(order);
      const prepaidApplied = toStatus === "done" ? prepaidToApply(credit, orderPrice) : 0;
      let collected: number | null = typeof collectedAmount === "number" && collectedAmount > 0 ? collectedAmount : null;
      // Joyida yuvish: pul qayd etilmasdan yakunlanmaydi (lib/onsitePayment.ts).
      const onsitePayment =
        toStatus === "done" && serviceType === "onsite"
          ? resolveOnsitePayment({ collectedAmount, cashAmount, cardAmount, kind, orderPrice, prepaidApplied, credit })
          : null;
      if (onsitePayment) collected = onsitePayment.paid;
      if (collected === null && prepaidApplied > 0) collected = orderPrice - prepaidApplied;
      if (toStatus === "done") {
        if (collected !== null) attributionUpdate.collectedAmount = collected;
        if (prepaidApplied > 0) attributionUpdate.prepaidUsed = FieldValue.increment(prepaidApplied);
        // Joyida yuvishda summa kiritilmagan bo'lsa — narxning kreditdan
        // qolgani olingan deb hisoblanadi (kunlik hisob bilan bir xil qoida).
        const received = collected ?? (serviceType === "onsite" ? Math.max(0, orderPrice - prepaidApplied) : 0);
        Object.assign(
          attributionUpdate,
          paymentSummaryIncrements(received, onsitePayment?.kind ?? "full", onsitePayment?.shortfall ?? 0),
        );
      }

      // Yakunlanish — mijozga keshbek (lib/bonus.ts). Joyida yuvishda
      // yakunlashda olingan pul: kiritilgan summa yoki (kiritilmagan
      // bo'lsa) narxning kreditdan qolgan qismi. Olib kelishni admin
      // qo'lda yopsa — faqat qayd etilgan to'lovlar.
      const finishBonus =
        toStatus === "done" && fromStatus !== "done"
          ? await prepareCompletionBonus(
              tx,
              orderId,
              order,
              collected ?? (serviceType === "onsite" ? Math.max(0, orderPrice - prepaidApplied) : 0),
              employeeId,
            )
          : null;
      if (finishBonus) attributionUpdate.bonusEarned = finishBonus(now);

      // Kunlik jurnal. Joyida yuvish item-darajasiga ega emas — u shu
      // yerda, butunligicha yakunlanadi. Pickup buyurtmalar odatda
      // changeItemStatus orqali (oxirgi mahsulot yetkazilganda) yopiladi
      // va u yerda har bir mahsulot uchun alohida yozib boriladi;
      // shuning uchun bu yerga faqat admin butun buyurtmani qo'lda
      // yopgan holat tushadi — u ham hisobdan tushib qolmasligi kerak.
      if (toStatus === "done") {
        logDailyActivity(tx, now, {
          type: serviceType === "onsite" ? "onsite_done" : "delivered",
          orderId,
          orderNumber,
          customerName: (order.customerName as string) ?? "",
          phone: (order.phone as string) ?? "",
          serviceType,
          employeeId,
          itemName: serviceType === "onsite" ? "Joyida yuvish" : "Butun buyurtma",
          tariff: (order.tariff as string | undefined) ?? null,
          price: orderPrice,
          collectedAmount: collected,
          cashAmount: onsitePayment?.cashAmount ?? null,
          cardAmount: onsitePayment?.cardAmount ?? null,
        });
      }

      // Kam olingan pul — "Qarz va chegirmalar"da ko'rinishi va qarz
      // keyin yopilishi uchun (routes/payments.ts: /settlePayment).
      if (onsitePayment && onsitePayment.shortfall > 0) {
        tx.set(paymentRef, {
          orderId,
          orderNumber: (order.orderNumber as number) ?? 0,
          customerName: (order.customerName as string) ?? "",
          phone: (order.phone as string) ?? "",
          serviceType,
          employeeId,
          dateKey: businessDateString(now),
          at: Timestamp.fromDate(now),
          itemIds: [],
          itemCount: 0,
          remainingItemCount: 0,
          dueAmount: onsitePayment.paid + onsitePayment.shortfall,
          grossAmount: Math.round(orderPrice),
          prepaidApplied,
          paidAmount: onsitePayment.paid,
          cashAmount: onsitePayment.cashAmount,
          cardAmount: onsitePayment.cardAmount,
          shortfall: onsitePayment.shortfall,
          kind: onsitePayment.kind,
          settled: onsitePayment.kind === "discount",
          settledAt: null,
          settledBy: null,
          settledAmount: 0,
          note: typeof note === "string" && note.trim() ? note.trim() : null,
        });
      }

      tx.update(orderRef, { status: toStatus, updatedAt: FieldValue.serverTimestamp(), ...attributionUpdate });
      tx.set(orderRef.collection("statusHistory").doc(), {
        fromStatus,
        toStatus,
        changedBy: employeeId,
        changedAt: FieldValue.serverTimestamp(),
        note: note ?? null,
      });
    });

    if (toStatus === "brought_in") {
      notifyLater(notifyDepartment("worker", "Yangi ish", `#${orderNumber} — aniqlashtirish/yuvish kerak`, { orderId }));
    }

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Item-darajasidagi holat o'tishi — pickup buyurtmalarining asosiy
 * yuvish/upakovka/yetkazish jarayoni endi shu orqali (talab: har bir
 * mahsulot mustaqil pipeline'ga ega). "packing"da istalgan ishchi ✅
 * (ready) yoki ❌ (returned) bosishi mumkin — alohida Sifat nazorati
 * bo'limi endi shart emas (talab #5/#10). "ready->done" — dastavchik
 * item'ni alohida yetkazadi (talab #9: qisman yetkazish). Barcha itemlar
 * "done" bo'lgach, buyurtmaning o'zi avtomatik "done"ga o'tadi.
 */
const ITEM_MANUAL_TRANSITIONS: Record<string, string[]> = {
  "pending->washing": ["worker"],
  "washing->packing": ["worker"],
  "packing->ready": ["worker"],
  "packing->returned": ["worker"],
  "returned->washing": ["worker"],
  "ready->done": ["delivery"],
};

/**
 * Ishchi lavozimi (mutaxassislik/upakovkachi) bo'yicha o'tishni bloklaydi
 * — "Xodimda lavozim bo'lishi kerak buyurtmani holatini o'zgartirishi
 * uchun" talabi. Yuvish bilan bog'liq o'tishlar mahsulot toifasiga mos
 * mutaxassislikni, upakovka o'tishlari esa "upakovkachi" huquqini talab
 * qiladi — lavozimi umuman bo'lmagan ishchi hech narsani o'zgartira
 * olmaydi. Faqat role==="worker" uchun chaqiriladi (admin bypass qiladi).
 */
const WASHING_TRANSITIONS = new Set(["pending->washing", "washing->packing", "returned->washing"]);
const PACKING_TRANSITIONS = new Set(["packing->ready", "packing->returned"]);

function assertWorkerLavozim(
  lavozim: { specializations: string[]; canPack: boolean },
  transitionKey: string,
  category: string | null,
  /** Nazoratchi boshqa xodim nomidan qayd etsa — o'sha xodimning ismi. */
  performerName: string | null = null,
) {
  if (WASHING_TRANSITIONS.has(transitionKey)) {
    if (lavozim.specializations.length === 0) {
      throw new ApiError(
        403,
        "permission-denied",
        performerName
          ? `${performerName}ga hali mutaxassislik belgilanmagan — boshqa ishchini tanlang`
          : "Sizga hali lavozim (mutaxassislik) belgilanmagan — admin bilan bog'laning",
      );
    }
    if (category && !lavozim.specializations.includes(category)) {
      throw new ApiError(
        403,
        "permission-denied",
        performerName
          ? `Bu mahsulot toifasi ${performerName}ning mutaxassisligiga mos emas`
          : "Bu mahsulot toifasi sizning mutaxassisligingizga mos emas",
      );
    }
  }
  if (PACKING_TRANSITIONS.has(transitionKey) && !lavozim.canPack) {
    throw new ApiError(
      403,
      "permission-denied",
      performerName
        ? `${performerName}ga upakovkachi huquqi berilmagan — boshqa ishchini tanlang`
        : "Sizga upakovkachi huquqi berilmagan — admin bilan bog'laning",
    );
  }
}

ordersRouter.post("/changeItemStatus", withAuth, async (req: AuthedRequest, res) => {
  try {
    const role = req.auth!.role!;
    /** Tugmani bosgan xodim. */
    const recorderId = req.auth!.employeeId ?? req.auth!.uid;
    const { orderId, itemId, toStatus, qcNote, collectedAmount, actorName } = req.body ?? {};
    if (!orderId || !itemId || !toStatus) {
      throw new ApiError(400, "invalid-argument", "orderId, itemId va toStatus majburiy");
    }

    // Nazoratchi ishni BOSHQA xodim nomidan qayd etadi: "kim yuvdi",
    // "kim upakovka qildi". Ish (maosh, kunlik hisob, tarix) o'sha
    // xodimga yoziladi, nazoratchi esa "qayd etgan" sifatida saqlanadi.
    const onBehalfOf =
      typeof req.body?.onBehalfOf === "string" && req.body.onBehalfOf.trim() ? (req.body.onBehalfOf as string).trim() : null;
    if (onBehalfOf && !canManageWorkflow(role)) {
      throw new ApiError(403, "permission-denied", "Boshqa xodim nomidan faqat nazoratchi qayd eta oladi");
    }
    if (role === SUPERVISOR && !onBehalfOf) {
      throw new ApiError(400, "invalid-argument", "Ishni bajargan xodimni tanlang");
    }

    const orderRef = db.collection("orders").doc(orderId);
    const itemRef = orderRef.collection("items").doc(itemId);

    // Transaction ichida oddiy (non-transactional) o'qish qilmaslik uchun
    // — lavozim ma'lumoti oldindan olinadi (qayta urinishlarda bekorga
    // qayta so'ralmasligi uchun ham).
    let workerLavozim: { specializations: string[]; canPack: boolean } | null = null;
    let performerName: string | null = null;
    if (onBehalfOf) {
      const performerSnap = await db.collection("employees").doc(onBehalfOf).get();
      const performer = performerSnap.data();
      if (!performerSnap.exists || performer?.status !== "active") {
        throw new ApiError(404, "not-found", "Tanlangan xodim topilmadi yoki ishdan bo'shatilgan");
      }
      if (performer.department !== "worker") {
        throw new ApiError(400, "invalid-argument", "Bu ishni faqat ishchi bajaradi — ishchini tanlang");
      }
      performerName = (performer.fullName as string | undefined) ?? "Tanlangan xodim";
      workerLavozim = {
        specializations: (performer.specializations as string[] | undefined) ?? [],
        canPack: (performer.canPack as boolean | undefined) ?? false,
      };
    } else if (role === "worker") {
      const empSnap = await db.collection("employees").doc(recorderId).get();
      workerLavozim = {
        specializations: (empSnap.data()?.specializations as string[] | undefined) ?? [],
        canPack: (empSnap.data()?.canPack as boolean | undefined) ?? false,
      };
    }
    /** Ishni bajargan (va hisobiga yoziladigan) xodim. */
    const employeeId = onBehalfOf ?? recorderId;
    const actorRole = onBehalfOf ? "worker" : role;

    let orderNumber = 0;
    let itemName = "";
    let itemNumber: number | null = null;
    /** Qayta yuvishga qaytarilganda — mahsulotni yuvgan (javobgar) xodim. */
    let returnedWasher: string | null = null;
    const now = new Date();

    await db.runTransaction(async (tx) => {
      const [orderSnap, itemSnap, itemsSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(itemRef),
        tx.get(orderRef.collection("items")),
      ]);
      if (!orderSnap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
      if (!itemSnap.exists) throw new ApiError(404, "not-found", "Mahsulot topilmadi");

      const order = orderSnap.data()!;
      const item = itemSnap.data()!;
      orderNumber = order.orderNumber;
      itemName = (item.name as string) ?? "Mahsulot";
      itemNumber = (item.itemNumber as number | undefined) ?? null;
      if (order.serviceType !== "pickup") {
        throw new ApiError(400, "invalid-argument", "Item-darajasidagi holat faqat olib kelish buyurtmalarida mavjud");
      }

      const fromStatus = item.status as string;
      if (!isValidItemTransition(fromStatus, toStatus)) {
        throw new ApiError(412, "failed-precondition", `${fromStatus} -> ${toStatus} o'tishi ruxsat etilmagan`);
      }
      const transitionKey = `${fromStatus}->${toStatus}`;
      const allowedRoles = ITEM_MANUAL_TRANSITIONS[transitionKey] ?? [];
      // Nazoratchi ishchining o'tishlarini (yuvish, upakovka, qaytarish)
      // ishchi nomidan qayd etadi; mijozga topshirish — dastavchikniki.
      if (role !== "admin" && !allowedRoles.includes(actorRole)) {
        throw new ApiError(
          403,
          "permission-denied",
          role === SUPERVISOR ? "Bu bosqichni nazoratchi qayd eta olmaydi" : "Bu o'tish uchun ruxsatingiz yo'q",
        );
      }
      if (actorRole === "worker" && workerLavozim) {
        assertWorkerLavozim(workerLavozim, transitionKey, (item.category as string | undefined) ?? null, performerName);
      }

      /** Kunlik jurnal hodisasining o'zgarmas qismi — uch bosqichda bir xil. */
      const activityBase = () => ({
        orderId,
        orderNumber,
        customerName: (order.customerName as string) ?? "",
        phone: (order.phone as string) ?? "",
        serviceType: (order.serviceType as string) ?? "pickup",
        employeeId,
        itemId,
        itemNumber: (item.itemNumber as number | undefined) ?? null,
        itemName,
        productId: (item.productId as string | undefined) ?? null,
        calcType: (item.calcType as string | undefined) ?? null,
        tariff: (item.tariff as string | undefined) ?? null,
        qty: (item.qty as number | undefined) ?? null,
        price: (item.price as number | undefined) ?? null,
      });

      // Talab: hali o'lchanmagan (narxi 0) mahsulot YUVISHGA ham
      // o'tolmaydi — ishchi avval uni o'lchab, narxini kiritishi shart.
      // Avval to'siq faqat upakovka bosqichida edi va o'lchanmagan
      // mahsulot butun yuvish jarayonidan narxsiz o'tib ketardi.
      if (fromStatus === "pending" && toStatus === "washing") {
        const itemPrice = (item.price as number | undefined) ?? 0;
        if (!(itemPrice > 0)) {
          throw new ApiError(
            412,
            "failed-precondition",
            "Mahsulot o'lchanmagan — avval hajmini o'lchab, narxini kiriting",
          );
        }
      }

      const itemUpdate: Record<string, unknown> = { status: toStatus, updatedAt: FieldValue.serverTimestamp() };
      // Yuvishni kim boshlagani — "Yuvildi" bosilganda o'sha xodim taklif
      // qilinadi (nazoratchi ekranida) va ro'yxatlarda ko'rinadi.
      if (toStatus === "washing") {
        itemUpdate.washingBy = employeeId;
        itemUpdate.washingAt = FieldValue.serverTimestamp();
      }
      // `washedByEmployees`/`deliveredByEmployees` — order-level denormalizatsiya
      // (arrayUnion) faqat maosh/faollik statistikasi UCHUN, xodim
      // ro'yxatlar/hisobotlarda oson topilishi uchun (talab #13/#7) — haqiqiy
      // maosh hisob-kitobi payroll.ts'da item'larning o'zidan hisoblanadi,
      // bu yerdagi massiv faqat "qaysi buyurtmalarda qatnashgan" so'rovlari
      // uchun (collection-group so'rovsiz, qo'shimcha xavfsizlik qoidasi
      // shart emas).
      const orderUpdate: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
      if (fromStatus === "washing" && toStatus === "packing") {
        // Talab: "0 so'm bilan upakovkaga o'tishi mumkin emas". Narxi 0
        // bo'lgan mahsulot — bu deyarli har doim hali O'LCHANMAGAN mahsulot
        // (sotuv menejeri buyurtmani mahsulotsiz/narxsiz ochgan, ishchi
        // sexda o'lchab narxini kiritishi kerak edi). Uni upakovkaga
        // o'tkazib yuborilsa, buyurtma 0 so'm bilan yakunlanib mijozdan pul
        // olinmay qoladi va maosh hisob-kitobi ham kam chiqadi — shuning
        // uchun bu yerda, server tomonda, qat'iy to'siladi (klientdagi
        // ogohlantirish faqat qulaylik uchun, ishonch manbai emas).
        const itemPrice = (item.price as number | undefined) ?? 0;
        if (!(itemPrice > 0)) {
          throw new ApiError(
            412,
            "failed-precondition",
            "Mahsulot narxi 0 so'm — avval o'lchab, narxini kiriting",
          );
        }
        orderUpdate.washedByEmployees = FieldValue.arrayUnion(employeeId);
        if (item.rewashPending === true) {
          // Qaytgan mahsulotni QAYTA yuvish: haq to'lanmaydi va "yuvildi"ga
          // qo'shilmaydi. Asl yuvgan xodim (washedBy) o'zgarmaydi.
          itemUpdate.rewashPending = false;
          itemUpdate.rewashedBy = employeeId;
          itemUpdate.rewashedAt = FieldValue.serverTimestamp();
          logDailyActivity(tx, now, { ...activityBase(), type: "rewashed" });
        } else {
          itemUpdate.washedBy = employeeId;
          itemUpdate.washedAt = FieldValue.serverTimestamp();
          logDailyActivity(tx, now, { ...activityBase(), type: "washed" });
        }
      }
      if (toStatus === "ready") {
        itemUpdate.qcStatus = "passed";
        itemUpdate.qcBy = employeeId;
        itemUpdate.qcAt = FieldValue.serverTimestamp();
        itemUpdate.qcNote = null;
        // Upakovka aynan shu o'tishda tugaydi ("packing" -> "ready").
        // Avval bu payt uchun alohida vaqt shtampi yo'q edi, shuning
        // uchun "bugun nechta mahsulot upakovka qilindi" ko'rsatkichini
        // hisoblab bo'lmasdi.
        itemUpdate.packedBy = employeeId;
        itemUpdate.packedAt = FieldValue.serverTimestamp();
        logDailyActivity(tx, now, { ...activityBase(), type: "packed" });
      }
      if (toStatus === "returned") {
        itemUpdate.qcStatus = "failed";
        itemUpdate.qcBy = employeeId;
        itemUpdate.qcAt = FieldValue.serverTimestamp();
        itemUpdate.qcNote = qcNote ?? null;
        // Qayta yuvish — mahsulotni YUVGAN xodim hisobiga yoziladi (maosh va
        // statistika sahifasidagi "qayta yuvishga qaytganlar" ko'rsatkichi).
        // Qayta yuvilgandan keyin yana qaytsa — qayta yuvgan xodim javobgar.
        returnedWasher =
          (item.rewashedBy as string | undefined) ?? (item.washedBy as string | undefined) ?? (item.washingBy as string | undefined) ?? null;
        itemUpdate.rewashPending = true;
        itemUpdate.returnCount = (Number(item.returnCount) || 0) + 1;
        if (returnedWasher) {
          logDailyActivity(tx, now, {
            ...activityBase(),
            type: "returned",
            employeeId: returnedWasher,
            recordedBy: employeeId,
            note: typeof qcNote === "string" && qcNote.trim() ? qcNote.trim().slice(0, 300) : null,
          });
        }
      }
      if (toStatus === "done") {
        itemUpdate.deliveredBy = employeeId;
        itemUpdate.deliveredAt = FieldValue.serverTimestamp();
        if (typeof actorName === "string" && actorName.trim()) {
          itemUpdate.deliveredByName = actorName.trim();
        }
        orderUpdate.deliveredByEmployees = FieldValue.arrayUnion(employeeId);
        // Oldindan to'langan qoldiq bu mahsulot narxidan ayiriladi
        // (deliverOrderItems bilan bir xil qoida).
        const itemPrice = (item.price as number | undefined) ?? 0;
        const prepaidApplied = prepaidToApply(prepaidCredit(order), itemPrice);
        let collected: number | null = typeof collectedAmount === "number" && collectedAmount > 0 ? collectedAmount : null;
        if (collected === null && prepaidApplied > 0) collected = itemPrice - prepaidApplied;
        if (collected !== null) itemUpdate.collectedAmount = collected;
        if (prepaidApplied > 0) orderUpdate.prepaidUsed = FieldValue.increment(prepaidApplied);
        Object.assign(orderUpdate, paymentSummaryIncrements(collected ?? Math.max(0, itemPrice - prepaidApplied), "full", 0));
        logDailyActivity(tx, now, {
          ...activityBase(),
          type: "delivered",
          collectedAmount: collected,
        });
      }

      tx.update(itemRef, itemUpdate);
      recordItemEvent(tx, orderRef, {
        type: "status",
        itemId,
        itemNumber: (item.itemNumber as number | undefined) ?? null,
        itemName,
        employeeId,
        role: actorRole,
        recordedBy: onBehalfOf ? recorderId : null,
        fromStatus,
        toStatus,
        note: toStatus === "returned" && typeof qcNote === "string" ? qcNote : null,
        amount:
          toStatus === "done"
            ? typeof itemUpdate.collectedAmount === "number"
              ? itemUpdate.collectedAmount
              : ((item.price as number | undefined) ?? null)
            : null,
      });

      if (toStatus === "done" && order.status !== "done") {
        const allDone = itemsSnap.docs.every((d) => (d.id === itemId ? true : d.data().status === "done"));
        if (allDone) {
          orderUpdate.status = "done";
          tx.set(orderRef.collection("statusHistory").doc(), {
            fromStatus: order.status,
            toStatus: "done",
            changedBy: employeeId,
            changedAt: FieldValue.serverTimestamp(),
            note: "Barcha mahsulotlar yetkazildi",
          });
        }
      }

      // Ro'yxatlar uchun hosila ma'lumot — o'zgargan itemning YANGI
      // holati bilan qayta hisoblanadi.
      const summaryItems: SummaryItemInput[] = itemsSnap.docs.map((d) =>
        summaryItemOf(d, d.id === itemId ? itemUpdate : {}),
      );
      Object.assign(orderUpdate, computeOrderItemsSummary(summaryItems));

      tx.update(orderRef, orderUpdate);
    });

    if (toStatus === "ready") {
      notifyLater(
        notifyDepartment("delivery", "Yetkazishga tayyor", `#${orderNumber} — ${itemName} mijozga qaytarish kerak`, { orderId }),
      );
    } else if (toStatus === "returned") {
      const body = `#${orderNumber} — ${itemName} sifat nazoratidan o'tmadi${qcNote ? `: ${qcNote}` : ""}`;
      notifyLater(notifyDepartment("worker", "Qayta ishlov kerak", body, { orderId }));
      // Mahsulotni yuvgan xodimga jiddiy ogohlantirish (o'zi qaytargan bo'lsa ham —
      // bu sifat yozuvi). Muvaffaqiyatsiz bo'lsa holat o'zgarishi bekor qilinmaydi.
      if (returnedWasher) {
        const washer = returnedWasher;
        const subId = `${orderNumber}/${itemNumber ?? "?"}`;
        void (async () => {
            const byName = (await db.collection("employees").doc(recorderId).get()).data()?.fullName as string | undefined;
            await issueWarning({
              employeeId: washer,
              text: rewashWarningText(subId, itemName, typeof qcNote === "string" ? qcNote : null),
              createdBy: recorderId,
              createdByName: byName ?? (role === "admin" ? "Admin" : "Sifat nazorati"),
              kind: "rewash",
            });
          })().catch((err) => console.error("Qayta yuvish ogohlantirishini yuborib bo'lmadi:", err));
      }
    }

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Butun buyurtmaga umumiy baho qo'yadi (1-5) — har bir mahsulotning
 * alohida pass/fail holatidan tashqari, upakovka/umumiy ishning
 * sifatini baholash uchun. Istalgan payt qayta yozilishi mumkin. Sifat
 * nazorati bo'limi olib tashlangan (talab #5) — endi ishchi bajaradi.
 */
ordersRouter.post("/submitOrderQcRating", withAuth, async (req: AuthedRequest, res) => {
  try {
    const role = req.auth!.role;
    if (role !== "worker" && !canManageWorkflow(role)) {
      throw new ApiError(403, "permission-denied", "Faqat ishchi yoki nazoratchi bu amalni bajara oladi");
    }

    const { orderId, rating, note } = req.body ?? {};
    const employeeId = req.auth!.employeeId ?? req.auth!.uid;

    const ratingNum = Number(rating);
    if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      throw new ApiError(400, "invalid-argument", "Baho 1 dan 5 gacha bo'lishi kerak");
    }

    const orderRef = db.collection("orders").doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");

    await orderRef.update({
      qcRating: ratingNum,
      qcRatingNote: note?.toString()?.trim() || null,
      qcRatedBy: employeeId,
      qcRatedAt: FieldValue.serverTimestamp(),
    });

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Dastavchik (mijoz oldida, ixtiyoriy) yoki ishchi ("Sexga keldi"da)
 * buyurtmaga mahsulot qo'shadi — har biriga tartib raqami avtomatik
 * beriladi (talab #3/#6: "1/1, 1/2..." kabi ko'rsatish uchun asos).
 * Narx katalog + mahsulot holati ustama foizidan serverda hisoblanadi
 * (talab #2: klient narxga ishonilmaydi, faqat calcType='fixed' bundan
 * mustasno — qo'lda kiritilgan maxsus item).
 */
ordersRouter.post("/addOrderItems", withAuth, async (req: AuthedRequest, res) => {
  try {
    const role = req.auth!.role!;
    const employeeId = req.auth!.employeeId ?? req.auth!.uid;
    const { orderId, items, actionId } = req.body ?? {};
    if (!orderId || !Array.isArray(items) || items.length === 0) {
      throw new ApiError(400, "invalid-argument", "Kamida bitta mahsulot kerak");
    }
    // Navbatdan kelgan qo'shishda mahsulot ID'lari amal ID'sidan
    // quriladi: takroriy yuborishda xuddi shu hujjatlar topiladi va
    // mahsulotlar ikki marta qo'shilmaydi. Ilova ekranda ko'rsatgan
    // vaqtinchalik mahsulotlar ham aynan shu ID'lar bilan qo'shiladi.
    const itemIdFor = (index: number) =>
      isValidActionId(actionId) ? itemsRef.doc(`${actionId}-${index}`) : itemsRef.doc();

    const orderRef = db.collection("orders").doc(orderId);
    const itemsRef = orderRef.collection("items");

    const orderSnapPre = await orderRef.get();
    if (!orderSnapPre.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
    const orderDataPre = orderSnapPre.data()!;
    assertItemsEditable(orderDataPre, role, employeeId);

    const isPickup = orderDataPre.serviceType === "pickup";
    if (isPickup && (items as ItemInput[]).some((i) => !i.tariff)) {
      throw new ApiError(400, "invalid-argument", "Har bir mahsulot uchun tarif tanlanishi shart");
    }

    const computed = await computeItems(items as ItemInput[], orderDataPre.tariff as string | undefined);
    const tariffs = await loadTariffs();

    await db.runTransaction(async (tx) => {
      const [orderSnap, existingItemsSnap] = await Promise.all([tx.get(orderRef), tx.get(itemsRef)]);
      if (!orderSnap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
      if (isValidActionId(actionId) && existingItemsSnap.docs.some((d) => d.id.startsWith(`${actionId}-`))) {
        return; // oldingi urinishda allaqachon qo'shilgan
      }
      assertItemsEditable(orderSnap.data()!, role, employeeId);

      let nextNumber = existingItemsSnap.size + 1;
      let addedArea = 0;
      let addedPrice = 0;
      const now = new Date();

      // Mavjud + yangi mahsulotlar — buyurtmadagi hosila ma'lumotni
      // (tarif/muddat/holat) qayta hisoblash uchun.
      const summaryItems: SummaryItemInput[] = existingItemsSnap.docs.map((d) => summaryItemOf(d));

      for (const [index, item] of computed.entries()) {
        const dueDate = isPickup && item.tariff ? computeDueDate(now, tariffDays(tariffs, item.tariff)) : null;
        const status = isPickup ? "pending" : null;
        const newItemRef = itemIdFor(index);
        const itemData = {
          itemNumber: nextNumber,
          ...item,
          status,
          dueDate,
          qcStatus: "pending",
          addedBy: employeeId,
          addedByDepartment: role,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };
        tx.set(newItemRef, itemData);
        recordItemEvent(tx, orderRef, {
          type: "created",
          itemId: newItemRef.id,
          itemNumber: nextNumber,
          itemName: item.name,
          employeeId,
          role,
          snapshot: itemSnapshot(itemData as unknown as Record<string, unknown>),
        });
        summaryItems.push({ ...itemData, id: newItemRef.id });
        addedArea += item.area;
        addedPrice += item.price;
        nextNumber++;
      }

      // Dastavchik o'zi qo'shgan mahsulotlar sotuv menejeri oldindan
      // qo'shganlaridan farqli o'laroq alohida qayd etiladi (talab #7) —
      // admin panelda dastavchik profilida oyma-oy statistikaga asos.
      tx.update(orderRef, {
        totalArea: FieldValue.increment(addedArea),
        totalPrice: FieldValue.increment(addedPrice),
        updatedAt: FieldValue.serverTimestamp(),
        ...computeOrderItemsSummary(summaryItems),
        ...(role === "delivery" ? { deliveryAddedByEmployees: FieldValue.arrayUnion(employeeId) } : {}),
      });
    });

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/** Mavjud itemni tahrirlash — faqat buyurtma va item hali qulflanmagan bosqichda. */
ordersRouter.post("/updateOrderItem", withAuth, async (req: AuthedRequest, res) => {
  try {
    const role = req.auth!.role!;
    const employeeId = req.auth!.employeeId ?? req.auth!.uid;
    const { orderId, itemId, item } = req.body ?? {};
    if (!orderId || !itemId || !item) {
      throw new ApiError(400, "invalid-argument", "orderId, itemId va item majburiy");
    }

    const orderRef = db.collection("orders").doc(orderId);
    const itemRef = orderRef.collection("items").doc(itemId);

    const orderSnapPre = await orderRef.get();
    if (!orderSnapPre.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
    const orderDataPre = orderSnapPre.data()!;
    const isPickup = orderDataPre.serviceType === "pickup";
    if (isPickup && !(item as ItemInput).tariff) {
      throw new ApiError(400, "invalid-argument", "Tarif tanlanishi shart");
    }

    const [computed] = await computeItems([item as ItemInput], orderDataPre.tariff as string | undefined);
    const tariffs = await loadTariffs();

    await db.runTransaction(async (tx) => {
      // Barcha mahsulotlar ham o'qiladi — buyurtmadagi hosila ma'lumotni
      // qayta hisoblash uchun. Bu YOZISH amali (kamdan-kam), shuning uchun
      // bu yerdagi qo'shimcha o'qish ro'yxatlarda tejaladigan minglab
      // o'qishga arziydi.
      const [orderSnap, itemSnap, allItemsSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(itemRef),
        tx.get(orderRef.collection("items")),
      ]);
      if (!orderSnap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
      if (!itemSnap.exists) throw new ApiError(404, "not-found", "Mahsulot topilmadi");
      assertItemsEditable(orderSnap.data()!, role, employeeId, itemSnap.data());

      // Ikkinchi o'qish to'lqini: shu mahsulotning kunlik jurnaldagi
      // yozuvlari. Tranzaksiyada barcha o'qishlar yozuvlardan oldin
      // bo'lishi shart, shuning uchun aynan shu yerda.
      const activityRefs = itemActivityRefs(itemId, itemSnap.data()!);
      const activitySnaps = await Promise.all(activityRefs.map((a) => tx.get(a.ref)));

      const prevPrice = Number(itemSnap.data()!.price) || 0;
      const prevArea = Number(itemSnap.data()!.area) || 0;
      const now = new Date();
      const dueDate = isPickup && computed.tariff ? computeDueDate(now, tariffDays(tariffs, computed.tariff)) : null;

      tx.update(itemRef, {
        ...computed,
        dueDate,
        updatedAt: FieldValue.serverTimestamp(),
      });
      const changes = diffItem(itemSnap.data()!, computed as unknown as Record<string, unknown>);
      if (changes.length > 0) {
        recordItemEvent(tx, orderRef, {
          type: "updated",
          itemId,
          itemNumber: (itemSnap.data()!.itemNumber as number | undefined) ?? null,
          itemName: computed.name ?? (itemSnap.data()!.name as string) ?? "Mahsulot",
          employeeId,
          role,
          changes,
        });
      }

      const summaryItems: SummaryItemInput[] = allItemsSnap.docs.map((d) =>
        summaryItemOf(d, d.id === itemId ? { ...computed, dueDate } : {}),
      );

      tx.update(orderRef, {
        totalArea: FieldValue.increment(computed.area - prevArea),
        totalPrice: FieldValue.increment(computed.price - prevPrice),
        updatedAt: FieldValue.serverTimestamp(),
        ...computeOrderItemsSummary(summaryItems),
      });

      // Mahsulot qayta o'lchanganda kunlik hisobot ham to'g'rilanadi —
      // aks holda hisobotda eski narx/hajm qolib, buyurtma summasi bilan
      // mos kelmasdi.
      activitySnaps.forEach((snap, i) => {
        if (!snap.exists) return;
        tx.update(activityRefs[i].ref, {
          itemName: computed.name,
          calcType: computed.calcType,
          qty: computed.qty ?? null,
          price: computed.price,
        });
      });
    });

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/** Itemni o'chirish — faqat buyurtma va item hali qulflanmagan bosqichda. */
ordersRouter.post("/deleteOrderItem", withAuth, async (req: AuthedRequest, res) => {
  try {
    const role = req.auth!.role!;
    const employeeId = req.auth!.employeeId ?? req.auth!.uid;
    const { orderId, itemId } = req.body ?? {};
    if (!orderId || !itemId) {
      throw new ApiError(400, "invalid-argument", "orderId va itemId majburiy");
    }

    const orderRef = db.collection("orders").doc(orderId);
    const itemRef = orderRef.collection("items").doc(itemId);
    let photoFileIds: string[] = [];

    await db.runTransaction(async (tx) => {
      const [orderSnap, itemSnap, allItemsSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(itemRef),
        tx.get(orderRef.collection("items")),
      ]);
      if (!orderSnap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
      if (!itemSnap.exists) throw new ApiError(404, "not-found", "Mahsulot topilmadi");
      assertItemsEditable(orderSnap.data()!, role, employeeId, itemSnap.data());

      const price = Number(itemSnap.data()!.price) || 0;
      const area = Number(itemSnap.data()!.area) || 0;
      photoFileIds = photoFileIdsOf(itemSnap.data());

      tx.delete(itemRef);
      recordItemEvent(tx, orderRef, {
        type: "deleted",
        itemId,
        itemNumber: (itemSnap.data()!.itemNumber as number | undefined) ?? null,
        itemName: (itemSnap.data()!.name as string) ?? "Mahsulot",
        employeeId,
        role,
        snapshot: itemSnapshot(itemSnap.data()!),
      });
      // Mahsulot o'chirilsa, u haqidagi kunlik hisobot yozuvlari ham
      // qolmasligi kerak: aks holda o'chirilgan mahsulot hisobotda
      // sanalib turaverardi.
      for (const { ref } of itemActivityRefs(itemId, itemSnap.data()!)) {
        tx.delete(ref);
      }

      const summaryItems: SummaryItemInput[] = allItemsSnap.docs
        .filter((d) => d.id !== itemId)
        .map((d) => summaryItemOf(d));

      tx.update(orderRef, {
        totalArea: FieldValue.increment(-area),
        totalPrice: FieldValue.increment(-price),
        updatedAt: FieldValue.serverTimestamp(),
        ...computeOrderItemsSummary(summaryItems),
      });
    });

    await deleteImageKitFiles(photoFileIds);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Sotuv menejeri joyida-yuvish buyurtmasiga jamoa biriktiradi (talab #14,
 * #5: bu ish endi to'liq sotuv menejeriga tegishli). Faqat "new"
 * holatidagi joyida-yuvish buyurtmalariga qo'llaniladi.
 */
ordersRouter.post("/assignTeam", withAuth, async (req: AuthedRequest, res) => {
  try {
    const role = req.auth!.role;
    if (role !== "dispatcher" && !canManageWorkflow(role)) {
      throw new ApiError(403, "permission-denied", "Faqat sotuv menejeri jamoa biriktira oladi");
    }

    const { orderId, employeeIds } = req.body ?? {};
    if (!orderId || !Array.isArray(employeeIds) || employeeIds.length === 0) {
      throw new ApiError(400, "invalid-argument", "Kamida bitta xodim tanlang");
    }

    // Talab: "Joyida yuvish" jamoasiga faqat admin alohida ruxsat bergan
    // xodimlar biriktirilishi mumkin. Client (mobil/sotuv_web) ruxsati
    // yo'qlarni bloklangan ko'rsatadi, lekin haqiqiy cheklov shu yerda —
    // client tekshiruvini chetlab o'tib to'g'ridan-to'g'ri so'rov yuborilsa
    // ham himoyalangan bo'lishi kerak.
    const employeeSnaps = await Promise.all((employeeIds as string[]).map((id) => db.collection("employees").doc(id).get()));
    const notPermitted = employeeSnaps.filter((s) => !s.exists || s.data()?.canDoOnsiteWashing !== true);
    if (notPermitted.length > 0) {
      throw new ApiError(403, "permission-denied", "Tanlangan xodimlardan ba'zilarida joyida yuvish jamoasiga ruxsat yo'q");
    }

    const orderRef = db.collection("orders").doc(orderId);
    const employeeId = req.auth!.employeeId ?? req.auth!.uid;
    let orderNumber = 0;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
      const order = snap.data()!;
      orderNumber = order.orderNumber;

      if (order.serviceType !== "onsite") {
        throw new ApiError(412, "failed-precondition", "Faqat joyida yuvish buyurtmalariga jamoa biriktiriladi");
      }
      if (order.status !== "new") {
        throw new ApiError(412, "failed-precondition", "Jamoa faqat yangi buyurtmaga biriktiriladi");
      }

      tx.update(orderRef, {
        assignedTeam: employeeIds,
        status: "team_assigned",
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(orderRef.collection("statusHistory").doc(), {
        fromStatus: "new",
        toStatus: "team_assigned",
        changedBy: employeeId,
        changedAt: FieldValue.serverTimestamp(),
      });
    });

    // Har bir xodimga PARALLEL va javobni kutdirmasdan — avval ketma-ket
    // await edi: besh kishilik jamoada javob besh marta kechikardi.
    notifyLater(
      Promise.all(
        (employeeIds as string[]).map((empId) =>
          notifyEmployee(empId, "Joyida yuvishga biriktirildingiz", `#${orderNumber} — yangi buyurtma jamoasi`, { orderId }),
        ),
      ),
    );

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Admin — buyurtmani butunlay o'chiradi (istalgan holatda). `recursiveDelete`
 * hujjat bilan birga barcha subkolleksiyalarni (items/comments/statusHistory)
 * ham tozalaydi — aks holda ular "yetim" holatda Firestore'da qolib ketardi.
 */
ordersRouter.post("/adminDeleteOrder", withAuth, requireAdmin, async (req, res) => {
  try {
    const { orderId } = req.body ?? {};
    if (!orderId) throw new ApiError(400, "invalid-argument", "orderId majburiy");

    const orderRef = db.collection("orders").doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) throw new ApiError(404, "not-found", "Buyurtma topilmadi");
    const items = await orderRef.collection("items").get();

    await db.recursiveDelete(orderRef);
    await deleteImageKitFiles(items.docs.flatMap((d) => photoFileIdsOf(d.data())));
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Bir martalik, xavfsiz (idempotent) migratsiya — mahsulotlardan hosila
 * qilingan ma'lumot (`itemTariffs`, `earliestPendingDueDate`,
 * `itemStatusCounts` va h.k.) buyurtma hujjatiga qo'shilishidan OLDINGI
 * buyurtmalarni to'ldiradi.
 *
 * Busiz eski buyurtmalarda ro'yxatlar tarif/muddatni ko'rsata olmaydi
 * (chunki endi ular mahsulotlarni o'qimaydi). Faqat FAOL pickup
 * buyurtmalar to'ldiriladi — yakunlanganlari ro'yxatlarda ko'rsatilmaydi,
 * ularga bekorga o'qish sarflashning hojati yo'q.
 *
 * `force: true` bilan chaqirilsa, allaqachon to'ldirilganlarni ham qayta
 * hisoblaydi (ma'lumot eskirib qolgan deb gumon qilinsa).
 */
/**
 * To'ldirish versiyasi — buyurtma xulosasiga YANGI hosila maydon
 * qo'shilganda oshiriladi, shunda to'ldirish bir marta qayta ishlaydi.
 */
// 2 — mahsulotlar nusxasi (itemsMirror);
// 3 — v2 dan keyin MAHSULOTSIZ yaratilib nusxasiz qolgan buyurtmalar
//     (createOrder nusxani faqat mahsulot bo'lganda yozardi).
const ORDER_SUMMARY_BACKFILL_VERSION = 3;

/** Yakunlanmagan buyurtmalarning barcha holatlari (joyida yuvish ham). */
const BACKFILL_STATUSES = ["new", "picked_up", "brought_in", "washing", "packing", "qc_review", "ready", "team_assigned", "in_progress"];

ordersRouter.post("/adminBackfillOrderSummary", withAuth, requireAdmin, async (req, res) => {
  try {
    const force = req.body?.force === true;
    // Admin panel har ochilganda chaqiradi. Belgisiz bu har safar BARCHA
    // faol buyurtmalarni o'qirdi (yuzlab o'qish) — eski buyurtmalar bir
    // marta to'ldirilgach esa ish yo'q: yangilarining xulosasini server
    // yozish paytida o'zi hisoblaydi.
    const marker = db.collection("settings").doc("orderSummaryBackfill");
    if (!force && (await marker.get()).data()?.version === ORDER_SUMMARY_BACKFILL_VERSION) {
      return res.json({ ok: true, skipped: true });
    }
    // Barcha FAOL buyurtmalar (olib kelish ham, joyida yuvish ham):
    // ilova ularning mahsulotlarini nusxadan ko'rsatadi. Yakunlanganlarda
    // nusxa bo'lmasa ilova mahsulotlarni avvalgidek alohida o'qiydi.
    const snap = await db.collection("orders").where("status", "in", BACKFILL_STATUSES).get();

    // Hosila maydonlarning BIRORTASI yetishmasa ham qayta hisoblanadi —
    // shu tufayli keyinchalik qo'shilgan maydon (masalan `itemUnitTotals`)
    // ham o'z-o'zidan to'ldiriladi, alohida migratsiya yozmasdan.
    const targets = force
      ? snap.docs
      : snap.docs.filter(
          (d) =>
            d.data().itemStatusCounts === undefined ||
            d.data().itemUnitTotals === undefined ||
            !Array.isArray(d.data().itemsMirror),
        );

    let updated = 0;
    // Ketma-ket, kichik to'plamlarda — bir vaqtda yuzlab so'rov
    // yubormaslik uchun.
    for (let i = 0; i < targets.length; i += 20) {
      const chunk = targets.slice(i, i + 20);
      const batch = db.batch();
      await Promise.all(
        chunk.map(async (doc) => {
          const itemsSnap = await doc.ref.collection("items").get();
          const summary = computeOrderItemsSummary(itemsSnap.docs.map((d) => summaryItemOf(d)));
          batch.update(doc.ref, { ...summary });
          updated += 1;
        }),
      );
      await batch.commit();
    }

    await marker.set({ version: ORDER_SUMMARY_BACKFILL_VERSION, doneAt: new Date(), scanned: snap.size, updated });
    res.json({ ok: true, scanned: snap.size, updated });
  } catch (err) {
    sendError(res, err);
  }
});
