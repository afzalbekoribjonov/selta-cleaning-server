/**
 * Selta Agent — matnni tushunish uchun asboblar: kirilldan lotinga
 * o'girish, normallashtirish va imlo xatolariga chidamli solishtirish.
 * Toza funksiyalar (React'siz) — node bilan ham sinab ko'riladi.
 */

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: "'",
  ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: "o'", қ: 'q', ғ: "g'", ҳ: 'h', і: 'i', ї: 'yi', є: 'ye',
}

export function hasCyrillic(text: string): boolean {
  return /[\u0400-\u04ff]/.test(text)
}

const VOWELS = new Set(['а', 'е', 'ё', 'и', 'о', 'у', 'ў', 'э', 'ю', 'я', 'ы'])

/**
 * O'zbek (va rus) kirill yozuvini lotinga professional qoidada o'giradi:
 * "е" so'z boshida va unlidan keyin "ye", "ц" unlidan keyin "ts", katta
 * harflar saqlanadi ("Шаҳло" -> "Shahlo", "ЕЛЕНА" -> "YELENA").
 */
export function cyrillicToLatin(text: string): string {
  let out = ''
  const chars = [...text]
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    const lower = ch.toLowerCase()
    let lat = CYR[lower]
    if (lat === undefined) {
      out += ch
      continue
    }
    const prev = (chars[i - 1] ?? '').toLowerCase()
    const wordStart = !prev || !/[\u0400-\u04ffa-z']/i.test(prev)
    if (lower === 'е' && (wordStart || VOWELS.has(prev) || prev === 'ъ' || prev === 'ь')) lat = 'ye'
    if (ch !== lower) {
      const next = chars[i + 1] ?? ''
      const nextUpper = next !== next.toLowerCase()
      lat = nextUpper || lat.length === 1 ? lat.toUpperCase() : lat[0].toUpperCase() + lat.slice(1)
    }
    out += lat
  }
  return out
}

/** Turli apostroflar (ʻ ʼ ’ ‘ ` ´) -> oddiy "'". */
export function unifyApostrophes(text: string): string {
  return text.replace(/[ʻʼ’‘`´′]/g, "'")
}

/**
 * Solishtirish uchun shakl: kichik harf, lotin, apostrofsiz, tinish
 * belgilarisiz. "Qo'lida" -> "qolida", "ЧИҚИМ" -> "chiqim".
 */
export function normalize(text: string): string {
  return unifyApostrophes(cyrillicToLatin(text))
    .toLowerCase()
    .replace(/[“”«»"!?,;:()[\]{}…]/g, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Yozilish farqlarini birlashtiradi: x/h ("xodim"/"hodim"), q/k
 * ("qancha"/"kancha"), ikki harfli takrorlar. Faqat solishtirishda.
 */
export function canonical(word: string): string {
  return word.replace(/x/g, 'h').replace(/q/g, 'k').replace(/w/g, 'v').replace(/(.)\1+/g, '$1')
}

export function tokenize(normalized: string): string[] {
  return normalized.split(/[\s.\-/]+/).filter(Boolean)
}

/** Damerau-Levenshtein masofa (qo'shni harflar almashinuvi ham 1 xato). */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > max) return max + 1
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      rowMin = Math.min(rowMin, d[i][j])
    }
    if (rowMin > max) return max + 1
  }
  return d[a.length][b.length]
}

/** So'z uzunligiga qarab ruxsat etilgan xato soni. */
export function tolerance(len: number): number {
  return len <= 3 ? 0 : len <= 6 ? 1 : 2
}

/**
 * So'z (qo'shimchalari bilan) kalit o'zakka mosmi: "buyurtmalarni" ~
 * "buyurtma", "chiqimlar" ~ "chiqim", "chikim" ~ "chiqim", "maosh" ~ "maoshi".
 */
export function matchesStem(token: string, stem: string): boolean {
  const t = canonical(token)
  const s = canonical(stem)
  if (t === s || t.startsWith(s)) return true
  if (s.length < 4) return false
  // Qo'shimchani kesib, o'zak bilan xatoga chidamli solishtirish.
  const tol = tolerance(s.length)
  for (const len of [s.length, s.length - 1, s.length + 1]) {
    if (len < 3 || len > t.length) continue
    if (editDistance(t.slice(0, len), s, tol) <= tol) return true
  }
  return false
}

/** Ism solishtirish (to'liq so'z, qo'shimchasiz yoki egalik qo'shimchasi bilan). */
export function matchesName(token: string, name: string): boolean {
  const t = canonical(token)
  const n = canonical(name)
  if (n.length < 3 || t.length < 3) return false
  if (t === n) return true
  // "Bekzodning", "Bekzodga", "Akmalni" — ism + qo'shimcha.
  if (t.startsWith(n) && /^(ni|ng|ning|ga|ka|da|dan|ni|lar|jon|aka|opa|ov|ova)?$/.test(t.slice(n.length))) return true
  if (n.length < 5) return editDistance(t, n, 1) <= (n.length >= 4 ? 1 : 0)
  return editDistance(t, n, 2) <= tolerance(n.length) || (t.length > n.length && editDistance(t.slice(0, n.length), n, 1) <= 1 && t.length - n.length <= 4)
}
