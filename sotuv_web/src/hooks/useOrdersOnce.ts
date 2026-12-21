import { useEffect, useState } from 'react'
import { fetchOrdersCreatedBetween, type Order } from '@/lib/orders'
import { rangeBounds, type DateRange } from '@/lib/uz-dates'

/** O'tgan davrlar deyarli o'zgarmaydi — 10 daqiqa xotirada turadi. */
const TTL_MS = 10 * 60_000
const cache = new Map<string, { at: number; orders: Order[] }>()

/**
 * Qabul qilingan sanasi oraliqdagi buyurtmalar — BIR MARTA o'qiladi (jonli
 * emas). Oldingi davr bilan taqqoslash uchun: obuna ochib turish shart emas.
 */
export function useOrdersOnce(range: DateRange | null) {
  const key = range ? `${range.from}_${range.to}` : ''
  const [state, setState] = useState<{ key: string; orders: Order[] | null; error: boolean }>({ key: '', orders: null, error: false })

  useEffect(() => {
    if (!range) return
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < TTL_MS) {
      setState({ key, orders: hit.orders, error: false })
      return
    }
    let alive = true
    setState({ key, orders: null, error: false })
    const { start, end } = rangeBounds(range)
    fetchOrdersCreatedBetween(start, end)
      .then((orders) => {
        cache.set(key, { at: Date.now(), orders })
        if (alive) setState({ key, orders, error: false })
      })
      .catch(() => alive && setState({ key, orders: [], error: true }))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const current = state.key === key ? state : { orders: null, error: false }
  return { orders: current.orders ?? [], loading: !!range && current.orders === null, error: current.error }
}
