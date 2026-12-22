/**
 * DEMO REJIM — /adminOverview javobi namunaviy buyurtmalardan
 * (demo/fixtures.ts) hisoblanadi. Qoidalar server/src/lib/overview.ts bilan
 * bir xil: yetkazish + oldindan to'lov = tushum, tushum − chiqim = sof.
 */
import { businessDateKey } from '@/lib/business-time'
import { DEMO_EMPLOYEES, DEMO_ONSITE_DONE, DEMO_STAMPS, employeeName } from './fixtures'
import { demoStore, Timestamp } from './firestore'

type Data = Record<string, unknown>
type UnitKey = 'sqm' | 'meter' | 'kg' | 'dona'
type Units = Record<UnitKey, number>

const emptyUnits = (): Units => ({ sqm: 0, meter: 0, kg: 0, dona: 0 })
const unitOf = (calcType: unknown): UnitKey =>
  calcType === 'sqm' ? 'sqm' : calcType === 'meter' ? 'meter' : calcType === 'kg' ? 'kg' : 'dona'
const round2 = (n: number) => Math.round(n * 100) / 100
function addUnits(units: Units, calcType: unknown, qty: unknown) {
  const unit = unitOf(calcType)
  const amount = unit === 'dona' ? (calcType === 'count' && typeof qty === 'number' && qty > 0 ? qty : 1) : typeof qty === 'number' ? qty : 0
  units[unit] = round2(units[unit] + amount)
}
const keyOf = (t: unknown) => (t instanceof Timestamp ? businessDateKey(t.toDate()) : null)
const cashShare = (id: string) => {
  const h = [...id].reduce((s, ch) => s + ch.charCodeAt(0), 0) % 10
  return h < 6 ? 1 : h < 8 ? 0 : 0.5
}

function dayKeys(from: string, to: string): string[] {
  const out: string[] = []
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

const handovers = new Map<string, number>()
export function demoSetHandover(body: Data) {
  const key = `${body.date}:${body.employeeId}`
  if (body.handedOver === false) handovers.delete(key)
  else handovers.set(key, (body.amount as number) ?? 0)
  return { ok: true }
}

export function demoOverview(body: Data) {
  const today = businessDateKey(new Date())
  const from = (body.from as string) || today
  const to = (body.to as string) || from
  const inRange = (k: string | null) => !!k && k >= from && k <= to && k <= today
  const keys = dayKeys(from, to)
  const series = new Map(keys.map((d) => [d, { date: d, created: 0, createdTotal: 0, broughtIn: 0, delivered: 0, collected: 0, expenses: 0, net: 0 }]))
  const deliveredByDay = new Map<string, Set<string>>()
  const now = Date.now()

  const orders = demoStore.list('orders/').filter(([p]) => /^orders\/[^/]+$/.test(p))
  const items = (orderId: string) => demoStore.list(`orders/${orderId}/items/`).map(([p, it]) => ({ id: p.split('/').pop()!, ...it }) as Data)

  // --- Buyurtmalar ---
  let createdCount = 0
  let createdTotal = 0
  let broughtIn = 0
  let walkIn = 0
  let intakeItems = 0
  let intakePrice = 0
  let unmeasured = 0
  const intakeUnits = emptyUnits()
  const cats = new Map<string, { key: string; label: string; items: number; units: Units; price: number }>([
    ['gilam', { key: 'gilam', label: 'Gilam', items: 0, units: emptyUnits(), price: 0 }],
    ['parda', { key: 'parda', label: 'Parda', items: 0, units: emptyUnits(), price: 0 }],
    ['boshqa', { key: 'boshqa', label: 'Boshqa mahsulotlar', items: 0, units: emptyUnits(), price: 0 }],
  ])
  const products = new Map<string, { name: string; category: string; key: string; label: string; items: number; units: Units; price: number }>()
  const dispatchers = new Map<string, { id: string; name: string; isDispatcher: boolean; count: number; total: number; orders: Data[] }>()
  for (const e of DEMO_EMPLOYEES) {
    if (e.status === 'active' && e.department === 'dispatcher') dispatchers.set(e.id, { id: e.id, name: e.fullName, isDispatcher: true, count: 0, total: 0, orders: [] })
  }
  const prepayRows: Data[] = []
  const intakeList: Data[] = []
  let prepaidTotal = 0
  const driverPrepaid = new Map<string, { amount: number; cash: number; card: number }>()

  for (const [p, o] of orders) {
    const id = p.split('/')[1]
    const createdKey = keyOf(o.createdAt)
    if (inRange(createdKey) && (o.createdAt as Timestamp).toMillis() <= now) {
      createdCount += 1
      createdTotal += (o.totalPrice as number) ?? 0
      const s = series.get(createdKey!)
      if (s) {
        s.created += 1
        s.createdTotal += (o.totalPrice as number) ?? 0
      }
      const by = (o.createdBy as string) ?? ''
      const d = dispatchers.get(by) ?? { id: by, name: by ? employeeName(by) : 'Admin', isDispatcher: false, count: 0, total: 0, orders: [] }
      d.count += 1
      d.total += (o.totalPrice as number) ?? 0
      d.orders.push({
        id,
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        phone: o.phone,
        total: o.totalPrice ?? 0,
        at: (o.createdAt as Timestamp).toDate().toISOString(),
        status: o.status ?? '',
      })
      dispatchers.set(by, d)
    }
    const pickedKey = keyOf(o.pickedUpAt)
    if (inRange(pickedKey) && (o.pickedUpAt as Timestamp).toMillis() <= now) {
      broughtIn += 1
      if (o.intakeMethod === 'walk_in') walkIn += 1
      const s = series.get(pickedKey!)
      if (s) s.broughtIn += 1
      intakeItems += (o.itemCount as number) ?? 0
      const orderUnits = emptyUnits()
      let orderPrice = 0
      for (const it of items(id)) {
        addUnits(orderUnits, it.calcType, it.qty)
        orderPrice += (it.price as number) ?? 0
      }
      intakeList.push({
        id,
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        items: o.itemCount ?? 0,
        units: orderUnits,
        price: orderPrice,
        at: (o.pickedUpAt as Timestamp).toDate().toISOString(),
        broughtBy: o.intakeMethod === 'walk_in' ? '' : employeeName((o.pickedUpBy as string) ?? ''),
        walkIn: o.intakeMethod === 'walk_in',
      })
      for (const it of items(id)) {
        const catKey = it.category === 'gilam' || it.category === 'parda' ? (it.category as string) : 'boshqa'
        const cat = cats.get(catKey)!
        const price = (it.price as number) ?? 0
        cat.items += 1
        cat.price += price
        addUnits(cat.units, it.calcType, it.qty)
        addUnits(intakeUnits, it.calcType, it.qty)
        intakePrice += price
        if (!(price > 0)) unmeasured += 1
        const name = String(it.name ?? 'Mahsulot')
        const prod = products.get(name.toLowerCase()) ?? { name, category: catKey, key: name, label: name, items: 0, units: emptyUnits(), price: 0 }
        prod.items += 1
        prod.price += price
        addUnits(prod.units, it.calcType, it.qty)
        products.set(name.toLowerCase(), prod)
      }
    }
    for (const pp of (o.prepayments as Data[] | undefined) ?? []) {
      const k = keyOf(pp.at)
      if (!inRange(k) || (pp.at as Timestamp).toMillis() > now) continue
      const amount = (pp.amount as number) ?? 0
      prepaidTotal += amount
      const s = series.get(k!)
      if (s) s.collected += amount
      prepayRows.push({ orderId: id, orderNumber: o.orderNumber, customerName: o.customerName, amount, employeeName: pp.employeeName ?? '', dateKey: k })
      const drv = driverPrepaid.get(pp.employeeId as string) ?? { amount: 0, cash: 0, card: 0 }
      drv.amount += amount
      drv.cash += (pp.cashAmount as number) ?? amount
      drv.card += (pp.cardAmount as number) ?? 0
      driverPrepaid.set(pp.employeeId as string, drv)
    }
  }

  // --- Bosqichlar ---
  type Stage = { items: number; orders: Set<string>; units: Units }
  const stage = (): Stage => ({ items: 0, orders: new Set(), units: emptyUnits() })
  const workers = new Map<string, { washed: Stage; packed: Stage; wl: Map<string, Data>; pl: Map<string, Data>; onsite: { orders: number; price: number } }>()
  for (const e of DEMO_EMPLOYEES) {
    if (e.status === 'active' && e.department === 'worker') workers.set(e.id, { washed: stage(), packed: stage(), wl: new Map(), pl: new Map(), onsite: { orders: 0, price: 0 } })
  }
  const drivers = new Map<string, { orders: Set<string>; items: number; collected: number; cash: number; card: number }>()
  const driver = (id: string) => {
    let d = drivers.get(id)
    if (!d) {
      d = { orders: new Set(), items: 0, collected: 0, cash: 0, card: 0 }
      drivers.set(id, d)
    }
    return d
  }
  for (const e of DEMO_EMPLOYEES) if (e.status === 'active' && e.department === 'delivery') driver(e.id)

  let fromDelivery = 0
  let deliveredItems = 0
  const deliveredOrders = new Set<string>()
  for (const s of DEMO_STAMPS) {
    if (s.at.getTime() > now) continue
    const k = businessDateKey(s.at)
    if (!inRange(k)) continue
    const it = demoStore.get(`orders/${s.orderId}/items/${s.itemId}`) as Data | undefined
    if (!it) continue
    if (s.stage === 'delivered') {
      const price = (it.price as number) ?? 0
      const share = cashShare(s.itemId)
      fromDelivery += price
      deliveredItems += 1
      deliveredOrders.add(s.orderId)
      const d = driver(s.employeeId)
      d.orders.add(s.orderId)
      d.items += 1
      d.collected += price
      d.cash += Math.round(price * share)
      d.card += price - Math.round(price * share)
      const day = series.get(k)
      if (day) day.collected += price
      const set = deliveredByDay.get(k) ?? new Set<string>()
      set.add(s.orderId)
      deliveredByDay.set(k, set)
      continue
    }
    const w = workers.get(s.employeeId) ?? { washed: stage(), packed: stage(), wl: new Map(), pl: new Map(), onsite: { orders: 0, price: 0 } }
    workers.set(s.employeeId, w)
    const st = s.stage === 'washed' ? w.washed : w.packed
    st.items += 1
    st.orders.add(s.orderId)
    addUnits(st.units, it.calcType, it.qty)
    const lines = s.stage === 'washed' ? w.wl : w.pl
    const unit = unitOf(it.calcType)
    const lk = `${String(it.name).toLowerCase()}|${unit}`
    const line = (lines.get(lk) as { name: string; unit: UnitKey; amount: number; items: number } | undefined) ?? { name: String(it.name), unit, amount: 0, items: 0 }
    const u = emptyUnits()
    addUnits(u, it.calcType, it.qty)
    line.amount = round2(line.amount + u[unit])
    line.items += 1
    lines.set(lk, line)
  }
  let onsite = 0
  for (const d of DEMO_ONSITE_DONE) {
    if (d.at.getTime() > now) continue
    const k = businessDateKey(d.at)
    if (!inRange(k)) continue
    onsite += 1
    fromDelivery += d.amount
    const dr = driver(d.employeeId)
    dr.orders.add(d.orderId)
    dr.collected += d.amount
    dr.cash += d.amount
    const w = workers.get(d.employeeId)
    if (w) {
      w.onsite.orders += 1
      w.onsite.price += d.amount
    }
    const day = series.get(k)
    if (day) day.collected += d.amount
    const set = deliveredByDay.get(k) ?? new Set<string>()
    set.add(d.orderId)
    deliveredByDay.set(k, set)
  }
  for (const [k, set] of deliveredByDay) {
    const day = series.get(k)
    if (day) day.delivered += set.size
  }

  // --- Chiqimlar ---
  const expenseItems: Data[] = []
  const byPerson = new Map<string, { name: string; employeeId: string | null; amount: number; count: number }>()
  const cashExpenses = new Map<string, number>()
  for (const [, x] of demoStore.list('expenses/')) {
    if (x.recurring === true) continue
    const k = keyOf(x.date)
    if (!inRange(k)) continue
    const amount = (x.amount as number) ?? 0
    const employeeId = (x.employeeId as string | undefined) ?? null
    const who = employeeId ? employeeName(employeeId) : null
    expenseItems.push({ name: x.name, who, employeeId, amount, fromCash: x.fromCash === true, dateKey: k })
    const pk = employeeId ?? '__admin'
    const person = byPerson.get(pk) ?? { name: who ?? 'Admin', employeeId, amount: 0, count: 0 }
    person.amount += amount
    person.count += 1
    byPerson.set(pk, person)
    if (x.fromCash === true && employeeId) cashExpenses.set(employeeId, (cashExpenses.get(employeeId) ?? 0) + amount)
    const day = series.get(k!)
    if (day) day.expenses += amount
  }
  expenseItems.sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey)) || (b.amount as number) - (a.amount as number))
  const expensesTotal = expenseItems.reduce((s, x) => s + (x.amount as number), 0)

  for (const day of series.values()) day.net = day.collected - day.expenses
  const collected = fromDelivery + prepaidTotal
  const single = from === to

  const driverRows = [...drivers.entries()].map(([id, d]) => {
    const pp = driverPrepaid.get(id) ?? { amount: 0, cash: 0, card: 0 }
    const cashExp = cashExpenses.get(id) ?? 0
    const cash = d.cash + pp.cash
    const handKey = `${to}:${id}`
    const info = DEMO_EMPLOYEES.find((e) => e.id === id)
    return {
      id,
      name: employeeName(id),
      department: info?.department ?? '',
      deliveredOrders: d.orders.size,
      deliveredItems: d.items,
      pickedUpOrders: orders.filter(([, o]) => o.pickedUpBy === id && inRange(keyOf(o.pickedUpAt))).length,
      collected: d.collected + pp.amount,
      cash,
      card: d.card + pp.card,
      prepaid: pp.amount,
      settled: 0,
      cashExpenses: cashExp,
      cashInHand: cash - cashExp,
      handedOver: single ? handovers.has(handKey) : null,
      handedOverAmount: single ? (handovers.get(handKey) ?? null) : null,
    }
  })
  driverRows.sort((a, b) => b.deliveredOrders - a.deliveredOrders || b.collected - a.collected)

  const workerRows = [...workers.entries()].map(([id, w]) => ({
    id,
    name: employeeName(id),
    department: DEMO_EMPLOYEES.find((e) => e.id === id)?.department ?? 'worker',
    washed: { items: w.washed.items, orders: w.washed.orders.size, units: w.washed.units },
    packed: { items: w.packed.items, orders: w.packed.orders.size, units: w.packed.units },
    rewashed: 0,
    onsite: w.onsite,
    products: {
      washed: [...w.wl.values()].sort((a, b) => (b.amount as number) - (a.amount as number)),
      packed: [...w.pl.values()].sort((a, b) => (b.amount as number) - (a.amount as number)),
    },
  }))
  workerRows.sort((a, b) => b.washed.items - a.washed.items || b.packed.items - a.packed.items)

  return {
    from,
    to,
    days: keys.length,
    today,
    live: to >= today,
    generatedAt: new Date().toISOString(),
    orders: {
      created: { count: createdCount, total: createdTotal },
      broughtIn: { count: broughtIn, items: intakeItems, walkIn },
      delivered: { count: deliveredOrders.size + onsite, items: deliveredItems, onsite, amount: fromDelivery },
    },
    intake: {
      items: intakeItems,
      price: intakePrice,
      units: intakeUnits,
      unmeasured,
      categories: [...cats.values()].filter((c) => c.items > 0 || c.key !== 'boshqa'),
      products: [...products.values()].sort((a, b) => b.price - a.price),
      orders: intakeList.sort((a, b) => String(b.at).localeCompare(String(a.at))),
    },
    money: {
      collected,
      cash: driverRows.reduce((s, d) => s + d.cash, 0),
      card: driverRows.reduce((s, d) => s + d.card, 0),
      fromDelivery,
      prepaid: prepaidTotal,
      settled: 0,
      discount: 0,
      debt: 0,
      expenses: expensesTotal,
      net: collected - expensesTotal,
    },
    expenses: {
      total: expensesTotal,
      count: expenseItems.length,
      items: expenseItems,
      byPerson: [...byPerson.values()].sort((a, b) => b.amount - a.amount),
    },
    prepayments: {
      total: prepaidTotal,
      count: prepayRows.length,
      rows: prepayRows.sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey))),
    },
    drivers: driverRows,
    dispatchers: [...dispatchers.values()]
      .map((d) => ({ ...d, orders: d.orders.sort((a, b) => (b.orderNumber as number) - (a.orderNumber as number)) }))
      .sort((a, b) => b.count - a.count || b.total - a.total),
    workers: workerRows,
    series: [...series.values()],
  }
}
