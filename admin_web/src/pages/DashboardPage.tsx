import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { apiPost } from '@/lib/api'
import { type Order } from '@/lib/orders'
import { runDailyActivityBackfill } from '@/lib/daily-report'
import { fetchOverview, useOverview } from '@/lib/overview'
import { daysInRange, isDateKey, todayKey, type DateRange } from '@/lib/uz-dates'
import { OrderDetailDrawer } from '@/components/orders/OrderDetailDrawer'
import { PipelineOverview } from '@/components/dashboard/PipelineOverview'
import { AttentionList } from '@/components/dashboard/AttentionList'
import { OutstandingCard } from '@/components/dashboard/OutstandingCard'
import { PeriodHeader } from '@/components/overview/PeriodHeader'
import { SalesSection } from '@/components/overview/SalesSection'
import { TeamSection } from '@/components/overview/TeamSection'
import { TrendSection } from '@/components/overview/TrendSection'
import { QuickLinks } from '@/components/overview/QuickLinks'
import { SectionHeading } from '@/components/overview/bits'
import { timeOf } from '@/components/overview/format'

const MAX_DAYS = 92

/** Manzil satridagi davr (?from=…&to=…) — tekshirilgan; bo'lmasa bugun. */
function useRangeParam(): [DateRange, (r: DateRange) => void] {
  const [params, setParams] = useSearchParams()
  const today = todayKey()
  const range = useMemo<DateRange>(() => {
    const from = params.get('from')
    const to = params.get('to') ?? from
    if (!isDateKey(from) || !isDateKey(to) || from > to || to > today) return { from: today, to: today }
    const r = { from, to }
    return daysInRange(r) > MAX_DAYS ? { from: today, to: today } : r
  }, [params, today])
  const set = useCallback(
    (r: DateRange) => {
      const next = new URLSearchParams(params)
      if (r.from === today && r.to === today) {
        next.delete('from')
        next.delete('to')
      } else {
        next.set('from', r.from)
        next.set('to', r.to)
      }
      setParams(next, { replace: false })
      window.scrollTo({ top: 0 })
    },
    [params, setParams, today],
  )
  return [range, set]
}

/**
 * Bosh sahifa — biznes egasi uchun: tanlangan kun, oy yoki oraliqning
 * savdosi, kassasi, sof foydasi, dastavchiklar qo'lidagi pul va jamoa ishi.
 * Pastda tezkor bo'limlar, kunlar kesimidagi grafik va hozirgi holat.
 */
export default function DashboardPage() {
  const [range, setRange] = useRangeParam()
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  const queryClient = useQueryClient()
  const overview = useOverview(range)
  const data = overview.data && overview.data.from === range.from && overview.data.to === range.to ? overview.data : undefined
  const stale = !data && !!overview.data

  // Bir martalik, xavfsiz (idempotent) migratsiyalar.
  useEffect(() => {
    apiPost('/adminBackfillOrderSummary', {}).catch(() => {})
    apiPost('/adminBackfillLastComment', {}).catch(() => {})
    apiPost('/adminBackfillPaymentSummary', {}).catch(() => {})
    let cancelled = false
    runDailyActivityBackfill()
      .then((didWork) => {
        if (didWork && !cancelled) queryClient.invalidateQueries({ queryKey: ['overview'] })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [queryClient])

  const refresh = useCallback(async () => {
    const fresh = await fetchOverview(range, true).catch(() => null)
    if (fresh) queryClient.setQueryData(['overview', range.from, range.to], fresh)
    queryClient.invalidateQueries({ queryKey: ['dailyTrend'] })
    queryClient.invalidateQueries({ queryKey: ['dailyReport'] })
  }, [queryClient, range])

  const shown = data ?? (stale ? overview.data : undefined)

  return (
    <div className="mx-auto max-w-[1360px] space-y-7 sm:space-y-9">
      <PeriodHeader
        range={range}
        onChange={setRange}
        updatedAt={data?.live ? timeOf(data.generatedAt) : null}
        refreshing={overview.isFetching}
        onRefresh={refresh}
      />

      {overview.isError && !shown ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] border border-danger/20 bg-danger-bg/60 px-6 py-10 text-center">
          <AlertTriangle className="text-danger" />
          <p className="font-semibold text-ink">Ko'rsatkichlarni yuklab bo'lmadi</p>
          <p className="max-w-md text-sm text-gray-dark">{(overview.error as Error)?.message ?? "Internet yoki server bilan aloqani tekshiring."}</p>
          <button onClick={() => overview.refetch()} className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white">
            <RotateCcw size={16} /> Qayta urinish
          </button>
        </div>
      ) : !shown ? (
        <DashboardSkeleton />
      ) : (
        <div className={stale ? 'pointer-events-none opacity-60 transition-opacity' : 'transition-opacity'} aria-busy={stale}>
          <div className="space-y-8 sm:space-y-10">
            <SalesSection data={shown} range={range} />
            <TeamSection data={shown} range={range} />
            <QuickLinks data={shown} />
            <TrendSection data={shown} range={range} onPickDay={(d) => setRange({ from: d, to: d })} />
          </div>
        </div>
      )}

      <section>
        <SectionHeading title="Hozirgi holat" description="Faol buyurtmalar qaysi bosqichda, nimaga e'tibor berish kerak" />
        <div className="space-y-4">
          <PipelineOverview />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <AttentionList onOpen={setSelectedOrder} />
            <OutstandingCard />
          </div>
        </div>
      </section>

      {selectedOrder && <OrderDetailDrawer order={selectedOrder} onClose={() => setSelectedOrder(null)} />}
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Yuklanmoqda">
      <div className="h-7 w-48 animate-pulse rounded-lg bg-border/60" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className={`h-[168px] animate-pulse rounded-[20px] bg-surface ${i === 2 ? 'col-span-2' : ''}`} />
        ))}
      </div>
      <div className="h-[220px] animate-pulse rounded-[24px] bg-brand-deep/15" />
    </div>
  )
}
