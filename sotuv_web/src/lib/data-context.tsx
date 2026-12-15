import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { subscribeActiveOrders, subscribeRecentOrders, type Order } from './orders'
import { loadStaff, type StaffMember } from './team'
import { useAuth } from './auth-context'

/**
 * Butun sayt uchun BITTA jonli obuna: faol buyurtmalar (holat bo'yicha, to'liq)
 * va oxirgi 150 ta buyurtma (yakunlanganlari bilan). Sahifalar almashganda
 * obuna qayta ochilmaydi — Firestore o'qishlari tejaladi va ro'yxat darhol
 * ko'rinadi.
 */
interface OrdersData {
  /** Faol + oxirgilar, takrorlanmagan, eng yangisi birinchi. */
  orders: Order[]
  active: Order[]
  byId: Map<string, Order>
  loading: boolean
  /** Saytni ochgandan keyin boshqalar yaratgan yangi buyurtmalar (bildirishnoma uchun). */
  fresh: Order[]
  dismissFresh: (id?: string) => void
}

interface StaffData {
  staff: StaffMember[]
  staffById: Map<string, StaffMember>
  nameOf: (id: string | null | undefined, fallback?: string) => string
}

const OrdersContext = createContext<OrdersData | null>(null)
const StaffContext = createContext<StaffData | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const { user, claims } = useAuth()
  const [active, setActive] = useState<Order[] | null>(null)
  const [recent, setRecent] = useState<Order[] | null>(null)
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [fresh, setFresh] = useState<Order[]>([])
  const seen = useRef<Set<string> | null>(null)
  const myId = claims?.employeeId ?? null

  useEffect(() => {
    if (!user) return
    const a = subscribeActiveOrders(setActive)
    const r = subscribeRecentOrders(setRecent)
    loadStaff()
      .then(setStaff)
      .catch(() => {})
    return () => {
      a()
      r()
    }
  }, [user])

  const orders = useMemo(() => {
    const byId = new Map<string, Order>()
    for (const o of active ?? []) byId.set(o.id, o)
    for (const o of recent ?? []) if (!byId.has(o.id)) byId.set(o.id, o)
    return [...byId.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  }, [active, recent])

  // Yangi buyurtma bildirishnomasi: birinchi yuklanishdagilar "ko'rilgan"
  // deb olinadi, keyin paydo bo'lgan va boshqa xodim ochganlari ko'rsatiladi.
  useEffect(() => {
    if (active === null) return
    if (seen.current === null) {
      seen.current = new Set(orders.map((o) => o.id))
      return
    }
    const added = orders.filter((o) => !seen.current!.has(o.id))
    if (added.length === 0) return
    for (const o of added) seen.current.add(o.id)
    const foreign = added.filter((o) => o.createdBy !== myId && Date.now() - o.createdAt.getTime() < 10 * 60_000)
    if (foreign.length > 0) setFresh((prev) => [...foreign, ...prev].slice(0, 4))
  }, [orders, active, myId])

  const ordersValue = useMemo<OrdersData>(
    () => ({
      orders,
      active: active ?? [],
      byId: new Map(orders.map((o) => [o.id, o])),
      loading: active === null,
      fresh,
      dismissFresh: (id) => setFresh((prev) => (id ? prev.filter((o) => o.id !== id) : [])),
    }),
    [orders, active, fresh],
  )

  const staffValue = useMemo<StaffData>(() => {
    const staffById = new Map(staff.map((s) => [s.id, s]))
    return {
      staff,
      staffById,
      nameOf: (id, fallback = '—') => (id ? (staffById.get(id)?.fullName ?? fallback) : fallback),
    }
  }, [staff])

  return (
    <OrdersContext.Provider value={ordersValue}>
      <StaffContext.Provider value={staffValue}>{children}</StaffContext.Provider>
    </OrdersContext.Provider>
  )
}

export function useOrdersData(): OrdersData {
  const ctx = useContext(OrdersContext)
  if (!ctx) throw new Error('useOrdersData must be used within DataProvider')
  return ctx
}

export function useStaff(): StaffData {
  const ctx = useContext(StaffContext)
  if (!ctx) throw new Error('useStaff must be used within DataProvider')
  return ctx
}
