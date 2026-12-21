import { doc, onSnapshot } from 'firebase/firestore'
import { db } from './firebase'

/**
 * Kunlik buyurtma rejasi (`settings/sales.dailyOrderLimit`) — admin panel →
 * Sozlamalar. Bu yerda faqat O'QILADI (firestore.rules: settings — isSignedIn).
 * Standart va chegara server/src/lib/salesSettings.ts bilan bir xil.
 */
export const DEFAULT_DAILY_ORDER_LIMIT = 6
const MAX_DAILY_ORDER_LIMIT = 100

export function subscribeDailyOrderLimit(callback: (limit: number) => void) {
  return onSnapshot(
    doc(db, 'settings', 'sales'),
    (snap) => {
      const v = snap.data()?.dailyOrderLimit
      callback(typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_DAILY_ORDER_LIMIT ? v : DEFAULT_DAILY_ORDER_LIMIT)
    },
    () => callback(DEFAULT_DAILY_ORDER_LIMIT),
  )
}
