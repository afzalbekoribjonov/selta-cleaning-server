import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchTeamActivity, type TeamActivity } from '@/lib/team'
import { describeApiError } from '@/lib/api'
import type { DateRange } from '@/lib/uz-dates'

/**
 * Jamoa ishi (server: /salesTeamActivity).
 *
 * `live` — bugun tanlangan bo'lsa `intervalMs` da bir yangilanadi, lekin
 * FAQAT sahifa ko'rinib turganda: yopiq tabda turgan panel kun bo'yi so'rov
 * yuborib Firestore o'qishlarini behuda sarflamaydi. Tabga qaytilganda
 * ma'lumot eskirgan bo'lsa darhol yangilanadi.
 */
export function useTeamActivity(range: DateRange, opts: { live?: boolean; intervalMs?: number } = {}) {
  const { live = false, intervalMs = 5 * 60_000 } = opts
  const [data, setData] = useState<TeamActivity | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const lastFetch = useRef(0)
  const key = `${range.from}_${range.to}`

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    lastFetch.current = Date.now()
    fetchTeamActivity(range)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(describeApiError(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])

  useEffect(() => {
    if (!live) return
    const refreshIfStale = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetch.current >= intervalMs) setTick((n) => n + 1)
    }
    const t = setInterval(refreshIfStale, Math.min(intervalMs, 60_000))
    document.addEventListener('visibilitychange', refreshIfStale)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', refreshIfStale)
    }
  }, [live, intervalMs, key])

  const refresh = useCallback(() => setTick((n) => n + 1), [])
  const stale = data !== null && `${data.from}_${data.to}` !== key
  return { data: stale ? null : data, loading: loading || stale, error, refresh }
}
