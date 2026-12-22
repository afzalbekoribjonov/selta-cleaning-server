/**
 * Joyida yuvishni yakunlashdagi to'lov — server (lib/onsitePayment.ts) va
 * ilova (delivery_payment_sheet.dart) bilan bir xil qoida.
 */
export type PayMethod = 'cash' | 'card' | 'mixed'
export type ShortfallKind = 'debt' | 'discount'

export interface OnsitePaymentForm {
  amount: string
  method: PayMethod
  cash: string
  kind: ShortfallKind | null
}

export interface OnsitePaymentBody {
  collectedAmount: number
  cashAmount: number
  cardAmount: number
  kind?: ShortfallKind
}

export const EMPTY_PAYMENT: OnsitePaymentForm = { amount: '', method: 'cash', cash: '', kind: null }

/** Faqat raqamlar; bo'sh maydon — `null` ("kiritilmagan", 0 emas). */
export function parseAmount(text: string): number | null {
  const digits = text.replace(/\D/g, '')
  return digits ? Number(digits) : null
}

export interface OnsiteDue {
  /** Mijozdan olinishi kerak bo'lgani. */
  due: number
  prepaidApplied: number
  /** Narx ham, oldindan to'lov ham yo'q — pul faqat shu yerda yoziladi. */
  amountIsOnlyRecord: boolean
}

export function onsiteDue(order: { totalPrice: number; prepaidCredit: number }): OnsiteDue {
  const prepaidApplied = Math.max(0, Math.min(order.prepaidCredit, order.totalPrice))
  return {
    due: order.totalPrice - prepaidApplied,
    prepaidApplied,
    amountIsOnlyRecord: order.totalPrice <= 0 && order.prepaidCredit <= 0,
  }
}

export function shortfallOf(form: OnsitePaymentForm, { due }: OnsiteDue): number {
  const paid = parseAmount(form.amount)
  return paid === null ? 0 : Math.max(0, Math.round(due) - paid)
}

/** Yuboriladigan to'lov yoki xodimga ko'rsatiladigan xato matni. */
export function buildOnsitePayment(form: OnsitePaymentForm, due: OnsiteDue): OnsitePaymentBody | string {
  const nothingDue = due.due <= 0 && !due.amountIsOnlyRecord
  const paid = parseAmount(form.amount) ?? (nothingDue ? 0 : null)
  if (paid === null) return 'Mijozdan olingan summani kiriting'
  if (paid === 0 && due.amountIsOnlyRecord) {
    return "0 so'm bilan yakunlab bo'lmaydi. Olingan summani kiriting yoki mahsulotlarni narxi bilan qo'shing"
  }

  let cash = form.method === 'card' ? 0 : paid
  if (form.method === 'mixed' && paid > 0) {
    const part = parseAmount(form.cash)
    if (part === null || part > paid) return "Naqd qismini to'g'ri kiriting"
    cash = part
  }

  const body: OnsitePaymentBody = { collectedAmount: paid, cashAmount: cash, cardAmount: paid - cash }
  if (shortfallOf(form, due) > 0) {
    if (!form.kind) return 'Summa kam — qarz yoki chegirmani tanlang'
    body.kind = form.kind
  }
  return body
}
