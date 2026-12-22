import { addDays, daysInRange, lastDayOfMonth, monthRange, shiftMonth, weekdayIndex, type DateRange } from '../uz-dates'
import { canonical, editDistance, matchesStem } from './text'

/**
 * Savoldagi davrni topadi: "bugun", "kecha", "3 kun oldin", "shu hafta",
 * "o'tgan oy", "dekabr", "15-dekabr", "1-15 dekabr", "15.12.2026",
 * "oxirgi 10 kun" va h.k. Matn oldindan normallashtirilgan bo'ladi
 * (text.ts: normalize — kichik harf, lotin, apostrofsiz).
 */

export interface ParsedPeriod {
  range: DateRange
  /** Savolda davr aniq aytilganmi (aks holda standart qiymat). */
  explicit: boolean
  /** Davr 92 kundan uzun bo'lgani uchun qisqartirildimi. */
  clamped: boolean
  /** Davrni topishda ishlatilgan so'zlar — ism qidirishdan chiqariladi. */
  used: Set<string>
}

export const MAX_AGENT_DAYS = 92

const MONTHS: string[][] = [
  ['yanvar', 'yanvarya', 'january', 'jan'],
  ['fevral', 'fevralya', 'february', 'feb'],
  ['mart', 'march'],
  ['aprel', 'aprelya', 'april'],
  ['may', 'maya'],
  ['iyun', 'iyunya', 'iyn', 'june'],
  ['iyul', 'iyulya', 'july'],
  ['avgust', 'avgusta', 'august'],
  ['sentabr', 'sentyabr', 'sentyabrya', 'september'],
  ['oktabr', 'oktyabr', 'oktyabrya', 'october', 'okt'],
  ['noyabr', 'noyabrya', 'november', 'noy'],
  ['dekabr', 'dekabrya', 'december', 'dek'],
]

/** "dekabrda", "dekabrdagi", "dekabrgacha", "dekbr" -> 12. */
export function monthOfToken(token: string): number | null {
  const t = canonical(token.replace(/(dagi|gacha|dan|da|ning|ni|oyi|oyida|oyidagi)$/, ''))
  if (t.length < 3) return null
  for (let i = 0; i < MONTHS.length; i++) {
    for (const name of MONTHS[i]) {
      const n = canonical(name)
      if (t === n) return i + 1
      if (n.length >= 5 && editDistance(t, n, 1) <= 1) return i + 1
    }
  }
  return null
}

const clampToToday = (key: string, today: string) => (key > today ? today : key)

function key(y: number, m: number, d: number): string | null {
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const t = Date.parse(`${s}T00:00:00Z`)
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s) return null
  return s
}

/** Yil berilmasa: shu yil, agar sana kelajakda bo'lsa — o'tgan yil. */
function withYear(m: number, d: number, today: string, year?: number): string | null {
  const y = year ?? Number(today.slice(0, 4))
  const k = key(y, m, d)
  if (!k) return null
  if (year === undefined && k > today) return key(y - 1, m, d)
  return k
}

function monthWithYear(m: number, today: string, year?: number): string {
  const y = year ?? Number(today.slice(0, 4))
  const ym = `${y}-${String(m).padStart(2, '0')}`
  if (year === undefined && ym > today.slice(0, 7)) return `${y - 1}-${String(m).padStart(2, '0')}`
  return ym
}

const has = (tokens: string[], stem: string) => tokens.some((t) => matchesStem(t, stem))

export function parsePeriod(normalized: string, today: string, fallback: DateRange): ParsedPeriod {
  const tokens = normalized.split(/\s+/).filter(Boolean)
  const used = new Set<string>()
  const done = (range: DateRange, words: string[]): ParsedPeriod => {
    for (const w of words) used.add(w)
    let r = { from: clampToToday(range.from, today), to: clampToToday(range.to, today) }
    if (r.from > r.to) r = { from: r.to, to: r.from }
    let clamped = false
    if (daysInRange(r) > MAX_AGENT_DAYS) {
      r = { from: addDays(r.to, -(MAX_AGENT_DAYS - 1)), to: r.to }
      clamped = true
    }
    return { range: r, explicit: true, clamped, used }
  }

  // --- Aniq sanalar: 2026-12-15, 15.12.2026, 15.12, 15/12 ---
  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(normalized)
  if (iso) {
    const k = key(Number(iso[1]), Number(iso[2]), Number(iso[3]))
    if (k) return done({ from: k, to: k }, [iso[0]])
  }
  const dotted = [...normalized.matchAll(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b/g)]
  if (dotted.length > 0) {
    const keys = dotted
      .map((m) => {
        const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : undefined
        return withYear(Number(m[2]), Number(m[1]), today, year)
      })
      .filter((k): k is string => !!k)
    if (keys.length >= 2) return done({ from: keys[0], to: keys[keys.length - 1] }, dotted.map((m) => m[0]))
    if (keys.length === 1) return done({ from: keys[0], to: keys[0] }, [dotted[0][0]])
  }

  // --- Oy nomi bilan: "15 dekabr", "15-dekabr", "1-15 dekabr", "15 dan 20 dekabrgacha", "dekabr 15", "dekabr" ---
  const text = normalized.replace(/(\d)-(?=[a-z])/g, '$1 ')
  const words = text.split(/\s+/).filter(Boolean)
  // "1 dekabrdan 10 dekabrgacha", "25 noyabrdan 5 dekabrgacha", "15 dekabrdan bugungacha".
  const pairs: { k: string; words: string[] }[] = []
  for (let i = 1; i < words.length; i++) {
    const m = monthOfToken(words[i])
    const day = /^(\d{1,2})$/.exec(words[i - 1])
    if (!m || !day) continue
    const k = withYear(m, Number(day[1]), today)
    if (k) pairs.push({ k, words: [words[i - 1], words[i]] })
  }
  if (pairs.length >= 2) {
    return done({ from: pairs[0].k, to: pairs[pairs.length - 1].k }, pairs.flatMap((x) => x.words))
  }
  if (pairs.length === 1 && words.some((w) => /^(bugungacha|hozirgacha|shugacha)$/.test(w))) {
    return done({ from: pairs[0].k, to: today }, [...pairs[0].words, 'bugungacha', 'hozirgacha'])
  }
  for (let i = 0; i < words.length; i++) {
    const m = monthOfToken(words[i])
    if (!m) continue
    const yearOf = (w: string | undefined) => (w && /^20\d{2}$/.test(w.replace(/(yil|y)$/, '')) ? Number(w.slice(0, 4)) : undefined)
    const year = yearOf(words[i + 1]) ?? yearOf(words[i - 1])
    const escaped = words[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const span = new RegExp(`(\\d{1,2})\\s*(?:-|dan|gacha)\\s*(\\d{1,2})\\s*(?:gacha|-)?\\s*${escaped}`).exec(text)
    if (span) {
      const a = withYear(m, Number(span[1]), today, year)
      const b = withYear(m, Number(span[2]), today, year)
      if (a && b) return done({ from: a, to: b }, [words[i], span[1], span[2]])
    }
    const before = /^(\d{1,2})(?:chi|da|dagi|ga|si)?$/.exec(words[i - 1] ?? '')
    if (before) {
      const k = withYear(m, Number(before[1]), today, year)
      if (k) return done({ from: k, to: k }, [words[i], words[i - 1]])
    }
    const after = /^(\d{1,2})(?:chi|da|dagi|ga|si)?$/.exec(words[i + 1] ?? '')
    if (after) {
      const k = withYear(m, Number(after[1]), today, year)
      if (k) return done({ from: k, to: k }, [words[i], words[i + 1]])
    }
    return done(monthRange(monthWithYear(m, today, year), today), [words[i]])
  }

  // --- "oxirgi 10 kun", "songgi 7 kunda", "10 kunlik" ---
  const lastN = /\b(?:oxirgi|songgi|otgan|oldingi|keyingi|poslednie)?\s*(\d{1,3})\s*(kun|kunda|kunlik|kunlar|kundagi|dney|den)\b/.exec(normalized)
  const agoN = /\b(\d{1,3})\s*kun\s*(oldin|avval|burun|nazad)\b/.exec(normalized)
  if (agoN) {
    const k = addDays(today, -Number(agoN[1]))
    return done({ from: k, to: k }, [agoN[1], 'kun', agoN[2]])
  }
  if (lastN && Number(lastN[1]) > 0) {
    const n = Number(lastN[1])
    return done({ from: addDays(today, -(n - 1)), to: today }, [lastN[1], lastN[2], 'oxirgi', 'songgi'])
  }

  // --- Nisbiy so'zlar ---
  const isLast = tokens.some((t) => /^(otgan|oldingi|avvalgi|proshl|proshlo|proshlom|proshlyy)/.test(t))
  if (has(tokens, 'hafta') || has(tokens, 'nedel')) {
    const monday = addDays(today, -weekdayIndex(today))
    if (isLast) return done({ from: addDays(monday, -7), to: addDays(monday, -1) }, ['hafta', 'otgan', 'oldingi'])
    return done({ from: monday, to: today }, ['hafta', 'bu', 'shu', 'joriy'])
  }
  const monthWord = tokens.find((t) => /^(oy|oyda|oyi|oyning|oydagi|oyni|oydan|mesyats|mesyatse|mesyas)$/.test(t))
  if (monthWord) {
    const ym = today.slice(0, 7)
    if (isLast) return done(monthRange(shiftMonth(ym, -1), today), [monthWord, 'otgan', 'oldingi'])
    return done(monthRange(ym, today), [monthWord, 'bu', 'shu', 'joriy'])
  }
  if (tokens.some((t) => /^(yil|yilda|yilning|yildan|god)$/.test(t))) {
    const from = `${today.slice(0, 4)}-01-01`
    return done({ from, to: today }, ['yil', 'boshidan', 'bu', 'shu'])
  }
  if (tokens.some((t) => /^(kecha|kechagi|kechasi|kechaga|vchera)$/.test(t))) {
    if (tokens.some((t) => /^(avvalgi|oldingi)$/.test(t))) return done({ from: addDays(today, -2), to: addDays(today, -2) }, ['kecha', 'avvalgi', 'oldingi'])
    return done({ from: addDays(today, -1), to: addDays(today, -1) }, ['kecha', 'kechagi'])
  }
  if (tokens.some((t) => /^(bugun|bugungi|bugunga|bugundan|segodnya|segodnyashn)/.test(t)) || /\bbu kun\b/.test(normalized)) {
    return done({ from: today, to: today }, ['bugun', 'bugungi'])
  }

  return { range: fallback, explicit: false, clamped: false, used }
}

/** Oldingi teng davr (solishtirish uchun): kun -> oldingi kun, oy -> oldingi oy. */
export function previousPeriod(r: DateRange, today: string): DateRange {
  const ym = r.from.slice(0, 7)
  const isMonth = r.from.endsWith('-01') && r.to.slice(0, 7) === ym && (r.to === lastDayOfMonth(ym) || r.to === today)
  if (isMonth) {
    const prev = shiftMonth(ym, -1)
    // Joriy oyni o'tgan oyning xuddi shu kunigacha bo'lgan qismi bilan solishtiramiz.
    if (r.to === today && r.to !== lastDayOfMonth(ym)) {
      const day = Math.min(Number(today.slice(8)), Number(lastDayOfMonth(prev).slice(8)))
      return { from: `${prev}-01`, to: `${prev}-${String(day).padStart(2, '0')}` }
    }
    return monthRange(prev, today)
  }
  const len = daysInRange(r)
  return { from: addDays(r.from, -len), to: addDays(r.to, -len) }
}
