/**
 * O'lchov birliklari — kvadrat metr, metr, kilogramm va dona bir-biriga
 * QO'SHILMAYDI, shuning uchun hamma joyda alohida ko'rsatiladi
 * (server/src/lib/orderSummary.ts: UNIT_BY_CALC_TYPE bilan bir xil kalitlar).
 */
export const UNIT_LABELS: Record<string, string> = { sqm: 'm²', meter: 'metr', kg: 'kg', dona: 'dona' }
export const UNIT_ORDER = ['sqm', 'meter', 'kg', 'dona'] as const

export interface UnitAmount {
  unit: string
  label: string
  amount: number
}

/** { sqm: 45.7, dona: 3 } -> tartiblangan ro'yxat (bo'shlari tashlanadi). */
export function unitList(units: Record<string, number> | null | undefined): UnitAmount[] {
  return Object.entries(units ?? {})
    .filter(([, amount]) => amount > 0)
    .sort(([a], [b]) => UNIT_ORDER.indexOf(a as never) - UNIT_ORDER.indexOf(b as never))
    .map(([unit, amount]) => ({ unit, label: UNIT_LABELS[unit] ?? unit, amount }))
}

const NBSP = '\u00a0'

/** 1363000 -> "1 363 000". Ajratgich uzilmaydi: raqam hech qachon ikki qatorga bo'linmaydi. */
export function groupDigits(value: number): string {
  const n = Math.round(value)
  return `${n < 0 ? '−' : ''}${Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)}`
}

/**
 * 92.68 -> "92,7"; 1250 -> "1 250"; 3 -> "3" (dona butun, qolganlari 1 xona).
 * Ajratgichlar qo'lda: brauzerlar `uz-UZ` uchun turlicha (nuqta/vergul) beradi.
 */
export function formatQty(amount: number, unit?: string): string {
  const rounded = unit === 'dona' ? Math.round(amount) : Math.round(amount * 10) / 10
  const [int, frac] = Math.abs(rounded).toFixed(unit === 'dona' ? 0 : 1).split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
  return `${rounded < 0 ? '−' : ''}${grouped}${frac && frac !== '0' ? `,${frac}` : ''}`
}

/** 1 363 000 -> "1 363 000 so'm" (bo'sh joy — ajratuvchi). */
export function formatMoney(value: number): string {
  return `${groupDigits(value)} so'm`
}

/**
 * Grafik o'qlari va tor kartalar uchun: 1 363 000 -> "1,36 mln"; 85 000 -> "85 ming".
 * Son va so'z orasida uzilmaydigan bo'shliq — tor joyda ikki qatorga bo'linmasin.
 */
export function formatMoneyShort(value: number): string {
  const abs = Math.abs(value)
  // Vergul qo'lda: brauzerlar `uz-UZ` uchun nuqta ham, vergul ham berishi mumkin.
  const short = (n: number) => String(Math.round(n * 100) / 100).replace('-', '−').replace('.', ',')
  if (abs >= 1_000_000_000) return `${short(value / 1_000_000_000)}${NBSP}mlrd`
  if (abs >= 1_000_000) return `${short(value / 1_000_000)}${NBSP}mln`
  if (abs >= 1_000) return `${groupDigits(value / 1_000)}${NBSP}ming`
  return groupDigits(value)
}
