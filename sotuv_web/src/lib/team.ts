import { apiPost } from './api'
import type { DateRange } from './uz-dates'

/** server/src/routes/staff.ts:/staffDirectory — barcha xodimlar uchun ochiq. */
export interface StaffMember {
  id: string
  /** Kirish nomi (admin belgilagan). */
  fullName: string
  /** Xodim profilidagi "Ism Familiya" (bo'lmasa — kirish nomi). Eski server javobida yo'q. */
  displayName?: string
  photoUrl?: string | null
  department: string
  departmentLabel: string
  specializations: string[]
  canPack: boolean
  active: boolean
}

let staffCache: { at: number; list: StaffMember[] } | null = null
let staffInflight: Promise<StaffMember[]> | null = null
const STAFF_TTL = 5 * 60_000

export async function loadStaff(force = false): Promise<StaffMember[]> {
  if (!force && staffCache && Date.now() - staffCache.at < STAFF_TTL) return staffCache.list
  if (staffInflight) return staffInflight
  staffInflight = apiPost<{ employees: StaffMember[] }>('/staffDirectory')
    .then((r) => {
      staffCache = { at: Date.now(), list: r.employees ?? [] }
      return staffCache.list
    })
    .finally(() => {
      staffInflight = null
    })
  return staffInflight
}

export interface UnitTotal {
  unit: string
  label: string
  amount: number
}

export interface StageTotals {
  count: number
  totals: UnitTotal[]
}

/** server/src/routes/sales.ts:/salesTeamActivity */
export interface TeamMember {
  id: string
  name: string
  department: string
  departmentLabel: string
  active: boolean
  washed: StageTotals
  packed: StageTotals
  rewashed: StageTotals
  returned: number
  delivered: { count: number; orders: number; value: number }
  onsite: { count: number; value: number }
  pickedUp: { orders: number; items: number }
  created: { orders: number; value: number }
}

export type TeamEventType = 'washed' | 'packed' | 'delivered' | 'onsite_done' | 'returned' | 'rewashed'

export interface TeamEvent {
  id: string
  type: TeamEventType
  at: string | null
  employeeId: string
  recordedBy: string | null
  orderId: string
  orderNumber: number
  customerName: string
  serviceType: string
  itemId: string | null
  itemNumber: number | null
  itemName: string | null
  tariff: string | null
  unit: string
  unitLabel: string
  unitAmount: number
  price: number
  note: string | null
}

export interface TeamOrderRow {
  orderId: string
  orderNumber: number
  customerName: string
  serviceType: string
  status: string
  itemCount: number
  totalPrice: number
  at: string | null
  employeeId: string
}

export interface TeamActivity {
  from: string
  to: string
  days: number
  generatedAt: string
  employees: TeamMember[]
  events: TeamEvent[]
  created: TeamOrderRow[]
  pickedUp: TeamOrderRow[]
  truncated: boolean
}

export const TEAM_MAX_DAYS = 62

export function fetchTeamActivity(range: DateRange): Promise<TeamActivity> {
  return apiPost<TeamActivity>('/salesTeamActivity', { from: range.from, to: range.to })
}

export const EVENT_META: Record<TeamEventType, { label: string; verb: string; color: string; bg: string }> = {
  washed: { label: 'Yuvildi', verb: 'yuvdi', color: '#2F80D6', bg: '#E8F1FC' },
  packed: { label: 'Qadoqlandi', verb: 'qadoqladi', color: '#B07400', bg: '#FBF0DC' },
  delivered: { label: 'Yetkazildi', verb: 'yetkazdi', color: '#1E9E5A', bg: '#E5F7EC' },
  onsite_done: { label: 'Joyida yuvildi', verb: 'joyida yuvdi', color: '#0E9488', bg: '#E3F8F6' },
  returned: { label: 'Qayta yuvishga qaytdi', verb: 'yuvgani qaytarildi', color: '#DC2626', bg: '#FDECEC' },
  rewashed: { label: 'Qayta yuvildi', verb: 'qayta yuvdi', color: '#8C5AC3', bg: '#F1E9F8' },
}
