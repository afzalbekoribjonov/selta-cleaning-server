import {
  collection,
  doc,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  onSnapshot,
  type QueryDocumentSnapshot,
  type DocumentSnapshot,
  Timestamp,
} from 'firebase/firestore'
import { db } from './firebase'
import { phoneVariants } from './phone'

export interface Order {
  id: string
  orderNumber: number
  customerName: string
  phone: string
  location: string
  gpsCoords: string | null
  serviceType: 'pickup' | 'onsite'
  tariff: 'express' | 'comfort' | 'standart' | 'premium' | null
  status: string
  assignedTeam: string[]
  totalArea: number
  totalPrice: number
  createdBy: string
  collectedAmount?: number
  hasFailedItem?: boolean
  createdAt: Date
  dueDate: Date | null
  // --- Mahsulotlardan HOSILA (server: lib/orderSummary.ts) ---
  // Pickup buyurtmalarda tarif/muddat/holat item darajasida. Avval
  // ro'yxatlar buni ko'rsatish uchun HAR BIR buyurtmaning items
  // pastki jamlanmasiga alohida obuna ochardi — bu Firestore kunlik
  // o'qish limitini tugatib qo'ydi. Endi server bu qiymatlarni
  // mahsulot o'zgarganda buyurtma hujjatiga yozib qo'yadi.
  itemCount: number | null
  itemTariffs: string[]
  earliestPendingDueDate: Date | null
  zeroPriceItemCount: number
  itemStatusCounts: Record<string, number>
  itemStageCategories: Record<string, string[]>
  notedItems: string[]
  estimatedPrice: number | null
  /** Oldindan to'lov (server: lib/prepayments.ts): olingan jami va shundan topshirishda ishlatilgani. */
  prepaidAmount: number
  prepaidUsed: number
  prepayments: Prepayment[]
  /** Mijoz bonusidan shu buyurtmaga qo'llangani va yakunda berilgan keshbek. */
  bonusAmount: number
  bonusEarned: number | null
  source: string | null
  intakeMethod: string | null
  /** Mahsulotlar nusxasi (server: buildItemsMirror) — qo'shimcha o'qishsiz. */
  items: MirrorItem[]
  /** Birlik bo'yicha umumiy hajm: { sqm: 12.5, kg: 3, dona: 2 }. */
  itemUnitTotals: Record<string, number>
  lastComment: { text: string; authorName: string; at: Date | null } | null
  /** Nazoratchi biriktirgan dastavchik topshirig'i. */
  assignment: { driverId: string; driverName: string | null; date: string | null } | null
  pickedUpBy: string | null
  pickedUpByName: string | null
  pickedUpAt: Date | null
  updatedAt: Date | null
}

/** Buyurtma hujjatidagi mahsulot nusxasi (`itemsMirror`). */
export interface MirrorItem {
  id: string
  itemNumber: number
  name: string
  productId: string | null
  price: number
  status: string | null
  tariff: string | null
  calcType: string | null
  qty: number | null
  category: string | null
  qcStatus: string | null
  returnCount: number
  dueDate: Date | null
  createdAt: Date | null
  washedBy: string | null
  washedAt: Date | null
  packedBy: string | null
  packedAt: Date | null
  deliveredBy: string | null
  deliveredAt: Date | null
}

const tsDate = (v: unknown): Date | null => (v as Timestamp | undefined)?.toDate?.() ?? null
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

function toMirrorItem(raw: Record<string, unknown>): MirrorItem {
  return {
    id: String(raw.id ?? ''),
    itemNumber: Number(raw.itemNumber ?? 0),
    name: str(raw.name) ?? 'Mahsulot',
    productId: str(raw.productId),
    price: Number(raw.price ?? 0),
    status: str(raw.status),
    tariff: str(raw.tariff),
    calcType: str(raw.calcType),
    qty: typeof raw.qty === 'number' ? raw.qty : null,
    category: str(raw.category),
    qcStatus: str(raw.qcStatus),
    returnCount: Number(raw.returnCount ?? 0),
    dueDate: tsDate(raw.dueDate),
    createdAt: tsDate(raw.createdAt),
    washedBy: str(raw.washedBy),
    washedAt: tsDate(raw.washedAt),
    packedBy: str(raw.packedBy),
    packedAt: tsDate(raw.packedAt),
    deliveredBy: str(raw.deliveredBy),
    deliveredAt: tsDate(raw.deliveredAt),
  }
}

function toOrder(snap: QueryDocumentSnapshot | DocumentSnapshot): Order {
  const data = snap.data() ?? {}
  return {
    id: snap.id,
    orderNumber: data.orderNumber ?? 0,
    customerName: data.customerName ?? '',
    phone: data.phone ?? '',
    location: data.location ?? '',
    gpsCoords: data.gpsCoords ?? null,
    serviceType: data.serviceType ?? 'pickup',
    tariff: data.tariff ?? null,
    status: data.status ?? 'new',
    assignedTeam: data.assignedTeam ?? [],
    totalArea: data.totalArea ?? 0,
    totalPrice: data.totalPrice ?? 0,
    createdBy: data.createdBy ?? '',
    collectedAmount: data.collectedAmount ?? undefined,
    hasFailedItem: data.hasFailedItem ?? undefined,
    createdAt: (data.createdAt as Timestamp | undefined)?.toDate() ?? new Date(),
    dueDate: (data.dueDate as Timestamp | undefined)?.toDate() ?? null,
    // Hosila maydonlar — hali to'ldirilmagan (eski) buyurtmalarda
    // `itemCount` null bo'ladi, shunda UI noto'g'ri "0 ta / muddat yo'q"
    // ko'rsatish o'rniga "noma'lum" deb muomala qila oladi.
    itemCount: data.itemStatusCounts === undefined ? null : (data.itemCount ?? 0),
    itemTariffs: data.itemTariffs ?? [],
    earliestPendingDueDate: (data.earliestPendingDueDate as Timestamp | undefined)?.toDate() ?? null,
    zeroPriceItemCount: data.zeroPriceItemCount ?? 0,
    itemStatusCounts: data.itemStatusCounts ?? {},
    itemStageCategories: data.itemStageCategories ?? {},
    notedItems: data.notedItems ?? [],
    estimatedPrice: data.estimatedPrice ?? null,
    prepaidAmount: data.prepaidAmount ?? 0,
    prepaidUsed: data.prepaidUsed ?? 0,
    prepayments: Array.isArray(data.prepayments) ? data.prepayments.map(toPrepayment) : [],
    bonusAmount: data.bonusAmount ?? 0,
    bonusEarned: typeof data.bonusEarned === 'number' ? data.bonusEarned : null,
    source: data.source ?? null,
    intakeMethod: data.intakeMethod ?? null,
    items: Array.isArray(data.itemsMirror) ? data.itemsMirror.map(toMirrorItem) : [],
    itemUnitTotals: data.itemUnitTotals ?? {},
    lastComment:
      data.lastComment && typeof data.lastComment.text === 'string'
        ? { text: data.lastComment.text, authorName: data.lastComment.authorName ?? '', at: tsDate(data.lastComment.at) }
        : null,
    assignment:
      data.assignment && typeof data.assignment.driverId === 'string'
        ? { driverId: data.assignment.driverId, driverName: str(data.assignment.driverName), date: str(data.assignment.date) }
        : null,
    pickedUpBy: str(data.pickedUpBy),
    pickedUpByName: str(data.pickedUpByName),
    pickedUpAt: tsDate(data.pickedUpAt),
    updatedAt: tsDate(data.updatedAt),
  }
}

/** Bitta oldindan to'lov yozuvi — buyurtma hujjatining `prepayments` ro'yxatidan. */
export interface Prepayment {
  id: string
  amount: number
  cashAmount: number
  cardAmount: number
  at: Date | null
  employeeId: string
  employeeName: string | null
  note: string | null
}

function toPrepayment(raw: Record<string, unknown>): Prepayment {
  return {
    id: String(raw.id ?? ''),
    amount: Number(raw.amount ?? 0),
    cashAmount: Number(raw.cashAmount ?? 0),
    cardAmount: Number(raw.cardAmount ?? 0),
    at: (raw.at as Timestamp | undefined)?.toDate?.() ?? null,
    employeeId: String(raw.employeeId ?? ''),
    employeeName: typeof raw.employeeName === 'string' ? raw.employeeName : null,
    note: typeof raw.note === 'string' ? raw.note : null,
  }
}

/**
 * Hali ishlatilmagan "kredit" — oldindan to'lov va qo'llangan bonus;
 * keyingi topshirishda narxdan ayiriladi (server: lib/prepayments.ts).
 */
export function prepaidCredit(order: Pick<Order, 'prepaidAmount' | 'prepaidUsed' | 'bonusAmount'>): number {
  return Math.max(0, order.prepaidAmount + order.bonusAmount - order.prepaidUsed)
}

export function isOverdue(order: Order): boolean {
  if (!order.dueDate || order.status === 'done') return false
  return new Date() > order.dueDate
}

/**
 * Buyurtmaning YAKUNLANMAGAN (faol) holatlari — `done`dan boshqa hammasi.
 * Item-darajasiga ko'chirilishidan oldingi eski buyurtmalarda order
 * darajasida qolgan holatlar (`washing`, `ready` va h.k.) ham kiritilgan.
 * `pending`/`returned` ATAYLAB yo'q — ular faqat ITEM holatlari, hech
 * qachon buyurtmaning o'zida uchramaydi. Ro'yxat 10 tadan oshmasligi ham
 * muhim: Firestore'ning eski `in` chegarasi aynan shuncha edi.
 */
export const ACTIVE_ORDER_STATUSES = [
  'new',
  'picked_up',
  'brought_in',
  'washing',
  'packing',
  'qc_review',
  'ready',
  'team_assigned',
  'in_progress',
]

const ACTIVE_LIMIT = 400
const RECENT_WINDOW_SIZE = 150

/**
 * FAOL buyurtmalar — HOLAT bo'yicha so'raladi, "oxirgi N ta" oynasi bilan
 * cheklanmaydi.
 *
 * Avval bu ro'yxat `createdAt` bo'yicha oxirgi 150 tadan olinib, keyin
 * klientda `status !== 'done'` bo'yicha filtrlanardi — bu jiddiy xato edi:
 * yakunlangan buyurtmalar oynani to'ldirgach, eski (lekin hamon FAOL)
 * buyurtmalar ro'yxatdan butunlay yo'qolib qolardi va xodimlar ularni
 * hech qayerda ko'ra olmasdi. Holat bo'yicha so'rov bu xatoni tubdan
 * yo'q qiladi. (status, createdAt) composite indeksi
 * firebase/firestore.indexes.json'da allaqachon mavjud.
 */
export function subscribeActiveOrders(callback: (orders: Order[]) => void): () => void {
  const q = query(
    collection(db, 'orders'),
    where('status', 'in', ACTIVE_ORDER_STATUSES),
    orderBy('createdAt', 'desc'),
    limit(ACTIVE_LIMIT),
  )
  return onSnapshot(q, (snap) => callback(snap.docs.map(toOrder)))
}

/**
 * Oxirgi N ta buyurtma — YAKUNLANGANLARI bilan birga. Faol ro'yxatga
 * qo'shimcha sifatida ishlatiladi, shunda qidiruvda yaqinda yetkazilgan
 * buyurtmalar ham topiladi va bugungi statistika to'g'ri chiqadi.
 */
export function subscribeRecentOrders(callback: (orders: Order[]) => void): () => void {
  const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(RECENT_WINDOW_SIZE))
  return onSnapshot(q, (snap) => callback(snap.docs.map(toOrder)))
}

/** Bitta buyurtmani real-vaqtli kuzatadi (detail panel ochiq turganda ham jonli). */
export function subscribeOrder(orderId: string, callback: (order: Order | null) => void): () => void {
  return onSnapshot(doc(db, 'orders', orderId), (snap) => {
    callback(snap.exists() ? toOrder(snap) : null)
  })
}

export function subscribeComments(orderId: string, callback: (comments: Record<string, unknown>[]) => void) {
  const q = query(collection(db, 'orders', orderId, 'comments'), orderBy('createdAt', 'desc'))
  return onSnapshot(q, (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
}

/**
 * Talab: qidiruv tugmasiga telefon raqam kiritib, aynan u raqamga tegishli
 * BARCHA buyurtmalarni (istalgan holat, istalgan vaqt) ko'rish. firestore.rules:
 * `orders/{orderId}: allow read: if isSignedIn()` — to'g'ridan-to'g'ri client
 * Firestore tenglik so'rovi. Faqat bitta tenglik filtri (`orderBy` yo'q) —
 * composite indeks shart emas; tartiblash natija olingach JS'da qilinadi.
 */
/** Mijozning barcha buyurtmalari — eng yangisi birinchi. Raqam qanday yozilgan bo'lsa ham topadi. */
export async function searchOrdersByPhone(phone: string): Promise<Order[]> {
  const last9 = phone.replace(/\D/g, '').slice(-9)
  const q = query(collection(db, 'orders'), where('phone', 'in', phoneVariants(phone)))
  const snap = await getDocs(q)
  return snap.docs
    .map(toOrder)
    .filter((o) => o.phone.replace(/\D/g, '').endsWith(last9))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

/** Yaratilgan sanasi oraliqdagi buyurtmalar (har qanday holat) — eng yangisi birinchi. */
export const RANGE_LIMIT = 1500

export function subscribeOrdersCreatedBetween(
  start: Date,
  end: Date,
  callback: (orders: Order[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, 'orders'),
    where('createdAt', '>=', Timestamp.fromDate(start)),
    where('createdAt', '<', Timestamp.fromDate(end)),
    orderBy('createdAt', 'desc'),
    limit(RANGE_LIMIT),
  )
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map(toOrder)),
    (err) => onError?.(err),
  )
}

/**
 * Bir martalik o'qish (jonli emas) — o'tgan davr bilan taqqoslash uchun:
 * u davr deyarli o'zgarmaydi, obuna ochib turishning hojati yo'q.
 */
export async function fetchOrdersCreatedBetween(start: Date, end: Date): Promise<Order[]> {
  const q = query(
    collection(db, 'orders'),
    where('createdAt', '>=', Timestamp.fromDate(start)),
    where('createdAt', '<', Timestamp.fromDate(end)),
    orderBy('createdAt', 'desc'),
    limit(RANGE_LIMIT),
  )
  const snap = await getDocs(q)
  return snap.docs.map(toOrder)
}

/** Buyurtma raqami bo'yicha (masalan "#1204" qidirilganda, ro'yxatda bo'lmasa). */
export async function findOrderByNumber(orderNumber: number): Promise<Order | null> {
  const snap = await getDocs(query(collection(db, 'orders'), where('orderNumber', '==', orderNumber), limit(1)))
  return snap.docs[0] ? toOrder(snap.docs[0]) : null
}

export interface StatusHistoryEntry {
  id: string
  fromStatus: string | null
  toStatus: string
  changedBy: string | null
  changedAt: Date | null
  note: string | null
}

export function subscribeStatusHistory(orderId: string, callback: (rows: StatusHistoryEntry[]) => void): () => void {
  const q = query(collection(db, 'orders', orderId, 'statusHistory'), orderBy('changedAt', 'asc'))
  return onSnapshot(q, (snap) =>
    callback(
      snap.docs.map((d) => {
        const x = d.data()
        return {
          id: d.id,
          fromStatus: str(x.fromStatus),
          toStatus: String(x.toStatus ?? ''),
          changedBy: str(x.changedBy),
          changedAt: tsDate(x.changedAt),
          note: str(x.note),
        }
      }),
    ),
  )
}

const GPS_PATTERN = /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/

/**
 * Yangi buyurtmani to'ldirish uchun mijozning eng so'nggi ma'lumotlari
 * ([orders] eng yangisi birinchi). GPS o'zi olingan buyurtmadagi manzil
 * bilan qaytadi: mijoz ko'chgan bo'lsa eski nuqta yangi manzilga
 * yopishib qolmasligi kerak (mobil ilovadagi CustomerResult bilan bir xil).
 */
export function customerProfile(orders: Order[]) {
  const withGps = orders.find((o) => GPS_PATTERN.test(o.gpsCoords?.trim() ?? ''))
  return {
    name: orders.map((o) => o.customerName.trim()).find(Boolean) ?? '',
    location: orders.map((o) => o.location.trim()).find(Boolean) ?? '',
    gps: withGps ? { gps: withGps.gpsCoords!.trim(), location: withGps.location.trim() } : null,
  }
}
