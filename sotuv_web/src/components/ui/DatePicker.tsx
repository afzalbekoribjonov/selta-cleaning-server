import { useCallback, useMemo, useState } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useEscapeClose } from '@/hooks/useUi'
import {
  addDays,
  daysInRange,
  formatRange,
  futurePresets,
  lastDayOfMonth,
  monthLabel,
  monthRange,
  pastPresets,
  sameRange,
  shiftMonth,
  todayKey,
  UZ_MONTHS,
  UZ_WEEKDAYS_SHORT,
  weekRange,
  weekdayIndex,
  type DateRange,
  type RangePreset,
} from '@/lib/uz-dates'

type Mode = 'day' | 'range' | 'week' | 'month'

const MODES: { key: Mode; label: string }[] = [
  { key: 'day', label: 'Kun' },
  { key: 'range', label: 'Oraliq' },
  { key: 'week', label: 'Hafta' },
  { key: 'month', label: 'Oy' },
]

export interface DatePickerProps {
  value: DateRange | null
  onChange: (range: DateRange | null) => void
  /** Kelajak kunlari (muddat filtri uchun). Sukut bo'yicha — faqat bugungacha. */
  allowFuture?: boolean
  /** Eng uzun oraliq (kun). */
  maxDays?: number
  /** "Tozalash" — qiymatsiz (filtr o'chiq) holatga qaytish. */
  clearable?: boolean
  placeholder?: string
  /** Kun bo'yicha belgilar (masalan, shu kuni nechta buyurtma). */
  marks?: Record<string, number>
  title?: string
  className?: string
  size?: 'md' | 'sm'
}

/**
 * O'zbekcha kalendar: bitta kun, istalgan oraliq, butun hafta yoki oy; tez
 * tanlovlar (Bugun, Kecha, Shu hafta, Oxirgi 30 kun …), oy/yil bo'yicha tez
 * o'tish, bugungi kun belgisi, dam olish kunlari ajratilgan, kun ostida
 * buyurtmalar soni. Telefonda pastdan chiqadigan oyna.
 */
export function DatePicker({
  value,
  onChange,
  allowFuture = false,
  maxDays = 366,
  clearable = false,
  placeholder = 'Sanani tanlang',
  marks,
  title = 'Sanani tanlang',
  className,
  size = 'md',
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const days = value ? daysInRange(value) : 0
  const close = useCallback(() => setOpen(false), [])

  return (
    <>
      <div className={cn('relative inline-flex min-w-0 max-w-full', className)}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            'group flex min-w-0 max-w-full items-center gap-2 rounded-xl border bg-surface pl-3 text-sm font-bold shadow-sm transition-colors',
            size === 'sm' ? 'h-9' : 'h-10',
            value ? 'border-brand-primary/40 text-ink' : 'border-border text-gray-dark',
            clearable && value ? 'pr-9' : 'pr-2.5',
            'hover:border-brand-primary/60',
          )}
          aria-haspopup="dialog"
        >
          <CalendarDays size={16} className="shrink-0 text-brand-primary" />
          <span className="min-w-0 truncate">{value ? formatRange(value) : placeholder}</span>
          {value && days > 1 && <span className="shrink-0 text-xs font-semibold text-gray-dark">· {days} kun</span>}
          {!(clearable && value) && <ChevronDown size={16} className="shrink-0 text-gray-dark" />}
        </button>
        {clearable && value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-gray-dark hover:bg-bg hover:text-danger"
            aria-label="Sanani tozalash"
          >
            <X size={14} />
          </button>
        )}
      </div>
      {open && (
        <CalendarDialog
          title={title}
          value={value}
          allowFuture={allowFuture}
          maxDays={maxDays}
          clearable={clearable}
          marks={marks}
          onClose={close}
          onPick={(r) => {
            setOpen(false)
            if (!sameRange(r, value) || (r === null) !== (value === null)) onChange(r)
          }}
        />
      )}
    </>
  )
}

function initialMode(value: DateRange | null): Mode {
  if (!value) return 'day'
  if (value.from === value.to) return 'day'
  if (sameRange(value, weekRange(value.from))) return 'week'
  const ym = value.from.slice(0, 7)
  if (value.from.endsWith('-01') && value.to === lastDayOfMonth(ym)) return 'month'
  return 'range'
}

function CalendarDialog({
  title,
  value,
  allowFuture,
  maxDays,
  clearable,
  marks,
  onClose,
  onPick,
}: {
  title: string
  value: DateRange | null
  allowFuture: boolean
  maxDays: number
  clearable: boolean
  marks?: Record<string, number>
  onClose: () => void
  onPick: (range: DateRange | null) => void
}) {
  useEscapeClose(onClose)
  const today = todayKey()
  const maxKey = allowFuture ? '9999-12-31' : today
  const presets: RangePreset[] = useMemo(() => {
    const list = allowFuture ? [...futurePresets(today), ...pastPresets(today).filter((p) => p.key !== 'today')] : pastPresets(today)
    return list.filter((p) => daysInRange(p.range) <= maxDays)
  }, [allowFuture, today, maxDays])

  const [mode, setMode] = useState<Mode>(() => initialMode(value))
  const [month, setMonth] = useState((value?.to ?? today).slice(0, 7))
  const [view, setView] = useState<'days' | 'months'>('days')
  const [start, setStart] = useState<string | null>(value?.from ?? null)
  const [end, setEnd] = useState<string | null>(value?.to ?? null)
  const [hover, setHover] = useState<string | null>(null)

  const clampEnd = (r: DateRange): DateRange => (r.to > maxKey ? { from: r.from, to: maxKey } : r)
  const selection: DateRange | null = start ? { from: start, to: end ?? start } : null
  const tooLong = selection ? daysInRange(selection) > maxDays : false

  function pickDay(day: string) {
    if (mode === 'day') return onPick({ from: day, to: day })
    if (mode === 'week') return onPick(clampEnd(weekRange(day)))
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

  // Ko'rsatiladigan belgilash: oraliqda sichqoncha turgan kungacha, haftada — butun hafta.
  let lo: string | null = null
  let hi: string | null = null
  if (mode === 'week' && hover) {
    const w = weekRange(hover)
    lo = w.from
    hi = w.to
  } else if (mode === 'range' && start) {
    const e = !end && hover ? hover : (end ?? start)
    lo = start < e ? start : e
    hi = start < e ? e : start
  } else if (value && mode !== 'range') {
    lo = value.from
    hi = value.to
  } else if (start) {
    lo = start
    hi = end ?? start
  }

  const currentMonth = today.slice(0, 7)
  const canNextMonth = allowFuture || month < currentMonth
  const year = month.slice(0, 4)
  const showMonths = view === 'months' || mode === 'month'

  const first = `${month}-01`
  const offset = weekdayIndex(first)
  const lastDay = Number(lastDayOfMonth(month).slice(8))
  const cells = Math.ceil((offset + lastDay) / 7) * 7

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-surface shadow-2xl sm:max-w-[720px] sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="min-w-0 truncate font-heading text-lg font-extrabold text-ink">{title}</h2>
          <button onClick={onClose} className="rounded-xl p-2 text-gray-dark hover:bg-bg hover:text-ink" aria-label="Yopish">
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[188px_1fr] sm:p-5">
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:max-h-[420px] sm:flex-col sm:overflow-y-auto sm:px-0 sm:pb-0">
              {presets.map((p) => {
                const active = sameRange(p.range, value)
                const n = daysInRange(p.range)
                return (
                  <button
                    key={`${p.key}-${p.range.from}`}
                    onClick={() => onPick(p.range)}
                    className={cn(
                      'flex shrink-0 items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left text-sm font-bold transition-colors',
                      active
                        ? 'border-brand-primary bg-brand-primary text-white shadow-sm'
                        : 'border-border bg-bg text-ink hover:border-brand-primary/40 hover:bg-brand-primary/5',
                    )}
                  >
                    <span className="whitespace-nowrap">{p.label}</span>
                    {n > 1 && (
                      <span className={cn('hidden whitespace-nowrap text-[11px] font-semibold sm:inline', active ? 'text-white/80' : 'text-gray-dark')}>
                        {n} kun
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="min-w-0">
              <div className="mb-3 grid grid-cols-4 gap-1 rounded-xl bg-bg p-1" role="tablist" aria-label="Tanlash turi">
                {MODES.map((m) => (
                  <button
                    key={m.key}
                    role="tab"
                    aria-selected={mode === m.key}
                    onClick={() => {
                      setMode(m.key)
                      setView('days')
                      if (m.key === 'range') {
                        setStart(value?.from ?? null)
                        setEnd(value?.to ?? null)
                      }
                    }}
                    className={cn(
                      'rounded-lg py-1.5 text-xs font-extrabold transition-colors sm:text-sm',
                      mode === m.key ? 'bg-surface text-brand-primary shadow-sm' : 'text-gray-dark hover:text-ink',
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="mb-2 flex items-center gap-2">
                <button
                  onClick={() => setMonth(showMonths ? shiftMonth(month, -12) : shiftMonth(month, -1))}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-ink hover:bg-bg"
                  aria-label={showMonths ? 'Oldingi yil' : 'Oldingi oy'}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  onClick={() => mode !== 'month' && setView(view === 'days' ? 'months' : 'days')}
                  className="flex h-9 min-w-0 flex-1 items-center justify-center gap-1 rounded-xl text-sm font-extrabold text-ink hover:bg-bg"
                >
                  <span className="truncate">{showMonths ? `${year} yil` : monthLabel(month)}</span>
                  {mode !== 'month' && (
                    <ChevronDown size={15} className={cn('shrink-0 text-gray-dark transition-transform', view === 'months' && 'rotate-180')} />
                  )}
                </button>
                <button
                  onClick={() => setMonth(showMonths ? shiftMonth(month, 12) : shiftMonth(month, 1))}
                  disabled={showMonths ? !allowFuture && year >= currentMonth.slice(0, 4) : !canNextMonth}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-ink hover:bg-bg disabled:opacity-30"
                  aria-label={showMonths ? 'Keyingi yil' : 'Keyingi oy'}
                >
                  <ChevronRight size={18} />
                </button>
              </div>

              {showMonths ? (
                <div className="grid grid-cols-3 gap-2">
                  {UZ_MONTHS.map((name, i) => {
                    const ym = `${year}-${String(i + 1).padStart(2, '0')}`
                    const future = !allowFuture && ym > currentMonth
                    const isCurrent = ym === currentMonth
                    const active = value ? sameRange(value, monthRange(ym)) || (value.from.slice(0, 7) === ym && value.to.slice(0, 7) === ym && mode === 'month') : false
                    const count = marks ? Object.entries(marks).reduce((s, [k, n]) => (k.startsWith(ym) ? s + n : s), 0) : 0
                    return (
                      <button
                        key={ym}
                        disabled={future}
                        onClick={() => {
                          if (mode === 'month') {
                            const r = monthRange(ym)
                            onPick(clampEnd(r))
                          } else {
                            setMonth(ym)
                            setView('days')
                          }
                        }}
                        className={cn(
                          'relative rounded-xl border px-2 py-3 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-30',
                          active
                            ? 'border-brand-primary bg-brand-primary text-white'
                            : 'border-border bg-bg text-ink hover:border-brand-primary/40',
                          isCurrent && !active && 'ring-2 ring-brand-primary/30',
                        )}
                      >
                        {name}
                        {count > 0 && (
                          <span className={cn('block text-[10px] font-semibold', active ? 'text-white/80' : 'text-gray-dark')}>{count} ta</span>
                        )}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-7 text-center text-[11px] font-bold uppercase tracking-wide text-gray-dark">
                    {UZ_WEEKDAYS_SHORT.map((w, i) => (
                      <div key={w} className={cn('py-1', i >= 5 && 'text-danger/70')}>
                        {w}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7" onMouseLeave={() => setHover(null)}>
                    {Array.from({ length: cells }, (_, i) => {
                      const n = i - offset + 1
                      if (n < 1 || n > lastDay) return <div key={i} className="h-11" />
                      const day = addDays(first, n - 1)
                      const disabled = day > maxKey
                      const inSel = lo !== null && hi !== null && day >= lo && day <= hi
                      const isEdge = day === lo || day === hi
                      const col = i % 7
                      const mark = marks?.[day] ?? 0
                      return (
                        <div
                          key={i}
                          className={cn(
                            'py-0.5',
                            inSel && lo !== hi && 'bg-brand-primary/10',
                            inSel && lo !== hi && (day === lo || col === 0) && 'rounded-l-full',
                            inSel && lo !== hi && (day === hi || col === 6) && 'rounded-r-full',
                          )}
                        >
                          <button
                            disabled={disabled}
                            onClick={() => pickDay(day)}
                            onMouseEnter={() => setHover(day)}
                            className={cn(
                              'relative mx-auto flex h-10 w-10 flex-col items-center justify-center rounded-full text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:text-gray/50',
                              isEdge ? 'bg-brand-primary text-white shadow-sm' : 'text-ink hover:bg-brand-primary/15',
                              col >= 5 && !isEdge && 'text-danger/80',
                              day === today && !isEdge && 'ring-2 ring-brand-primary/50',
                            )}
                            aria-label={day}
                            aria-pressed={isEdge}
                          >
                            <span className="leading-none">{n}</span>
                            {mark > 0 && (
                              <span
                                className={cn(
                                  'mt-0.5 rounded-full px-1 text-[9px] font-extrabold leading-tight',
                                  isEdge ? 'bg-white/25 text-white' : 'bg-brand-accent/40 text-brand-primary-dark',
                                )}
                              >
                                {mark}
                              </span>
                            )}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => onPick({ from: today, to: today })}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-ink hover:border-brand-primary/40"
                    >
                      Bugun
                    </button>
                    <button
                      onClick={() => {
                        setMonth(currentMonth)
                        setView('days')
                      }}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-ink hover:border-brand-primary/40"
                    >
                      Joriy oyga qaytish
                    </button>
                    <button
                      onClick={() => onPick(clampEnd(monthRange(month)))}
                      disabled={daysInRange(monthRange(month)) > maxDays}
                      className="rounded-lg border border-dashed border-brand-primary/40 px-3 py-1.5 text-xs font-bold text-brand-primary hover:bg-brand-primary/5 disabled:opacity-40"
                    >
                      Butun oy — {monthLabel(month)}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3.5">
          <div className="min-w-0 flex-1 basis-full text-sm sm:basis-auto">
            {mode === 'range' ? (
              tooLong ? (
                <span className="font-bold text-danger">Oraliq {maxDays} kundan oshmasin</span>
              ) : selection ? (
                <span className="font-bold text-ink">
                  {formatRange(selection)}
                  <span className="ml-1.5 font-semibold text-gray-dark">· {daysInRange(selection)} kun</span>
                  {!end && <span className="block text-xs font-medium text-gray-dark">Tugash kunini tanlang</span>}
                </span>
              ) : (
                <span className="text-gray-dark">Boshlanish kunini tanlang</span>
              )
            ) : (
              <span className="text-xs font-semibold text-gray-dark">
                {mode === 'day' ? 'Kunni bosing' : mode === 'week' ? 'Haftaning istalgan kunini bosing' : 'Oyni tanlang'}
              </span>
            )}
          </div>
          {clearable && (
            <button onClick={() => onPick(null)} className="h-10 rounded-xl px-3 text-sm font-bold text-danger hover:bg-danger-bg">
              Tozalash
            </button>
          )}
          <button onClick={onClose} className="ml-auto h-10 rounded-xl px-4 text-sm font-bold text-gray-dark hover:bg-bg">
            Bekor qilish
          </button>
          {mode === 'range' && (
            <button
              disabled={!selection || tooLong}
              onClick={() => selection && onPick(clampEnd(selection))}
              className="h-10 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white shadow-sm hover:bg-brand-primary-dark disabled:opacity-40"
            >
              Tanlash
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
