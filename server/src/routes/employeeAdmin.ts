import { randomUUID } from "crypto";
import { Router } from "express";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { db, auth } from "../lib/admin";
import { hashPin, isValidFourDigitPin } from "../lib/pin";
import { ApiError, sendError, withAuth, requireAdmin, type AuthedRequest } from "../lib/authz";
import { VALID_PRODUCT_CATEGORIES } from "./products";
import { BUILTIN_DEPARTMENT_LABELS, SUPERVISOR } from "../lib/roles";
import { invalidateStaffDirectory } from "./staff";
import { missingProfileFields, profileOf } from "../lib/employeeProfile";

export const employeeAdminRouter = Router();

// Ism, bo'lim, mutaxassislik yoki holat o'zgarsa — ilovadagi xodimlar
// ma'lumotnomasi (routes/staff.ts) keshi darhol yangilanadi.
const STAFF_CHANGING = /^\/admin(Create|Update|Change|SetEmployeeSpecializations|SetEmployeePermission|Terminate|Restore|Delete)/;
employeeAdminRouter.use((req, res, next) => {
  if (STAFF_CHANGING.test(req.path)) {
    res.on("finish", () => {
      if (res.statusCode < 400) invalidateStaffDirectory();
    });
  }
  next();
});

const FIXED_DEPARTMENTS = new Set(["dispatcher", "worker", "delivery", "qc", SUPERVISOR]);

/**
 * `employees/{id}/private/credentials.firebaseUid` yaratilishida shunchaki
 * tasodifiy UUID sifatida yoziladi (adminCreateEmployee) — haqiqiy Firebase
 * Auth foydalanuvchisi FAQAT xodim birinchi marta PIN bilan kirganda
 * (`loginWithPin` -> `createCustomToken` -> mijozda `signInWithCustomToken`)
 * "dangasa" (lazy) ravishda yaratiladi. Agar xodim hali birov marta ham
 * kirmagan bo'lsa, bu UID uchun Auth yozuvi umuman yo'q — `revokeRefreshTokens`
 * shunday holatda `auth/user-not-found` bilan yiqiladi. Bu funksiya buni
 * xavfsiz yutadi: tokenni bekor qilishning o'zi ma'nosiz bo'lib qoladi
 * (bekor qiladigan sessiya yo'q), asosiy amal (bo'shatish/PIN/kasb
 * o'zgartirish) esa muvaffaqiyatli bo'lgan bo'lishi kerak.
 */
async function safeRevokeRefreshTokens(uid: string): Promise<void> {
  try {
    await auth.revokeRefreshTokens(uid);
  } catch (err) {
    if ((err as { code?: string })?.code !== "auth/user-not-found") {
      console.error(`revokeRefreshTokens(${uid}) failed:`, err);
    }
  }
}

function slugifyDepartmentLabel(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || `kasb_${randomUUID().slice(0, 8)}`;
}

/**
 * `department` (mavjud kalit) yoki `newDepartment` (admin "Boshqa"ni tanlab,
 * yangi kasb nomi yozgan holat) dan kerakli bo'lim kalitini aniqlaydi.
 * Yangi kasb bo'lsa, `customDepartments/{slug}` reestr hujjatini (agar
 * hali yo'q bo'lsa) shu tranzaksiya ichida yaratadi. E'TIBOR: bu funksiya
 * o'z ichida `tx.get`/`tx.set` chaqiradi — chaqiruvchi buni tranzaksiyadagi
 * BOSHQA yozuvlardan OLDIN chaqirishi kerak (Firestore: avval o'qish, keyin
 * yozish qoidasi).
 *
 * `label` faqat CUSTOM kasblar uchun qaytariladi (doimiy 4 ta uchun null) —
 * `employees/{id}.departmentLabel`ga yoziladi, chunki oddiy xodim (admin
 * emas) `customDepartments` kolleksiyasini o'qiy olmaydi (faqat admin
 * ruxsati bor); shu denormalizatsiya bilan xodim mobil ilovada o'z
 * profilida kasb nomini ko'ra oladi.
 */
async function resolveDepartment(
  tx: Transaction,
  body: { department?: unknown; newDepartment?: { label?: unknown; includeInStats?: unknown } },
  createdBy: string,
): Promise<{ key: string; label: string | null }> {
  const newLabel = typeof body.newDepartment?.label === "string" ? body.newDepartment.label.trim() : "";
  if (newLabel) {
    const slug = slugifyDepartmentLabel(newLabel);
    if (FIXED_DEPARTMENTS.has(slug)) return { key: slug, label: BUILTIN_DEPARTMENT_LABELS[slug] ?? null };

    const ref = db.collection("customDepartments").doc(slug);
    const snap = await tx.get(ref);
    if (!snap.exists) {
      tx.set(ref, {
        label: newLabel,
        includeInStats: !!body.newDepartment?.includeInStats,
        createdAt: FieldValue.serverTimestamp(),
        createdBy,
      });
    }
    return { key: slug, label: newLabel };
  }

  const department = typeof body.department === "string" ? body.department.trim() : "";
  if (department) {
    // Nazoratchi — "Boshqa" orqali kiradigan qurilgan bo'lim; nomi xodim
    // hujjatiga yoziladi (ilova uni reestrsiz ko'rsatadi).
    if (FIXED_DEPARTMENTS.has(department)) return { key: department, label: BUILTIN_DEPARTMENT_LABELS[department] ?? null };
    const snap = await tx.get(db.collection("customDepartments").doc(department));
    return { key: department, label: (snap.data()?.label as string | undefined) ?? null };
  }

  throw new ApiError(400, "invalid-argument", "Bo'lim (kasb) tanlanishi shart");
}

/** Admin panelning "Xodimlar" sahifasi uchun to'liq ro'yxat (barcha bo'lim/holat). */
employeeAdminRouter.post("/adminListEmployees", withAuth, requireAdmin, async (_req, res) => {
  try {
    const snap = await db.collection("employees").orderBy("createdAt", "desc").get();
    res.json({
      employees: snap.docs.map((doc) => {
        const data = doc.data();
        return {
          id: doc.id,
          fullName: data.fullName,
          phone: data.phone,
          department: data.department,
          departmentLabel: data.departmentLabel ?? null,
          status: data.status,
          salary: data.salary ?? null,
          specializations: data.specializations ?? [],
          canPack: data.canPack ?? false,
          canCreateOrders: data.canCreateOrders ?? false,
          canDoOnsiteWashing: data.canDoOnsiteWashing ?? false,
          canSeeWorkshopQueue: data.canSeeWorkshopQueue ?? true,
          canViewStats: data.canViewStats ?? false,
          canViewFinance: data.canViewFinance ?? false,
          canAccessWarehouse: data.canAccessWarehouse ?? false,
          canAddExpenses: data.canAddExpenses ?? false,
          canTakePrepayment: data.canTakePrepayment ?? false,
          canPrintReceipts: data.canPrintReceipts ?? false,
          canPrintDailyReport: data.canPrintDailyReport ?? false,
          canViewPhotos: data.canViewPhotos ?? false,
          canUploadPhotos: data.canUploadPhotos ?? false,
          canDeletePhotos: data.canDeletePhotos ?? false,
          attendanceEnabled: data.attendanceEnabled ?? false,
          attendanceEnabledAt: data.attendanceEnabledAt?.toDate?.().toISOString() ?? null,
          createdAt: data.createdAt?.toDate?.().toISOString() ?? null,
          terminatedAt: data.terminatedAt?.toDate?.().toISOString() ?? null,
          // Xodimning o'zi to'ldirgan profili (sotuv sayti → Profil).
          profile: (() => {
            const p = profileOf(data);
            return {
              firstName: p.firstName,
              lastName: p.lastName,
              birthDate: p.birthDate,
              gender: p.gender,
              photoUrl: p.photo?.url ?? null,
              complete: missingProfileFields(p).length === 0,
            };
          })(),
        };
      }),
    });
  } catch (err) {
    sendError(res, err);
  }
});

/** Admin panelda "Yangi xodim" tugmasi — talab #2/#3. */
employeeAdminRouter.post("/adminCreateEmployee", withAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const { fullName, phone, department, newDepartment, pin, salary } = req.body ?? {};

    if (!fullName?.trim() || !phone?.trim()) {
      throw new ApiError(400, "invalid-argument", "Ism va telefon majburiy");
    }
    if (!isValidFourDigitPin(pin ?? "")) {
      throw new ApiError(400, "invalid-argument", "PIN 4 ta raqamdan iborat bo'lishi kerak");
    }

    const uid = randomUUID();
    const employeeRef = db.collection("employees").doc();
    const createdBy = req.auth!.employeeId ?? req.auth!.uid;

    await db.runTransaction(async (tx) => {
      const resolved = await resolveDepartment(tx, { department, newDepartment }, createdBy);

      tx.set(employeeRef, {
        fullName: fullName.trim(),
        phone: phone.trim(),
        department: resolved.key,
        departmentLabel: resolved.label,
        status: "active",
        salary: salary ?? null,
        createdAt: FieldValue.serverTimestamp(),
        createdBy,
      });
      tx.set(employeeRef.collection("private").doc("credentials"), {
        pinHash: hashPin(pin),
        firebaseUid: uid,
        failedAttempts: 0,
        lockedUntil: null,
      });
    });

    res.json({ employeeId: employeeRef.id });
  } catch (err) {
    sendError(res, err);
  }
});

/** Xodimning ismi/telefonini tahrirlash. */
employeeAdminRouter.post("/adminUpdateEmployee", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, fullName, phone } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (!fullName?.trim() || !phone?.trim()) {
      throw new ApiError(400, "invalid-argument", "Ism va telefon majburiy");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await employeeRef.update({ fullName: fullName.trim(), phone: phone.trim() });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Xodimning kasbini (bo'limini) o'zgartiradi — eski/yangi qiymat
 * `employees/{id}/departmentHistory`ga audit yozuvi sifatida saqlanadi.
 * Mobil ilovadagi custom-claims (role/department) har safar `loginWithPin`
 * chaqirilganda Firestore'dan QAYTA o'qiladi (auth.ts) — shuning uchun
 * bu yerda faqat `department`ni yangilash kifoya, lekin joriy sessiya
 * darhol eskirgan ruxsat bilan davom etmasligi uchun (PIN reset/terminate
 * bilan bir xil naqsh) refresh token'lar bekor qilinadi — xodim qayta PIN
 * kiritganda yangi kasbiga mos huquqlarni oladi.
 */
employeeAdminRouter.post("/adminChangeEmployeeDepartment", withAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const { employeeId, department, newDepartment } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const changedBy = req.auth!.employeeId ?? req.auth!.uid;

    const result = await db.runTransaction(async (tx) => {
      const employeeSnap = await tx.get(employeeRef);
      if (!employeeSnap.exists) {
        throw new ApiError(404, "not-found", "Xodim topilmadi");
      }
      const fromDepartment = employeeSnap.data()!.department as string;
      const resolved = await resolveDepartment(tx, { department, newDepartment }, changedBy);
      const toDepartment = resolved.key;

      if (toDepartment === fromDepartment) {
        throw new ApiError(400, "invalid-argument", "Xodim allaqachon shu kasbda ishlamoqda");
      }

      tx.update(employeeRef, { department: toDepartment, departmentLabel: resolved.label });
      tx.set(employeeRef.collection("departmentHistory").doc(), {
        fromDepartment,
        toDepartment,
        changedBy,
        changedAt: FieldValue.serverTimestamp(),
      });

      return { fromDepartment, toDepartment };
    });

    // Joriy mobil sessiya darhol eski kasb huquqi bilan ishlamasligi uchun.
    const credentialsSnap = await employeeRef.collection("private").doc("credentials").get();
    const uid = credentialsSnap.data()?.firebaseUid;
    if (uid) {
      await safeRevokeRefreshTokens(uid);
    }

    res.json({ ok: true, ...result });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Ishchi mutaxassisligi — admin qaysi mahsulot toifalarini (gilam/parda/
 * boshqa) shu xodim ishlashi mumkinligini belgilaydi, va alohida
 * "upakovkachi" (packager) huquqini. Faqat "worker" bo'limidagi xodimlar
 * uchun ma'noli — boshqa bo'lim uchun so'ralsa xato qaytariladi.
 */
employeeAdminRouter.post("/adminSetEmployeeSpecializations", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, specializations, canPack } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (!Array.isArray(specializations) || !specializations.every((s) => VALID_PRODUCT_CATEGORIES.has(s))) {
      throw new ApiError(400, "invalid-argument", "Mutaxassislik toifalari noto'g'ri");
    }
    if (typeof canPack !== "boolean") {
      throw new ApiError(400, "invalid-argument", "canPack noto'g'ri");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }
    if (snap.data()!.department !== "worker") {
      throw new ApiError(400, "invalid-argument", "Mutaxassislik faqat Ishchi bo'limidagi xodimlar uchun belgilanadi");
    }

    await employeeRef.update({ specializations, canPack });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * "Buyurtma yaratish huquqi" — talab: sotuv menejeri bo'lmagan xodimga
 * ham (masalan ishchi yoki dastavchik) mijoz do'konga o'zi kelganda
 * ("O'zi keldi") buyurtma ochish imkoniyatini berish. Bo'limdan qat'i
 * nazar istalgan xodimga berilishi mumkin — orders.ts:createOrder shu
 * bayroqni tekshiradi.
 */
employeeAdminRouter.post("/adminSetEmployeeOrderPermission", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, canCreateOrders } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (typeof canCreateOrders !== "boolean") {
      throw new ApiError(400, "invalid-argument", "canCreateOrders noto'g'ri");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await employeeRef.update({ canCreateOrders });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * "Joyida yuvish" jamoasiga qo'shilish huquqi — talab: bu endi har qanday
 * ishchi/dastavchik emas, admin alohida ruxsat bergan xodimlargagina
 * tegishli bo'lishi kerak. `assignTeam` (orders.ts) shu bayroqni serverda
 * qayta tekshiradi — client (mobil/sotuv_web) faqat ruxsati yo'qlarni
 * ko'rinish uchun kulrang/bloklangan qilib ko'rsatadi, haqiqiy cheklov
 * har doim serverda.
 */
employeeAdminRouter.post("/adminSetEmployeeOnsitePermission", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, canDoOnsiteWashing } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (typeof canDoOnsiteWashing !== "boolean") {
      throw new ApiError(400, "invalid-argument", "canDoOnsiteWashing noto'g'ri");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await employeeRef.update({ canDoOnsiteWashing });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Ishchi bo'limidagi "sexga keladigan" (pickup) buyurtmalar navbatini
 * ko'rish/ko'rmaslik — talab: joyida-yuvishga ixtisoslashgan ishchilar
 * uchun admin bu navbatni yashirishi mumkin bo'lishi kerak. Standart holat
 * `true` (avvalgi xatti-harakat o'zgarmaydi) — admin faqat kerak bo'lganda
 * o'chirib qo'yadi.
 */
employeeAdminRouter.post("/adminSetEmployeeWorkshopVisibility", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, canSeeWorkshopQueue } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (typeof canSeeWorkshopQueue !== "boolean") {
      throw new ApiError(400, "invalid-argument", "canSeeWorkshopQueue noto'g'ri");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }
    if (snap.data()!.department !== "worker") {
      throw new ApiError(400, "invalid-argument", "Bu sozlama faqat Ishchi bo'limidagi xodimlar uchun");
    }

    await employeeRef.update({ canSeeWorkshopQueue });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * "Kunlik ko'rsatkichlar" (statistika) panelini ko'rish huquqi — talab:
 * xodimga vakolat berish orqali ilovada bugungi sex/yuvish/yetkazish
 * ko'rsatkichlarini va yig'ilishi kerak bo'lgan summani ko'ra olsin.
 * Bo'limdan qat'i nazar istalgan xodimga berilishi mumkin. Standart holat
 * `false` — hech kim so'ramaguncha bu ma'lumot ko'rinmaydi.
 */
employeeAdminRouter.post("/adminSetEmployeeStatsPermission", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, canViewStats } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (typeof canViewStats !== "boolean") {
      throw new ApiError(400, "invalid-argument", "canViewStats noto'g'ri");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await employeeRef.update({ canViewStats });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Qarz, qisman to'lov va chegirmalarni ko'rish huquqi. Server
 * (routes/payments.ts: listPayments) shu bayroqni qayta tekshiradi.
 * Standart holat `false` — moliyaviy ma'lumot hech kimga o'z-o'zidan
 * ko'rinmaydi.
 */
employeeAdminRouter.post("/adminSetEmployeeFinancePermission", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, canViewFinance } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (typeof canViewFinance !== "boolean") {
      throw new ApiError(400, "invalid-argument", "canViewFinance noto'g'ri");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await employeeRef.update({ canViewFinance });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Omborxona vakolati — xodim ilovadagi ⋮ menyuda "Omborxona"ni ko'radi
 * va ombordagi buyurtmani mijozga topshira oladi (dastavchik bo'lmasa
 * ham, masalan mijoz o'zi kelganda sotuv menejeri). Standart `false`.
 */
employeeAdminRouter.post("/adminSetEmployeeWarehousePermission", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, canAccessWarehouse } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (typeof canAccessWarehouse !== "boolean") {
      throw new ApiError(400, "invalid-argument", "canAccessWarehouse noto'g'ri");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await employeeRef.update({ canAccessWarehouse });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Oddiy "bor/yo'q" vakolatlar — har biri uchun alohida endpoint yozmaslik
 * uchun bitta umumiy yo'l. Faqat ro'yxatdagi bayroqlarni o'zgartiradi;
 * har birini ishlatadigan route o'zi qayta tekshiradi.
 *
 *  - canAddExpenses    — ilovadan chiqim kiritish (routes/expenses.ts);
 *  - canTakePrepayment — oldindan to'lov qabul qilish (routes/payments.ts);
 *  - canPrintReceipts  — buyurtma chekini chop etish (ilova);
 *  - canPrintDailyReport — kunlik hisobot chekini chop etish (routes/receipt.ts);
 *  - canViewPhotos / canUploadPhotos / canDeletePhotos — mahsulot rasmlari
 *    (routes/photos.ts; ko'rish faqat ilovada cheklanadi).
 */
const TOGGLE_PERMISSIONS = new Set([
  "canAddExpenses",
  "canTakePrepayment",
  "canPrintReceipts",
  "canPrintDailyReport",
  "canViewPhotos",
  "canUploadPhotos",
  "canDeletePhotos",
]);

employeeAdminRouter.post("/adminSetEmployeePermission", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, permission, value } = req.body ?? {};
    if (typeof employeeId !== "string" || !employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }
    if (typeof permission !== "string" || !TOGGLE_PERMISSIONS.has(permission)) {
      throw new ApiError(400, "invalid-argument", "Noma'lum vakolat");
    }
    if (typeof value !== "boolean") {
      throw new ApiError(400, "invalid-argument", "Qiymat noto'g'ri");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await employeeRef.update({ [permission]: value });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

employeeAdminRouter.post("/adminSetEmployeePin", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId, newPin } = req.body ?? {};
    if (!isValidFourDigitPin(newPin ?? "")) {
      throw new ApiError(400, "invalid-argument", "PIN 4 ta raqamdan iborat bo'lishi kerak");
    }

    const credentialsRef = db.collection("employees").doc(employeeId).collection("private").doc("credentials");
    const snap = await credentialsRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await credentialsRef.update({ pinHash: hashPin(newPin), failedAttempts: 0, lockedUntil: null });

    // PIN o'zgargach eski sessiya darhol ishlamay qolishi kerak (reja qarori #5).
    const uid = snap.data()?.firebaseUid;
    if (uid) {
      await safeRevokeRefreshTokens(uid);
    }

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

employeeAdminRouter.post("/adminTerminateEmployee", withAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const { employeeId } = req.body ?? {};

    const employeeRef = db.collection("employees").doc(employeeId);
    const credentialsRef = employeeRef.collection("private").doc("credentials");
    const [employeeSnap, credentialsSnap] = await Promise.all([employeeRef.get(), credentialsRef.get()]);
    if (!employeeSnap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }

    await employeeRef.update({
      status: "terminated",
      terminatedAt: FieldValue.serverTimestamp(),
      terminatedBy: req.auth!.employeeId ?? req.auth!.uid,
    });

    const uid = credentialsSnap.data()?.firebaseUid;
    if (uid) {
      await safeRevokeRefreshTokens(uid);
    }

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/** Ishdan bo'shatilgan xodimni qayta faollashtiradi — u qaytadan PIN bilan kira oladi. */
employeeAdminRouter.post("/adminRestoreEmployee", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }
    if (snap.data()?.status !== "terminated") {
      throw new ApiError(400, "invalid-argument", "Faqat ishdan bo'shatilgan xodimni tiklash mumkin");
    }

    await employeeRef.update({ status: "active", terminatedAt: null, terminatedBy: null });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Ishdan bo'shatilgan xodimni BUTUNLAY o'chiradi — o'zining barcha
 * subkolleksiyalari (private/credentials, payrollRuns, advances,
 * departmentHistory) bilan birga. Faqat allaqachon bo'shatilgan xodimga
 * qo'llaniladi (admin panelda ham shu xodimlar uchun ko'rsatiladi) —
 * server tomonida ham qayta tekshiriladi, to'g'ridan-to'g'ri API
 * chaqiruvi orqali faol xodim tasodifan o'chirilib qolmasligi uchun.
 * Buyurtmalardagi tarixiy yozuvlar (createdBy/washedBy va h.k.) ataylab
 * TEGILMAYDI — audit tarixi xodim o'chirilgandan keyin ham saqlanishi kerak.
 */
employeeAdminRouter.post("/adminDeleteEmployee", withAuth, requireAdmin, async (req, res) => {
  try {
    const { employeeId } = req.body ?? {};
    if (!employeeId) {
      throw new ApiError(400, "invalid-argument", "employeeId majburiy");
    }

    const employeeRef = db.collection("employees").doc(employeeId);
    const snap = await employeeRef.get();
    if (!snap.exists) {
      throw new ApiError(404, "not-found", "Xodim topilmadi");
    }
    if (snap.data()?.status !== "terminated") {
      throw new ApiError(400, "invalid-argument", "Faqat ishdan bo'shatilgan xodimni o'chirish mumkin");
    }

    const credentialsSnap = await employeeRef.collection("private").doc("credentials").get();
    const uid = credentialsSnap.data()?.firebaseUid;

    await db.recursiveDelete(employeeRef);

    if (uid) {
      try {
        await auth.deleteUser(uid);
      } catch (err) {
        if ((err as { code?: string })?.code !== "auth/user-not-found") {
          console.error(`deleteUser(${uid}) failed:`, err);
        }
      }
    }

    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});
