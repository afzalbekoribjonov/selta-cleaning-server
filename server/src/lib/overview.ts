import { db } from "./admin";
import { businessDateString } from "./businessTime";
import { cashPartOf } from "./dailyActivity";
import { UNIT_BY_CALC_TYPE, unitAmountOf } from "./orderSummary";
import {
  buildDayReport,
  dateKeysInRange,
  emptyUnits,
  loadRangeInputs,
  UNIT_KEYS,
  type DayReport,
  type DayReportInput,
  type RawEvent,
  type UnitKey,
  type Units,
} from "./telegram/dayReport";

/**
 * Admin panelining bosh sahifasi — "Umumiy ko'rinish" (/adminOverview).
 *
 * Istalgan kun, oy yoki oraliq uchun biznes egasiga kerakli hamma raqam
 * BITTA javobda: buyurtmalar oqimi (olindi → olib kelindi → yetkazildi),
 * sexga kelgan hajm toifalar (gilam / parda / boshqa) bo'yicha, tushum,
 * oldindan to'lovlar, chiqimlar (kim qilgani bilan), sof qoldiq,
 * dastavchiklar qo'lidagi pul, dispetcherlar va ishchilar ish ko'rsatkichi
 * va kunma-kun grafik.
 *
 * Hisob qoidalari Telegram hisoboti bilan AYNAN bir xil — ikkalasi ham bir
 * xil xom ma'lumotdan (lib/telegram/dayReport.ts: loadRangeInputs) va bir
 * xil yig'uvchidan (buildDayReport) foydalanadi. Bu fayl faqat admin
 * ekraniga kerakli qo'shimchalarni (ro'yxatlar, toifalar, grafik) quradi.
 * `buildOverview` toza funksiya — Firestore'siz sinovdan o'tadi.
 */

export const OVERVIEW_CATEGORIES = ["gilam", "parda", "boshqa"] as const;
const CATEGORY_LABELS: Record<string, string> = { gilam: "Gilam", parda: "Parda", boshqa: "Boshqa mahsulotlar" };

const round2 = (n: number) => Math.round(n * 100) / 100;

function unitOf(calcType: string | null): UnitKey {
  const unit = UNIT_BY_CALC_TYPE[calcType ?? "fixed"] ?? "dona";
  return (UNIT_KEYS as readonly string[]).includes(unit) ? (unit as UnitKey) : "dona";
}

function addUnits(units: Units, calcType: string | null, qty: number | null): void {
  const unit = unitOf(calcType);
  units[unit] = round2(units[unit] + unitAmountOf(calcType, qty));
}

function roundUnits(units: Units): Units {
  const out = emptyUnits();
  for (const k of UNIT_KEYS) out[k] = round2(units[k]);
  return out;
}

function normalizeCategory(raw: unknown): string {
  return raw === "gilam" || raw === "parda" ? raw : "boshqa";
}

/** Mijozdan shu hodisada olingan pul (buildDayReport bilan bir xil qoida). */
function moneyOf(e: RawEvent): number {
  if (e.type === "delivered" || e.type === "onsite_done") return e.collectedAmount ?? e.price ?? 0;
  if (e.type === "settled" || e.type === "prepaid") return e.collectedAmount ?? 0;
  return 0;
}

export interface WorkLineOut {
  name: string;
  unit: UnitKey;
  amount: number;
  items: number;
}

export interface IntakeOrderOut {
  id: string;
  orderNumber: number;
  customerName: string;
  items: number;
  units: Units;
  price: number;
  at: string | null;
  broughtBy: string;
  walkIn: boolean;
}

/** Ro'yxatlar javobni og'irlashtirmasin (oy davomida yuzlab buyurtma bo'ladi). */
const MAX_LIST_ROWS = 500;

export interface Overview {
  from: string;
  to: string;
  days: number;
  today: string;
  /** Oraliq bugungi kunni o'z ichiga oladi (raqamlar hali o'zgaradi). */
  live: boolean;
  generatedAt: string;
  orders: {
    created: { count: number; total: number };
    broughtIn: { count: number; items: number; walkIn: number };
    delivered: { count: number; items: number; onsite: number; amount: number };
  };
  intake: {
    items: number;
    price: number;
    units: Units;
    /** Narxi hali qo'yilmagan (o'lchanmagan) mahsulotlar. */
    unmeasured: number;
    categories: { key: string; label: string; items: number; units: Units; price: number }[];
    products: { name: string; category: string; items: number; units: Units; price: number }[];
    /** Sexga kelgan buyurtmalar (eng yangisi birinchi, ko'pi bilan 500 ta). */
    orders: IntakeOrderOut[];
  };
  money: {
    /** Mijozlardan olingan jami pul. */
    collected: number;
    cash: number;
    card: number;
    fromDelivery: number;
    prepaid: number;
    settled: number;
    discount: number;
    debt: number;
    expenses: number;
    /** Tushum − chiqimlar. */
    net: number;
  };
  expenses: {
    total: number;
    count: number;
    items: { name: string; who: string | null; employeeId: string | null; amount: number; fromCash: boolean; dateKey: string | null }[];
    byPerson: { name: string; employeeId: string | null; amount: number; count: number }[];
  };
  prepayments: {
    total: number;
    count: number;
    rows: { orderId: string; orderNumber: number; customerName: string; amount: number; employeeName: string; dateKey: string | null }[];
  };
  drivers: {
    id: string;
    name: string;
    department: string;
    deliveredOrders: number;
    deliveredItems: number;
    pickedUpOrders: number;
    collected: number;
    cash: number;
    card: number;
    prepaid: number;
    settled: number;
    cashExpenses: number;
    /** Kassaga topshiriladigan naqd; manfiy — kompaniya xodimga qarzdor. */
    cashInHand: number;
    /** Faqat bitta kun tanlanganda: topshirildimi (aks holda null). */
    handedOver: boolean | null;
    handedOverAmount: number | null;
  }[];
  dispatchers: {
    id: string;
    name: string;
    isDispatcher: boolean;
    count: number;
    total: number;
    orders: { id: string; orderNumber: number; customerName: string; phone: string; total: number; at: string | null; status: string }[];
  }[];
  workers: {
    id: string;
    name: string;
    department: string;
    washed: { items: number; orders: number; units: Units };
    packed: { items: number; orders: number; units: Units };
    rewashed: number;
    onsite: { orders: number; price: number };
    products: { washed: WorkLineOut[]; packed: WorkLineOut[] };
  }[];
  series: { date: string; created: number; createdTotal: number; broughtIn: number; delivered: number; collected: number; expenses: number; net: number }[];
}

export type HandoverMap = Record<string, { amount?: number | null } | undefined>;

export function buildOverview(input: DayReportInput, report: DayReport, handovers: HandoverMap | null): Overview {
  const from = report.fromKey;
  const to = report.toKey;
  const today = businessDateString(input.now);
  const inRange = (key: string | null | undefined) => !!key && key >= from && key <= to;
  const nameOf = (id: string) => input.employees.get(id)?.name ?? (id ? "Admin" : "Noma'lum");
  const dayKeys = dateKeysInRange(from, to);

  // --- Kunma-kun qatorlar ---
  const series = new Map(
    dayKeys.map((d) => [d, { date: d, created: 0, createdTotal: 0, broughtIn: 0, delivered: 0, collected: 0, expenses: 0, net: 0 }]),
  );
  const deliveredOrdersByDay = new Map<string, Set<string>>();

  // --- Pul turlari va ishchilarning mahsulot qatorlari ---
  let fromDelivery = 0;
  let prepaid = 0;
  let settled = 0;
  const deliveredOrderIds = new Set<string>();
  let onsiteOrders = 0;
  const prepayRows: Overview["prepayments"]["rows"] = [];
  const workerLines = new Map<string, { washed: Map<string, WorkLineOut>; packed: Map<string, WorkLineOut> }>();
  const rewashed = new Map<string, number>();

  const addLine = (map: Map<string, WorkLineOut>, e: RawEvent) => {
    const name = (e.itemName ?? "").trim().replace(/\s+/g, " ") || "Mahsulot";
    const unit = unitOf(e.calcType);
    const key = `${name.toLowerCase()}|${unit}`;
    const line = map.get(key) ?? { name, unit, amount: 0, items: 0 };
    line.amount = round2(line.amount + unitAmountOf(e.calcType, e.qty));
    line.items += 1;
    map.set(key, line);
  };

  for (const e of input.events) {
    const money = moneyOf(e);
    const day = e.dateKey ? series.get(e.dateKey) : undefined;
    if (day) day.collected += money;

    switch (e.type) {
      case "delivered":
      case "onsite_done":
        fromDelivery += money;
        if (e.type === "onsite_done") onsiteOrders += 1;
        else deliveredOrderIds.add(e.orderId);
        if (e.dateKey) {
          const set = deliveredOrdersByDay.get(e.dateKey) ?? new Set<string>();
          set.add(e.orderId);
          deliveredOrdersByDay.set(e.dateKey, set);
        }
        break;
      case "prepaid":
        prepaid += money;
        if (money > 0) {
          prepayRows.push({
            orderId: e.orderId,
            orderNumber: e.orderNumber,
            customerName: e.customerName ?? "",
            amount: Math.round(money),
            employeeName: nameOf(e.employeeId),
            dateKey: e.dateKey ?? null,
          });
        }
        break;
      case "settled":
        settled += money;
        break;
      case "washed":
      case "packed": {
        if (!e.employeeId) break;
        let lines = workerLines.get(e.employeeId);
        if (!lines) {
          lines = { washed: new Map(), packed: new Map() };
          workerLines.set(e.employeeId, lines);
        }
        addLine(e.type === "washed" ? lines.washed : lines.packed, e);
        break;
      }
      case "rewashed":
        if (e.employeeId) rewashed.set(e.employeeId, (rewashed.get(e.employeeId) ?? 0) + 1);
        break;
      default:
        break;
    }
  }
  for (const [d, set] of deliveredOrdersByDay) {
    const day = series.get(d);
    if (day) day.delivered += set.size;
  }

  // --- Buyurtmalar: ochilgan, olib kelingan; sexga kelgan hajm toifalar bo'yicha ---
  const categories = new Map<string, { key: string; label: string; items: number; units: Units; price: number }>();
  for (const key of OVERVIEW_CATEGORIES) categories.set(key, { key, label: CATEGORY_LABELS[key], items: 0, units: emptyUnits(), price: 0 });
  const products = new Map<string, { name: string; category: string; items: number; units: Units; price: number }>();
  const intakeUnits = emptyUnits();
  let intakeItems = 0;
  let intakePrice = 0;
  let unmeasured = 0;
  let broughtIn = 0;
  let walkIn = 0;
  const dispatcherOrders = new Map<string, Overview["dispatchers"][number]["orders"]>();
  const intakeOrders: IntakeOrderOut[] = [];

  for (const o of input.orders.values()) {
    if (inRange(o.createdAtKey)) {
      const day = series.get(o.createdAtKey!);
      if (day) {
        day.created += 1;
        day.createdTotal += o.totalPrice;
      }
      const list = dispatcherOrders.get(o.createdBy) ?? [];
      list.push({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customerName ?? "",
        phone: o.phone ?? "",
        total: Math.round(o.totalPrice),
        at: o.createdAtIso ?? null,
        status: o.status ?? "",
      });
      dispatcherOrders.set(o.createdBy, list);
    }
    if (inRange(o.pickedUpAtKey)) {
      broughtIn += 1;
      if (o.intakeMethod === "walk_in") walkIn += 1;
      const orderUnits = emptyUnits();
      for (const item of o.items) addUnits(orderUnits, item.calcType, item.qty);
      intakeOrders.push({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customerName ?? "",
        items: o.itemCount,
        units: roundUnits(orderUnits),
        price: Math.round(o.items.reduce((sum, it) => sum + it.price, 0)),
        at: o.pickedUpAtIso ?? null,
        broughtBy: o.intakeMethod === "walk_in" ? "" : o.pickedUpByName || (o.pickedUpBy ? nameOf(o.pickedUpBy) : ""),
        walkIn: o.intakeMethod === "walk_in",
      });
      const day = series.get(o.pickedUpAtKey!);
      if (day) day.broughtIn += 1;
      intakeItems += o.itemCount;
      for (const item of o.items) {
        const cat = categories.get(normalizeCategory(item.category))!;
        cat.items += 1;
        cat.price += item.price;
        addUnits(cat.units, item.calcType, item.qty);
        addUnits(intakeUnits, item.calcType, item.qty);
        intakePrice += item.price;
        if (!(item.price > 0)) unmeasured += 1;

        const name = (item.name ?? "").trim().replace(/\s+/g, " ") || "Nomsiz mahsulot";
        const key = name.toLowerCase();
        const p = products.get(key) ?? { name, category: normalizeCategory(item.category), items: 0, units: emptyUnits(), price: 0 };
        p.items += 1;
        p.price += item.price;
        addUnits(p.units, item.calcType, item.qty);
        products.set(key, p);
      }
    }
  }

  // --- Chiqimlar: kim qilgani bilan ---
  const expenseItems: Overview["expenses"]["items"] = [];
  const byPerson = new Map<string, { name: string; employeeId: string | null; amount: number; count: number }>();
  for (const x of input.expenses) {
    if (!(x.amount > 0)) continue;
    const who = x.employeeId ? nameOf(x.employeeId) : null;
    expenseItems.push({
      name: x.name || "Chiqim",
      who,
      employeeId: x.employeeId || null,
      amount: Math.round(x.amount),
      fromCash: x.fromCash,
      dateKey: x.dateKey ?? null,
    });
    const personKey = x.employeeId || "__admin";
    const person = byPerson.get(personKey) ?? { name: who ?? "Admin", employeeId: x.employeeId || null, amount: 0, count: 0 };
    person.amount += x.amount;
    person.count += 1;
    byPerson.set(personKey, person);
    const day = x.dateKey ? series.get(x.dateKey) : undefined;
    if (day) day.expenses += x.amount;
  }
  expenseItems.sort((a, b) => (b.dateKey ?? "").localeCompare(a.dateKey ?? "") || b.amount - a.amount);

  for (const day of series.values()) {
    day.collected = Math.round(day.collected);
    day.createdTotal = Math.round(day.createdTotal);
    day.expenses = Math.round(day.expenses);
    day.net = day.collected - day.expenses;
  }

  const single = from === to;
  const cat = (key: string) => {
    const c = categories.get(key)!;
    return { ...c, units: roundUnits(c.units), price: Math.round(c.price) };
  };

  return {
    from,
    to,
    days: dayKeys.length,
    today,
    live: to >= today,
    generatedAt: input.now.toISOString(),
    orders: {
      created: { count: report.created.orders, total: report.created.total },
      broughtIn: { count: broughtIn, items: intakeItems, walkIn },
      delivered: {
        count: deliveredOrderIds.size + onsiteOrders,
        items: report.delivered.items,
        onsite: onsiteOrders,
        amount: Math.round(fromDelivery),
      },
    },
    intake: {
      items: intakeItems,
      price: Math.round(intakePrice),
      units: roundUnits(intakeUnits),
      unmeasured,
      categories: OVERVIEW_CATEGORIES.map(cat).filter((c) => c.items > 0 || c.key !== "boshqa"),
      products: [...products.values()]
        .map((p) => ({ ...p, units: roundUnits(p.units), price: Math.round(p.price) }))
        .sort((a, b) => b.price - a.price || b.items - a.items || a.name.localeCompare(b.name)),
      orders: intakeOrders.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "") || b.orderNumber - a.orderNumber).slice(0, MAX_LIST_ROWS),
    },
    money: {
      collected: report.money.collected,
      cash: report.money.cash,
      card: report.money.card,
      fromDelivery: Math.round(fromDelivery),
      prepaid: Math.round(prepaid),
      settled: Math.round(settled),
      discount: report.money.discount,
      debt: report.money.debt,
      expenses: report.money.expenses.total,
      net: report.money.net,
    },
    expenses: {
      total: report.money.expenses.total,
      count: expenseItems.length,
      items: expenseItems,
      byPerson: [...byPerson.values()].map((p) => ({ ...p, amount: Math.round(p.amount) })).sort((a, b) => b.amount - a.amount),
    },
    prepayments: {
      total: Math.round(prepaid),
      count: prepayRows.length,
      rows: prepayRows.sort((a, b) => (b.dateKey ?? "").localeCompare(a.dateKey ?? "") || b.orderNumber - a.orderNumber),
    },
    drivers: report.drivers.map((d) => {
      const handed = single && handovers ? handovers[d.id] : undefined;
      return {
        id: d.id,
        name: d.name,
        department: d.department,
        deliveredOrders: d.delivered.orderIds.size + d.onsite.orders,
        deliveredItems: d.delivered.items,
        pickedUpOrders: d.pickedUpOrderNumbers.length,
        collected: d.collected,
        cash: d.cash,
        card: d.card,
        prepaid: Math.round(d.prepaid),
        settled: Math.round(d.settled),
        cashExpenses: Math.round(d.cashExpenses),
        cashInHand: d.cashInHand,
        handedOver: single && handovers ? handed !== undefined : null,
        handedOverAmount: handed?.amount ?? null,
      };
    }),
    dispatchers: report.dispatchers
      .map((d) => ({
        id: d.id,
        name: d.name,
        isDispatcher: d.isDispatcher,
        count: d.orderNumbers.length,
        total: Math.round(d.total),
        orders: (dispatcherOrders.get(d.id) ?? []).sort((a, b) => b.orderNumber - a.orderNumber).slice(0, MAX_LIST_ROWS),
      }))
      .sort((a, b) => b.count - a.count || b.total - a.total || a.name.localeCompare(b.name)),
    workers: report.workers.map((w) => {
      const lines = workerLines.get(w.id);
      const sortLines = (m: Map<string, WorkLineOut> | undefined) => [...(m?.values() ?? [])].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
      return {
        id: w.id,
        name: w.name,
        department: w.department,
        washed: { items: w.washed.items, orders: w.washed.orderIds.size, units: roundUnits(w.washed.units) },
        packed: { items: w.packed.items, orders: w.packed.orderIds.size, units: roundUnits(w.packed.units) },
        rewashed: rewashed.get(w.id) ?? 0,
        onsite: { orders: w.onsite.orders, price: Math.round(w.onsite.price) },
        products: { washed: sortLines(lines?.washed), packed: sortLines(lines?.packed) },
      };
    }),
    series: [...series.values()],
  };
}

// --------------------------------------------------------------- O'QISH

/** Hisoblaydi (keshsiz). */
export async function computeOverview(fromKey: string, toKey: string, now = new Date()): Promise<Overview> {
  const single = fromKey === toKey;
  const [input, handoverSnap] = await Promise.all([
    loadRangeInputs(fromKey, toKey, now),
    single ? db.collection("cashHandovers").doc(toKey).get() : Promise.resolve(null),
  ]);
  const report = buildDayReport(input);
  const handovers = handoverSnap ? ((handoverSnap.data()?.handedOver as HandoverMap | undefined) ?? {}) : null;
  return buildOverview(input, report, handovers);
}

// Bugunni o'z ichiga olgan davr 45 soniya, o'tgani 10 daqiqa keshlanadi;
// bir vaqtdagi so'rovlar bitta o'qishni kutadi. Kassani "topshirildi" deb
// belgilash keshni tozalaydi (`invalidateOverview`).
const LIVE_TTL_MS = 45_000;
const PAST_TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; overview: Overview }>();
const inFlight = new Map<string, Promise<Overview>>();

export function invalidateOverview(dateKey?: string): void {
  if (!dateKey) {
    cache.clear();
    return;
  }
  for (const key of [...cache.keys()]) {
    const [from, to] = key.split("_");
    if (dateKey >= from && dateKey <= to) cache.delete(key);
  }
}

export async function loadOverview(fromKey: string, toKey: string, opts: { force?: boolean } = {}): Promise<Overview> {
  const key = `${fromKey}_${toKey}`;
  const now = Date.now();
  const ttl = toKey >= businessDateString(new Date(now)) ? LIVE_TTL_MS : PAST_TTL_MS;
  const hit = cache.get(key);
  if (!opts.force && hit && now - hit.at < ttl) return hit.overview;

  const pending = inFlight.get(key);
  if (pending) return pending;

  const promise = computeOverview(fromKey, toKey)
    .then((overview) => {
      cache.set(key, { at: Date.now(), overview });
      if (cache.size > 24) cache.delete(cache.keys().next().value as string);
      return overview;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}
