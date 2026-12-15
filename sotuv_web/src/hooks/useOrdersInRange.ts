import { useEffect, useState } from 'react'
import { subscribeOrdersCreatedBetween, RANGE_LIMIT, type Order } from '@/lib/orders'
import { rangeBounds, type DateRange } from '@/lib/uz-dates'

/** Qabul qilingan sanasi oraliqdagi buyurtmalar — jonli. `null` — so'ralmaydi. */
export function useOrdersInRange(range: DateRange | null) {
  const [state, setState] = useState<{ key: string; orders: Order[] | null; error: string | null }>({
    key: '',
    orders: null,
    error: null,
  })
  const key = range ? `${range.from}_${range.to}` : ''

  useEffect(() => {
    if (!range) return
    const { start, end } = rangeBounds(range)
    setState({ key, orders: null, error: null })
    return subscribeOrdersCreatedBetween(
      start,
      end,
      (orders) => setState({ key, orders, error: null }),
      () => setState({ key, orders: [], error: "Buyurtmalarni yuklab bo'lmadi" }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const current = state.key === key ? state : { orders: null, error: null }
  return {
    orders: current.orders ?? [],
    loading: !!range && current.orders === null,
    error: current.error,
    capped: (current.orders?.length ?? 0) >= RANGE_LIMIT,
  }
}
