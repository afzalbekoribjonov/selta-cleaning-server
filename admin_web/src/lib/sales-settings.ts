import { doc, onSnapshot } from 'firebase/firestore'
import { db } from './firebase'
import { apiPost } from './api'

/**
 * Sotuv menejerining kunlik buyurtma rejasi (`settings/sales.dailyOrderLimit`).
 * server/src/lib/salesSettings.ts va sotuv_web/src/lib/sales-settings.ts
 * bilan bir xil standart qiymat va chegara.
 */
export const DEFAULT_DAILY_ORDER_LIMIT = 6
export const MAX_DAILY_ORDER_LIMIT = 100

export function isValidDailyOrderLimit(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= MAX_DAILY_ORDER_LIMIT
}

export function subscribeDailyOrderLimit(callback: (limit: number) => void) {
  return onSnapshot(
    doc(db, 'settings', 'sales'),
    (snap) => {
      const value = snap.data()?.dailyOrderLimit
      callback(typeof value === 'number' && isValidDailyOrderLimit(value) ? value : DEFAULT_DAILY_ORDER_LIMIT)
    },
    () => callback(DEFAULT_DAILY_ORDER_LIMIT),
  )
}

export function updateDailyOrderLimit(dailyOrderLimit: number) {
  return apiPost<{ ok: true; dailyOrderLimit: number }>('/adminUpdateSalesSettings', { dailyOrderLimit })
}
