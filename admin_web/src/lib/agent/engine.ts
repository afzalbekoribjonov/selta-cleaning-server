import type { Overview } from '../overview'
import type { Pipeline, PipelineKey } from '../pipeline'
import { groupDigits } from '../units'
import type { WorkEmployee, WorkPeriod, WorkLine as PayWorkLine } from '../work-period'
import { addDays, daysInRange, formatRange, monthLabel, monthOf, monthRange, periodName, weekdayIndex, type DateRange } from '../uz-dates'
import { parsePeriod, previousPeriod } from './dates'
import { canonical, cyrillicToLatin, hasCyrillic, matchesName, matchesStem, normalize, tokenize } from './text'

/**
 * Selta Agent — biznes egasining savollariga Selta ma'lumotlari asosida
 * odam tushunadigan javob beradi.
 *
 * QOIDA: raqamlar hech qachon "taxmin qilinmaydi" — har bir javob server
 * ma'lumotidan (Umumiy ko'rinish, Maosh, Davomat) olinadi. Savolni
 * tushunish esa kalit so'zlar, imlo xatolariga chidamli solishtirish va
 * sana/ism ajratish orqali — tashqi xizmatsiz, bir zumda.
 */

// ---------------------------------------------------------------- Turlar

export interface AgentEmployee {
  id: string
  fullName: string
  department: string
  status: string
  attendanceEnabled: boolean
}

export interface AgentAttendance {
  employeeId: string
  date: string
  status: 'on_time' | 'late'
  time: string | null
}

export interface AgentOrder {
  id: string
  orderNumber: number
  customerName: string
  phone: string
  status: string
  totalPrice: number
  itemCount: number | null
  createdAt: Date | null
  location: string
  paidTotal: number
  debtTotal: number
  prepaidAmount: number
}

export interface AgentSource {
  today: () => string
  overview: (r: DateRange) => Promise<Overview>
  work: (r: DateRange) => Promise<WorkPeriod>
  employees: () => Promise<AgentEmployee[]>
  attendance: (r: DateRange) => Promise<AgentAttendance[]>
  attendanceConfig: () => Promise<{ enabled: boolean; workDays: number[]; arrivalTime: string }>
  orderByNumber: (n: number) => Promise<AgentOrder | null>
  debts: () => Promise<{ count: number; amount: number }>
  pipeline: () => Promise<Pipeline>
}

export type Tone = 'good' | 'bad' | 'accent'

export type AgentBlock =
  | { kind: 'text'; text: string }
  | { kind: 'stats'; title?: string; rows: { label: string; value: string; hint?: string; strong?: boolean; tone?: Tone }[] }
  | { kind: 'list'; title?: string; items: { title: string; subtitle?: string; value?: string; tone?: Tone }[]; more?: number }
  | { kind: 'note'; text: string }

export interface AgentAnswer {
  title: string
  blocks: AgentBlock[]
  suggestions: string[]
  links: { label: string; to: string }[]
  /** Kirillda yozilgan savolning lotincha o'qilishi. */
  latin?: string
}

// ---------------------------------------------------------------- Niyatlar

type Intent =
  | 'greeting'
  | 'thanks'
  | 'about'
  | 'help'
  | 'summary'
  | 'created'
  | 'broughtIn'
  | 'intake'
  | 'delivered'
  | 'revenue'
  | 'expenses'
  | 'profit'
  | 'prepaid'
  | 'driversCash'
  | 'debt'
  | 'dispatchers'
  | 'workers'
  | 'salary'
  | 'attendance'
  | 'compare'
  | 'employees'
  | 'products'
  | 'pipeline'

type Rule = { words?: [string, number][]; phrases?: [string, number][] }

const RULES: Record<Intent, Rule> = {
  greeting: {
    words: [['salom', 3], ['assalom', 3], ['assalomu', 3], ['privet', 3], ['hello', 3], ['hayrli', 2], ['zdravstv', 3], ['qalesan', 2], ['qalaysiz', 2], ['yaxshimisiz', 2]],
  },
  thanks: { words: [['rahmat', 4], ['spasibo', 4], ['tashakkur', 4], ['thanks', 4], ['barakalla', 3], ['minnatdor', 3]] },
  about: {
    words: [['agent', 2], ['uzafo', 6], ['yaratgan', 2], ['yaratuvchi', 3], ['kimsan', 5], ['kimsiz', 5]],
    phrases: [
      ['sen kim', 6], ['siz kim', 6], ['selta agent', 5], ['ozing haqing', 6], ['ozingiz haqingiz', 6], ['kim yaratgan', 6], ['kim yaratdi', 6],
      ['kim tomonidan', 4], ['qanday agent', 5], ['isming nima', 6], ['ismingiz nima', 6], ['sen nimasan', 6], ['seni kim', 6], ['sizni kim', 6], ['qanday dastur', 4],
    ],
  },
  help: {
    words: [['yordam', 3], ['help', 3], ['imkoniyat', 3], ['misol', 2], ['komand', 2]],
    phrases: [['nima qila olasan', 6], ['nima qila olasiz', 6], ['nimalar qila', 5], ['qanday savol', 5], ['nima sorasam', 5], ['nima sorash', 5], ['qanday ishlat', 4]],
  },
  summary: {
    words: [['hisobot', 3], ['otchet', 3], ['statistika', 2], ['umumiy', 2], ['natija', 2], ['xulosa', 2], ['ahvol', 2], ['svodka', 3], ['itog', 2], ['kunlik', 1]],
    phrases: [['oylik hisobot', 6], ['oylik statistika', 6], ['oylik natija', 6], ['qanday otdi', 4], ['qanday utdi', 4], ['nima boldi', 3], ['ishlar qanday', 4], ['bugun qanday', 3], ['kun qanday', 3]],
  },
  created: {
    words: [['buyurtma', 2], ['zakaz', 2], ['zayavka', 2], ['olindi', 2], ['ochildi', 2], ['qabul', 1]],
    phrases: [['buyurtma olindi', 3], ['zakaz olindi', 3], ['nechta buyurtma', 2], ['nechta zakaz', 2], ['yangi buyurtma', 2]],
  },
  broughtIn: {
    words: [['keltirildi', 4], ['keltirgan', 3]],
    phrases: [['olib kelindi', 6], ['olib keldi', 6], ['olib kelingan', 6], ['olib kelgan', 6], ['sexga keldi', 4], ['sexga kelgan', 4], ['sexga kirdi', 4]],
  },
  intake: {
    words: [['kvadrat', 5], ['m2', 5], ['metr', 2], ['gilam', 3], ['parda', 3], ['hajm', 3], ['maydon', 2], ['korpa', 2], ['yostiq', 2], ['adyol', 2]],
    phrases: [['necha kvadrat', 5], ['qancha kvadrat', 5], ['boshqa mahsulot', 4], ['sexga nima', 4]],
  },
  delivered: {
    words: [['yetkaz', 4], ['yetqaz', 4], ['dostavka', 3], ['tarqat', 3], ['topshirildi', 2]],
    phrases: [['mijozga berildi', 3], ['nechta yetkaz', 5]],
  },
  revenue: {
    words: [['tushum', 5], ['kassa', 4], ['daromad', 4], ['savdo', 3], ['prixod', 4], ['aylanma', 4], ['oborot', 4], ['kirim', 3], ['tushdi', 2], ['vyruchk', 4], ['vyruchka', 4]],
    phrases: [['pul tushdi', 5], ['qancha pul', 3], ['nech pul', 3], ['necha pul', 3], ['pul qancha', 3]],
  },
  expenses: {
    words: [['chiqim', 5], ['xarajat', 5], ['rasxod', 5], ['sarf', 4], ['xarj', 4], ['sarfla', 4]],
  },
  profit: {
    words: [['foyda', 5], ['pribil', 5], ['marja', 4], ['zarar', 4], ['ubytok', 4], ['qoldiq', 2]],
    phrases: [['sof foyda', 6], ['sof daromad', 6], ['toza foyda', 6], ['chistiy', 4]],
  },
  prepaid: {
    words: [['oldindan', 5], ['predoplat', 5], ['zaklad', 4], ['zalog', 4], ['prepay', 5]],
    phrases: [['oldindan tolov', 6], ['oldindan tolan', 6], ['oldin tolagan', 5]],
  },
  driversCash: {
    words: [['dastavchik', 5], ['dostavchik', 5], ['dostavshik', 5], ['kuryer', 5], ['kurer', 5], ['haydovchi', 4], ['voditel', 4], ['naqd', 2]],
    phrases: [['qolida pul', 6], ['qolidagi pul', 6], ['qolida qancha', 5], ['kimda pul', 6], ['pul kimda', 6], ['kassaga topshir', 5], ['topshirmagan', 4], ['qolida nech', 5], ['pulni topshir', 6], ['pul topshir', 6], ['topshirdimi', 5]],
  },
  debt: {
    words: [['qarz', 5], ['dolg', 5], ['nasiya', 5], ['qarzdor', 5], ['tolanmagan', 7], ['chegirma', 3], ['skidka', 3]],
  },
  dispatchers: {
    words: [['dispetcher', 5], ['dispecher', 5], ['dispechr', 5], ['operator', 4], ['menejer', 4], ['manager', 4], ['sotuvchi', 4]],
    phrases: [['kim kop buyurtma', 5], ['kim kop zakaz', 5], ['sotuv menejer', 5], ['kim qancha buyurtma', 5]],
  },
  workers: {
    words: [['ishchi', 5], ['yuvuvchi', 5], ['yuvdi', 4], ['yuvgan', 4], ['yuvildi', 4], ['yuvish', 3], ['qadoq', 4], ['upakovka', 4], ['moyshik', 4], ['moyka', 3]],
    phrases: [['kim kop yuv', 6], ['kim qancha yuv', 6], ['kim yuvdi', 5], ['kim tayyorla', 8]],
  },
  salary: {
    words: [['maosh', 5], ['oylik', 4], ['zarplata', 5], ['zp', 4], ['ishhaqi', 5], ['ojlik', 4], ['avans', 2], ['hisoblangan', 2]],
    phrases: [['ish haqi', 5], ['qancha oladi', 4], ['qancha oylik', 5], ['oyligi qancha', 5]],
  },
  attendance: {
    words: [['davomat', 6], ['kechik', 5], ['opozd', 5], ['opazd', 5], ['kelmadi', 4], ['kelmagan', 4], ['kelmagani', 4], ['otsutstv', 4], ['tabel', 4], ['prishel', 3]],
    phrases: [['ishga keldi', 5], ['ishga kelmadi', 6], ['kech qoldi', 5], ['kech qolgan', 5], ['vaqtida keldi', 4], ['kim keldi', 4], ['kim kelmadi', 6], ['nechida keldi', 5], ['soat nechada', 4]],
  },
  compare: {
    words: [['solishtir', 5], ['taqqosla', 5], ['nisbatan', 4], ['sravn', 5], ['farqi', 3], ['osish', 3], ['ozgarish', 3], ['dinamika', 4]],
    phrases: [['kechagiga nisbatan', 6], ['otgan oyga nisbatan', 6], ['oldingi bilan', 5]],
  },
  employees: {
    words: [['xodimlar', 2]],
    phrases: [['nechta xodim', 5], ['xodimlar soni', 5], ['xodimlar royxati', 5], ['kimlar ishlaydi', 5], ['qancha xodim', 5]],
  },
  // Hozir jarayonda turgan buyurtmalar (davrga bog'liq emas).
  pipeline: {
    words: [['jarayon', 5], ['bosqich', 5], ['ombor', 6], ['tayyor', 5], ['navbat', 5], ['olchanmagan', 7], ['yakunlanmagan', 7], ['tugallanmagan', 7], ['prosrochen', 6]],
    phrases: [
      ['faol buyurtma', 7], ['faol zakaz', 7], ['aktiv zakaz', 7], ['aktiv buyurtma', 7], ['ochiq buyurtma', 7], ['ochiq zakaz', 7], ['hozirgi holat', 6],
      ['kechikkan buyurtma', 9], ['kechikkan zakaz', 9], ['kechikayotgan buyurtma', 9], ['kechikayotgan zakaz', 9], ['muddati otgan', 9], ['muddati utgan', 9],
      ['olib ketilmagan', 9], ['yuvish navbat', 6],
    ],
  },
  products: {
    phrases: [['eng kop mahsulot', 5], ['qaysi mahsulot', 5], ['mahsulotlar boyicha', 5], ['mahsulot turlari', 4]],
  },
}

const NOT_DELIVERED = /\byet[kq]az\w*(?:magan|madi|mayapti|maydi)/
/** "Hozir yuvilmoqda", "sexda nima bor" — aniq shakl kerak ("sexga keldi", "yuvildi" boshqa savol). */
const IN_PROGRESS = /\byuvil(?:moqda|yapti|ayotgan)|\bqadoqlan(?:moqda|yapti|ayotgan)|\bsexda\b.*\b(?:bor|nima|turibdi|qoldi|qolgan|hozir)|\bhozir\b.*\bsexda\b/

/** Ism qidirishda e'tiborga olinmaydigan umumiy so'zlar. */
const STOP = new Set(
  'va ham bilan uchun qancha necha nechta nech qanaqa qanday qaysi kim kimlar nima nimaga qachon bugun kecha bu shu u ular biz siz sen men menga bizga bor yoq edi ekan qildi qilgan qildim boldi bolgan haqida haqda boyicha qilib kerak iltimos ayt aytib ber korsat bering kunlik oylik haftalik oy kun hafta yil ishladi ishlagan ishi ishini ishlari jami hamma barcha eng kop kam ozi oz ta dona metr kg so som pul royxat royxati xodim hodim ishchi xodimi joriy otgan oldingi keyingi oxirgi songgi'.split(
    ' ',
  ),
)

interface Parsed {
  text: string
  tokens: string[]
  scores: Map<Intent, number>
  top: Intent | null
  orderNumber: number | null
}

function score(text: string, tokens: string[]): Map<Intent, number> {
  const scores = new Map<Intent, number>()
  const canonText = ` ${tokens.map(canonical).join(' ')} `
  for (const [intent, rule] of Object.entries(RULES) as [Intent, Rule][]) {
    let s = 0
    for (const [stem, w] of rule.words ?? []) {
      if (stem.length <= 3 ? tokens.some((t) => canonical(t) === canonical(stem)) : tokens.some((t) => matchesStem(t, stem))) s += w
    }
    for (const [phrase, w] of rule.phrases ?? []) {
      const p = phrase.split(' ').map(canonical).join(' ')
      if (canonText.includes(` ${p}`)) s += w
      else {
        // Iboradagi har bir so'z xato bilan bo'lsa ham ketma-ket kelsa.
        const parts = phrase.split(' ')
        for (let i = 0; i + parts.length <= tokens.length; i++) {
          if (parts.every((part, j) => matchesStem(tokens[i + j], part))) {
            s += w
            break
          }
        }
      }
    }
    if (s > 0) scores.set(intent, s)
  }
  // "Yetkazilmagan" — "yetkazilgan"ning teskarisi: hali jarayondagi buyurtmalar.
  if (NOT_DELIVERED.test(text) || IN_PROGRESS.test(text)) scores.set('pipeline', (scores.get('pipeline') ?? 0) + 20)
  return scores
}

function parse(raw: string): Parsed {
  const text = normalize(raw)
  const tokens = tokenize(text)
  const scores = score(text, tokens)
  let top: Intent | null = null
  let best = 0
  for (const [intent, s] of scores) {
    if (s > best) {
      best = s
      top = intent
    }
  }
  const numMatch =
    /(?:#|№|buyurtma|zakaz|nomer|raqam|raqamli|order)\s*-?\s*(\d{1,6})\b/.exec(text) ??
    /\b(\d{2,6})\s*-?\s*(?:raqamli\s+)?(?:buyurtma|zakaz)/.exec(text) ??
    /^#?(\d{1,6})(?:\/\d+)?$/.exec(text.trim())
  const orderNumber = numMatch ? Number(numMatch[1]) : null
  return { text, tokens, scores, top, orderNumber }
}

// ---------------------------------------------------------------- Formatlash

const num = groupDigits
const som = (n: number) => `${num(n)} so'm`
/** Buyurtma narxi o'lchovdan keyin chiqadi — ungacha "0 so'm" emas, sababi aytiladi. */
const orderSum = (total: number, count: number) => (count > 0 && total <= 0 ? "narxi hali o'lchanmagan" : som(total))
function qty(n: number, unit: string): string {
  const r = unit === 'dona' ? Math.round(n) : Math.round(n * 10) / 10
  return `${String(r).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${unit === 'sqm' ? 'm²' : unit === 'meter' ? 'metr' : unit}`
}
function units(u: Record<string, number> | undefined | null, empty = '0'): string {
  if (!u) return empty
  const parts = ['sqm', 'meter', 'kg', 'dona'].filter((k) => (u[k] ?? 0) > 0).map((k) => qty(u[k], k))
  return parts.length ? parts.join(', ') : empty
}
function pct(a: number, b: number): string {
  if (b === 0) return a === 0 ? '0%' : '+100%'
  const p = Math.round(((a - b) / Math.abs(b)) * 100)
  return `${p > 0 ? '+' : ''}${p}%`
}

const DEPT: Record<string, string> = { dispatcher: 'Sotuv menejeri', worker: 'Ishchi', delivery: 'Dastavchik', supervisor: 'Nazoratchi' }

function label(r: DateRange, today: string): string {
  const name = periodName(r, today)
  if (r.from === r.to) {
    if (name === 'Bugun' || name === 'Kecha') return `${name} (${formatRange(r, today)})`
    return name
  }
  const month = monthOf(r, today)
  if (month) return monthLabel(month) + (r.to === today ? ' (bugungacha)' : '')
  return name === formatRange(r, today) ? name : `${name} (${formatRange(r, today)})`
}

// ---------------------------------------------------------------- Javob

const SUGGEST_GENERAL = ['Bugungi umumiy hisobot', 'Dastavchiklar qo\'lida qancha pul bor?', 'Bu oy sof foyda qancha?', 'Kim ko\'p yuvdi?']

function answer(title: string, blocks: AgentBlock[], suggestions: string[] = [], links: AgentAnswer['links'] = []): AgentAnswer {
  return { title, blocks, suggestions, links }
}

export async function ask(question: string, src: AgentSource): Promise<AgentAnswer> {
  const raw = question.trim()
  const res = await route(raw, src)
  if (hasCyrillic(raw)) res.latin = cyrillicToLatin(raw)
  return res
}

async function route(raw: string, src: AgentSource): Promise<AgentAnswer> {
  const today = src.today()
  if (!raw) return help()
  // Salomlashuv bilan boshlangan savol: "Assalomu alaykum, bugun qanday?" -> savolning o'zi.
  const GREET = /^(?:(?:assalomu|assalom|salom)(?:\s+alaykum)?|privet|zdravstvuyte|hello|hayrli\s+(?:kun|tong|kech))\b\s*/
  const normalized = normalize(raw)
  const rest = normalized.replace(GREET, '').trim()
  if (rest !== normalized && rest.length === 0) return greeting()
  const p = parse(rest || raw)
  const s = (i: Intent) => p.scores.get(i) ?? 0

  // Xodim ismi (agar bo'lsa).
  const period0 = parsePeriod(p.text, today, { from: today, to: today })
  const nameTokens = p.tokens.filter(
    (t) => t.length >= 3 && !/\d/.test(t) && !STOP.has(t) && !period0.used.has(t) && ![...Object.values(RULES)].some((r) => (r.words ?? []).some(([w]) => matchesStem(t, w))),
  )
  let matched: AgentEmployee[] = []
  if (nameTokens.length > 0) {
    const all = await src.employees().catch(() => [] as AgentEmployee[])
    matched = matchEmployees(nameTokens, all)
  }

  if (s('about') >= 5 || (s('about') > 0 && p.top === 'about')) return about()
  if (p.top === 'greeting' && p.tokens.length <= 4 && !period0.explicit) return greeting()
  if (p.top === 'thanks' && p.tokens.length <= 5) return answer('Arzimaydi!', [{ kind: 'text', text: "Yana savolingiz bo'lsa, bemalol yozing — raqamlarni darhol tekshirib beraman." }], SUGGEST_GENERAL)
  if (p.top === 'help' || s('help') >= 5) return help()

  // Buyurtma raqami: "1245", "#1245", "1245-buyurtma" (sana qismi bo'lmasa).
  if (p.orderNumber !== null && matched.length === 0 && !period0.used.has(String(p.orderNumber))) {
    return orderAnswer(p.orderNumber, src)
  }

  if (matched.length > 1) {
    const exact = matched.filter((e) => e.status === 'active')
    const list = exact.length > 0 ? exact : matched
    if (list.length > 1) {
      return answer(
        'Qaysi xodimni nazarda tutdingiz?',
        [{ kind: 'list', items: list.slice(0, 6).map((e) => ({ title: e.fullName, subtitle: DEPT[e.department] ?? e.department })) }],
        list.slice(0, 4).map((e) => `${e.fullName} ${p.top === 'salary' ? 'maoshi' : p.top === 'attendance' ? 'davomati' : 'haqida'}`),
      )
    }
    matched = list
  }

  if (matched.length === 1) {
    const emp = matched[0]
    const monthDefault = monthRange(today.slice(0, 7), today)
    const period = parsePeriod(p.text, today, monthDefault)
    if (p.top === 'salary' || (s('salary') > 0 && s('salary') >= s('attendance'))) return employeeSalary(emp, period.range, period.explicit, src, today)
    if (p.top === 'attendance' || s('attendance') > 0) return employeeAttendance(emp, period.explicit ? period.range : monthDefault, src, today)
    if (p.top === 'expenses') return employeeExpenses(emp, parsePeriod(p.text, today, { from: today, to: today }).range, src, today)
    if (p.top === 'driversCash' || (p.top === 'delivered' && emp.department === 'delivery')) {
      return employeeCash(emp, parsePeriod(p.text, today, { from: today, to: today }).range, src, today)
    }
    return employeeProfile(emp, period.explicit ? period.range : null, src, today)
  }

  const monthly = p.top === 'salary' || (p.top === 'summary' && p.tokens.some((t) => t === 'oylik' || t === 'oy'))
  const defaultRange = monthly ? monthRange(today.slice(0, 7), today) : { from: today, to: today }
  const period = parsePeriod(p.text, today, defaultRange)
  const r = period.range
  const finish = (a: AgentAnswer) => {
    if (period.clamped) a.blocks.push({ kind: 'note', text: `Davr ${daysInRange(r)} kunga qisqartirildi — bir so'rovda ko'pi bilan 92 kun ko'riladi.` })
    return a
  }

  switch (p.top) {
    case 'compare':
      return finish(await compareAnswer(r, period.explicit, src, today))
    case 'salary':
      return finish(await salaryAll(r, src, today))
    case 'attendance':
      return finish(await attendanceAll(period.explicit ? r : { from: today, to: today }, src, today))
    case 'debt':
      return finish(await debtAnswer(r, src, today))
    case 'employees':
      return employeesAnswer(src)
    case 'pipeline':
      return pipelineAnswer(await src.pipeline(), p.text)
    default:
      break
  }

  if (p.top === null && !period.explicit) return notUnderstood(raw)

  const data = await src.overview(r)
  const L = label(r, today)
  switch (p.top) {
    case 'created':
      return finish(createdAnswer(data, L))
    case 'broughtIn':
      return finish(broughtInAnswer(data, L))
    case 'intake':
    case 'products':
      return finish(intakeAnswer(data, L))
    case 'delivered':
      return finish(deliveredAnswer(data, L))
    case 'prepaid':
      return finish(prepaidAnswer(data, L))
    case 'driversCash':
      return finish(driversAnswer(data, L, r))
    case 'dispatchers':
      return finish(dispatchersAnswer(data, L))
    case 'workers':
      return finish(workersAnswer(data, L))
    case 'revenue':
    case 'expenses':
    case 'profit':
      return finish(moneyAnswer(data, L, p.top))
    default:
      return finish(summaryAnswer(data, L))
  }
}

function matchEmployees(tokens: string[], all: AgentEmployee[]): AgentEmployee[] {
  const scored: { e: AgentEmployee; hits: number }[] = []
  for (const e of all) {
    const parts = normalize(e.fullName).split(' ').filter((x) => x.length >= 3)
    let hits = 0
    for (const part of parts) if (tokens.some((t) => matchesName(t, part))) hits += 1
    if (hits > 0) scored.push({ e, hits })
  }
  if (scored.length === 0) return []
  const max = Math.max(...scored.map((x) => x.hits))
  return scored.filter((x) => x.hits === max).map((x) => x.e)
}

// ---------------------------------------------------------------- Oddiy javoblar

function about(): AgentAnswer {
  return answer(
    'Men — Selta Agent',
    [
      { kind: 'text', text: "Men uzafo.uz jamoasi tomonidan ishlab chiqilgan va doimiy rivojlanib borayotgan yordamchi agentman." },
      {
        kind: 'text',
        text: "Selta Cleaning tizimidagi haqiqiy ma'lumotlar asosida savdo, kassa, chiqimlar, sof foyda, dastavchiklar qo'lidagi pul, xodimlar ishi, davomat va maosh bo'yicha savollaringizga darhol javob beraman. Lotin yoki kirill yozuvida, kichik imlo xatolari bilan yozsangiz ham tushunaman.",
      },
      { kind: 'note', text: "Raqamlarni hech qachon taxmin qilmayman: har bir javob tizimdagi yozuvlardan hisoblanadi." },
    ],
    ['Nima qila olasan?', 'Bugungi umumiy hisobot'],
    [{ label: 'uzafo.uz', to: 'https://uzafo.uz' }],
  )
}

function greeting(): AgentAnswer {
  return answer(
    'Assalomu alaykum!',
    [{ kind: 'text', text: "Men Selta Agentman. Savdo, kassa, xodimlar ishi, davomat yoki maosh haqida so'rang — tizimdan tekshirib, aniq javob beraman." }],
    SUGGEST_GENERAL,
  )
}

function help(): AgentAnswer {
  return answer(
    'Nimalarni so\'rashingiz mumkin',
    [
      {
        kind: 'list',
        items: [
          { title: 'Umumiy hisobot', subtitle: '"Bugun qanday o\'tdi?", "Kechagi hisobot", "Dekabr statistikasi"' },
          { title: 'Savdo va sex', subtitle: '"Bugun nechta buyurtma olindi?", "Necha kvadrat gilam keldi?", "Nechta yetkazildi?"' },
          { title: 'Hozirgi holat', subtitle: '"Nechta zakaz yetkazilmagan?", "Kechikkan buyurtmalar", "Omborda nima bor?"' },
          { title: 'Kassa va foyda', subtitle: '"Bu oy tushum qancha?", "Chiqimlarni kim qildi?", "Sof foyda qancha?"' },
          { title: 'Pul kimda', subtitle: '"Dastavchiklar qo\'lida qancha pul bor?", "Oldindan to\'lovlar"' },
          { title: 'Jamoa', subtitle: '"Kim ko\'p yuvdi?", "Dispetcherlar nechta zakaz oldi?"' },
          { title: 'Xodim haqida', subtitle: '"Bekzod", "Akmalning maoshi", "Dilnoza davomati"' },
          { title: 'Davomat va maosh', subtitle: '"Bugun kim kechikdi?", "Shu oy maoshlar"' },
          { title: 'Buyurtma', subtitle: '"1245-buyurtma" yoki shunchaki "#1245"' },
          { title: 'Solishtirish', subtitle: '"Kechagiga nisbatan", "O\'tgan oy bilan solishtir"' },
        ],
      },
      { kind: 'note', text: "Davrni istalgancha ayting: bugun, kecha, 3 kun oldin, shu hafta, o'tgan oy, 15-dekabr, 1-15 dekabr, oxirgi 10 kun." },
    ],
    SUGGEST_GENERAL,
  )
}

function notUnderstood(raw: string): AgentAnswer {
  return answer(
    'Savolni to\'liq tushunmadim',
    [
      { kind: 'text', text: `"${raw.length > 80 ? `${raw.slice(0, 80)}…` : raw}" — bu savolga mos ma'lumot topa olmadim. Boshqacharoq yozib ko'ring yoki quyidagilardan birini tanlang.` },
    ],
    ['Bugungi umumiy hisobot', 'Nima qila olasan?', 'Chiqimlarni kim qildi?', 'Bugun kim kechikdi?'],
  )
}

// ---------------------------------------------------------------- Umumiy ko'rinish javoblari

function summaryAnswer(d: Overview, L: string): AgentAnswer {
  const inHand = d.drivers.reduce((s, x) => s + (x.handedOver ? 0 : Math.max(x.cashInHand, 0)), 0)
  return answer(
    `${L}: umumiy hisobot`,
    [
      {
        kind: 'stats',
        title: 'Savdo',
        rows: [
          { label: 'Buyurtma olindi', value: `${d.orders.created.count} ta`, hint: orderSum(d.orders.created.total, d.orders.created.count) },
          { label: 'Olib kelindi', value: `${d.orders.broughtIn.count} ta`, hint: `${d.orders.broughtIn.items} ta mahsulot` },
          { label: 'Sexga keldi', value: units(d.intake.units), hint: som(d.intake.price) },
          { label: 'Yetkazildi', value: `${d.orders.delivered.count} ta`, hint: som(d.orders.delivered.amount) },
        ],
      },
      {
        kind: 'stats',
        title: 'Kassa',
        rows: [
          { label: 'Tushum', value: som(d.money.collected) },
          { label: "Oldindan to'lov", value: som(d.money.prepaid) },
          { label: 'Chiqimlar', value: som(d.money.expenses) },
          { label: 'Sof foyda', value: som(d.money.net), strong: true, tone: d.money.net < 0 ? 'bad' : 'accent' },
        ],
      },
      { kind: 'stats', rows: [{ label: "Dastavchiklar qo'lida", value: som(inHand) }] },
    ],
    ['Chiqimlarni kim qildi?', "Dastavchiklar qo'lida qancha pul bor?", 'Kim ko\'p yuvdi?', 'Kechagiga nisbatan solishtir'],
    [{ label: 'Bosh sahifada ochish', to: `/?from=${d.from}&to=${d.to}` }],
  )
}

function createdAnswer(d: Overview, L: string): AgentAnswer {
  const c = d.orders.created
  const avg = c.count ? c.total / c.count : 0
  return answer(
    `${L}: olingan buyurtmalar`,
    [
      {
        kind: 'stats',
        rows: [
          { label: 'Buyurtmalar soni', value: `${c.count} ta`, strong: true },
          { label: 'Jami summa', value: orderSum(c.total, c.count) },
          ...(c.total > 0 ? [{ label: "O'rtacha buyurtma", value: som(avg) }] : []),
        ],
      },
      {
        kind: 'list',
        title: 'Dispetcherlar bo\'yicha',
        items: d.dispatchers.filter((x) => x.count > 0).map((x) => ({ title: x.name, subtitle: orderSum(x.total, x.count), value: `${x.count} ta` })),
      },
    ].filter((b) => b.kind !== 'list' || (b as { items: unknown[] }).items.length > 0) as AgentBlock[],
    ['Nechta olib kelindi?', 'Nechta yetkazildi?', 'Bugungi umumiy hisobot'],
  )
}

function broughtInAnswer(d: Overview, L: string): AgentAnswer {
  const by = new Map<string, number>()
  for (const o of d.intake.orders) {
    const k = o.walkIn ? "Mijozning o'zi" : o.broughtBy || "Noma'lum"
    by.set(k, (by.get(k) ?? 0) + 1)
  }
  return answer(
    `${L}: sexga olib kelinganlar`,
    [
      {
        kind: 'stats',
        rows: [
          { label: 'Buyurtmalar', value: `${d.orders.broughtIn.count} ta`, strong: true },
          { label: 'Mahsulotlar', value: `${d.orders.broughtIn.items} ta` },
          { label: 'Hajmi', value: units(d.intake.units) },
          { label: 'Narxi', value: som(d.intake.price) },
        ],
      },
      ...(by.size > 0
        ? [{ kind: 'list' as const, title: 'Kim olib keldi', items: [...by.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ title: k, value: `${v} ta` })) }]
        : []),
    ],
    ['Necha kvadrat gilam keldi?', 'Nechta yetkazildi?'],
  )
}

function intakeAnswer(d: Overview, L: string): AgentAnswer {
  const cats = d.intake.categories.filter((c) => c.items > 0)
  const others = d.intake.products.filter((p) => p.category === 'boshqa')
  const blocks: AgentBlock[] = [
    {
      kind: 'stats',
      rows: [
        { label: 'Jami hajm', value: units(d.intake.units), strong: true },
        { label: 'Mahsulotlar', value: `${d.intake.items} ta` },
        { label: 'Umumiy narxi', value: som(d.intake.price) },
      ],
    },
  ]
  if (cats.length > 0) {
    blocks.push({ kind: 'list', title: 'Toifalar bo\'yicha', items: cats.map((c) => ({ title: c.label, subtitle: `${c.items} ta, ${units(c.units)}`, value: som(c.price) })) })
  }
  if (others.length > 0) {
    blocks.push({ kind: 'list', title: 'Boshqa mahsulotlar', items: others.slice(0, 8).map((p) => ({ title: p.name, subtitle: `${p.items} ta, ${units(p.units)}`, value: som(p.price) })), more: Math.max(0, others.length - 8) })
  }
  if (d.intake.unmeasured > 0) blocks.push({ kind: 'note', text: `${d.intake.unmeasured} ta mahsulot hali o'lchanmagan — ularning narxi keyin qo'shiladi.` })
  return answer(`${L}: sexga kelgan hajm`, blocks, ['Kim ko\'p yuvdi?', 'Bugungi umumiy hisobot'])
}

function deliveredAnswer(d: Overview, L: string): AgentAnswer {
  const o = d.orders.delivered
  return answer(
    `${L}: yetkazilganlar`,
    [
      {
        kind: 'stats',
        rows: [
          { label: 'Buyurtmalar', value: `${o.count} ta`, strong: true },
          { label: 'Mahsulotlar', value: `${o.items} ta` },
          ...(o.onsite > 0 ? [{ label: 'Joyida yuvish', value: `${o.onsite} ta` }] : []),
          { label: 'Mijozlardan olindi', value: som(o.amount) },
        ],
      },
      {
        kind: 'list',
        title: 'Dastavchiklar bo\'yicha',
        items: d.drivers.filter((x) => x.deliveredOrders > 0).map((x) => ({ title: x.name, subtitle: som(x.collected), value: `${x.deliveredOrders} ta` })),
      },
    ].filter((b) => b.kind !== 'list' || (b as { items: unknown[] }).items.length > 0) as AgentBlock[],
    ["Dastavchiklar qo'lida qancha pul bor?", 'Sof foyda qancha?'],
  )
}

function prepaidAnswer(d: Overview, L: string): AgentAnswer {
  const p = d.prepayments
  return answer(
    `${L}: oldindan to'lovlar`,
    [
      { kind: 'stats', rows: [{ label: 'Jami', value: som(p.total), strong: true }, { label: 'Mijozlar', value: `${p.count} ta` }] },
      ...(p.rows.length > 0
        ? [{ kind: 'list' as const, items: p.rows.slice(0, 10).map((r) => ({ title: `#${r.orderNumber} ${r.customerName}`.trim(), subtitle: `Qabul qildi: ${r.employeeName}`, value: som(r.amount) })), more: Math.max(0, p.rows.length - 10) }]
        : [{ kind: 'text' as const, text: "Bu davrda oldindan to'lov bo'lmagan." }]),
    ],
    ['Tushum qancha?', 'Bugungi umumiy hisobot'],
  )
}

function driversAnswer(d: Overview, L: string, r: DateRange): AgentAnswer {
  const single = r.from === r.to
  const rows = d.drivers.filter((x) => x.collected > 0 || x.cashInHand !== 0)
  const total = rows.reduce((s, x) => s + (single && x.handedOver ? 0 : Math.max(x.cashInHand, 0)), 0)
  return answer(
    `${L}: dastavchiklar qo'lidagi pul`,
    [
      { kind: 'stats', rows: [{ label: single ? 'Topshirilmagan naqd' : 'Jami naqd', value: som(total), strong: true }] },
      rows.length > 0
        ? {
            kind: 'list',
            items: rows.map((x) => ({
              title: x.name,
              subtitle: `${x.deliveredOrders} ta yetkazdi, karta ${num(x.card)}${x.cashExpenses > 0 ? `, chiqim ${num(x.cashExpenses)}` : ''}${single && x.handedOver ? ', topshirdi' : ''}`,
              value: x.cashInHand < 0 ? `unga ${som(-x.cashInHand)}` : som(x.cashInHand),
              tone: single && x.handedOver ? ('good' as const) : x.cashInHand < 0 ? ('bad' as const) : undefined,
            })),
          }
        : { kind: 'text', text: 'Bu davrda dastavchiklar pul olmagan.' },
      ...(single ? [] : [{ kind: 'note' as const, text: 'Kassaga topshirish kunlik belgilanadi — aniq qoldiqni bitta kun bo\'yicha so\'rang.' }]),
    ],
    ['Bugun nechta yetkazildi?', 'Chiqimlarni kim qildi?'],
    [{ label: 'Bosh sahifada belgilash', to: `/?from=${d.from}&to=${d.to}` }],
  )
}

function dispatchersAnswer(d: Overview, L: string): AgentAnswer {
  const rows = d.dispatchers
  return answer(
    `${L}: dispetcherlar`,
    [
      { kind: 'stats', rows: [{ label: 'Jami buyurtma', value: `${d.orders.created.count} ta`, strong: true }, { label: 'Jami summa', value: orderSum(d.orders.created.total, d.orders.created.count) }] },
      { kind: 'list', items: rows.map((x, i) => ({ title: `${i + 1}. ${x.name}`, subtitle: orderSum(x.total, x.count), value: `${x.count} ta` })) },
    ],
    ['Kim ko\'p yuvdi?', 'Bugungi umumiy hisobot'],
  )
}

function workersAnswer(d: Overview, L: string): AgentAnswer {
  const rows = [...d.workers].sort((a, b) => b.washed.units.sqm - a.washed.units.sqm || b.washed.items - a.washed.items)
  const total = rows.reduce((s, x) => s + x.washed.units.sqm, 0)
  return answer(
    `${L}: ishchilar`,
    [
      { kind: 'stats', rows: [{ label: 'Jami yuvildi', value: qty(total, 'sqm'), strong: true }, { label: 'Mahsulotlar', value: `${rows.reduce((s, x) => s + x.washed.items, 0)} ta` }] },
      {
        kind: 'list',
        items: rows.map((x, i) => ({
          title: `${i + 1}. ${x.name}`,
          subtitle: `Qadoqladi: ${units(x.packed.units)}${x.rewashed > 0 ? `, qayta yuvdi: ${x.rewashed}` : ''}`,
          value: units(x.washed.units, 'yuvmadi'),
        })),
      },
    ],
    ['Dispetcherlar nechta zakaz oldi?', 'Shu oy maoshlar'],
  )
}

function moneyAnswer(d: Overview, L: string, focus: Intent): AgentAnswer {
  const m = d.money
  const blocks: AgentBlock[] = [
    {
      kind: 'stats',
      title: 'Tushum',
      rows: [
        { label: 'Jami tushum', value: som(m.collected), strong: focus === 'revenue' },
        { label: 'Yetkazilganlardan', value: som(m.fromDelivery) },
        { label: "Oldindan to'lov", value: som(m.prepaid) },
        ...(m.settled > 0 ? [{ label: 'Qarz qaytishi', value: som(m.settled) }] : []),
        { label: 'Naqd / karta', value: `${num(m.cash)} / ${num(m.card)}` },
      ],
    },
    { kind: 'stats', rows: [{ label: 'Chiqimlar', value: som(m.expenses), strong: focus === 'expenses' }] },
  ]
  if (focus === 'expenses' && d.expenses.byPerson.length > 0) {
    blocks.push({ kind: 'list', title: 'Kim chiqim qildi', items: d.expenses.byPerson.map((x) => ({ title: x.name, subtitle: `${x.count} ta chiqim`, value: som(x.amount) })) })
    blocks.push({
      kind: 'list',
      title: 'Chiqimlar',
      items: d.expenses.items.slice(0, 8).map((x) => ({ title: x.name, subtitle: x.who ?? 'Admin', value: som(x.amount) })),
      more: Math.max(0, d.expenses.items.length - 8),
    })
  }
  blocks.push({ kind: 'stats', rows: [{ label: 'Sof foyda', value: som(m.net), strong: true, tone: m.net < 0 ? 'bad' : 'accent' }] })
  blocks.push({ kind: 'note', text: 'Sof foyda = tushum − chiqimlar. Maosh va oylik doimiy xarajatlar (ijara) bunga kirmaydi.' })
  const title = focus === 'expenses' ? 'chiqimlar' : focus === 'profit' ? 'sof foyda' : 'tushum'
  return answer(`${L}: ${title}`, blocks, focus === 'expenses' ? ['Sof foyda qancha?', 'Bu oy chiqimlar'] : ['Chiqimlarni kim qildi?', 'O\'tgan oy bilan solishtir'], focus === 'expenses' ? [{ label: "Chiqimlar bo'limi", to: '/expenses' }] : [])
}

async function compareAnswer(r: DateRange, explicit: boolean, src: AgentSource, today: string): Promise<AgentAnswer> {
  const cur = explicit ? r : { from: today, to: today }
  const prev = previousPeriod(cur, today)
  const [a, b] = await Promise.all([src.overview(cur), src.overview(prev)])
  const row = (lbl: string, x: number, y: number, money = true) => ({
    label: lbl,
    value: money ? som(x) : `${x} ta`,
    hint: `${money ? num(y) : `${y} ta`} edi, ${pct(x, y)}`,
    tone: x > y ? ('good' as const) : x < y ? ('bad' as const) : undefined,
  })
  return answer(
    `${label(cur, today)} va ${label(prev, today)}`,
    [
      {
        kind: 'stats',
        rows: [
          row('Buyurtma olindi', a.orders.created.count, b.orders.created.count, false),
          row('Yetkazildi', a.orders.delivered.count, b.orders.delivered.count, false),
          row('Tushum', a.money.collected, b.money.collected),
          { ...row('Chiqimlar', a.money.expenses, b.money.expenses), tone: a.money.expenses > b.money.expenses ? 'bad' : a.money.expenses < b.money.expenses ? 'good' : undefined },
          { ...row('Sof foyda', a.money.net, b.money.net), strong: true },
        ],
      },
      { kind: 'note', text: `Sexga kelgan hajm: ${units(a.intake.units)} (oldin ${units(b.intake.units)}).` },
    ],
    ['Bu oyni o\'tgan oy bilan solishtir', 'Bugungi umumiy hisobot'],
  )
}

async function debtAnswer(r: DateRange, src: AgentSource, today: string): Promise<AgentAnswer> {
  const [debts, d] = await Promise.all([src.debts().catch(() => null), src.overview(r)])
  const blocks: AgentBlock[] = []
  if (debts) blocks.push({ kind: 'stats', title: 'Hozirgi holat', rows: [{ label: 'Yopilmagan qarzlar', value: som(debts.amount), strong: true }, { label: 'Buyurtmalar', value: `${debts.count} ta` }] })
  blocks.push({
    kind: 'stats',
    title: label(r, today),
    rows: [
      { label: 'Qarzga qoldi', value: som(d.money.debt) },
      { label: 'Chegirma berildi', value: som(d.money.discount) },
      { label: 'Qarz qaytishi', value: som(d.money.settled) },
    ],
  })
  return answer('Qarz va chegirmalar', blocks, ['Bugungi umumiy hisobot'], [{ label: "Qarzlar bo'limi", to: '/finance' }])
}

/** So'ralgan bosqich: shu raqam javobning birinchi gapi bo'ladi. */
const STAGE_ASKED: [RegExp, PipelineKey][] = [
  [/ombor/, 'warehouse'],
  [/kechik|muddati|prosroch/, 'overdue'],
  [/o'?lchanmagan/, 'unmeasured'],
  [/olib ketilmagan/, 'new'],
  [/navbat/, 'pending'],
  [/yuvil(?:moqda|yapti|ayotgan)/, 'washing'],
  [/qadoqlan(?:moqda|yapti|ayotgan)/, 'packing'],
  [/tayyor/, 'ready'],
]

function pipelineAnswer(p: Pipeline, text: string): AgentAnswer {
  if (p.total === 0) return answer('Hozirgi holat', [{ kind: 'text', text: "Hozir jarayonda buyurtma yo'q — hammasi yakunlangan." }], SUGGEST_GENERAL)
  const asked = STAGE_ASKED.find(([re]) => re.test(text))?.[1]
  const stage = asked ? p.stages.find((s) => s.key === asked) : undefined
  const lead = stage
    ? stage.value > 0
      ? `${stage.label}: ${num(stage.value)} ta ${stage.unit} (${stage.hint}).`
      : `${stage.label} (${stage.hint}): hozir yo'q.`
    : asked === 'warehouse'
      ? "Omborda turgan mahsulot hozir yo'q."
      : `${num(p.total)} ta buyurtma hali yakunlanmagan.`
  return answer(
    'Faol buyurtmalar: hozirgi holat',
    [
      { kind: 'text', text: lead },
      {
        kind: 'stats',
        rows: [
          { label: 'Jami faol buyurtma', value: `${num(p.total)} ta`, strong: true },
          ...p.stages
            .filter((s) => s.value > 0)
            .map((s) => ({ label: s.label, value: `${num(s.value)} ta ${s.unit}`, hint: s.hint, ...(s.key === 'overdue' ? { tone: 'bad' as const } : {}) })),
        ],
      },
    ],
    ['Bugun nechta yetkazildi?', 'Bugungi umumiy hisobot'],
    [{ label: stage && stage.value > 0 ? `${stage.label}: ro'yxat` : 'Buyurtmalar', to: stage && stage.value > 0 ? stage.to : '/orders' }],
  )
}

async function employeesAnswer(src: AgentSource): Promise<AgentAnswer> {
  const all = (await src.employees()).filter((e) => e.status === 'active')
  const by = new Map<string, AgentEmployee[]>()
  for (const e of all) by.set(e.department, [...(by.get(e.department) ?? []), e])
  return answer(
    `Faol xodimlar: ${all.length} ta`,
    [...by.entries()].map(([dept, list]) => ({ kind: 'list' as const, title: `${DEPT[dept] ?? dept} (${list.length})`, items: list.map((e) => ({ title: e.fullName })) })),
    all.slice(0, 2).map((e) => `${e.fullName.split(' ')[0]} haqida`),
    [{ label: "Xodimlar bo'limi", to: '/employees' }],
  )
}

// ---------------------------------------------------------------- Maosh va davomat

async function salaryAll(r: DateRange, src: AgentSource, today: string): Promise<AgentAnswer> {
  const w = await src.work(r)
  const rows = w.employees.filter((e) => e.pay && e.pay.total !== 0).sort((a, b) => (b.pay?.total ?? 0) - (a.pay?.total ?? 0))
  const total = rows.reduce((s, e) => s + (e.pay?.total ?? 0), 0)
  return answer(
    `${label(r, today)}: maoshlar`,
    [
      { kind: 'stats', rows: [{ label: w.month ? 'Jami hisoblangan maosh' : 'Davrdagi ishbay haqi', value: som(total), strong: true }, { label: 'Xodimlar', value: `${rows.length} ta` }] },
      { kind: 'list', items: rows.map((e) => ({ title: e.fullName, subtitle: DEPT[e.department] ?? e.department, value: som(e.pay?.total ?? 0) })) },
      ...(w.month ? [{ kind: 'note' as const, text: "Oylik fiksa qo'shilgan, berilgan avanslar ayirilgan. Oy tugaguncha raqam o'sib boradi." }] : [{ kind: 'note' as const, text: "Oy tanlanmagani uchun faqat ishbay qismi ko'rsatildi (fiksa oy bo'yicha hisoblanadi)." }]),
    ],
    rows.slice(0, 2).map((e) => `${e.fullName.split(' ')[0]} maoshi`),
    [{ label: "Maosh bo'limi", to: '/payroll' }],
  )
}

function expectedWorkDays(r: DateRange, workDays: number[], today: string): string[] {
  const days: string[] = []
  for (let d = r.from; d <= r.to && d <= today; d = addDays(d, 1)) {
    const jsDay = (weekdayIndex(d) + 1) % 7 // 0 = Yakshanba
    if (workDays.includes(jsDay)) days.push(d)
  }
  return days
}

async function attendanceAll(r: DateRange, src: AgentSource, today: string): Promise<AgentAnswer> {
  const [config, records, employees] = await Promise.all([src.attendanceConfig(), src.attendance(r), src.employees()])
  const enrolled = employees.filter((e) => e.status === 'active' && e.attendanceEnabled)
  if (!config.enabled || enrolled.length === 0) {
    return answer('Davomat', [{ kind: 'text', text: "Davomat nazorati yoqilmagan yoki unga birorta xodim qo'shilmagan." }], [], [{ label: "Davomat bo'limi", to: '/attendance' }])
  }
  const byEmp = new Map<string, AgentAttendance[]>()
  for (const rec of records) byEmp.set(rec.employeeId, [...(byEmp.get(rec.employeeId) ?? []), rec])
  const days = expectedWorkDays(r, config.workDays, today)
  const single = r.from === r.to

  if (single) {
    const day = r.to
    const isWork = days.includes(day)
    const came = enrolled.map((e) => ({ e, rec: (byEmp.get(e.id) ?? []).find((x) => x.date === day) }))
    const onTime = came.filter((x) => x.rec?.status === 'on_time')
    const late = came.filter((x) => x.rec?.status === 'late')
    const absent = came.filter((x) => !x.rec)
    const blocks: AgentBlock[] = [
      {
        kind: 'stats',
        rows: [
          { label: 'Vaqtida keldi', value: `${onTime.length} ta`, tone: 'good' },
          { label: 'Kechikdi', value: `${late.length} ta`, tone: late.length ? 'bad' : undefined },
          { label: isWork ? 'Kelmadi (yoki belgilamadi)' : 'Belgilamadi', value: `${absent.length} ta` },
        ],
      },
    ]
    if (late.length) blocks.push({ kind: 'list', title: 'Kechikkanlar', items: late.map((x) => ({ title: x.e.fullName, value: x.rec?.time ?? '', tone: 'bad' as const })) })
    if (absent.length) blocks.push({ kind: 'list', title: day === today ? 'Hali belgilamaganlar' : 'Kelmaganlar', items: absent.map((x) => ({ title: x.e.fullName, subtitle: DEPT[x.e.department] ?? x.e.department })) })
    if (!isWork) blocks.push({ kind: 'note', text: 'Bu kun ish kuni emas (sozlamalar bo\'yicha).' })
    blocks.push({ kind: 'note', text: `Ish boshlanishi: ${config.arrivalTime}.` })
    return answer(`${label(r, today)}: davomat`, blocks, ['Shu oy davomati', 'Bugungi umumiy hisobot'], [{ label: "Davomat bo'limi", to: '/attendance' }])
  }

  const rows = enrolled
    .map((e) => {
      const recs = (byEmp.get(e.id) ?? []).filter((x) => days.includes(x.date))
      const lateN = recs.filter((x) => x.status === 'late').length
      return { e, present: recs.length, late: lateN, absent: Math.max(0, days.filter((d) => d !== today).length - recs.filter((x) => x.date !== today).length) }
    })
    .sort((a, b) => b.late + b.absent - (a.late + a.absent))
  return answer(
    `${label(r, today)}: davomat`,
    [
      { kind: 'stats', rows: [{ label: 'Ish kunlari', value: `${days.length} kun` }, { label: 'Nazoratdagi xodimlar', value: `${enrolled.length} ta` }] },
      { kind: 'list', items: rows.map((x) => ({ title: x.e.fullName, subtitle: `Keldi ${x.present} kun, kechikdi ${x.late}, kelmadi ${x.absent}`, value: x.late + x.absent > 0 ? `${x.late + x.absent} ta qoidabuzarlik` : 'a\'lo', tone: x.late + x.absent > 0 ? ('bad' as const) : ('good' as const) })) },
    ],
    ['Bugun kim kechikdi?'],
    [{ label: "Davomat bo'limi", to: '/attendance' }],
  )
}

function lineText(lines: PayWorkLine[]): string {
  const totals: Record<string, number> = {}
  for (const l of lines) totals[l.unit] = (totals[l.unit] ?? 0) + l.amount
  return units(totals, '0')
}

async function employeeSalary(e: AgentEmployee, r: DateRange, explicit: boolean, src: AgentSource, today: string): Promise<AgentAnswer> {
  const range = explicit ? r : monthRange(today.slice(0, 7), today)
  const w = await src.work(range)
  const row = w.employees.find((x) => x.id === e.id)
  if (!row?.pay) {
    return answer(`${e.fullName}: maosh`, [{ kind: 'text', text: "Bu xodim uchun maosh usuli belgilanmagan — Xodimlar bo'limida sozlang." }], [], [{ label: 'Xodim sahifasi', to: `/employees/${e.id}` }])
  }
  const pay = row.pay
  const rows: { label: string; value: string; hint?: string; strong?: boolean; tone?: Tone }[] = [
    ...pay.lines.map((l) => ({ label: l.label, value: som(l.amount), hint: l.detail || undefined })),
  ]
  if (pay.baseIncluded && pay.base > 0) rows.push({ label: 'Baza (oylik)', value: som(pay.base) })
  if (pay.advances > 0) rows.push({ label: 'Berilgan avanslar', value: `−${som(pay.advances)}` })
  rows.push({ label: w.month ? "Qo'lga beriladi" : 'Jami', value: som(pay.total), strong: true, tone: 'accent' })
  return answer(
    `${e.fullName}: ${w.month ? `${monthLabel(w.month)} maoshi` : `${label(range, today)} ishbay haqi`}`,
    [
      { kind: 'stats', rows },
      ...(!w.month ? [{ kind: 'note' as const, text: "Oylik fiksa faqat butun oy so'ralganda qo'shiladi." }] : range.to === today ? [{ kind: 'note' as const, text: 'Joriy oy hali tugamagan — raqam bugungacha qilingan ish bo\'yicha.' }] : []),
    ],
    [`${e.fullName.split(' ')[0]} davomati`, `${e.fullName.split(' ')[0]} bugun nima qildi?`],
    [{ label: 'Xodim sahifasi', to: `/employees/${e.id}` }],
  )
}

async function employeeAttendance(e: AgentEmployee, r: DateRange, src: AgentSource, today: string): Promise<AgentAnswer> {
  const [config, records] = await Promise.all([src.attendanceConfig(), src.attendance(r)])
  if (!e.attendanceEnabled || !config.enabled) {
    return answer(`${e.fullName}: davomat`, [{ kind: 'text', text: 'Bu xodim davomat nazoratiga qo\'shilmagan.' }], [], [{ label: "Davomat bo'limi", to: '/attendance' }])
  }
  const days = expectedWorkDays(r, config.workDays, today)
  const mine = records.filter((x) => x.employeeId === e.id && days.includes(x.date))
  const late = mine.filter((x) => x.status === 'late')
  const absentDays = days.filter((d) => d !== today && !mine.some((x) => x.date === d))
  const todayRec = mine.find((x) => x.date === today)
  const times = mine.map((x) => x.time).filter((t): t is string => !!t).map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)))
  const avg = times.length ? Math.round(times.reduce((s, x) => s + x, 0) / times.length) : null
  const fmtDay = (d: string) => `${Number(d.slice(8))}.${d.slice(5, 7)}`
  const blocks: AgentBlock[] = [
    {
      kind: 'stats',
      rows: [
        { label: 'Ish kunlari', value: `${days.length} kun` },
        { label: 'Keldi', value: `${mine.length} kun`, tone: 'good' },
        { label: 'Kechikdi', value: `${late.length} marta`, tone: late.length ? 'bad' : undefined },
        { label: 'Kelmadi', value: `${absentDays.length} kun`, tone: absentDays.length ? 'bad' : undefined },
        ...(avg !== null ? [{ label: "O'rtacha kelish vaqti", value: `${String(Math.floor(avg / 60)).padStart(2, '0')}:${String(avg % 60).padStart(2, '0')}` }] : []),
      ],
    },
  ]
  if (r.to === today) blocks.push({ kind: 'text', text: todayRec ? `Bugun ${todayRec.time ?? ''} da keldi${todayRec.status === 'late' ? ' (kechikdi)' : ''}.` : "Bugun hali kelganini belgilamagan." })
  if (late.length) blocks.push({ kind: 'list', title: 'Kechikkan kunlari', items: late.map((x) => ({ title: fmtDay(x.date), value: x.time ?? '', tone: 'bad' as const })) })
  if (absentDays.length) blocks.push({ kind: 'note', text: `Kelmagan kunlari: ${absentDays.map(fmtDay).join(', ')}.` })
  return answer(`${e.fullName}: davomat, ${label(r, today)}`, blocks, [`${e.fullName.split(' ')[0]} maoshi`], [{ label: "Davomat bo'limi", to: '/attendance' }])
}

async function employeeExpenses(e: AgentEmployee, r: DateRange, src: AgentSource, today: string): Promise<AgentAnswer> {
  const d = await src.overview(r)
  const items = d.expenses.items.filter((x) => x.employeeId === e.id)
  const total = items.reduce((s, x) => s + x.amount, 0)
  return answer(
    `${e.fullName}: chiqimlar, ${label(r, today)}`,
    [
      { kind: 'stats', rows: [{ label: 'Jami', value: som(total), strong: true }, { label: 'Soni', value: `${items.length} ta` }] },
      ...(items.length ? [{ kind: 'list' as const, items: items.map((x) => ({ title: x.name, subtitle: x.fromCash ? "Qo'lidagi naqddan" : undefined, value: som(x.amount) })) }] : []),
    ],
    [`${e.fullName.split(' ')[0]} haqida`],
  )
}

async function employeeCash(e: AgentEmployee, r: DateRange, src: AgentSource, today: string): Promise<AgentAnswer> {
  const d = await src.overview(r)
  const x = d.drivers.find((v) => v.id === e.id)
  const single = r.from === r.to
  if (!x) {
    return answer(
      `${e.fullName}: ${label(r, today)}`,
      [{ kind: 'text', text: "Bu davrda yetkazish yoki mijozdan pul olish qayd etilmagan — qo'lida naqd pul yo'q." }],
      [`${e.fullName.split(' ')[0]} haqida`],
    )
  }
  const rows: { label: string; value: string; hint?: string; strong?: boolean; tone?: Tone }[] = [
    { label: 'Yetkazdi', value: `${x.deliveredOrders} ta buyurtma`, hint: `${x.deliveredItems} ta mahsulot` },
    ...(x.pickedUpOrders > 0 ? [{ label: 'Olib keldi', value: `${x.pickedUpOrders} ta buyurtma` }] : []),
    { label: 'Mijozlardan oldi', value: som(x.collected) },
    { label: 'Shundan karta', value: som(x.card) },
    ...(x.cashExpenses > 0 ? [{ label: 'Naqddan chiqim', value: `−${som(x.cashExpenses)}` }] : []),
    {
      label: x.cashInHand < 0 ? 'Unga qaytarish kerak' : "Qo'lidagi naqd",
      value: som(Math.abs(x.cashInHand)),
      strong: true,
      tone: single && x.handedOver ? 'good' : x.cashInHand < 0 ? 'bad' : 'accent',
    },
  ]
  return answer(
    `${e.fullName}: ${label(r, today)}`,
    [
      { kind: 'stats', rows },
      ...(single
        ? [{ kind: 'note' as const, text: x.handedOver ? 'Kassaga topshirgan deb belgilangan.' : 'Hali kassaga topshirilmagan — bosh sahifada belgilashingiz mumkin.' }]
        : []),
    ],
    [`${e.fullName.split(' ')[0]} haqida`, "Dastavchiklar qo'lida qancha pul bor?"],
    [{ label: 'Bosh sahifada ochish', to: `/?from=${d.from}&to=${d.to}` }],
  )
}

function workSummary(e: WorkEmployee): { label: string; value: string; hint?: string }[] {
  const w = e.work
  const rows: { label: string; value: string; hint?: string }[] = []
  const washed = w.washed.reduce((s, l) => s + l.count, 0)
  const packed = w.packed.reduce((s, l) => s + l.count, 0)
  const rewashed = w.rewashed.reduce((s, l) => s + l.count, 0)
  if (washed > 0) rows.push({ label: 'Yuvdi', value: lineText(w.washed), hint: `${washed} ta mahsulot` })
  if (packed > 0) rows.push({ label: 'Qadoqladi', value: lineText(w.packed), hint: `${packed} ta mahsulot` })
  if (rewashed > 0) rows.push({ label: 'Qayta yuvdi', value: `${rewashed} ta`, hint: "haq to'lanmaydi" })
  if (w.created.orders > 0) rows.push({ label: 'Buyurtma oldi', value: `${w.created.orders} ta`, hint: orderSum(w.created.revenue, w.created.orders) })
  if (w.pickedUp.orders > 0) rows.push({ label: 'Olib keldi', value: `${w.pickedUp.orders} ta buyurtma`, hint: `${w.pickedUp.items} ta mahsulot` })
  if (w.deliveredMoney.orders > 0) rows.push({ label: 'Yetkazdi', value: `${w.deliveredMoney.orders} ta buyurtma`, hint: `${som(w.deliveredMoney.collected)} oldi` })
  if (w.onsite.orders > 0) rows.push({ label: 'Joyida yuvish', value: `${w.onsite.orders} ta`, hint: som(w.onsite.revenue) })
  return rows
}

async function employeeProfile(e: AgentEmployee, explicitRange: DateRange | null, src: AgentSource, today: string): Promise<AgentAnswer> {
  const month = monthRange(today.slice(0, 7), today)
  const todayR = { from: today, to: today }
  const attRange = explicitRange ?? month
  const [monthWork, dayWork, config, records] = await Promise.all([
    src.work(explicitRange ?? month),
    explicitRange ? Promise.resolve(null) : src.work(todayR),
    src.attendanceConfig().catch(() => null),
    src.attendance(attRange).catch(() => [] as AgentAttendance[]),
  ])
  const row = monthWork.employees.find((x) => x.id === e.id)
  const dayRow = dayWork?.employees.find((x) => x.id === e.id)
  const cashRange = explicitRange ?? todayR
  const driver = e.department === 'delivery' ? (await src.overview(cashRange).catch(() => null))?.drivers.find((x) => x.id === e.id) : undefined
  const blocks: AgentBlock[] = [{ kind: 'text', text: `${DEPT[e.department] ?? e.department}${e.status !== 'active' ? ' (ishdan bo\'shatilgan)' : ''}.` }]

  if (!explicitRange) {
    const t = dayRow ? workSummary(dayRow) : []
    blocks.push(t.length ? { kind: 'stats', title: 'Bugun', rows: t } : { kind: 'stats', title: 'Bugun', rows: [{ label: 'Ish', value: 'qayd etilmagan' }] })
  }
  const m = row ? workSummary(row) : []
  blocks.push({ kind: 'stats', title: explicitRange ? label(explicitRange, today) : `${monthLabel(today.slice(0, 7))} (bugungacha)`, rows: m.length ? m : [{ label: 'Ish', value: 'qayd etilmagan' }] })

  if (driver && (driver.collected > 0 || driver.cashInHand !== 0)) {
    const single = cashRange.from === cashRange.to
    blocks.push({
      kind: 'stats',
      title: explicitRange ? `Kassa (${label(cashRange, today)})` : 'Kassa (bugun)',
      rows: [
        { label: 'Mijozlardan oldi', value: som(driver.collected), hint: `karta ${num(driver.card)}` },
        {
          label: driver.cashInHand < 0 ? 'Unga qaytarish kerak' : "Qo'lidagi naqd",
          value: som(Math.abs(driver.cashInHand)),
          hint: single ? (driver.handedOver ? 'kassaga topshirdi' : 'topshirilmagan') : undefined,
          strong: true,
          tone: single && driver.handedOver ? 'good' : driver.cashInHand < 0 ? 'bad' : 'accent',
        },
      ],
    })
  }

  if (config?.enabled && e.attendanceEnabled) {
    const days = expectedWorkDays(attRange, config.workDays, today)
    const mine = records.filter((x) => x.employeeId === e.id && days.includes(x.date))
    const lateN = mine.filter((x) => x.status === 'late').length
    const absentN = days.filter((d) => d !== today && !mine.some((x) => x.date === d)).length
    const todayRec = mine.find((x) => x.date === today)
    const single = attRange.from === attRange.to
    blocks.push({
      kind: 'stats',
      title: explicitRange ? `Davomat (${label(attRange, today)})` : 'Davomat (shu oy)',
      rows: single
        ? [
            {
              label: 'Holati',
              value: mine[0] ? `${mine[0].time ?? 'keldi'}${mine[0].status === 'late' ? ', kechikdi' : ', vaqtida'}` : days.length ? (attRange.to === today ? 'belgilamagan' : 'kelmagan') : 'ish kuni emas',
              tone: mine[0]?.status === 'late' || (!mine[0] && days.length && attRange.to !== today) ? 'bad' : mine[0] ? 'good' : undefined,
            },
          ]
        : [
            { label: 'Keldi', value: `${mine.length} kun`, hint: `${days.length} ish kunidan` },
            { label: 'Kechikdi', value: `${lateN} marta`, tone: lateN ? 'bad' : undefined },
            { label: 'Kelmadi', value: `${absentN} kun`, tone: absentN ? 'bad' : undefined },
            ...(attRange.to === today
              ? [{ label: 'Bugun', value: todayRec ? `${todayRec.time ?? 'keldi'}${todayRec.status === 'late' ? ', kechikdi' : ''}` : 'belgilamagan' }]
              : []),
          ],
    })
  }

  // Maosh — har doim joriy oy bo'yicha.
  const payRow = explicitRange ? (await src.work(month)).employees.find((x) => x.id === e.id) : row
  if (payRow?.pay) {
    blocks.push({
      kind: 'stats',
      title: `Maosh (${monthLabel(today.slice(0, 7)).toLowerCase()})`,
      rows: [
        ...(payRow.pay.base > 0 ? [{ label: 'Fiksa', value: som(payRow.pay.base) }] : []),
        ...(payRow.pay.variable > 0 ? [{ label: 'Ishbay', value: som(payRow.pay.variable) }] : []),
        ...(payRow.pay.advances > 0 ? [{ label: 'Avanslar', value: `−${som(payRow.pay.advances)}` }] : []),
        { label: 'Hozircha hisoblangan', value: som(payRow.pay.total), strong: true, tone: 'accent' as const },
      ],
    })
  } else {
    blocks.push({ kind: 'note', text: "Maosh usuli belgilanmagan." })
  }
  const first = e.fullName.split(' ')[0]
  return answer(e.fullName, blocks, [`${first} maoshi`, `${first} davomati`, `${first} o'tgan oy`], [{ label: 'Xodim sahifasi', to: `/employees/${e.id}` }])
}

// ---------------------------------------------------------------- Buyurtma

const STATUS: Record<string, string> = {
  new: 'Yangi',
  picked_up: 'Olib ketildi',
  brought_in: 'Sexga keldi',
  washing: 'Yuvilmoqda',
  packing: 'Qadoqlanmoqda',
  qc_review: 'Sifat nazoratida',
  ready: 'Tayyor',
  team_assigned: 'Jamoa biriktirildi',
  in_progress: 'Jarayonda',
  done: 'Yakunlandi',
  returned: 'Qaytarilgan',
}

async function orderAnswer(n: number, src: AgentSource): Promise<AgentAnswer> {
  const o = await src.orderByNumber(n)
  if (!o) return answer(`#${n} buyurtma topilmadi`, [{ kind: 'text', text: "Bunday raqamli buyurtma yo'q yoki o'chirilgan." }], ['Bugungi umumiy hisobot'])
  const created = o.createdAt ? `${String(o.createdAt.getDate()).padStart(2, '0')}.${String(o.createdAt.getMonth() + 1).padStart(2, '0')}.${o.createdAt.getFullYear()}` : '—'
  return answer(
    `#${o.orderNumber} — ${o.customerName || 'Mijoz'}`,
    [
      {
        kind: 'stats',
        rows: [
          { label: 'Holati', value: STATUS[o.status] ?? o.status, strong: true },
          { label: 'Telefon', value: o.phone || '—' },
          { label: 'Ochilgan', value: created },
          { label: 'Mahsulotlar', value: o.itemCount !== null ? `${o.itemCount} ta` : '—' },
          { label: 'Summa', value: som(o.totalPrice) },
          ...(o.prepaidAmount > 0 ? [{ label: "Oldindan to'langan", value: som(o.prepaidAmount) }] : []),
          ...(o.paidTotal > 0 ? [{ label: "To'langan", value: som(o.paidTotal) }] : []),
          ...(o.debtTotal > 0 ? [{ label: 'Qarz', value: som(o.debtTotal), tone: 'bad' as const }] : []),
        ],
      },
      ...(o.location ? [{ kind: 'note' as const, text: `Manzil: ${o.location}` }] : []),
    ],
    [],
    [{ label: 'Buyurtmani ochish', to: `order:${o.id}` }],
  )
}

export const __test = { parse, matchEmployees }
