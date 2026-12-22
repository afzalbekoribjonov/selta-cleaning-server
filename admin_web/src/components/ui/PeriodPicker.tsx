import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { UZ_MONTHS_FULL } from '@/lib/date-utils'
import { useEscapeClose } from '@/hooks/useEscapeClose'
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock'
import {
  addDays,
  daysInRange,
  formatRange,
  lastDayOfMonth,
  monthLabel,
  monthOf,
  monthRange,
  rangePresets,
  sameRange,
  shiftMonth,
  todayKey,
  weekdayIndex,
  type DateRange,
} from '@/lib/uz-dates'

const WEEKDAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya']

/**
 * Davr tanlagich: tugma + o'zbekcha kalendar. Bitta kun, istalgan oraliq
 * yoki butun oy; tez tanlovlar (Bugun, Kecha, Shu hafta, Shu oy …) bir
 * bosishda qo'llanadi. Kelajak kunlari tanlanmaydi.
 */
export function PeriodPicker({
  value,
  onChange,
  maxDays = 92,
  className,
}: {
  value: DateRange
  onChange: (range: DateRange) => void
  maxDays?: number
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const days = daysInRange(value)
  const isMonth = monthOf(value) !== null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'group flex h-11 min-w-0 max-w-full items-center gap-2 rounded-xl border border-border bg-surface pl-3 pr-2.5 text-sm font-bold text-ink shadow-sm transition-colors hover:border-brand-primary/50',
          className,
        )}
        aria-haspopup="dialog"
      >
        <CalendarDays size={17} className="shrink-0 text-brand-primary" />
        <span className="min-w-0 truncate">{formatRange(value)}</span>
        {!isMonth && days > 1 && <span className="shrink-0 text-xs font-semibold text-gray-dark">{days} kun</span>}
        <ChevronDown size={16} className="shrink-0 text-gray-dark transition-transform group-hover:translate-y-px" />
      </button>
      {open && (
        <PeriodDialog
          value={value}
          maxDays={maxDays}
          onClose={() => setOpen(false)}
          onPick={(r) => {
            setOpen(false)
            if (!sameRange(r, value)) onChange(r)
          }}
        />
      )}
    </>
  )
}

/**
 * Bitta sana yoki oy maydoni — brauzerning (inglizcha) `type="date"` o'rniga
 * shu o'zbekcha kalendar. Qiymat: kun — "2026-12-22", oy — "2026-12".
 */
export function DateField({
  value,
  onChange,
  pick = 'day',
  allowFuture = false,
  className,
  label,
}: {
  value: string
  onChange: (value: string) => void
  pick?: 'day' | 'month'
  allowFuture?: boolean
  className?: string
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const range = pick === 'month' ? { from: `${value}-01`, to: lastDayOfMonth(value) } : { from: value, to: value }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={label}
        className={cn(
          'flex h-11 min-w-0 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-bold text-ink transition-colors hover:border-brand-primary/50',
          className,
        )}
      >
        <CalendarDays size={17} className="shrink-0 text-brand-primary" />
        <span className="min-w-0 flex-1 truncate text-left">{pick === 'month' ? monthLabel(value) : formatRange(range)}</span>
        <ChevronDown size={16} className="shrink-0 text-gray-dark" />
      </button>
      {open && (
        <PeriodDialog
          value={range}
          pick={pick}
          allowFuture={allowFuture}
          onClose={() => setOpen(false)}
          onPick={(r) => {
            setOpen(false)
            onChange(pick === 'month' ? r.from.slice(0, 7) : r.from)
          }}
        />
      )}
    </>
  )
}

/** Kalendar oynasi — telefonda pastdan chiqadigan varaq, kompyuterda markazda. */
export function PeriodDialog({
  value,
  maxDays = 92,
  pick = 'range',
  allowFuture = false,
  onClose,
  onPick,
}: {
  value: DateRange
  maxDays?: number
  /** `day`/`month` — bitta bosishda tanlanadi (oraliq va pastki tugmalarsiz). */
  pick?: 'range' | 'day' | 'month'
  allowFuture?: boolean
  onClose: () => void
  onPick: (range: DateRange) => void
}) {
  useEscapeClose(onClose)
  useBodyScrollLock()
  const today = todayKey()
  const presets = useMemo(
    () => (pick === 'range' ? rangePresets(today) : pick === 'day' ? rangePresets(today).filter((p) => p.key === 'today' || p.key === 'yesterday') : []),
    [today, pick],
  )
  const [month, setMonth] = useState(value.to.slice(0, 7))
  const [mode, setMode] = useState<'days' | 'months'>(pick === 'month' || (pick === 'range' && monthOf(value)) ? 'months' : 'days')
  const [start, setStart] = useState<string | null>(value.from)
  const [end, setEnd] = useState<string | null>(value.to)
  const [hover, setHover] = useState<string | null>(null)

  const currentMonth = today.slice(0, 7)
  const lastMonth = allowFuture ? '2099-12' : currentMonth
  const year = month.slice(0, 4)

  const selection: DateRange | null = start ? { from: start, to: end ?? start } : null
  const tooLong = selection ? daysInRange(selection) > maxDays : false

  function tapDay(day: string) {
    if (pick === 'day') return onPick({ from: day, to: day })
    if (!start || end) {
      setStart(day)
      setEnd(null)
    } else if (day < start) {
      setEnd(start)
      setStart(day)
    } else {
      setEnd(day)
    }
  }

  const previewEnd = start && !end && hover ? hover : (end ?? start)
  const lo = start && previewEnd ? (start < previewEnd ? start : previewEnd) : null
  const hi = start && previewEnd ? (start < previewEnd ? previewEnd : start) : null

  const first = `${month}-01`
  const offset = weekdayIndex(first)
  const lastDay = Number(lastDayOfMonth(month).slice(8))
  const cells = Math.ceil((offset + lastDay) / 7) * 7

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-brand-deep/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Davrni tanlang"
    >
      <div className="flex max-h-[94dvh] w-full animate-[sheet-up_220ms_cubic-bezier(.2,.8,.2,1)] flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-2xl sm:max-w-[720px] sm:animate-[pop-in_160ms_ease-out] sm:rounded-[28px]">
        <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-border sm:hidden" />
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-3 sm:pt-5">
          <div className="min-w-0">
            <h2 className="font-heading text-xl font-bold text-ink">{pick === 'day' ? 'Kunni tanlang' : pick === 'month' ? 'Oyni tanlang' : 'Davrni tanlang'}</h2>
            {pick === 'range' && <p className="mt-0.5 text-sm text-gray-dark">Bitta kun, bir necha kun yoki butun oy</p>}
          </div>
          <button onClick={onClose} className="-mr-2 flex h-11 w-11 items-center justify-center rounded-xl text-gray-dark hover:bg-bg hover:text-ink" aria-label="Yopish">
            <X size={22} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* Tez tanlovlar */}
          <div className={cn('no-scrollbar flex gap-2 overflow-x-auto px-5 pb-3 sm:flex-wrap', presets.length === 0 && 'hidden')}>
            {presets.map((p) => {
              const active = sameRange(p.range, value)
              return (
                <button
                  key={p.key}
                  onClick={() => onPick(p.range)}
                  className={cn(
                    'h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors',
                    active
                      ? 'border-brand-primary bg-brand-primary text-white'
                      : 'border-border bg-surface text-ink hover:border-brand-primary/40 hover:bg-brand-primary/5',
                  )}
                >
                  {p.label}
                </button>
              )
            })}
          </div>

          <div className="border-t border-border px-4 pb-4 pt-4 sm:px-6">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className={cn('flex w-full rounded-xl bg-bg p-1 sm:w-auto', pick !== 'range' && 'hidden')} role="tablist" aria-label="Ko'rinish">
                {(['days', 'months'] as const).map((m) => (
                  <button
                    key={m}
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => setMode(m)}
                    className={cn(
                      'h-9 flex-1 rounded-lg px-3.5 text-sm font-bold transition-colors sm:flex-none',
                      mode === m ? 'bg-surface text-brand-primary shadow-sm' : 'text-gray-dark hover:text-ink',
                    )}
                  >
                    {m === 'days' ? 'Kunlar' : 'Oylar'}
                  </button>
                ))}
              </div>
              <div className="flex w-full items-center justify-between gap-1 sm:ml-auto sm:w-auto">
                <button
                  onClick={() => setMonth(shiftMonth(month, mode === 'days' ? -1 : -12))}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-border text-ink hover:bg-bg"
                  aria-label={mode === 'days' ? 'Oldingi oy' : 'Oldingi yil'}
                >
                  <ChevronLeft size={19} />
                </button>
                <span className="min-w-[8.5rem] px-1 text-center font-heading text-base font-bold text-ink">
                  {mode === 'days' ? monthLabel(month) : year}
                </span>
                <button
                  onClick={() => {
                    const next = shiftMonth(month, mode === 'days' ? 1 : 12)
                    setMonth(next > lastMonth ? lastMonth : next)
                  }}
                  disabled={mode === 'days' ? month >= lastMonth : year >= lastMonth.slice(0, 4)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-border text-ink hover:bg-bg disabled:opacity-30"
                  aria-label={mode === 'days' ? 'Keyingi oy' : 'Keyingi yil'}
                >
                  <ChevronRight size={19} />
                </button>
              </div>
            </div>

            {mode === 'months' ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {UZ_MONTHS_FULL.map((name, i) => {
                  const ym = `${year}-${String(i + 1).padStart(2, '0')}`
                  const future = ym > lastMonth
                  const active = pick === 'month' ? value.from.slice(0, 7) === ym : monthOf(value) === ym
                  return (
                    <button
                      key={ym}
                      disabled={future}
                      onClick={() => onPick(monthRange(ym, today))}
                      className={cn(
                        'h-14 rounded-2xl border text-[15px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-30',
                        active ? 'border-brand-primary bg-brand-primary text-white' : 'border-border bg-surface text-ink hover:border-brand-primary/40 hover:bg-brand-primary/5',
                        ym === currentMonth && !active && 'border-brand-primary/50',
                      )}
                    >
                      {name}
                    </button>
                  )
                })}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-7 text-center text-xs font-bold text-gray-dark">
                  {WEEKDAYS.map((w, i) => (
                    <div key={w} className={cn('py-1.5', i === 6 && 'text-danger/80')}>
                      {w}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7" onMouseLeave={() => setHover(null)}>
                  {Array.from({ length: cells }, (_, i) => {
                    const n = i - offset + 1
                    if (n < 1 || n > lastDay) return <div key={i} className="h-12" />
                    const day = addDays(first, n - 1)
                    const future = !allowFuture && day > today
                    const inRange = lo !== null && hi !== null && day >= lo && day <= hi
                    const isEdge = day === lo || day === hi
                    const col = i % 7
                    return (
                      <div
                        key={i}
                        className={cn(
                          'flex h-12 items-center justify-center',
                          inRange && lo !== hi && 'bg-brand-primary/10',
                          inRange && (day === lo || col === 0) && 'rounded-l-full',
                          inRange && (day === hi || col === 6) && 'rounded-r-full',
                        )}
                      >
                        <button
                          disabled={future}
                          onClick={() => tapDay(day)}
                          onMouseEnter={() => setHover(day)}
                          className={cn(
                            'flex h-11 w-11 items-center justify-center rounded-full text-[15px] font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:text-gray/50',
                            isEdge ? 'bg-brand-primary font-bold text-white shadow-sm' : 'text-ink hover:bg-brand-primary/15',
                            day === today && !isEdge && 'ring-2 ring-inset ring-brand-primary/50',
                          )}
                          aria-label={day}
                          aria-pressed={isEdge}
                        >
                          {n}
                        </button>
                      </div>
                    )
                  })}
                </div>
                <button
                  onClick={() => onPick(monthRange(month, today))}
                  hidden={pick !== 'range'}
                  className="mt-3 h-11 w-full rounded-xl border border-dashed border-brand-primary/40 text-sm font-bold text-brand-primary hover:bg-brand-primary/5"
                >
                  Butun oy: {monthLabel(month)}
                </button>
              </>
            )}
          </div>
        </div>

        {pick === 'range' && mode === 'days' && (
          <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:pb-4">
            <div className="min-w-0 flex-1 basis-48 text-sm">
              {tooLong ? (
                <span className="font-bold text-danger">Oraliq {maxDays} kundan oshmasin</span>
              ) : selection ? (
                <>
                  <span className="font-heading text-base font-bold text-ink">{formatRange(selection, today)}</span>
                  <span className="ml-1.5 font-semibold text-gray-dark">{daysInRange(selection)} kun</span>
                  {!end && <span className="block text-xs text-gray-dark">Oxirgi kunni tanlang yoki shu kunning o'zini oling</span>}
                </>
              ) : (
                <span className="text-gray-dark">Boshlanish kunini tanlang</span>
              )}
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <button onClick={onClose} className="h-12 flex-1 whitespace-nowrap rounded-xl px-2 text-sm font-bold text-gray-dark hover:bg-bg sm:h-11 sm:flex-none sm:px-4">
                Bekor qilish
              </button>
              <button
                disabled={!selection || tooLong}
                onClick={() => selection && onPick(selection)}
                className="h-12 flex-[2] rounded-xl bg-brand-primary px-6 text-sm font-bold text-white shadow-sm hover:bg-brand-primary-dark disabled:opacity-40 sm:h-11 sm:flex-none"
              >
                Ko'rsatish
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
