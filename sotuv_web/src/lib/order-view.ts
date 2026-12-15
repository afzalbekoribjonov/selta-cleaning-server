import type { Order } from './orders'
import { dateKey, daysUntilDate } from './uz-dates'

/**
 * Buyurtmadan hosil qilinadigan ko'rinish ma'lumotlari — ro'yxat, filtr,
 * kalendar va bosh sahifa bir xil qoidalardan foydalanadi. Hammasi buyurtma
 * hujjatidagi hosila maydonlardan (server: lib/orderSummary.ts) — mahsulotlar
 * alohida o'qilmaydi.
 */

export type ServiceKind = 'onsite' | 'pickup' | 'walkin'

export const SERVICE_LABEL: Record<ServiceKind, string> = {
  onsite: 'Joyida yuvish',
  pickup: 'Olib kelish',
  walkin: "O'zi keldi",
}

export function serviceKind(o: Pick<Order, 'serviceType' | 'intakeMethod'>): ServiceKind {
  if (o.serviceType === 'onsite') return 'onsite'
  return o.intakeMethod === 'walk_in' ? 'walkin' : 'pickup'
}

/** Ro'yxat va filtrdagi asosiy bosqich. */
export type Phase = 'needs_team' | 'onsite_planned' | 'onsite_working' | 'awaiting_pickup' | 'workshop' | 'ready' | 'done'

export const PHASES: { key: Phase; label: string; short: string; color: string; bg: string }[] = [
  { key: 'awaiting_pickup', label: 'Olib kelinishi kerak', short: 'Olib kelish', color: '#2F80D6', bg: '#E8F1FC' },
  { key: 'workshop', label: 'Sexda ishlanmoqda', short: 'Sexda', color: '#8A5A00', bg: '#FBF0DC' },
  { key: 'ready', label: 'Yetkazishga tayyor', short: 'Tayyor', color: '#1E9E5A', bg: '#E5F7EC' },
  { key: 'needs_team', label: 'Jamoa biriktirilmagan', short: 'Jamoa yo\'q', color: '#DC2626', bg: '#FDECEC' },
  { key: 'onsite_planned', label: 'Joyida: jamoa biriktirilgan', short: 'Rejada', color: '#8C5AC3', bg: '#F1E9F8' },
  { key: 'onsite_working', label: 'Joyida: jarayonda', short: 'Jarayonda', color: '#0E9488', bg: '#E3F8F6' },
  { key: 'done', label: 'Yakunlangan', short: 'Yakunlangan', color: '#7A7482', bg: '#F1EFF3' },
]

export const PHASE_BY_KEY = Object.fromEntries(PHASES.map((p) => [p.key, p])) as Record<Phase, (typeof PHASES)[number]>

const LEGACY_WORKSHOP = new Set(['washing', 'packing', 'qc_review'])

export function phaseOf(o: Order): Phase {
  if (o.status === 'done') return 'done'
  if (o.serviceType === 'onsite') {
    if (o.status === 'in_progress') return 'onsite_working'
    if (o.status === 'team_assigned' || o.assignedTeam.length > 0) return 'onsite_planned'
    return 'needs_team'
  }
  if (o.status === 'new' || o.status === 'picked_up') return 'awaiting_pickup'
  if (o.status === 'ready') return 'ready'
  if (LEGACY_WORKSHOP.has(o.status)) return 'workshop'
  // Sexdagi buyurtma: hamma qolgan mahsulot tayyor bo'lsa — yetkazishga tayyor.
  const c = o.itemStatusCounts
  const open = (c.pending ?? 0) + (c.washing ?? 0) + (c.packing ?? 0) + (c.returned ?? 0) + (c.brought_in ?? 0)
  if (open === 0 && (c.ready ?? 0) > 0) return 'ready'
  return 'workshop'
}

/** Mahsulot bosqichlari — ishlab chiqarish chizig'i (rang va nom bilan). */
export const ITEM_STAGES: { key: string; label: string; color: string }[] = [
  { key: 'pending', label: 'Navbatda', color: '#AAA5AF' },
  { key: 'washing', label: 'Yuvilmoqda', color: '#2F80D6' },
  { key: 'returned', label: 'Qayta yuvishda', color: '#DC2626' },
  { key: 'packing', label: 'Qadoqlanmoqda', color: '#D08A00' },
  { key: 'ready', label: 'Tayyor', color: '#1E9E5A' },
  { key: 'done', label: 'Topshirildi', color: '#5A148C' },
]

export function itemStageCounts(o: Order): { key: string; label: string; color: string; count: number }[] {
  return ITEM_STAGES.map((s) => ({ ...s, count: o.itemStatusCounts[s.key] ?? 0 })).filter((s) => s.count > 0)
}

export function itemTotal(o: Order): number {
  if (o.itemCount != null) return o.itemCount
  return Object.values(o.itemStatusCounts).reduce((a, b) => a + b, 0)
}

/** Takrorlanmagan tariflar (joyida yuvishda — buyurtmaning o'zi). */
export function distinctTariffs(o: Order): string[] {
  if (o.serviceType === 'onsite') return o.tariff ? [o.tariff] : []
  return o.itemTariffs
}

/** Eng yaqin muddat (pickup — yakunlanmagan mahsulotlar orasida). */
export function effectiveDueDate(o: Order): Date | null {
  if (o.serviceType === 'onsite') return o.dueDate
  return o.earliestPendingDueDate
}

export function isOrderOverdue(o: Order): boolean {
  if (o.status === 'done') return false
  const due = effectiveDueDate(o)
  return !!due && daysUntilDate(due) < 0
}

export interface Flags {
  overdue: boolean
  dueToday: boolean
  dueTomorrow: boolean
  needsTeam: boolean
  unmeasured: boolean
  qcFailed: boolean
  rewash: boolean
  ready: boolean
  prepaid: boolean
}

export function flagsOf(o: Order): Flags {
  const due = effectiveDueDate(o)
  const days = due && o.status !== 'done' ? daysUntilDate(due) : null
  return {
    overdue: days !== null && days < 0,
    dueToday: days === 0,
    dueTomorrow: days === 1,
    needsTeam: phaseOf(o) === 'needs_team',
    unmeasured: o.status !== 'done' && o.zeroPriceItemCount > 0 && o.serviceType === 'pickup' && o.status !== 'new',
    qcFailed: o.hasFailedItem === true && o.status !== 'done',
    rewash: (o.itemStatusCounts.returned ?? 0) > 0,
    ready: (o.itemStatusCounts.ready ?? 0) > 0 && o.status !== 'done',
    prepaid: o.prepaidAmount > 0,
  }
}

export type AttentionKey = 'overdue' | 'dueToday' | 'needsTeam' | 'unmeasured' | 'qcFailed' | 'rewash' | 'ready' | 'prepaid'

export const ATTENTION: { key: AttentionKey; label: string; tone: 'danger' | 'warning' | 'info' | 'success' | 'brand' }[] = [
  { key: 'overdue', label: 'Kechikkan', tone: 'danger' },
  { key: 'dueToday', label: 'Muddati bugun', tone: 'warning' },
  { key: 'needsTeam', label: 'Jamoa yo\'q', tone: 'danger' },
  { key: 'unmeasured', label: "O'lchanmagan", tone: 'warning' },
  { key: 'rewash', label: 'Qayta yuvishda', tone: 'danger' },
  { key: 'qcFailed', label: 'Sifat rad etgan', tone: 'danger' },
  { key: 'ready', label: 'Tayyor mahsuloti bor', tone: 'success' },
  { key: 'prepaid', label: "Oldindan to'langan", tone: 'brand' },
]

/** Buyurtma summasi: o'lchangan bo'lsa haqiqiy narx, aks holda taxminiy. */
export function orderAmount(o: Order): number {
  return o.totalPrice > 0 ? o.totalPrice : (o.estimatedPrice ?? 0)
}

const digitsOf = (s: string) => s.replace(/\D/g, '')

/**
 * Tezkor qidiruv: "#1204", "1204/2" (mahsulot), telefonning istalgan qismi,
 * ism, manzil, mahsulot nomi, qayd va oxirgi izoh. Bir nechta so'z — hammasi
 * mos kelishi kerak.
 */
export function matchesQuery(o: Order, raw: string): boolean {
  const q = raw.trim().toLowerCase()
  if (!q) return true
  const sub = /^#?(\d+)\/(\d+)$/.exec(q)
  if (sub) return String(o.orderNumber) === sub[1] && o.items.some((i) => String(i.itemNumber) === sub[2])
  const num = /^#(\d+)$/.exec(q)
  if (num) return String(o.orderNumber).startsWith(num[1])

  const haystack = [
    o.customerName,
    o.location,
    o.source ?? '',
    o.lastComment?.text ?? '',
    ...o.notedItems,
    ...o.items.map((i) => i.name),
  ]
    .join(' \u0001 ')
    .toLowerCase()
  const phone = digitsOf(o.phone)
  return q.split(/\s+/).every((token) => {
    if (/^\d+$/.test(token)) {
      return String(o.orderNumber).startsWith(token) || (token.length >= 3 && phone.includes(token))
    }
    return haystack.includes(token)
  })
}

/** Buyurtmaning kalendar uchun kuni: qabul qilingan yoki muddat. */
export function createdKey(o: Order): string {
  return dateKey(o.createdAt)
}
