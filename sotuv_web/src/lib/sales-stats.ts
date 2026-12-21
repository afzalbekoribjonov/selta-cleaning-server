import type { Order } from './orders'
import { serviceKind, orderAmount, type ServiceKind } from './order-view'
import { UNIT_ORDER, unitAmountOf, unitOfCalcType } from './format'
import { addDays, dateKey, daysInRange, diffDays, lastDayOfMonth, shiftMonth, todayKey, type DateRange } from './uz-dates'

/**
 * Sotuv menejeri statistikasi — "o'zi qabul qilgan" = buyurtmani yaratgan
 * xodim (`order.createdBy`). Hammasi buyurtma hujjatidan (mahsulotlar
 * nusxasi `itemsMirror` bilan) hisoblanadi — qo'shimcha o'qish yo'q.
 *
 * Hajm mahsulotning HOZIRGI o'lchovi: olib kelinadigan gilam sexda
 * o'lchanadi, shuning uchun hali o'lchanmaganlari alohida sanaladi
 * ("o'lchanmagan") — hajmga 0 bo'lib qo'shilib ketmaydi.
 */

export type UnitTotals = Record<string, number>

export interface ManagerStats {
  id: string
  orders: number
  value: number
  items: number
  unmeasured: number
  units: UnitTotals
  byKind: Record<ServiceKind, number>
  /** Kun -> shu kuni qabul qilgan buyurtmalari. */
  perDay: Record<string, number>
  /** Kamida bitta buyurtma olingan kunlar. */
  activeDays: number
  /** Reja (kunlik limit) bajarilgan kunlar. */
  daysMet: number
}

export interface SalesSummary {
  managers: ManagerStats[]
  /** Sotuv menejeri bo'lmagan xodimlar (admin, nazoratchi) ochgan buyurtmalar. */
  otherOrders: number
  totalOrders: number
}

const emptyKinds = (): Record<ServiceKind, number> => ({ pickup: 0, onsite: 0, walkin: 0 })

function emptyStats(id: string): ManagerStats {
  return { id, orders: 0, value: 0, items: 0, unmeasured: 0, units: {}, byKind: emptyKinds(), perDay: {}, activeDays: 0, daysMet: 0 }
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Mahsulot "o'lchangan"mi: o'lchovli turda hajm > 0; donalik turlar doim o'lchangan. */
function measuredAmount(calcType: string | null, qty: number | null): { unit: string; amount: number; measured: boolean } {
  const unit = unitOfCalcType(calcType)
  const amount = unitAmountOf(calcType, qty)
  return { unit, amount, measured: unit === 'dona' || amount > 0 }
}

/**
 * Har bir sotuv menejeri bo'yicha. `managerIds` — sotuv menejerlari
 * (bugun buyurtma olmaganlari ham 0 bilan ro'yxatda turadi).
 */
export function summarizeSales(orders: Order[], range: DateRange, limit: number, managerIds: Iterable<string>): SalesSummary {
  const byId = new Map<string, ManagerStats>()
  for (const id of managerIds) byId.set(id, emptyStats(id))
  let otherOrders = 0
  let totalOrders = 0

  for (const o of orders) {
    const day = dateKey(o.createdAt)
    if (day < range.from || day > range.to) continue
    totalOrders++
    const s = byId.get(o.createdBy)
    if (!s) {
      otherOrders++
      continue
    }
    s.orders++
    s.value += orderAmount(o)
    s.byKind[serviceKind(o)]++
    s.perDay[day] = (s.perDay[day] ?? 0) + 1
    for (const item of o.items) {
      const m = measuredAmount(item.calcType, item.qty)
      s.items++
      if (!m.measured) s.unmeasured++
      else s.units[m.unit] = round2((s.units[m.unit] ?? 0) + m.amount)
    }
  }

  for (const s of byId.values()) {
    const counts = Object.values(s.perDay)
    s.activeDays = counts.filter((n) => n > 0).length
    s.daysMet = counts.filter((n) => n >= limit).length
  }

  return { managers: [...byId.values()], otherOrders, totalOrders }
}

/** Reyting: buyurtmalar soni, teng bo'lsa — qiymati. */
export function rankManagers(list: ManagerStats[], nameOf: (id: string) => string): ManagerStats[] {
  return [...list].sort((a, b) => b.orders - a.orders || b.value - a.value || nameOf(a.id).localeCompare(nameOf(b.id)))
}

/** 1 dan boshlab; teng natijalar bir xil o'rinda ("1, 2, 2, 4"). */
export function placeOf(ranked: ManagerStats[], id: string): number {
  const me = ranked.find((s) => s.id === id)
  if (!me) return 0
  return ranked.filter((s) => s.orders > me.orders || (s.orders === me.orders && s.value > me.value)).length + 1
}

// --- Mahsulotlar bo'yicha -------------------------------------------------

export interface ProductRow {
  key: string
  name: string
  tariff: string | null
  items: number
  unit: string
  /** O'lchangan mahsulotlar hajmi (shu birlikda). */
  amount: number
  unmeasured: number
  value: number
}

/**
 * Menejer qabul qilgan buyurtmalardagi mahsulotlar — nomi va tarifi
 * bo'yicha ("Gilam · Premium — 456 m²"). Katalog mahsuloti `productId`
 * bo'yicha birlashadi (nomi qo'lda o'zgartirilgan bo'lsa ham), katalogdan
 * tashqaridagilar — nomi bo'yicha.
 */
export function productBreakdown(
  orders: Order[],
  range: DateRange,
  employeeId: string,
  catalogName: (productId: string) => string | undefined,
): ProductRow[] {
  const rows = new Map<string, ProductRow>()
  for (const o of orders) {
    if (o.createdBy !== employeeId) continue
    const day = dateKey(o.createdAt)
    if (day < range.from || day > range.to) continue
    for (const item of o.items) {
      const tariff = item.tariff ?? o.tariff ?? null
      const name = (item.productId && catalogName(item.productId)) || item.name.trim() || 'Mahsulot'
      const id = item.productId ?? `name:${name.toLowerCase()}`
      const m = measuredAmount(item.calcType, item.qty)
      const key = `${id}|${tariff ?? ''}|${m.unit}`
      let row = rows.get(key)
      if (!row) {
        row = { key, name, tariff, items: 0, unit: m.unit, amount: 0, unmeasured: 0, value: 0 }
        rows.set(key, row)
      }
      row.items++
      row.value += item.price || 0
      if (m.measured) row.amount = round2(row.amount + m.amount)
      else row.unmeasured++
    }
  }
  return [...rows.values()].sort((a, b) => b.items - a.items || b.amount - a.amount || a.name.localeCompare(b.name))
}

export function sortedUnits(units: UnitTotals): { unit: string; amount: number }[] {
  return UNIT_ORDER.filter((u) => (units[u] ?? 0) > 0).map((u) => ({ unit: u, amount: units[u] }))
}

// --- Davrlar ------------------------------------------------------------------

/** Davr kunlari — bugundan keyingilari kirmaydi. */
export function elapsedDays(range: DateRange, today = todayKey()): string[] {
  const end = range.to < today ? range.to : today
  if (end < range.from) return []
  const n = diffDays(range.from, end) + 1
  return Array.from({ length: n }, (_, i) => addDays(range.from, i))
}

/**
 * Taqqoslash uchun oldingi davr: kun → oldingi kun, oy boshidan → o'tgan
 * oyning xuddi shu kunlari, butun oy → o'tgan oy, boshqasi → shuncha kun oldin.
 */
export function previousRange(range: DateRange): DateRange {
  const ym = range.from.slice(0, 7)
  if (range.from === `${ym}-01` && range.to.slice(0, 7) === ym) {
    const prev = shiftMonth(ym, -1)
    if (range.to === lastDayOfMonth(ym)) return { from: `${prev}-01`, to: lastDayOfMonth(prev) }
    const day = range.to.slice(8)
    const last = lastDayOfMonth(prev)
    const to = `${prev}-${day}` > last ? last : `${prev}-${day}`
    return { from: `${prev}-01`, to }
  }
  const n = daysInRange(range)
  return { from: addDays(range.from, -n), to: addDays(range.from, -1) }
}
