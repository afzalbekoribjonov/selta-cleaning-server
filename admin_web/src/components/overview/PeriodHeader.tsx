import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Printer, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PeriodDialog } from '@/components/ui/PeriodPicker'
import { DailyReceiptDialog } from '@/components/dashboard/DailyReceiptDialog'
import {
  dayTitle,
  daysInRange,
  formatRange,
  monthLabel,
  monthOf,
  periodName,
  rangePresets,
  sameRange,
  shiftPeriod,
  todayKey,
  type DateRange,
} from '@/lib/uz-dates'

const QUICK = ['today', 'yesterday', 'week', 'month', 'lastMonth']

/**
 * Bosh sahifa sarlavhasi: davr nomi katta harflarda, tez tanlovlar, oldinga/
 * orqaga surish va to'liq kalendar. Tanlangan davr manzil satrida saqlanadi.
 */
export function PeriodHeader({
  range,
  onChange,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  range: DateRange
  onChange: (r: DateRange) => void
  updatedAt: string | null
  refreshing: boolean
  onRefresh: () => void
}) {
  const today = todayKey()
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const presets = useMemo(() => rangePresets(today).filter((p) => QUICK.includes(p.key)), [today])
  const prev = shiftPeriod(range, -1, today)
  const next = shiftPeriod(range, 1, today)
  const single = range.from === range.to
  const month = monthOf(range, today)
  const live = range.to >= today
  const activeKey = presets.find((p) => sameRange(p.range, range))?.key ?? null
  const customActive = activeKey === null

  // Telefonda tanlangan davr tugmasi chetda kesilib qolmasin — o'rtaga suriladi.
  const chips = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = chips.current
    const active = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !active) return
    box.scrollTo({ left: active.offsetLeft - (box.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' })
  }, [range.from, range.to])

  const title = periodName(range, today)
  const subtitle = single
    ? range.to === today || range.to === prevDay(today)
      ? dayTitle(range.to, today)
      : null
    : month
      ? `${daysInRange(range)} kun${live ? ', bugungacha' : ''}`
      : title === formatRange(range, today)
        ? `${daysInRange(range)} kun`
        : `${formatRange(range, today)}, ${daysInRange(range)} kun`

  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-heading text-[30px] font-bold leading-none tracking-tight text-ink sm:text-[38px]">{month && !single ? monthLabel(month) : title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-dark">
            {subtitle && <span className="font-medium text-ink/80">{subtitle}</span>}
            {live ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
                </span>
                Jonli{updatedAt ? `, ${updatedAt} holati` : ''}
              </span>
            ) : (
              <span>Yakunlangan davr</span>
            )}
          </p>
        </div>

        <div className="flex w-full items-center gap-1.5 sm:w-auto">
          <button
            onClick={() => prev && onChange(prev)}
            disabled={!prev}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink shadow-sm hover:bg-bg disabled:opacity-35"
            aria-label="Oldingi davr"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            onClick={() => setCalendarOpen(true)}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 sm:flex-none sm:px-3.5 text-sm font-bold text-ink shadow-sm hover:border-brand-primary/50"
            aria-haspopup="dialog"
          >
            <CalendarDays size={18} className="text-brand-primary" />
            <span>Kalendar</span>
          </button>
          <button
            onClick={() => next && onChange(next)}
            disabled={!next}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink shadow-sm hover:bg-bg disabled:opacity-35"
            aria-label="Keyingi davr"
          >
            <ChevronRight size={20} />
          </button>
          <button
            onClick={onRefresh}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-gray-dark shadow-sm hover:bg-bg hover:text-ink"
            aria-label="Yangilash"
            title="Yangilash"
          >
            <RefreshCw size={18} className={cn(refreshing && 'animate-spin')} />
          </button>
          {single && (
            <button
              onClick={() => setReceiptOpen(true)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-gray-dark shadow-sm hover:bg-bg hover:text-ink"
              aria-label="Kunlik hisobot cheki"
              title="Kunlik hisobot cheki"
            >
              <Printer size={18} />
            </button>
          )}
        </div>
      </div>

      <div ref={chips} className="no-scrollbar relative -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Tez tanlov">
        {presets.map((p) => {
          // Bir xil davrga to'g'ri keladigan bir nechta tanlovdan faqat birinchisi belgilanadi
          // (masalan dushanba kuni "Bugun" va "Shu hafta" bir xil).
          const active = activeKey === p.key
          return (
            <button
              key={p.key}
              onClick={() => onChange(p.range)}
              aria-pressed={active}
              className={cn(
                'h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors',
                active ? 'border-brand-primary bg-brand-primary text-white shadow-sm' : 'border-border bg-surface text-ink hover:border-brand-primary/40',
              )}
            >
              {p.label}
            </button>
          )
        })}
        <button
          onClick={() => setCalendarOpen(true)}
          aria-pressed={customActive}
          className={cn(
            'flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors',
            customActive ? 'border-brand-primary bg-brand-primary text-white shadow-sm' : 'border-dashed border-brand-primary/50 bg-surface text-brand-primary hover:bg-brand-primary/5',
          )}
        >
          <CalendarDays size={15} />
          {customActive ? formatRange(range, today) : 'Boshqa sana'}
        </button>
      </div>

      {calendarOpen && (
        <PeriodDialog
          value={range}
          onClose={() => setCalendarOpen(false)}
          onPick={(r) => {
            setCalendarOpen(false)
            onChange(r)
          }}
        />
      )}
      {receiptOpen && <DailyReceiptDialog date={range.to} onClose={() => setReceiptOpen(false)} />}
    </header>
  )
}

function prevDay(key: string): string {
  const d = new Date(`${key}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}
