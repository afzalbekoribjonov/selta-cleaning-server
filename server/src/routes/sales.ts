import { Router } from "express";
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../lib/admin";
import { ApiError, requireAdmin, sendError, withAuth, type AuthedRequest } from "../lib/authz";
import { MAX_DAILY_ORDER_LIMIT, validateDailyOrderLimit } from "../lib/salesSettings";
import { businessDateString, businessDayRangeUtc } from "../lib/businessTime";
import { dailyActivityEvents } from "../lib/dailyActivity";
import { loadEmployeeDirectory } from "../lib/employeeNames";
import { UNIT_BY_CALC_TYPE, unitAmountOf } from "../lib/orderSummary";
import { BUILTIN_DEPARTMENT_LABELS, canManageWorkflow } from "../lib/roles";

/**
 * Sotuv menejeri (dispetcher) paneli — "Jamoa ishi" bo'limi.
 *
 * Tanlangan kun yoki oraliqda kim qaysi buyurtmalarni yuvgani, qadoqlagani,
 * yetkazgani, olib kelgani va ochgani. Manba admin hisobotlari bilan bir
 * xil: `dailyActivity/{kun}` jurnali (bir kun = bitta so'rov) va
 * `createdAt`/`pickedUpAt` oralig'idagi buyurtmalar. Mahsulotlar o'qilmaydi.
 *
 * ATAYLAB YO'Q: mijozdan olingan pul (naqd/karta), qarz, chegirma va maosh —
 * bular moliyaviy ma'lumot, faqat admin va `canViewFinance` vakolatida.
 * Yetkazishda faqat mahsulotlar QIYMATI (buyurtma narxi) beriladi — sotuv
 * menejeri uni buyurtma kartasida baribir ko'radi.
 */
export const salesRouter = Router();

/** Bir so'rovda ko'pi bilan shuncha kun (har kun — bitta jurnal so'rovi). */
export const SALES_MAX_DAYS = 62;
/** Javobdagi hodisalar chegarasi — juda band oraliqda ham javob yengil qolsin. */
const MAX_EVENTS = 6000;

/**
 * Qisqa kesh: bir nechta sotuv menejeri bosh sahifani kun bo'yi ochiq
 * qoldiradi — har yangilanishda jurnal va buyurtmalarni qayta o'qish
 * Firestore o'qishlarini behuda ko'paytirardi. Bugun kirgan oraliq 60 soniya,
 * o'tgan kunlar 10 daqiqa saqlanadi (ular deyarli o'zgarmaydi).
 */
const CACHE_TODAY_MS = 60_000;
const CACHE_PAST_MS = 10 * 60_000;
const CACHE_MAX = 40;
const cache = new Map<string, { at: number; ttl: number; body: unknown }>();

export function invalidateSalesCache(): void {
  cache.clear();
}

const STAGE_TYPES = new Set(["washed", "packed", "delivered", "onsite_done", "returned", "rewashed"]);
const UNIT_LABELS: Record<string, string> = { sqm: "m²", meter: "metr", kg: "kg", dona: "dona" };
const UNIT_ORDER = ["sqm", "meter", "kg", "dona"];
const DEPARTMENT_LABELS: Record<string, string> = {
  dispatcher: "Sotuv menejeri",
  worker: "Ishchi",
  delivery: "Dastavchik",
  ...BUILTIN_DEPARTMENT_LABELS,
};
const DEPARTMENT_ORDER = ["worker", "delivery", "dispatcher", "supervisor"];

function canSeeTeam(role: string | undefined): boolean {
  return role === "dispatcher" || canManageWorkflow(role);
}

function isDateKey(v: unknown): v is string {
  return typeof v === "string" && businessDayRangeUtc(v) !== null;
}

function dateKeysBetween(from: string, to: string): string[] {
  const start = businessDayRangeUtc(from)!.start.getTime();
  const end = businessDayRangeUtc(to)!.start.getTime();
  const keys: string[] = [];
  for (let t = start; t <= end; t += 86_400_000) keys.push(businessDateString(new Date(t)));
  return keys;
}

function toIso(value: unknown): string | null {
  return value instanceof Timestamp ? value.toDate().toISOString() : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

interface UnitTotal {
  unit: string;
  label: string;
  amount: number;
}

class Totals {
  count = 0;
  private units = new Map<string, number>();
  add(unit: string, amount: number) {
    this.count += 1;
    this.units.set(unit, (this.units.get(unit) ?? 0) + amount);
  }
  toJSON(): { count: number; totals: UnitTotal[] } {
    return {
      count: this.count,
      totals: [...this.units.entries()]
        .filter(([, a]) => a > 0)
        .sort((a, b) => UNIT_ORDER.indexOf(a[0]) - UNIT_ORDER.indexOf(b[0]))
        .map(([unit, amount]) => ({ unit, label: UNIT_LABELS[unit] ?? unit, amount: round2(amount) })),
    };
  }
}

interface Row {
  id: string;
  name: string;
  department: string;
  departmentLabel: string;
  active: boolean;
  washed: Totals;
  packed: Totals;
  rewashed: Totals;
  returned: number;
  delivered: { count: number; orders: Set<string>; value: number };
  onsite: { count: number; value: number };
  pickedUp: { orders: number; items: number };
  created: { orders: number; value: number };
}

salesRouter.post("/salesTeamActivity", withAuth, async (req: AuthedRequest, res) => {
  try {
    if (!canSeeTeam(req.auth?.role)) {
      throw new ApiError(403, "permission-denied", "Bu bo'lim faqat sotuv menejeri uchun");
    }
    const today = businessDateString(new Date());
    const from = req.body?.from ?? today;
    const to = req.body?.to ?? from;
    if (!isDateKey(from) || !isDateKey(to)) throw new ApiError(400, "invalid-argument", "Sana YYYY-MM-DD ko'rinishida bo'lishi kerak");
    if (from > to) throw new ApiError(400, "invalid-argument", "Boshlanish sanasi tugash sanasidan keyin bo'lishi mumkin emas");
    if (to > today) throw new ApiError(400, "invalid-argument", "Kelajakdagi kunni tanlab bo'lmaydi");
    const days = dateKeysBetween(from, to);
    if (days.length > SALES_MAX_DAYS) throw new ApiError(400, "invalid-argument", `Oraliq ${SALES_MAX_DAYS} kundan oshmasin`);

    const cacheKey = `${from}_${to}`;
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < hit.ttl) {
      res.json(hit.body);
      return;
    }

    const start = Timestamp.fromDate(businessDayRangeUtc(from)!.start);
    const end = Timestamp.fromDate(businessDayRangeUtc(to)!.end);

    const [eventSnaps, createdSnap, pickedUpSnap, directory, customSnap] = await Promise.all([
      Promise.all(days.map((d) => dailyActivityEvents(d).get())),
      db.collection("orders").where("createdAt", ">=", start).where("createdAt", "<", end).get(),
      db.collection("orders").where("pickedUpAt", ">=", start).where("pickedUpAt", "<", end).get(),
      loadEmployeeDirectory(),
      db.collection("customDepartments").get(),
    ]);
    const customLabels = new Map(customSnap.docs.map((d) => [d.id, (d.data().label as string | undefined) ?? d.id]));

    const rows = new Map<string, Row>();
    const ensure = (id: string): Row => {
      let row = rows.get(id);
      if (!row) {
        const info = directory.get(id);
        const department = info?.department ?? "";
        row = {
          id,
          name: info?.name ?? "Noma'lum xodim",
          department,
          departmentLabel: DEPARTMENT_LABELS[department] ?? customLabels.get(department) ?? department,
          active: (info?.status ?? "active") === "active",
          washed: new Totals(),
          packed: new Totals(),
          rewashed: new Totals(),
          returned: 0,
          delivered: { count: 0, orders: new Set(), value: 0 },
          onsite: { count: 0, value: 0 },
          pickedUp: { orders: 0, items: 0 },
          created: { orders: 0, value: 0 },
        };
        rows.set(id, row);
      }
      return row;
    };

    // Ishlab chiqarishdagi faol xodimlar ish bo'lmasa ham ro'yxatda turadi —
    // "bugun hali hech narsa qilmadi" ham kerakli ma'lumot.
    for (const [id, info] of directory) {
      if (info.status === "active" && (info.department === "worker" || info.department === "delivery")) ensure(id);
    }

    const events: Record<string, unknown>[] = [];
    let truncated = false;
    for (const snap of eventSnaps) {
      for (const doc of snap.docs) {
        const e = doc.data();
        const type = e.type as string;
        if (!STAGE_TYPES.has(type)) continue;
        const employeeId = (e.employeeId as string | undefined) ?? "";
        if (!employeeId) continue;
        const calcType = (e.calcType as string | null) ?? null;
        const unit = UNIT_BY_CALC_TYPE[calcType ?? "fixed"] ?? "dona";
        const unitAmount = unitAmountOf(calcType, e.qty as number | null);
        const price = (e.price as number | null) ?? 0;
        const row = ensure(employeeId);

        if (type === "washed") row.washed.add(unit, unitAmount);
        else if (type === "packed") row.packed.add(unit, unitAmount);
        else if (type === "rewashed") row.rewashed.add(unit, unitAmount);
        else if (type === "returned") row.returned += 1;
        else if (type === "delivered") {
          row.delivered.count += 1;
          row.delivered.orders.add((e.orderId as string) ?? doc.id);
          row.delivered.value += price;
        } else if (type === "onsite_done") {
          row.onsite.count += 1;
          row.onsite.value += price;
        }

        if (events.length >= MAX_EVENTS) {
          truncated = true;
          continue;
        }
        events.push({
          id: doc.id,
          type,
          at: toIso(e.at),
          employeeId,
          recordedBy: (e.recordedBy as string | null) ?? null,
          orderId: (e.orderId as string) ?? "",
          orderNumber: (e.orderNumber as number) ?? 0,
          customerName: (e.customerName as string) ?? "",
          serviceType: (e.serviceType as string) ?? "pickup",
          itemId: (e.itemId as string | null) ?? null,
          itemNumber: (e.itemNumber as number | null) ?? null,
          itemName: (e.itemName as string | null) ?? null,
          tariff: (e.tariff as string | null) ?? null,
          unit,
          unitLabel: UNIT_LABELS[unit] ?? unit,
          unitAmount: round2(unitAmount),
          price,
          note: (e.note as string | null) ?? null,
        });
      }
    }

    const orderRow = (doc: FirebaseFirestore.QueryDocumentSnapshot, at: unknown, by: string) => {
      const o = doc.data();
      return {
        orderId: doc.id,
        orderNumber: (o.orderNumber as number) ?? 0,
        customerName: (o.customerName as string) ?? "",
        serviceType: (o.serviceType as string) ?? "pickup",
        status: (o.status as string) ?? "new",
        itemCount: (o.itemCount as number | undefined) ?? 0,
        totalPrice: (o.totalPrice as number | undefined) ?? 0,
        at: toIso(at),
        employeeId: by,
      };
    };

    const created = createdSnap.docs
      .filter((d) => typeof d.data().createdBy === "string" && d.data().createdBy)
      .map((d) => orderRow(d, d.data().createdAt, d.data().createdBy as string));
    for (const o of created) {
      const row = ensure(o.employeeId);
      row.created.orders += 1;
      row.created.value += o.totalPrice;
    }

    const pickedUp = pickedUpSnap.docs
      .filter((d) => typeof d.data().pickedUpBy === "string" && d.data().pickedUpBy)
      .map((d) => orderRow(d, d.data().pickedUpAt, d.data().pickedUpBy as string));
    for (const o of pickedUp) {
      const row = ensure(o.employeeId);
      row.pickedUp.orders += 1;
      row.pickedUp.items += o.itemCount;
    }

    const newestFirst = (a: { at?: unknown }, b: { at?: unknown }) => String(b.at ?? "").localeCompare(String(a.at ?? ""));
    events.sort(newestFirst);
    created.sort(newestFirst);
    pickedUp.sort(newestFirst);

    const employees = [...rows.values()]
      .map((r) => ({
        id: r.id,
        name: r.name,
        department: r.department,
        departmentLabel: r.departmentLabel,
        active: r.active,
        washed: r.washed.toJSON(),
        packed: r.packed.toJSON(),
        rewashed: r.rewashed.toJSON(),
        returned: r.returned,
        delivered: { count: r.delivered.count, orders: r.delivered.orders.size, value: Math.round(r.delivered.value) },
        onsite: { count: r.onsite.count, value: Math.round(r.onsite.value) },
        pickedUp: r.pickedUp,
        created: { orders: r.created.orders, value: Math.round(r.created.value) },
      }))
      .sort((a, b) => {
        const da = DEPARTMENT_ORDER.indexOf(a.department);
        const dbi = DEPARTMENT_ORDER.indexOf(b.department);
        return (da < 0 ? 99 : da) - (dbi < 0 ? 99 : dbi) || a.name.localeCompare(b.name);
      });

    const body = { from, to, days: days.length, generatedAt: new Date().toISOString(), employees, events, created, pickedUp, truncated };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, { at: Date.now(), ttl: to >= today ? CACHE_TODAY_MS : CACHE_PAST_MS, body });
    res.json(body);
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Sotuv menejerining kunlik buyurtma rejasi (`settings/sales.dailyOrderLimit`)
 * — admin panel → Sozlamalar. Sotuv sayti qiymatni jonli o'qiydi, shuning
 * uchun o'zgarish hamma menejerda darhol ko'rinadi.
 */
salesRouter.post("/adminUpdateSalesSettings", withAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const dailyOrderLimit = validateDailyOrderLimit(req.body?.dailyOrderLimit);
    if (dailyOrderLimit === null) {
      throw new ApiError(400, "invalid-argument", `Kunlik reja 1 dan ${MAX_DAILY_ORDER_LIMIT} gacha butun son bo'lishi kerak`);
    }
    await db.collection("settings").doc("sales").set(
      { dailyOrderLimit, updatedBy: req.auth!.employeeId ?? req.auth!.uid, updatedAt: new Date() },
      { merge: true },
    );
    res.json({ ok: true, dailyOrderLimit });
  } catch (err) {
    sendError(res, err);
  }
});
