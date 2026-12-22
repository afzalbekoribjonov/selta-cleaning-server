import { useEffect, useState } from 'react'
import { collection, collectionGroup, getAggregateFromServer, getDocs, query, sum, count, where, Timestamp } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { businessMonthRange } from '@/lib/business-time'
import { UZ_MONTHS_FULL } from '@/lib/date-utils'
import { fetchMonthTotals, type Expense } from '@/lib/expenses'
import { fetchWorkPeriod, payrollNeedsRefresh, type PayrollRunStamp } from '@/lib/work-period'
import { monthRange, todayKey } from '@/lib/uz-dates'

export interface MonthReport {
  year: number
  month: number // 0-indeksli
  label: string
  orderCount: number
  revenue: number
  payroll: number
  payrollComputed: boolean
  /** Oy tugamasdan saqlangan maosh yozuvini yangilab bo'lmadi — u to'liq emas. */
  payrollPartial: boolean
  expenses: number
  profit: number
}

/**
 * Bir yilning barcha oylari uchun: tushum+buyurtma soni (Firestore
 * aggregatsiya — hujjatlar yuklanmaydi), oylik maosh (barcha xodimlarning
 * payrollRuns'i — collection-group so'rov, bitta chaqiruvda), va chiqimlar
 * (har oy — yig'ma so'rov + takrorlanuvchilar; avval "oxirgi 500 ta"
 * ro'yxatdan hisoblanardi va eski doimiy to'lovlar tushib qolardi).
 */
export function useYearlyReport(year: number, recurring: Expense[] | null) {
  const [months, setMonths] = useState<MonthReport[] | null>(null)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    if (recurring === null) return
    const recurringList = recurring
    let cancelled = false

    async function load() {
      try {
        const revenueByMonth = await Promise.all(
          Array.from({ length: 12 }, async (_, month) => {
            // Oy chegarasi biznes vaqti (UTC+5) bo'yicha — brauzer zonasi boshqa bo'lsa ham.
            const { start, end } = businessMonthRange(`${year}-${String(month + 1).padStart(2, '0')}`)
            const q = query(
              collection(db, 'orders'),
              where('createdAt', '>=', Timestamp.fromDate(start)),
              where('createdAt', '<', Timestamp.fromDate(end)),
            )
            const snap = await getAggregateFromServer(q, { revenue: sum('totalPrice'), count: count() })
            return { revenue: snap.data().revenue ?? 0, orderCount: snap.data().count ?? 0 }
          }),
        )

        const expenseByMonth = await fetchMonthTotals(
          Array.from({ length: 12 }, (_, month) => `${year}-${String(month + 1).padStart(2, '0')}`),
          recurringList,
        )

        const payrollByMonth: Record<string, number> = {}
        const computedMonths = new Set<string>()
        const stamps: Record<string, PayrollRunStamp[]> = {}
        const yearPrefix = String(year)
        const payrollSnap = await getDocs(
          query(
            collectionGroup(db, 'payrollRuns'),
            where('yearMonth', '>=', `${yearPrefix}-01`),
            where('yearMonth', '<=', `${yearPrefix}-12`),
          ),
        )
        payrollSnap.docs.forEach((d) => {
          const data = d.data()
          const ym = data.yearMonth as string
          // Xarajat — to'liq hisoblangan maosh. `amount` avans ayirilgani:
          // avans ham kompaniya puli, chiqimlarga esa alohida yozilmaydi.
          const breakdown = data.breakdown as { grossAmount?: number; variable?: number } | undefined
          const gross = breakdown?.grossAmount
          payrollByMonth[ym] = (payrollByMonth[ym] ?? 0) + (typeof gross === 'number' ? gross : (data.amount ?? 0))
          computedMonths.add(ym)
          ;(stamps[ym] ??= []).push({
            computedAt: (data.computedAt as Timestamp | null | undefined)?.toDate() ?? null,
            currentMethod: typeof breakdown?.variable === 'number',
          })
        })

        // Maosh yozuvi "Maosh" sahifasi ochilganda paydo bo'ladi. Ochilmagan
        // oy, oy tugamasdan saqlangan yozuv va har kuni o'zgaradigan joriy oy
        // shu yerning o'zida hisoblanadi, aks holda maosh to'liq kirmay,
        // foyda oshirib ko'rsatilardi.
        const thisMonth = todayKey().slice(0, 7)
        const missing = revenueByMonth
          .map((r, month) => ({ ym: `${year}-${String(month + 1).padStart(2, '0')}`, orders: r.orderCount }))
          .filter(
            ({ ym, orders }) =>
              ym <= thisMonth && (ym === thisMonth || (computedMonths.has(ym) ? payrollNeedsRefresh(ym, stamps[ym] ?? []) : orders > 0)),
          )
        const partialMonths = new Set<string>()
        for (const { ym } of missing) {
          if (cancelled) return
          try {
            const period = await fetchWorkPeriod(monthRange(ym))
            payrollByMonth[ym] = period.employees.reduce((s, e) => s + (e.pay ? e.pay.variable + e.pay.base : 0), 0)
            computedMonths.add(ym)
          } catch (err) {
            // Bitta oy hisoblanmasa hisobot baribir chiqadi, kartada izoh qoladi.
            if (computedMonths.has(ym)) partialMonths.add(ym)
            // eslint-disable-next-line no-console
            console.error(`Maosh hisoblanmadi (${ym}):`, err)
          }
        }

        const result: MonthReport[] = Array.from({ length: 12 }, (_, month) => {
          const ym = `${year}-${String(month + 1).padStart(2, '0')}`
          const expenseTotal = expenseByMonth[ym] ?? 0
          const payroll = payrollByMonth[ym] ?? 0
          const revenue = revenueByMonth[month].revenue
          return {
            year,
            month,
            label: UZ_MONTHS_FULL[month],
            orderCount: revenueByMonth[month].orderCount,
            revenue,
            payroll,
            payrollComputed: computedMonths.has(ym),
            payrollPartial: partialMonths.has(ym),
            expenses: expenseTotal,
            profit: revenue - payroll - expenseTotal,
          }
        })

        if (!cancelled) setMonths(result)
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('useYearlyReport failed:', err)
        if (!cancelled) setError(err as Error)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [year, recurring])

  return { months, loading: months === null && !error, error }
}
