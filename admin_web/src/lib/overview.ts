import { useQuery } from '@tanstack/react-query'
import { apiPost } from './api'
import { todayKey, type DateRange } from './uz-dates'

/**
 * Bosh sahifa ("Umumiy ko'rinish") — server/src/lib/overview.ts javobining
 * aynan shakli. Server hamma narsani tayyor holda beradi: bu yerda faqat
 * turlar va so'rov.
 */

export type UnitKey = 'sqm' | 'meter' | 'kg' | 'dona'
export type Units = Record<UnitKey, number>

export interface WorkLine {
  name: string
  unit: UnitKey
  amount: number
  items: number
}

export interface IntakeGroup {
  key: string
  label: string
  items: number
  units: Units
  price: number
}

export interface IntakeOrder {
  id: string
  orderNumber: number
  customerName: string
  items: number
  units: Units
  price: number
  at: string | null
  broughtBy: string
  walkIn: boolean
}

export interface OverviewDriver {
  id: string
  name: string
  department: string
  deliveredOrders: number
  deliveredItems: number
  pickedUpOrders: number
  collected: number
  cash: number
  card: number
  prepaid: number
  settled: number
  cashExpenses: number
  cashInHand: number
  handedOver: boolean | null
  handedOverAmount: number | null
}

export interface OverviewOrderRow {
  id: string
  orderNumber: number
  customerName: string
  phone: string
  total: number
  at: string | null
  status: string
}

export interface OverviewDispatcher {
  id: string
  name: string
  isDispatcher: boolean
  count: number
  total: number
  orders: OverviewOrderRow[]
}

export interface OverviewWorker {
  id: string
  name: string
  department: string
  washed: { items: number; orders: number; units: Units }
  packed: { items: number; orders: number; units: Units }
  rewashed: number
  onsite: { orders: number; price: number }
  products: { washed: WorkLine[]; packed: WorkLine[] }
}

export interface OverviewExpense {
  name: string
  who: string | null
  employeeId: string | null
  amount: number
  fromCash: boolean
  dateKey: string | null
}

export interface OverviewDay {
  date: string
  created: number
  createdTotal: number
  broughtIn: number
  delivered: number
  collected: number
  expenses: number
  net: number
}

export interface Overview {
  from: string
  to: string
  days: number
  today: string
  live: boolean
  generatedAt: string
  orders: {
    created: { count: number; total: number }
    broughtIn: { count: number; items: number; walkIn: number }
    delivered: { count: number; items: number; onsite: number; amount: number }
  }
  intake: {
    items: number
    price: number
    units: Units
    unmeasured: number
    categories: IntakeGroup[]
    products: (IntakeGroup & { name: string; category: string })[]
    orders: IntakeOrder[]
  }
  money: {
    collected: number
    cash: number
    card: number
    fromDelivery: number
    prepaid: number
    settled: number
    discount: number
    debt: number
    expenses: number
    net: number
  }
  expenses: {
    total: number
    count: number
    items: OverviewExpense[]
    byPerson: { name: string; employeeId: string | null; amount: number; count: number }[]
  }
  prepayments: {
    total: number
    count: number
    rows: { orderId: string; orderNumber: number; customerName: string; amount: number; employeeName: string; dateKey: string | null }[]
  }
  drivers: OverviewDriver[]
  dispatchers: OverviewDispatcher[]
  workers: OverviewWorker[]
  series: OverviewDay[]
}

export function fetchOverview(range: DateRange, force = false): Promise<Overview> {
  return apiPost<Overview>('/adminOverview', { from: range.from, to: range.to, ...(force ? { force: true } : {}) })
}

/** Bugunni o'z ichiga olgan davr har daqiqada yangilanadi; o'tgan davr o'zgarmaydi. */
export function useOverview(range: DateRange) {
  const live = range.to >= todayKey()
  return useQuery({
    queryKey: ['overview', range.from, range.to],
    queryFn: () => fetchOverview(range),
    staleTime: live ? 45_000 : 10 * 60_000,
    refetchInterval: live ? 60_000 : false,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
  })
}

export const UNIT_LABEL: Record<UnitKey, string> = { sqm: 'm²', meter: 'metr', kg: 'kg', dona: 'dona' }
export const UNIT_KEYS: UnitKey[] = ['sqm', 'meter', 'kg', 'dona']

/** Bo'sh bo'lmagan birliklar tartib bilan. */
export function unitEntries(units: Units | null | undefined): { unit: UnitKey; label: string; amount: number }[] {
  if (!units) return []
  return UNIT_KEYS.filter((u) => (units[u] ?? 0) > 0).map((u) => ({ unit: u, label: UNIT_LABEL[u], amount: units[u] }))
}
