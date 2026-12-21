/**
 * Sotuv menejerlari sozlamalari — `settings/sales`.
 *
 * `dailyOrderLimit` — har bir sotuv menejeri BIR KUNDA qabul qilishi kerak
 * bo'lgan buyurtmalar soni (kunlik reja). Admin panelda o'zgartiriladi,
 * sotuv sayti uni jonli o'qiydi (firestore.rules: settings — isSignedIn)
 * va bosh sahifada reja bajarilishini ko'rsatadi. Hujjat yo'q yoki qiymat
 * buzuq bo'lsa — standart 6 ta.
 */
export const DEFAULT_DAILY_ORDER_LIMIT = 6;
export const MAX_DAILY_ORDER_LIMIT = 100;

export function validateDailyOrderLimit(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 1 && value <= MAX_DAILY_ORDER_LIMIT ? value : null;
}
