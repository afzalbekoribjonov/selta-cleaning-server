import { useCallback, useSyncExternalStore } from 'react'
import { subscribeOrderSources, type OrderSource } from '@/lib/order-sources'

// Manbalar ro'yxati kichik va kam o'zgaradi: butun sayt uchun bitta obuna
// yetarli (buyurtma oynasi har ochilganda qayta obuna bo'lmasin).
let current: OrderSource[] | null = null
let started = false
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!started) {
    started = true
    subscribeOrderSources((next) => {
      current = next
      listeners.forEach((l) => l())
    })
  }
  return () => {
    listeners.delete(listener)
  }
}

const snapshot = () => current

export function useOrderSources() {
  const sources = useSyncExternalStore(subscribe, snapshot)
  const nameOf = useCallback(
    (id: string | null | undefined) => (id ? (sources?.find((s) => s.id === id)?.name ?? id) : ''),
    [sources],
  )
  return { sources: sources ?? [], loading: sources === null, nameOf }
}
