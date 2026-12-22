/** Ko'rsatish uchun formatlash (komponentlarsiz — tez yangilanish uchun alohida). */

/** 4450000 -> "4 450 000" (bo'sh joy — ajratuvchi, uzilmaydi). */
export function groupNum(value: number): string {
  const n = Math.round(value)
  const s = Math.abs(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')
  return `${n < 0 ? '−' : ''}${s}`
}

export function money(value: number): string {
  return `${groupNum(value)}\u00a0so'm`
}

/** ISO -> "14:35" (Toshkent vaqti). */
export function timeOf(iso: string | null): string {
  if (!iso) return ''
  const local = new Date(new Date(iso).getTime() + 5 * 3_600_000)
  return `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`
}

/**
 * "2026-12-21" yoki ISO vaqt -> "21.12". ISO vaqt UTC'da keladi: kuni
 * Toshkent bo'yicha olinadi, aks holda tungi yozuvlar kechagi bo'lib chiqardi.
 */
export function shortDate(value: string | null): string {
  if (!value) return ''
  const key = value.length > 10 ? new Date(new Date(value).getTime() + 5 * 3_600_000).toISOString() : value
  return `${key.slice(8, 10)}.${key.slice(5, 7)}`
}
