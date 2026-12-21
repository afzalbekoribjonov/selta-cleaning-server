/**
 * DEMO REJIM — namunaviy ma'lumot: xodimlar, mahsulotlar, ~140 ta buyurtma
 * (oxirgi 45 kun), mahsulotlar har xil bosqichda. Faqat `vite --mode demo`.
 */
import { Timestamp } from './firestore'

type Data = Record<string, unknown>

const DAY = 86_400_000
const OFFSET = 5 * 3_600_000

let seed = 20261215
function rnd() {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}
const pick = <T,>(list: T[]): T => list[Math.floor(rnd() * list.length)]
const between = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))

export const EMPLOYEES: { id: string; fullName: string; department: string; canPack?: boolean }[] = [
  { id: 'disp1', fullName: 'Karimova Dilnoza', department: 'dispatcher' },
  { id: 'disp2', fullName: 'Rahimov Sardor', department: 'dispatcher' },
  { id: 'disp3', fullName: 'Yusupova Madina', department: 'dispatcher' },
  { id: 'w1', fullName: 'Aliyev Vali', department: 'worker' },
  { id: 'w2', fullName: 'Tursunov Bekzod', department: 'worker' },
  { id: 'w3', fullName: 'Nazarova Malika', department: 'worker', canPack: true },
  { id: 'w4', fullName: 'Qodirov Jasur', department: 'worker', canPack: true },
  { id: 'w5', fullName: 'Ismoilov Doniyor', department: 'worker' },
  { id: 'd1', fullName: 'Ergashev Akmal', department: 'delivery' },
  { id: 'd2', fullName: 'Sobirov Otabek', department: 'delivery' },
  { id: 'd3', fullName: 'Hamidov Ulug\'bek', department: 'delivery' },
  { id: 'sup1', fullName: "Yo'ldoshev Nodir", department: 'supervisor' },
]

const WASHERS = ['w1', 'w2', 'w5', 'w1', 'w2']
const PACKERS = ['w3', 'w4']
const DRIVERS = ['d1', 'd2', 'd3']

const CUSTOMERS = [
  ['Abdullayeva Nigora', 'Yunusobod 4-kvartal, 12-uy'],
  ['Xasanov Rustam', "Chilonzor 9, Bunyodkor ko'chasi 21"],
  ['Mirzayeva Gulnora', 'Mirzo Ulugbek, Buyuk Ipak yoli 88'],
  ['Saidov Jahongir', "Sergeli 7, 34-uy 15-xonadon"],
  ['Toshpulatova Feruza', 'Olmazor, Qorasaroy 5'],
  ['Umarov Aziz', 'Yakkasaroy, Shota Rustaveli 40'],
  ['Normatova Kamola', 'Shayxontohur, Navoiy 17'],
  ['Juraev Sherzod', 'Yashnobod, Tuzel 2-mavze 9'],
  ['Qosimova Zarina', 'Mirobod, Afrosiyob 14'],
  ['Rasulov Bobur', 'Uchtepa 23-kvartal 6-uy'],
  ['Sultonova Madina', "Bektemir, Hussayn Boyqaro 3"],
  ['Ahmedov Farrux', 'Yunusobod 19-kvartal 31-uy'],
  ['Karimov Ilhom', 'Chilonzor 2, Muqimiy 55'],
  ['Valiyeva Shahnoza', 'Mirzo Ulugbek, Qorasu 6-mavze 18'],
  ['Ergasheva Dildora', 'Sergeli, Yangi Sergeli 44'],
  ['Hakimov Anvar', 'Yakkasaroy, Bobur 12'],
  ['Musayeva Lola', 'Olmazor, Talabalar shaharchasi 7'],
  ['Tojiboyev Sanjar', 'Yashnobod, Mahtumquli 90'],
  ['Ibragimova Sevara', 'Yunusobod 11-kvartal 3-uy'],
  ['Nurmatov Oybek', 'Chilonzor 21, 8-uy 40-xonadon'],
  ['Xolmatova Nodira', 'Mirobod, Taras Shevchenko 22'],
  ['Pulatov Diyor', 'Uchtepa, Lutfiy 15'],
  ['Azimova Gulchehra', 'Shayxontohur, Zarqaynar 9'],
  ['Mahmudov Temur', 'Sergeli 4, 17-uy'],
  ['Yusupova Barno', 'Mirzo Ulugbek, Mustaqillik 31'],
  ['Sharipov Javlon', "Bektemir, Do'stlik 2"],
  ['Raximova Mohira', 'Yunusobod 6-kvartal 27-uy'],
  ['Komilov Asror', 'Olmazor, Farobiy 120'],
]
const PHONES = CUSTOMERS.map((_, i) => `+9989${String(between(0, 9))}${String(1000000 + i * 37123 + between(0, 999)).slice(-7)}`)

const SOURCES = ['Instagram', 'Telegram', "Qo'ng'iroq", 'Tanish orqali', 'Doimiy mijoz', 'Reklama banneri']

const PRODUCTS = [
  { id: 'p1', name: 'Gilam', calcType: 'sqm', category: 'gilam', price: { express: 18000, premium: 22000, comfort: 14000, standart: 11000 } },
  { id: 'p2', name: 'Palos', calcType: 'sqm', category: 'gilam', price: { express: 16000, premium: 20000, comfort: 12000, standart: 9500 } },
  { id: 'p3', name: 'Parda', calcType: 'kg', category: 'parda', price: { express: 30000, premium: 36000, comfort: 24000, standart: 20000 } },
  { id: 'p4', name: "Ko'rpa", calcType: 'size', category: 'boshqa', price: { express: 70000, premium: 85000, comfort: 55000, standart: 45000 } },
  { id: 'p5', name: 'Yostiq', calcType: 'count', category: 'boshqa', price: { express: 25000, premium: 30000, comfort: 20000, standart: 15000 } },
  { id: 'p6', name: 'Tyul', calcType: 'meter', category: 'parda', price: { express: 15000, premium: 18000, comfort: 12000, standart: 9000 } },
]

const TARIFF_DAYS: Record<string, number> = { express: 4, premium: 4, comfort: 7, standart: 12 }
const TARIFFS = ['standart', 'standart', 'comfort', 'comfort', 'express', 'premium']

const ts = (ms: number) => Timestamp.fromMillis(ms)

/** Demo profil rasmi — tashqi manzilsiz, oddiy SVG portret. */
function demoPortrait(fg: string, bg: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' fill='${bg}'/><circle cx='32' cy='25' r='12' fill='${fg}'/><path d='M10 62c2-14 11-21 22-21s20 7 22 21z' fill='${fg}'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
/** Toshkent bo'yicha bugun yarim tun (UTC ms). */
function todayStartMs() {
  const now = Date.now()
  const local = now + OFFSET
  return local - (local % DAY) - OFFSET
}

export function seedDemoStore(store: Map<string, Data>) {
  const now = Date.now()
  const today0 = todayStartMs()

  for (const e of EMPLOYEES) {
    store.set(`employees/${e.id}`, {
      fullName: e.fullName,
      department: e.department,
      status: 'active',
      canPack: e.canPack ?? false,
      specializations: [],
      attendanceEnabled: false,
      canTakePrepayment: e.id === 'disp1',
    })
  }
  // Profil: disp1 (demo foydalanuvchi) — chala, disp2 — to'liq (rasm bilan), disp3 — bo'sh.
  store.set('employees/disp1', { ...store.get('employees/disp1'), profile: { firstName: 'Dilnoza', lastName: 'Karimova', birthDate: null, gender: null, photo: null } })
  store.set('employees/disp2', {
    ...store.get('employees/disp2'),
    profile: { firstName: 'Sardor', lastName: 'Rahimov', birthDate: '1996-03-14', gender: 'male', photo: { fileId: 'demo_p2', url: demoPortrait('#2F80D6', '#C9E0F7') } },
  })
  store.set('settings/sales', { dailyOrderLimit: 6 })
  store.set('settings/attendance', { enabled: false })
  store.set('settings/conditionSurcharges', { average: 10, bad: 20, veryBad: 30 })
  for (const [i, name] of SOURCES.entries()) store.set(`orderSources/s${i}`, { name, color: '#8C5AC3' })
  for (const p of PRODUCTS) {
    const pricesByTariff: Record<string, Data> = {}
    for (const [t, v] of Object.entries(p.price)) {
      pricesByTariff[t] = p.calcType === 'size' ? { unitPrice: null, smallPrice: v, largePrice: Math.round(v * 1.5) } : { unitPrice: v, smallPrice: null, largePrice: null }
    }
    store.set(`products/${p.id}`, { name: p.name, calcType: p.calcType, category: p.category, tariffs: Object.keys(p.price), pricesByTariff })
  }

  let orderNumber = 1101
  const plan: number[] = []
  // Har kuni 1–5 ta buyurtma, bugun 7 ta (yangi soatlarda).
  for (let d = 44; d >= 1; d--) {
    const n = between(1, 4)
    const n2 = n + between(2, 8)
    for (let k = 0; k < n2; k++) plan.push(today0 - d * DAY + between(9, 20) * 3_600_000 + between(0, 59) * 60_000)
  }
  const hoursNow = Math.max(1, Math.floor((now - today0) / 3_600_000))
  for (let k = 0; k < 11; k++) plan.push(today0 + Math.min(hoursNow - 0.2, 8 + k * 0.9) * 3_600_000)

  for (const createdMs of plan.sort((a, b) => a - b)) {
    const id = `o${orderNumber}`
    const ci = between(0, CUSTOMERS.length - 1)
    const [customerName, location] = CUSTOMERS[ci]
    const who = rnd()
    const createdBy = who < 0.45 ? 'disp1' : who < 0.78 ? 'disp2' : 'disp3'
    const ageDays = (now - createdMs) / DAY
    const r = rnd()
    const kind = r < 0.68 ? 'pickup' : r < 0.8 ? 'walkin' : 'onsite'
    const base: Data = {
      orderNumber,
      customerName,
      phone: PHONES[ci],
      location,
      gpsCoords: rnd() < 0.6 ? `41.${between(250000, 360000)},69.${between(180000, 340000)}` : null,
      serviceType: kind === 'onsite' ? 'onsite' : 'pickup',
      intakeMethod: kind === 'walkin' ? 'walk_in' : null,
      createdBy,
      createdAt: ts(createdMs),
      updatedAt: ts(Math.min(now, createdMs + DAY)),
      source: kind === 'walkin' ? null : pick(SOURCES),
      assignedTeam: [],
      prepayments: [],
      prepaidAmount: 0,
      prepaidUsed: 0,
      bonusAmount: 0,
      notedItems: [],
    }
    const history: Data[] = [{ fromStatus: null, toStatus: kind === 'walkin' ? 'brought_in' : 'new', changedBy: createdBy, changedAt: ts(createdMs), note: kind === 'walkin' ? "Mijoz o'zi keldi" : null }]

    if (kind === 'onsite') {
      const tariff = pick(['comfort', 'express', 'standart'])
      const due = createdMs + between(1, 2) * DAY
      const estimated = between(25, 90) * 10000
      let status = 'new'
      let team: string[] = []
      if (ageDays > 2.5) status = 'done'
      else if (ageDays > 1.2) status = rnd() < 0.5 ? 'in_progress' : 'team_assigned'
      else if (rnd() < 0.45) status = 'team_assigned'
      if (status !== 'new') team = [pick(WASHERS), pick(PACKERS)]
      Object.assign(base, {
        status,
        tariff,
        dueDate: ts(due),
        assignedTeam: team,
        notedItems: ['Gilam 3x4', 'Divan (3 o\'rinli)', 'Kreslo 2 ta'].slice(0, between(1, 3)),
        estimatedPrice: estimated,
        totalPrice: status === 'done' ? estimated + between(-5, 10) * 10000 : 0,
        itemStatusCounts: {},
        itemTariffs: [],
        itemCount: 0,
        zeroPriceItemCount: 0,
        itemUnitTotals: {},
        itemsMirror: [],
      })
      if (team.length) history.push({ fromStatus: 'new', toStatus: 'team_assigned', changedBy: createdBy, changedAt: ts(createdMs + 3_600_000), note: null })
      if (status === 'in_progress' || status === 'done') history.push({ fromStatus: 'team_assigned', toStatus: 'in_progress', changedBy: team[0], changedAt: ts(createdMs + DAY * 0.9), note: null })
      if (status === 'done') {
        history.push({ fromStatus: 'in_progress', toStatus: 'done', changedBy: team[0], changedAt: ts(createdMs + DAY * 1.2), note: null })
        base.onsiteDoneBy = team[0]
        base.onsiteDoneAt = ts(createdMs + DAY * 1.2)
      }
    } else {
      // Olib kelish / o'zi keldi: mahsulotlar har biri o'z bosqichida.
      const pickedUp = kind === 'walkin' || ageDays > 0.25 || rnd() < 0.3
      const pickedMs = kind === 'walkin' ? createdMs : createdMs + between(2, 20) * 3_600_000
      const driver = pick(DRIVERS)
      const nItems = between(1, 5)
      const items: Data[] = []
      const counts: Record<string, number> = {}
      const unitTotals: Record<string, number> = {}
      let total = 0
      let zero = 0
      let earliest: number | null = null
      const tariffs = new Set<string>()
      for (let k = 1; k <= nItems; k++) {
        const p = pick(PRODUCTS)
        const tariff = pick(TARIFFS)
        tariffs.add(tariff)
        const unitPrice = p.price[tariff as keyof typeof p.price]
        let qty: number | null = null
        let price = 0
        let sizeVariant: string | null = null
        if (p.calcType === 'sqm') qty = Math.round((between(4, 24) + rnd()) * 100) / 100
        if (p.calcType === 'kg') qty = between(2, 9)
        if (p.calcType === 'meter') qty = between(3, 12)
        if (p.calcType === 'count') qty = between(1, 4)
        if (p.calcType === 'size') sizeVariant = rnd() < 0.5 ? 'small' : 'large'
        price = p.calcType === 'size' ? (sizeVariant === 'large' ? Math.round(unitPrice * 1.5) : unitPrice) : Math.round((qty ?? 1) * unitPrice)
        const dueMs = (pickedUp ? pickedMs : createdMs) + TARIFF_DAYS[tariff] * DAY
        // Bosqich: yoshi va tarif bo'yicha.
        const progress = pickedUp ? (now - pickedMs) / (TARIFF_DAYS[tariff] * DAY) : -1
        let status = 'pending'
        if (!pickedUp) status = 'pending'
        else if (progress > 1.6) status = 'done'
        else if (progress > 1.05) status = rnd() < 0.55 ? 'done' : rnd() < 0.6 ? 'ready' : 'washing'
        else if (progress > 0.75) status = rnd() < 0.7 ? 'ready' : 'packing'
        else if (progress > 0.45) status = pick(['packing', 'washing', 'ready'])
        else if (progress > 0.12) status = pick(['washing', 'pending', 'washing'])
        if (status === 'washing' && rnd() < 0.12) status = 'returned'
        const unmeasured = pickedUp && status === 'pending' && p.calcType !== 'size' && rnd() < 0.35
        if (unmeasured) {
          price = 0
          qty = null
        }
        const item: Data = {
          id: `${id}_i${k}`,
          itemNumber: k,
          name: p.name,
          productId: p.id,
          calcType: p.calcType,
          category: p.category,
          qty,
          sizeVariant,
          unitPrice,
          price,
          tariff,
          dueDate: ts(dueMs),
          createdAt: ts(pickedUp ? pickedMs : createdMs),
          status,
          qcStatus: status === 'returned' ? 'failed' : 'pending',
          qcNote: status === 'returned' ? "Dog' to'liq ketmagan" : null,
          returnCount: status === 'returned' ? 1 : 0,
          condition: rnd() < 0.15 ? pick(['average', 'bad']) : null,
          conditionSurchargePercent: null,
        }
        const stepMs = Math.max(3_600_000, (Math.min(now, dueMs) - pickedMs) / 4)
        const washedAt = pickedMs + stepMs * (1 + rnd())
        const packedAt = washedAt + stepMs * (0.5 + rnd())
        const deliveredAt = Math.min(now - 600_000, Math.max(packedAt + stepMs, dueMs - DAY * rnd()))
        if (['packing', 'ready', 'done', 'returned'].includes(status) && washedAt < now) {
          item.washedBy = pick(WASHERS)
          item.washedAt = ts(Math.min(washedAt, now - 1_800_000))
        }
        if (['ready', 'done'].includes(status) && packedAt < now) {
          item.packedBy = pick(PACKERS)
          item.packedAt = ts(Math.min(packedAt, now - 1_200_000))
        }
        if (status === 'done') {
          item.deliveredBy = driver
          item.deliveredByName = EMPLOYEES.find((e) => e.id === driver)!.fullName
          item.deliveredAt = ts(deliveredAt)
        }
        if (status === 'returned') item.washedBy = pick(WASHERS)
        items.push(item)
        counts[status] = (counts[status] ?? 0) + 1
        const unit = p.calcType === 'sqm' ? 'sqm' : p.calcType === 'kg' ? 'kg' : p.calcType === 'meter' ? 'meter' : 'dona'
        unitTotals[unit] = Math.round(((unitTotals[unit] ?? 0) + (unit === 'dona' ? (p.calcType === 'count' ? (qty ?? 1) : 1) : (qty ?? 0))) * 100) / 100
        total += price
        if (status !== 'done') {
          if (price <= 0) zero++
          if (earliest === null || dueMs < earliest) earliest = dueMs
        }
      }
      const allDone = items.every((i) => i.status === 'done')
      const status = !pickedUp ? 'new' : allDone ? 'done' : 'brought_in'
      if (pickedUp && kind !== 'walkin') {
        history.push({ fromStatus: 'new', toStatus: 'brought_in', changedBy: driver, changedAt: ts(pickedMs), note: null })
      }
      if (allDone) history.push({ fromStatus: 'brought_in', toStatus: 'done', changedBy: driver, changedAt: items[items.length - 1].deliveredAt, note: 'Barcha mahsulotlar yetkazildi' })
      Object.assign(base, {
        status,
        tariff: null,
        dueDate: null,
        totalPrice: total,
        itemCount: items.length,
        itemStatusCounts: counts,
        itemTariffs: [...tariffs],
        earliestPendingDueDate: earliest ? ts(earliest) : null,
        zeroPriceItemCount: zero,
        itemUnitTotals: unitTotals,
        hasFailedItem: items.some((i) => i.qcStatus === 'failed'),
        itemsMirror: items.map((i) => {
          const copy = { ...i }
          return copy
        }),
        ...(pickedUp && kind !== 'walkin'
          ? { pickedUpBy: driver, pickedUpAt: ts(pickedMs), pickedUpByName: EMPLOYEES.find((e) => e.id === driver)!.fullName }
          : {}),
      })
      for (const item of items) store.set(`orders/${id}/items/${item.id}`, item)
    }

    if (rnd() < 0.18 && base.status !== 'done') {
      const amount = between(5, 20) * 10000
      base.prepaidAmount = amount
      base.prepayments = [{ id: `pp${orderNumber}`, amount, cashAmount: amount, cardAmount: 0, at: ts(createdMs + 600_000), employeeId: createdBy, employeeName: EMPLOYEES.find((e) => e.id === createdBy)!.fullName, note: null }]
    }
    if (rnd() < 0.35) {
      const text = pick([
        'Mijoz kechki 18:00 dan keyin uyda bo\'ladi',
        "Gilamda vino dog'i bor, ehtiyot bo'ling",
        'Ertaga ertalab olib ketishni so\'radi',
        'Domofon ishlamaydi, qo\'ng\'iroq qiling',
        "Naqd to'laydi, qaytimni tayyorlab boring",
        'Qayta qo\'ng\'iroq qilish kerak',
      ])
      const author = EMPLOYEES.find((e) => e.id === createdBy)!
      const at = ts(createdMs + 900_000)
      store.set(`orders/${id}/comments/c${orderNumber}`, { authorId: createdBy, authorName: author.fullName, text, createdAt: at })
      base.lastComment = { commentId: `c${orderNumber}`, text, authorName: author.fullName, authorId: createdBy, at }
    }
    history.forEach((h, i) => store.set(`orders/${id}/statusHistory/h${i}`, h))
    store.set(`orders/${id}`, base)
    orderNumber++
  }
}
