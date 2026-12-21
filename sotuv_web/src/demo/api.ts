/**
 * DEMO REJIM — `lib/api.ts` o'rniga: server so'rovlariga xotiradagi namunaviy
 * ma'lumotdan javob beradi. Haqiqiy serverga hech narsa yuborilmaydi.
 */
import { demoStore, Timestamp } from './firestore'
import { EMPLOYEES } from './fixtures'
import { DEMO_EMPLOYEE_ID } from './auth'
import { demoUploads } from './imagekit-upload'

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function describeApiError(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return 'Ulanishda xatolik yuz berdi'
}

type Data = Record<string, unknown>
const LABELS: Record<string, string> = { dispatcher: 'Sotuv menejeri', worker: 'Ishchi', delivery: 'Dastavchik', supervisor: 'Nazoratchi' }
const OFFSET = 5 * 3_600_000
const DAY = 86_400_000
const UNIT_LABELS: Record<string, string> = { sqm: 'm²', meter: 'metr', kg: 'kg', dona: 'dona' }

const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : null)
const startOfKey = (k: string) => Date.parse(`${k}T00:00:00Z`) - OFFSET
const unitOf = (calc: unknown) => (calc === 'sqm' ? 'sqm' : calc === 'kg' ? 'kg' : calc === 'meter' ? 'meter' : 'dona')
const amountOf = (calc: unknown, qty: unknown) => (calc === 'count' ? Number(qty) || 1 : unitOf(calc) === 'dona' ? 1 : Number(qty) || 0)
const nameOf = (id: string) => EMPLOYEES.find((e) => e.id === id)?.fullName ?? "Noma'lum xodim"

function orders(): [string, Data][] {
  return demoStore.list('orders/').filter(([p]) => p.split('/').length === 2) as [string, Data][]
}

function teamActivity(from: string, to: string) {
  const start = startOfKey(from)
  const end = startOfKey(to) + DAY
  const inRange = (t: number | null) => t !== null && t >= start && t < end
  const events: Data[] = []
  const created: Data[] = []
  const pickedUp: Data[] = []
  for (const [path, o] of orders()) {
    const orderId = path.split('/')[1]
    const base = { orderId, orderNumber: o.orderNumber, customerName: o.customerName, serviceType: o.serviceType }
    for (const i of (o.itemsMirror as Data[]) ?? []) {
      const ev = (type: string, by: unknown, at: unknown, extra: Data = {}) => {
        const t = ms(at)
        if (!by || !inRange(t)) return
        events.push({
          id: `${type}__${i.id}`,
          type,
          at: new Date(t!).toISOString(),
          employeeId: by,
          recordedBy: null,
          ...base,
          itemId: i.id,
          itemNumber: i.itemNumber,
          itemName: i.name,
          tariff: i.tariff,
          unit: unitOf(i.calcType),
          unitLabel: UNIT_LABELS[unitOf(i.calcType)],
          unitAmount: amountOf(i.calcType, i.qty),
          price: i.price ?? 0,
          note: null,
          ...extra,
        })
      }
      ev('washed', i.washedBy, i.washedAt)
      ev('packed', i.packedBy, i.packedAt)
      ev('delivered', i.deliveredBy, i.deliveredAt)
      if (i.status === 'returned') ev('returned', i.washedBy, o.updatedAt, { recordedBy: 'w3', note: i.qcNote })
    }
    if (o.onsiteDoneBy && inRange(ms(o.onsiteDoneAt))) {
      events.push({ id: `onsite__${orderId}`, type: 'onsite_done', at: new Date(ms(o.onsiteDoneAt)!).toISOString(), employeeId: o.onsiteDoneBy, recordedBy: null, ...base, itemId: null, itemNumber: null, itemName: null, tariff: o.tariff, unit: 'dona', unitLabel: 'dona', unitAmount: 1, price: o.totalPrice ?? 0, note: null })
    }
    const row = (at: unknown, by: unknown) => ({ ...base, status: o.status, itemCount: o.itemCount ?? 0, totalPrice: o.totalPrice ?? 0, at: new Date(ms(at)!).toISOString(), employeeId: by })
    if (inRange(ms(o.createdAt)) && o.createdBy) created.push(row(o.createdAt, o.createdBy))
    if (inRange(ms(o.pickedUpAt)) && o.pickedUpBy) pickedUp.push(row(o.pickedUpAt, o.pickedUpBy))
  }

  const rows = new Map<string, Data>()
  const ensure = (id: string) => {
    let r = rows.get(id)
    if (!r) {
      const e = EMPLOYEES.find((x) => x.id === id)
      r = {
        id,
        name: nameOf(id),
        department: e?.department ?? '',
        departmentLabel: LABELS[e?.department ?? ''] ?? '',
        active: true,
        washed: { count: 0, units: {} as Record<string, number> },
        packed: { count: 0, units: {} as Record<string, number> },
        rewashed: { count: 0, units: {} as Record<string, number> },
        returned: 0,
        delivered: { count: 0, orders: new Set<string>(), value: 0 },
        onsite: { count: 0, value: 0 },
        pickedUp: { orders: 0, items: 0 },
        created: { orders: 0, value: 0 },
      }
      rows.set(id, r)
    }
    return r as Record<string, any>
  }
  for (const e of EMPLOYEES) if (e.department === 'worker' || e.department === 'delivery') ensure(e.id)
  for (const e of events) {
    const r = ensure(e.employeeId as string)
    const t = e.type as string
    if (t === 'washed' || t === 'packed') {
      r[t].count++
      r[t].units[e.unit as string] = (r[t].units[e.unit as string] ?? 0) + (e.unitAmount as number)
    } else if (t === 'returned') r.returned++
    else if (t === 'delivered') {
      r.delivered.count++
      r.delivered.orders.add(e.orderId)
      r.delivered.value += e.price as number
    } else if (t === 'onsite_done') {
      r.onsite.count++
      r.onsite.value += e.price as number
    }
  }
  for (const c of created) {
    const r = ensure(c.employeeId as string)
    r.created.orders++
    r.created.value += c.totalPrice as number
  }
  for (const p of pickedUp) {
    const r = ensure(p.employeeId as string)
    r.pickedUp.orders++
    r.pickedUp.items += p.itemCount as number
  }
  const totals = (u: Record<string, number>) =>
    ['sqm', 'meter', 'kg', 'dona'].filter((k) => u[k] > 0).map((k) => ({ unit: k, label: UNIT_LABELS[k], amount: Math.round(u[k] * 100) / 100 }))
  const employees = [...rows.values()].map((r: Record<string, any>) => ({
    ...r,
    washed: { count: r.washed.count, totals: totals(r.washed.units) },
    packed: { count: r.packed.count, totals: totals(r.packed.units) },
    rewashed: { count: r.rewashed.count, totals: totals(r.rewashed.units) },
    delivered: { count: r.delivered.count, orders: r.delivered.orders.size, value: r.delivered.value },
  }))
  const newest = (a: Data, b: Data) => String(b.at).localeCompare(String(a.at))
  const days = Math.round((startOfKey(to) - startOfKey(from)) / DAY) + 1
  return { from, to, days, generatedAt: new Date().toISOString(), employees, events: events.sort(newest), created: created.sort(newest), pickedUp: pickedUp.sort(newest), truncated: false }
}

function nextOrderNumber(): number {
  return Math.max(0, ...orders().map(([, o]) => Number(o.orderNumber) || 0)) + 1
}

const wait = (n = 260) => new Promise((r) => setTimeout(r, n))

export async function apiPost<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  await wait()
  switch (path) {
    case '/staffDirectory':
      return {
        employees: EMPLOYEES.map((e) => {
          const profile = (demoStore.get(`employees/${e.id}`)?.profile ?? {}) as Data
          const photo = profile.photo as Data | null | undefined
          return {
            id: e.id,
            fullName: e.fullName,
            displayName: profile.firstName && profile.lastName ? `${profile.firstName} ${profile.lastName}` : e.fullName,
            photoUrl: (photo?.url as string | undefined) ?? null,
            department: e.department,
            departmentLabel: LABELS[e.department] ?? e.department,
            specializations: [],
            canPack: !!e.canPack,
            active: true,
          }
        }),
      } as T
    case '/updateMyProfile': {
      const p = `employees/${DEMO_EMPLOYEE_ID}`
      const cur = demoStore.get(p) ?? {}
      const profile = { ...(cur.profile as Data | undefined), firstName: body.firstName, lastName: body.lastName, birthDate: body.birthDate ?? null, gender: body.gender ?? null }
      demoStore.set(p, { ...cur, profile })
      return { ok: true } as T
    }
    case '/myProfilePhotoUploadAuth':
      return { uploadUrl: 'https://upload.imagekit.io/api/v1/files/upload', publicKey: 'demo', token: 'demo', expire: 0, signature: 'demo', folder: `/selta/employees/${DEMO_EMPLOYEE_ID}`, fileName: 'avatar.jpg' } as T
    case '/setMyProfilePhoto': {
      const url = demoUploads.get(String(body.fileId))
      if (!url) throw new ApiError(404, 'not-found', 'Yuklangan rasm topilmadi — qaytadan yuklang')
      const p = `employees/${DEMO_EMPLOYEE_ID}`
      const cur = demoStore.get(p) ?? {}
      demoStore.set(p, { ...cur, profile: { ...(cur.profile as Data | undefined), photo: { fileId: body.fileId, url } } })
      return { ok: true } as T
    }
    case '/salesTeamActivity':
      return teamActivity(String(body.from), String(body.to ?? body.from)) as T
    case '/customerBonus': {
      const d = String(body.phone ?? '').replace(/\D/g, '')
      const n = Number(d.slice(-3)) || 0
      return { balance: (n % 7) * 4000, earnedTotal: (n % 7) * 9000, spentTotal: (n % 7) * 5000 } as T
    }
    case '/listEmployeesByDepartment':
      return { employees: EMPLOYEES.filter((e) => e.department === body.department).map((e) => ({ id: e.id, fullName: e.fullName, canDoOnsiteWashing: true })) } as T
    case '/createOrder': {
      const n = nextOrderNumber()
      const id = `o${n}`
      const now = Timestamp.now()
      const pickup = body.serviceType === 'pickup'
      const items = (Array.isArray(body.items) ? body.items : []) as Data[]
      const mirror: Data[] = items.map((it, i) => ({ ...it, id: `${id}_i${i + 1}`, itemNumber: i + 1, status: 'pending', createdAt: now, price: it.price ?? 0 }))
      demoStore.set(`orders/${id}`, {
        orderNumber: n,
        customerName: body.customerName,
        phone: body.phone,
        location: body.location,
        serviceType: body.serviceType,
        intakeMethod: body.walkIn ? 'walk_in' : null,
        tariff: body.tariff ?? null,
        status: body.walkIn ? 'brought_in' : 'new',
        createdBy: DEMO_EMPLOYEE_ID,
        createdAt: now,
        source: body.source ?? null,
        assignedTeam: [],
        notedItems: body.notedItems ?? [],
        estimatedPrice: body.estimatedPrice ?? null,
        totalPrice: mirror.reduce((s, i) => s + (Number(i.price) || 0), 0),
        itemCount: mirror.length,
        itemStatusCounts: pickup && mirror.length ? { pending: mirror.length } : {},
        itemTariffs: [...new Set(mirror.map((i) => i.tariff).filter(Boolean))],
        zeroPriceItemCount: mirror.filter((i) => !(Number(i.price) > 0)).length,
        itemsMirror: mirror,
        prepayments: [],
        prepaidAmount: 0,
        prepaidUsed: 0,
        bonusAmount: 0,
      })
      for (const m of mirror) demoStore.set(`orders/${id}/items/${m.id}`, m)
      return { orderId: id, orderNumber: n } as T
    }
    case '/updateOrder': {
      const p = `orders/${body.orderId}`
      demoStore.set(p, { ...demoStore.get(p), customerName: body.customerName, phone: body.phone, location: body.location })
      return {} as T
    }
    case '/assignTeam': {
      const p = `orders/${body.orderId}`
      demoStore.set(p, { ...demoStore.get(p), assignedTeam: body.employeeIds, status: 'team_assigned' })
      return {} as T
    }
    case '/setLastComment': {
      const p = `orders/${body.orderId}`
      demoStore.set(p, { ...demoStore.get(p), lastComment: { commentId: body.commentId, text: body.text, authorName: body.authorName, at: Timestamp.now() } })
      return {} as T
    }
    case '/loginWithPin':
      return { token: 'demo' } as T
    default:
      return {} as T
  }
}
