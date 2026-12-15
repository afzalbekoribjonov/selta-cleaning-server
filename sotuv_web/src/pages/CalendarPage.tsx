import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, CalendarClock, Inbox, MousePointerClick, X, CalendarCheck2, ListChecks } from 'lucide-react'
import { useOrdersData } from '@/lib/data-context'
import { useOrderDrawer } from '@/lib/drawer-context'
import { useOrdersInRange } from '@/hooks/useOrdersInRange'
import { useSessionState } from '@/hooks/useUi'
import type { Order } from '@/lib/orders'
import { orderAmount } from '@/lib/order-view'
import {
  addDays,
  dateKey,
  diffDays,
  formatDayKey,
  isDateKey,
  lastDayOfMonth,
  longDayLabel,
  monthLabel,
  monthRange,
  shiftMonth,
  todayKey,
  UZ_MONTHS,
  UZ_WEEKDAYS_SHORT,
  weekdayIndex,
} from '@/lib/uz-dates'
import { formatMoney, formatMoneyShort, groupDigits } from '@/lib/format'
import { cn } from '@/lib/utils'
import { EmptyState, PageHeader, Segmented } from '@/components/ui/primitives'
import { OrderCard } from '@/components/orders/OrderList'
import { Spinner } from '@/components/Spinner'

type Mode = 'due' | 'created'

/** Buyurtma qaysi kun(lar)ga tushadi: muddat — yakunlanmagan mahsulotlar muddatlari. */
function dueKeys(o: Order): string[] {
  if (o.status === 'done') return []
  if (o.serviceType === 'onsite') return o.dueDate ? [dateKey(o.dueDate)] : []
  const keys = new Set<string>()
  for (const i of o.items) if (i.status !== 'done' && i.dueDate) keys.add(dateKey(i.dueDate))
  if (keys.size === 0 && o.earliestPendingDueDate) keys.add(dateKey(o.earliestPendingDueDate))
  return [...keys]
}

export default function CalendarPage() {
  const today = todayKey()
  const [params, setParams] = useSearchParams()
  const [mode, setMode] = useSessionState<Mode>('cal.mode', 'due')
  const [month, setMonth] = useSessionState('cal.month', today.slice(0, 7))
  const [selected, setSelected] = useState<string[]>([today])
  const [multi, setMulti] = useState(false)
  const [yearOpen, setYearOpen] = useState(false)
  const { active, loading: activeLoading } = useOrdersData()
  const drawer = useOrderDrawer()

  // Bosh sahifadan: /kalendar?kun=2026-12-17
  useEffect(() => {
    const kun = params.get('kun')
    if (kun && isDateKey(kun)) {
      setMode('due')
      setMonth(kun.slice(0, 7))
      setSelected([kun])
      const next = new URLSearchParams(params)
      next.delete('kun')
      setParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const created = useOrdersInRange(mode === 'created' ? monthRange(month) : null)
  const loading = mode === 'created' ? created.loading : activeLoading

  /** Kun -> buyurtmalar. */
  const byDay = useMemo(() => {
    const map = new Map<string, Order[]>()
    const push = (k: string, o: Order) => map.set(k, [...(map.get(k) ?? []), o])
    if (mode === 'created') for (const o of created.orders) push(dateKey(o.createdAt), o)
    else for (const o of active) for (const k of dueKeys(o)) push(k, o)
    return map
  }, [mode, created.orders, active])

  const overdueCount = useMemo(
    () => (mode === 'due' ? new Set([...byDay.entries()].filter(([k]) => k < today).flatMap(([, list]) => list.map((o) => o.id))).size : 0),
    [byDay, mode, today],
  )

  const maxCount = useMemo(() => {
    let m = 1
    for (const [k, list] of byDay) if (k.startsWith(month)) m = Math.max(m, list.length)
    return m
  }, [byDay, month])

  const first = `${month}-01`
  const offset = weekdayIndex(first)
  const lastDay = Number(lastDayOfMonth(month).slice(8))
  const weeks = Math.ceil((offset + lastDay) / 7)

  const selectedOrders = useMemo(() => {
    const seen = new Map<string, Order>()
    for (const d of selected) for (const o of byDay.get(d) ?? []) seen.set(o.id, o)
    return [...seen.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  }, [selected, byDay])
  const selectedSum = selectedOrders.reduce((s, o) => s + orderAmount(o), 0)

  function tapDay(day: string, additive: boolean) {
    if (multi || additive) setSelected((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()))
    else setSelected([day])
  }

  function selectWeek(weekStart: string) {
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
    setSelected(days)
  }

  const monthTotal = useMemo(() => {
    const ids = new Set<string>()
    let sum = 0
    for (const [k, list] of byDay) {
      if (!k.startsWith(month)) continue
      for (const o of list) {
        if (ids.has(o.id)) continue
        ids.add(o.id)
        sum += orderAmount(o)
      }
    }
    return { count: ids.size, sum }
  }, [byDay, month])

  const selectionLabel =
    selected.length === 0
      ? 'Kun tanlanmagan'
      : selected.length === 1
        ? longDayLabel(selected[0])
        : selected.length === 7 && diffDays(selected[0], selected[6]) === 6
          ? `${formatDayKey(selected[0])} – ${formatDayKey(selected[6])} (hafta)`
          : `${selected.length} ta kun tanlandi`

  return (
    <div className="mx-auto max-w-[1400px] px-3 py-4 sm:px-6 sm:py-6">
      <PageHeader
        title="Kalendar"
        subtitle={mode === 'due' ? 'Faol buyurtmalarning topshirish muddatlari' : "Qabul qilingan sana bo'yicha (barcha holatlar)"}
        actions={
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { key: 'due', label: 'Muddatlar', icon: CalendarClock },
              { key: 'created', label: 'Qabul qilingan', icon: Inbox },
            ]}
          />
        }
      />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[1fr_400px]">
        <div className="rounded-2xl border border-border bg-surface p-3 shadow-sm sm:p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button onClick={() => setMonth(shiftMonth(month, -1))} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-bg" aria-label="Oldingi oy">
              <ChevronLeft size={18} />
            </button>
            <div className="relative">
              <button onClick={() => setYearOpen((v) => !v)} className="h-9 rounded-xl px-3 font-heading text-lg font-extrabold text-ink hover:bg-bg">
                {monthLabel(month)}
              </button>
              {yearOpen && (
                <div className="absolute left-0 top-11 z-20 w-72 rounded-2xl border border-border bg-surface p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <button onClick={() => setMonth(shiftMonth(month, -12))} className="rounded-lg p-1.5 hover:bg-bg" aria-label="Oldingi yil">
                      <ChevronLeft size={16} />
                    </button>
                    <span className="text-sm font-extrabold">{month.slice(0, 4)}</span>
                    <button onClick={() => setMonth(shiftMonth(month, 12))} className="rounded-lg p-1.5 hover:bg-bg" aria-label="Keyingi yil">
                      <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {UZ_MONTHS.map((name, i) => {
                      const ym = `${month.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`
                      return (
                        <button
                          key={ym}
                          onClick={() => {
                            setMonth(ym)
                            setYearOpen(false)
                          }}
                          className={cn('rounded-lg py-2 text-xs font-bold', ym === month ? 'bg-brand-primary text-white' : 'bg-bg text-ink hover:bg-brand-primary/10')}
                        >
                          {name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
            <button onClick={() => setMonth(shiftMonth(month, 1))} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-bg" aria-label="Keyingi oy">
              <ChevronRight size={18} />
            </button>
            <button
              onClick={() => {
                setMonth(today.slice(0, 7))
                setSelected([today])
              }}
              className="h-9 rounded-xl border border-border px-3 text-xs font-bold hover:bg-bg"
            >
              Bugun
            </button>
            <button
              onClick={() => setMulti((v) => !v)}
              className={cn(
                'ml-auto flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold',
                multi ? 'bg-brand-primary text-white' : 'border border-border text-ink hover:bg-bg',
              )}
              title="Bir nechta kunni belgilash (kompyuterda Ctrl bosib ham tanlash mumkin)"
            >
              <MousePointerClick size={15} />
              Ko'p tanlash
            </button>
          </div>

          <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-dark">
            <span>
              Oy bo'yicha: <b className="text-ink">{groupDigits(monthTotal.count)}</b> ta buyurtma · <b className="text-ink">{formatMoneyShort(monthTotal.sum)} so'm</b>
            </span>
            {mode === 'due' && overdueCount > 0 && <span className="font-bold text-danger">Muddati o'tgan: {overdueCount} ta</span>}
          </div>

          {loading ? (
            <Spinner className="py-24" />
          ) : (
            <div className="grid grid-cols-[22px_repeat(7,minmax(0,1fr))] gap-1 sm:grid-cols-[28px_repeat(7,minmax(0,1fr))] sm:gap-1.5">
              <div />
              {UZ_WEEKDAYS_SHORT.map((w, i) => (
                <div key={w} className={cn('pb-1 text-center text-[11px] font-extrabold uppercase', i >= 5 ? 'text-danger/70' : 'text-gray-dark')}>
                  {w}
                </div>
              ))}
              {Array.from({ length: weeks }, (_, w) => {
                const weekStart = addDays(first, w * 7 - offset)
                return [
                  <button
                    key={`w${w}`}
                    onClick={() => selectWeek(weekStart)}
                    className="flex items-center justify-center rounded-lg text-[10px] font-bold text-gray hover:bg-brand-primary/10 hover:text-brand-primary"
                    title="Butun haftani tanlash"
                  >
                    {w + 1}
                  </button>,
                  ...Array.from({ length: 7 }, (_, d) => {
                    const day = addDays(weekStart, d)
                    const inMonth = day.startsWith(month)
                    const list = byDay.get(day) ?? []
                    const count = list.length
                    const sum = list.reduce((s, o) => s + orderAmount(o), 0)
                    const isSel = selected.includes(day)
                    const isToday = day === today
                    const past = day < today
                    const heat = count ? 0.08 + (count / maxCount) * 0.32 : 0
                    const danger = mode === 'due' && past && count > 0
                    return (
                      <button
                        key={day}
                        onClick={(e) => tapDay(day, e.ctrlKey || e.metaKey || e.shiftKey)}
                        className={cn(
                          'relative flex min-h-[64px] flex-col rounded-xl border p-1.5 text-left transition-all sm:min-h-[92px] sm:p-2',
                          inMonth ? 'border-border' : 'border-transparent opacity-40',
                          isSel ? 'border-brand-primary ring-2 ring-brand-primary/40' : 'hover:border-brand-primary/40',
                        )}
                        style={{ background: count ? (danger ? `rgba(220,38,38,${heat})` : `rgba(90,20,140,${heat})`) : undefined }}
                      >
                        <span
                          className={cn(
                            'flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold',
                            isToday ? 'bg-brand-primary text-white' : d >= 5 ? 'text-danger/80' : 'text-ink',
                          )}
                        >
                          {Number(day.slice(8))}
                        </span>
                        {count > 0 && (
                          <>
                            <span className={cn('mt-auto font-heading text-sm font-extrabold sm:text-lg', danger ? 'text-danger' : 'text-brand-primary-dark')}>
                              {count}
                              <span className="ml-0.5 text-[10px] font-bold">ta</span>
                            </span>
                            <span className="hidden truncate text-[10px] font-semibold text-ink/70 sm:block">{formatMoneyShort(sum)}</span>
                          </>
                        )}
                      </button>
                    )
                  }),
                ]
              })}
            </div>
          )}
          <p className="mt-3 text-[11px] text-gray-dark">
            Maslahat: chapdagi hafta raqamini bossangiz butun hafta tanlanadi. "Ko'p tanlash" yoki Ctrl bilan bir nechta kunni belgilang.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface shadow-sm xl:sticky xl:top-4">
          <div className="flex items-start gap-3 border-b border-border p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary">
              {mode === 'due' ? <CalendarCheck2 size={19} /> : <ListChecks size={19} />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold text-ink">{selectionLabel}</p>
              <p className="text-xs text-gray-dark">
                {groupDigits(selectedOrders.length)} ta buyurtma · {formatMoney(selectedSum)}
              </p>
            </div>
            {selected.length > 1 && (
              <button onClick={() => setSelected([])} className="rounded-lg p-1.5 text-gray-dark hover:bg-bg" aria-label="Tanlovni tozalash">
                <X size={16} />
              </button>
            )}
          </div>
          {selected.length > 1 && (
            <div className="flex flex-wrap gap-1 border-b border-border px-4 py-2">
              {selected.map((d) => (
                <button key={d} onClick={() => tapDay(d, true)} className="flex items-center gap-1 rounded-full bg-brand-primary/10 px-2 py-0.5 text-[11px] font-bold text-brand-primary">
                  {formatDayKey(d)}
                  <X size={11} />
                </button>
              ))}
            </div>
          )}
          <div className="max-h-[70vh] space-y-2 overflow-y-auto p-3">
            {selectedOrders.length === 0 ? (
              <EmptyState icon={Inbox} title={selected.length ? 'Bu kunda buyurtma yo\'q' : 'Kunni tanlang'} hint={mode === 'due' ? 'Faqat yakunlanmagan buyurtmalar muddati ko\'rsatiladi' : undefined} />
            ) : (
              selectedOrders.map((o) => <OrderCard key={o.id} order={o} onOpen={() => drawer.open(o.id)} />)
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
