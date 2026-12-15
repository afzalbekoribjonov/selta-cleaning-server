/** Raqamni guruhlab yozadi: 1250000 -> "1 250 000". */
export function groupDigits(v: number): string {
  const n = Math.round(v)
  const sign = n < 0 ? '-' : ''
  return sign + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

export function formatMoney(v: number): string {
  return `${groupDigits(v)} so'm`
}

/** Ixcham: 950 000 -> "950 ming", 12 400 000 -> "12,4 mln". */
export function formatMoneyShort(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1_000_000_000) return `${trim(v / 1_000_000_000)} mlrd`
  if (abs >= 1_000_000) return `${trim(v / 1_000_000)} mln`
  if (abs >= 10_000) return `${groupDigits(Math.round(v / 1000))} ming`
  return groupDigits(v)
}

function trim(v: number): string {
  return v.toFixed(1).replace(/\.0$/, '').replace('.', ',')
}

/** Hajm: 12.5 -> "12,5", 3 -> "3". */
export function formatAmount(v: number): string {
  const r = Math.round(v * 100) / 100
  return Number.isInteger(r) ? groupDigits(r) : r.toFixed(2).replace(/0$/, '').replace('.', ',')
}

export const UNIT_LABELS: Record<string, string> = { sqm: 'm²', meter: 'metr', kg: 'kg', dona: 'dona' }
export const UNIT_ORDER = ['sqm', 'meter', 'kg', 'dona']

/** Mahsulot o'lchov turi -> birlik (server: UNIT_BY_CALC_TYPE). */
export function unitOfCalcType(calcType: string | null | undefined): string {
  switch (calcType) {
    case 'sqm':
      return 'sqm'
    case 'meter':
      return 'meter'
    case 'kg':
      return 'kg'
    default:
      return 'dona'
  }
}

/** Bitta mahsulotning shu birlikdagi hajmi (server: unitAmountOf). */
export function unitAmountOf(calcType: string | null | undefined, qty: number | null | undefined): number {
  if (calcType === 'count') return Number(qty) > 0 ? Number(qty) : 1
  const unit = unitOfCalcType(calcType)
  if (unit === 'dona') return 1
  return Number(qty) || 0
}

/** "12,5 m² · 3 kg · 2 dona". */
export function formatUnitTotals(totals: { unit: string; amount: number }[]): string {
  return totals
    .filter((t) => t.amount > 0)
    .map((t) => `${formatAmount(t.amount)} ${UNIT_LABELS[t.unit] ?? t.unit}`)
    .join(' · ')
}

/** "1 ta buyurtma" — o'zbek tilida son bilan ot birlikda qoladi. */
export function plural(n: number, noun: string): string {
  return `${groupDigits(n)} ta ${noun}`
}
