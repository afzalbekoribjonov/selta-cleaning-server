import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, BarChart3, Table2, UserRoundPen } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { useStaff } from '@/lib/data-context'
import { useProfile } from '@/lib/profile-context'
import { useOrdersInRange } from '@/hooks/useOrdersInRange'
import { useOrdersOnce } from '@/hooks/useOrdersOnce'
import { useProducts } from '@/hooks/useProducts'
import { useNow, useSessionState } from '@/hooks/useUi'
import { addDays, dateKey, formatRange, sameRange, todayKey, weekdayIndex, type DateRange } from '@/lib/uz-dates'
import { elapsedDays, placeOf, previousRange, productBreakdown, rankManagers, summarizeSales } from '@/lib/sales-stats'
import { RANGE_LIMIT } from '@/lib/orders'
import { formatAmount } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Card, CardHeader } from '@/components/ui/primitives'
import { DatePicker } from '@/components/ui/DatePicker'
import { QuotaHero } from '@/components/dashboard/QuotaHero'
import { DayOrders, ProductBreakdown, StatStrip } from '@/components/dashboard/PeriodStats'
import { DailyChart, DailyTable } from '@/components/dashboard/DailyChart'
import { Leaderboard } from '@/components/dashboard/Leaderboard'
import { WorkOverview } from '@/components/dashboard/WorkOverview'

type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'custom'

const PRESETS: { key: Exclude<Preset, 'custom'>; label: string }[] = [
  { key: 'today', label: 'Bugun' },
  { key: 'yesterday', label: 'Kecha' },
  { key: 'week', label: 'Shu hafta' },
  { key: 'month', label: 'Shu oy' },
]

/** Statistika uchun eng uzun davr — 3 oy (bitta jonli so'rov chegarasida). */
const MAX_PERIOD_DAYS = 93

function presetRange(preset: Exclude<Preset, 'custom'>, today: string): DateRange {
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) }
    case 'week':
      return { from: addDays(today, -weekdayIndex(today)), to: today }
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today }
  }
}

function comparison(preset: Preset, range: DateRange): { range: DateRange; label: string } {
  if (preset === 'today') return { range: presetRange('yesterday', todayKey()), label: 'Kecha' }
  if (preset === 'week') return { range: { from: addDays(range.from, -7), to: addDays(range.to, -7) }, label: "O'tgan hafta" }
  if (preset === 'month') return { range: previousRange(range), label: "O'tgan oy" }
  if (range.from === range.to) return { range: previousRange(range), label: 'Oldingi kun' }
  return { range: previousRange(range), label: 'Oldingi davr' }
}

export default function DashboardPage() {
  const { claims } = useAuth()
  const me = claims?.employeeId ?? ''
  const profile = useProfile()
  const { staff, staffById } = useStaff()
  const { products } = useProducts()
  const navigate = useNavigate()
  useNow(60_000)
  const today = todayKey()
  const limit = profile.dailyLimit

  const [period, setPeriod] = useSessionState<{ preset: Preset; range: DateRange }>('dash:period', {
    preset: 'today',
    range: { from: today, to: today },
  })
  const range = useMemo(() => (period.preset === 'custom' ? period.range : presetRange(period.preset, today)), [period, today])
  const todayRange = useMemo(() => ({ from: today, to: today }), [today])
  const isTodayRange = sameRange(range, todayRange)
  const singleDay = range.from === range.to

  // Jonli: bugun (bosh qism uchun doim) va tanlangan davr (bugun bo'lsa — o'sha obuna).
  const todayData = useOrdersInRange(todayRange)
  const periodData = useOrdersInRange(isTodayRange ? null : range)
  const current = isTodayRange ? todayData : periodData
  const compare = useMemo(() => comparison(period.preset, range), [period.preset, range])
  const prevData = useOrdersOnce(compare.range)

  const managerIds = useMemo(() => {
    const ids = new Set(staff.filter((s) => s.department === 'dispatcher' && s.active).map((s) => s.id))
    if (me) ids.add(me)
    return ids
  }, [staff, me])

  const person = useMemo(
    () => (id: string) => {
      if (id === me) return { name: profile.name || 'Siz', photoUrl: profile.photoUrl }
      const s = staffById.get(id)
      return { name: s?.displayName || s?.fullName || "Noma'lum xodim", photoUrl: s?.photoUrl ?? null }
    },
    [me, profile.name, profile.photoUrl, staffById],
  )
  const nameOf = (id: string) => person(id).name

  // --- Bugun (bosh qism) ---
  const todaySummary = useMemo(() => summarizeSales(todayData.orders, todayRange, limit, managerIds), [todayData.orders, todayRange, limit, managerIds])
  const todayRanked = rankManagers(todaySummary.managers, nameOf)
  const myToday = useMemo(
    () => todayData.orders.filter((o) => o.createdBy === me).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    [todayData.orders, me],
  )

  // --- Tanlangan davr ---
  const summary = useMemo(() => summarizeSales(current.orders, range, limit, managerIds), [current.orders, range, limit, managerIds])
  const ranked = rankManagers(summary.managers, nameOf)
  const mine = summary.managers.find((m) => m.id === me) ?? null
  const prevMine = useMemo(() => {
    if (prevData.loading || prevData.error) return null
    return prevData.orders.filter((o) => o.createdBy === me && dateKey(o.createdAt) >= compare.range.from && dateKey(o.createdAt) <= compare.range.to).length
  }, [prevData, me, compare.range])
  const catalog = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products])
  const productRows = useMemo(() => productBreakdown(current.orders, range, me, (id) => catalog.get(id)), [current.orders, range, me, catalog])
  const myDayOrders = useMemo(
    () => current.orders.filter((o) => o.createdBy === me).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    [current.orders, me],
  )
  const chartDays = useMemo(() => elapsedDays(range, today).map((key) => ({ key, count: mine?.perDay[key] ?? 0 })), [range, today, mine])

  const firstName = profile.profile.firstName ?? (profile.loginName.split(/\s+/)[1] || profile.loginName.split(/\s+/)[0] || '')

  return (
    <div className="@container mx-auto max-w-[1400px] space-y-6 px-3 py-4 sm:px-6 sm:py-6">
      <QuotaHero
        firstName={firstName}
        limit={limit}
        myToday={myToday}
        loading={todayData.loading}
        place={placeOf(todayRanked, me)}
        managers={todayRanked.length}
        teamAverage={todayRanked.length ? Math.round((todayRanked.reduce((s, m) => s + m.orders, 0) / todayRanked.length) * 10) / 10 : 0}
        teamTotal={todaySummary.totalOrders}
      />

      {!profile.loading && !profile.complete && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning-bg px-4 py-3">
          <UserRoundPen size={18} className="shrink-0 text-[#B45309]" />
          <p className="min-w-0 flex-1 basis-[240px] text-sm text-ink">
            <b>Profilingiz to'liq emas.</b> Ism-familiya, tug'ilgan sana, jins va rasmingizni kiriting.
            {profile.missing.length < 4 && ` Yetishmayapti: ${profile.missing.length} ta.`}
          </p>
          <button
            onClick={() => navigate('/profil')}
            className="h-9 shrink-0 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-ink/85"
          >
            Profilni to'ldirish
          </button>
        </div>
      )}

      <section aria-labelledby="my-stats" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id="my-stats" className="font-heading text-lg font-extrabold text-ink sm:text-xl">
              Mening natijalarim
            </h2>
            <p className="mt-0.5 text-sm text-gray-dark">
              <b className="font-bold text-ink">{formatRange(range)}</b>: siz qabul qilgan buyurtmalar
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="flex max-w-full overflow-x-auto rounded-xl bg-surface p-1 shadow-sm ring-1 ring-border [scrollbar-width:none]" role="group" aria-label="Tez tanlov">
              {PRESETS.map((p) => (
                <button
                  key={p.key}
                  onClick={() => setPeriod({ preset: p.key, range: presetRange(p.key, today) })}
                  aria-pressed={period.preset === p.key}
                  className={cn(
                    'shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-bold transition-colors',
                    period.preset === p.key ? 'bg-brand-primary text-white shadow-sm' : 'text-gray-dark hover:text-ink',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <DatePicker
              value={range}
              onChange={(r) => r && setPeriod({ preset: 'custom', range: r })}
              maxDays={MAX_PERIOD_DAYS}
              title="Davrni tanlang"
            />
          </div>
        </div>

        {current.capped && (
          <p className="flex items-center gap-2 rounded-xl bg-warning-bg px-3.5 py-2 text-xs font-bold text-[#B45309]">
            <AlertTriangle size={14} />
            Davr juda katta — faqat oxirgi {RANGE_LIMIT} ta buyurtma hisoblandi. Qisqaroq davr tanlang.
          </p>
        )}
        {current.error && (
          <p className="rounded-xl bg-danger-bg px-3.5 py-2 text-xs font-bold text-danger">{current.error}</p>
        )}

        <StatStrip stats={mine} previous={prevMine} previousLabel={compare.label} loading={current.loading} />

        <div className={cn('grid grid-cols-1 gap-5 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]', !singleDay && '@4xl:items-start')}>
          {singleDay ? (
            <DayOrders orders={myDayOrders} isToday={range.from === today} loading={current.loading} />
          ) : (
            <QuotaChartCard days={chartDays} limit={limit} daysMet={mine?.daysMet ?? 0} activeDays={mine?.activeDays ?? 0} orders={mine?.orders ?? 0} loading={current.loading} />
          )}
          <ProductBreakdown rows={productRows} loading={current.loading} />
        </div>

        <Leaderboard
          ranked={ranked}
          meId={me}
          person={person}
          limit={limit}
          singleDay={singleDay}
          periodLabel={formatRange(range)}
          otherOrders={summary.otherOrders}
          totalOrders={summary.totalOrders}
        />
      </section>

      <WorkOverview />
    </div>
  )
}

function QuotaChartCard({
  days,
  limit,
  daysMet,
  activeDays,
  orders,
  loading,
}: {
  days: { key: string; count: number }[]
  limit: number
  daysMet: number
  activeDays: number
  orders: number
  loading: boolean
}) {
  const [table, setTable] = useState(false)
  const avg = activeDays ? Math.round((orders / activeDays) * 10) / 10 : 0
  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={BarChart3}
        title="Kunlik reja bajarilishi"
        subtitle={
          loading
            ? 'Yuklanmoqda…'
            : activeDays
              ? `${activeDays} ish kunidan ${daysMet} tasida reja bajarildi, kuniga o'rtacha ${formatAmount(avg)} ta`
              : 'Bu davrda buyurtma qabul qilinmagan'
        }
        action={
          <button
            onClick={() => setTable(!table)}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-bold text-gray-dark hover:border-brand-primary/40 hover:text-ink"
            aria-pressed={table}
          >
            {table ? <BarChart3 size={14} /> : <Table2 size={14} />}
            {table ? 'Grafik' : 'Jadval'}
          </button>
        }
      />
      <div className="flex-1 px-3 pb-3 pt-4 sm:px-5 sm:pb-4">
        {loading ? (
          <div className="h-[210px] animate-pulse rounded-xl bg-bg" />
        ) : table ? (
          <DailyTable days={days} limit={limit} />
        ) : (
          <DailyChart days={days} limit={limit} />
        )}
        <p className="mt-2 text-[11px] text-gray-dark">Ish kuni — kamida bitta buyurtma qabul qilingan kun.</p>
      </div>
    </Card>
  )
}
