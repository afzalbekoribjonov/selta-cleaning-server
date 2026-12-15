/**
 * Sana yordamchilari — biznes kuni (Toshkent, UTC+5) kalitlari "YYYY-MM-DD".
 * Server (lib/businessTime.ts) va admin panel (lib/uz-dates.ts) bilan bir
 * xil: kun chegarasi brauzer vaqt zonasiga bog'liq emas.
 */

export interface DateRange {
  from: string
  to: string
}

const DAY_MS = 86_400_000
/** O'zbekistonda yozgi vaqt yo'q — doimiy UTC+5. */
const OFFSET_MS = 5 * 3_600_000

export const UZ_MONTHS = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentabr',
  'Oktabr',
  'Noyabr',
  'Dekabr',
]
export const UZ_WEEKDAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba']
export const UZ_WEEKDAYS_SHORT = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya']

const toUtc = (key: string): number => Date.parse(`${key}T00:00:00Z`)
const fromUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** Sananing biznes kuni kaliti. */
export function dateKey(date: Date): string {
  return fromUtc(date.getTime() + OFFSET_MS)
}

export const todayKey = (): string => dateKey(new Date())

/** Biznes kunining boshlanish va tugash payti (tugash — keyingi kun boshi). */
export function dayBounds(key: string): { start: Date; end: Date } {
  const start = toUtc(key) - OFFSET_MS
  return { start: new Date(start), end: new Date(start + DAY_MS) }
}

export function rangeBounds(r: DateRange): { start: Date; end: Date } {
  return { start: dayBounds(r.from).start, end: dayBounds(r.to).end }
}

export function isDateKey(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toUtc(v)) && fromUtc(toUtc(v)) === v
}

export function addDays(key: string, n: number): string {
  return fromUtc(toUtc(key) + n * DAY_MS)
}

export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS)
}

export function daysInRange(r: DateRange): number {
  return diffDays(r.from, r.to) + 1
}

export function inRange(key: string, r: DateRange): boolean {
  return key >= r.from && key <= r.to
}

/** Dushanba = 0 … Yakshanba = 6. */
export function weekdayIndex(key: string): number {
  return (new Date(toUtc(key)).getUTCDay() + 6) % 7
}

export function lastDayOfMonth(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number)
  return fromUtc(Date.UTC(y, m, 0))
}

export function shiftMonth(yearMonth: string, n: number): string {
  const [y, m] = yearMonth.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function monthRange(yearMonth: string): DateRange {
  return { from: `${yearMonth}-01`, to: lastDayOfMonth(yearMonth) }
}

export function weekRange(key: string): DateRange {
  const monday = addDays(key, -weekdayIndex(key))
  return { from: monday, to: addDays(monday, 6) }
}

/** Oraliqni `max` kungacha cheklaydi (kelajak ruxsat etilmasa — bugungacha). */
export function clampRange(r: DateRange, opts: { allowFuture?: boolean } = {}): DateRange {
  const today = todayKey()
  if (opts.allowFuture) return r
  return { from: r.from > today ? today : r.from, to: r.to > today ? today : r.to }
}

export function monthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number)
  return `${UZ_MONTHS[m - 1]} ${y}`
}

function dayMonth(key: string, withYear: boolean): string {
  const [y, m, d] = key.split('-').map(Number)
  return `${d}-${UZ_MONTHS[m - 1].toLowerCase()}${withYear ? ` ${y}` : ''}`
}

/** "15-dekabr", kerak bo'lsa yil bilan. */
export function formatDayKey(key: string, opts: { year?: boolean } = {}): string {
  const otherYear = key.slice(0, 4) !== todayKey().slice(0, 4)
  return dayMonth(key, opts.year ?? otherYear)
}

/** "Bugun", "Kecha", "Ertaga" yoki "Payshanba, 17-dekabr". */
export function relativeDayLabel(key: string): string {
  const d = diffDays(todayKey(), key)
  if (d === 0) return 'Bugun'
  if (d === -1) return 'Kecha'
  if (d === 1) return 'Ertaga'
  return `${UZ_WEEKDAYS[weekdayIndex(key)]}, ${formatDayKey(key)}`
}

/** "Seshanba, 15-dekabr". */
export function longDayLabel(key: string): string {
  return `${UZ_WEEKDAYS[weekdayIndex(key)]}, ${formatDayKey(key)}`
}

/**
 * Davr matni: "Bugun", "19-noyabr", "3–19-noyabr", "28-oktabr – 3-noyabr",
 * butun oy — "Noyabr 2026".
 */
export function formatRange(r: DateRange): string {
  const today = todayKey()
  if (r.from === r.to) {
    const d = diffDays(today, r.from)
    if (d === 0) return 'Bugun'
    if (d === -1) return 'Kecha'
    if (d === 1) return 'Ertaga'
  }
  const ym = r.from.slice(0, 7)
  if (r.from.endsWith('-01') && r.to === lastDayOfMonth(ym)) return monthLabel(ym)
  const thisYear = today.slice(0, 4)
  const otherYear = r.from.slice(0, 4) !== thisYear || r.to.slice(0, 4) !== thisYear
  if (r.from === r.to) return dayMonth(r.to, otherYear)
  if (r.from.slice(0, 7) === r.to.slice(0, 7)) return `${Number(r.from.slice(8))}–${dayMonth(r.to, otherYear)}`
  return `${dayMonth(r.from, otherYear && r.from.slice(0, 4) !== r.to.slice(0, 4))} – ${dayMonth(r.to, otherYear)}`
}

export function sameRange(a: DateRange | null, b: DateRange | null): boolean {
  return !!a && !!b && a.from === b.from && a.to === b.to
}

export interface RangePreset {
  key: string
  label: string
  range: DateRange
}

/** O'tgan davrlar uchun tez tanlovlar. Hafta dushanbadan boshlanadi. */
export function pastPresets(today = todayKey()): RangePreset[] {
  const monday = addDays(today, -weekdayIndex(today))
  const thisMonth = today.slice(0, 7)
  const lastMonth = shiftMonth(thisMonth, -1)
  return [
    { key: 'today', label: 'Bugun', range: { from: today, to: today } },
    { key: 'yesterday', label: 'Kecha', range: { from: addDays(today, -1), to: addDays(today, -1) } },
    { key: 'week', label: 'Shu hafta', range: { from: monday, to: today } },
    { key: 'last7', label: 'Oxirgi 7 kun', range: { from: addDays(today, -6), to: today } },
    { key: 'lastWeek', label: "O'tgan hafta", range: { from: addDays(monday, -7), to: addDays(monday, -1) } },
    { key: 'month', label: 'Shu oy', range: { from: `${thisMonth}-01`, to: today } },
    { key: 'last30', label: 'Oxirgi 30 kun', range: { from: addDays(today, -29), to: today } },
    { key: 'lastMonth', label: "O'tgan oy", range: monthRange(lastMonth) },
  ]
}

/** Muddatlar uchun (oldinga qaragan) tez tanlovlar. */
export function futurePresets(today = todayKey()): RangePreset[] {
  const monday = addDays(today, -weekdayIndex(today))
  return [
    { key: 'today', label: 'Bugun', range: { from: today, to: today } },
    { key: 'tomorrow', label: 'Ertaga', range: { from: addDays(today, 1), to: addDays(today, 1) } },
    { key: 'next3', label: 'Keyingi 3 kun', range: { from: today, to: addDays(today, 2) } },
    { key: 'week', label: 'Shu hafta', range: { from: monday, to: addDays(monday, 6) } },
    { key: 'next7', label: 'Keyingi 7 kun', range: { from: today, to: addDays(today, 6) } },
    { key: 'nextWeek', label: 'Keyingi hafta', range: { from: addDays(monday, 7), to: addDays(monday, 13) } },
    { key: 'month', label: 'Shu oy', range: monthRange(today.slice(0, 7)) },
  ]
}

/** "14:05" — Toshkent vaqti bo'yicha. */
export function formatTime(date: Date): string {
  const local = new Date(date.getTime() + OFFSET_MS)
  return `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`
}

/** "Bugun, 14:05" / "Kecha, 09:12" / "12-dekabr, 18:40". */
export function formatDateTime(date: Date): string {
  const key = dateKey(date)
  const d = diffDays(todayKey(), key)
  const day = d === 0 ? 'Bugun' : d === -1 ? 'Kecha' : formatDayKey(key)
  return `${day}, ${formatTime(date)}`
}

/** "hozirgina", "5 daqiqa oldin", "3 soat oldin", "2 kun oldin". */
export function timeAgo(date: Date, now = Date.now()): string {
  const sec = Math.max(0, Math.round((now - date.getTime()) / 1000))
  if (sec < 60) return 'hozirgina'
  const min = Math.round(sec / 60)
  if (min < 60) return `${min} daqiqa oldin`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} soat oldin`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} kun oldin`
  return formatDayKey(dateKey(date))
}

/** Muddatgacha qolgan kunlar (biznes kalendari bo'yicha): bugun = 0, ertaga = 1, kechikkan — manfiy. */
export function daysUntilDate(due: Date): number {
  return diffDays(todayKey(), dateKey(due))
}

/** "Bugun" / "Ertaga" / "3 kun qoldi" / "2 kun kechikdi". */
export function dueLabel(due: Date): string {
  const d = daysUntilDate(due)
  if (d === 0) return 'Bugun'
  if (d === 1) return 'Ertaga'
  if (d > 1) return `${d} kun qoldi`
  return `${Math.abs(d)} kun kechikdi`
}
