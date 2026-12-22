import { ApiError } from "./authz";
import { normalizePaymentSplit, type PaymentKind } from "./payments";

export interface OnsitePaymentInput {
  collectedAmount: unknown;
  cashAmount: unknown;
  cardAmount: unknown;
  kind: unknown;
  /** Buyurtma narxi (mahsulotlar yig'indisi). */
  orderPrice: number;
  /** Shundan oldindan to'lov/bonus yopgani. */
  prepaidApplied: number;
  /** Mijozning ishlatilmagan oldindan to'lovi va bonusi. */
  credit: number;
}

export interface OnsitePayment {
  paid: number;
  cashAmount: number;
  cardAmount: number;
  shortfall: number;
  kind: PaymentKind;
}

/**
 * Joyida yuvishni yakunlashdagi to'lov. Pul haqida hech qanday ma'lumot
 * bo'lmasa (summa ham, narx ham, oldindan to'lov ham yo'q) yakunlash RAD
 * ETILADI: avval bunday buyurtma jimgina 0 so'm bilan yopilar, olingan
 * pul esa faqat izohda qolib ketardi.
 *
 * `null` — summa yuborilmagan, lekin narx bor: ilovaning eski versiyasi.
 * Bu "butun narx olindi" degani (avvalgidek), pul hisobdan tushib qolmaydi.
 */
export function resolveOnsitePayment(input: OnsitePaymentInput): OnsitePayment | null {
  const { collectedAmount, orderPrice, prepaidApplied, credit } = input;
  const moneyKnown = orderPrice > 0 || credit > 0;

  if (collectedAmount === undefined || collectedAmount === null) {
    if (!moneyKnown) {
      throw new ApiError(
        400,
        "invalid-argument",
        "Olingan summa yozilmagan. Mahsulotlarni narxi bilan qo'shing, keyin yakunlang",
      );
    }
    return null;
  }

  if (typeof collectedAmount !== "number" || !Number.isFinite(collectedAmount) || collectedAmount < 0) {
    throw new ApiError(400, "invalid-argument", "Mijozdan olingan summani kiriting");
  }
  const paid = Math.round(collectedAmount);
  if (paid === 0 && !moneyKnown) {
    throw new ApiError(
      400,
      "invalid-argument",
      "0 so'm bilan yakunlab bo'lmaydi. Olingan summani kiriting yoki mahsulotlarni narxi bilan qo'shing",
    );
  }

  const split = normalizePaymentSplit(paid, input.cashAmount, input.cardAmount);
  if (!split) {
    throw new ApiError(
      400,
      "invalid-argument",
      "Naqd va karta summalarining yig'indisi olingan summaga teng bo'lishi kerak",
    );
  }

  const shortfall = Math.max(0, Math.round(orderPrice - prepaidApplied) - paid);
  if (shortfall === 0) return { paid, ...split, shortfall, kind: "full" };
  // Ish to'liq bajarilgan — "qisman to'lov" (qolganini keyin olib ketadi)
  // bu yerda ma'nosiz, faqat qarz yoki chegirma.
  if (input.kind !== "debt" && input.kind !== "discount") {
    throw new ApiError(400, "invalid-argument", "Summa to'liq emas — qarz yoki chegirmani tanlang");
  }
  return { paid, ...split, shortfall, kind: input.kind };
}
