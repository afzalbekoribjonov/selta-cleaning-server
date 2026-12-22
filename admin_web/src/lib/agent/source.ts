import type { QueryClient } from '@tanstack/react-query'
import { apiPost } from '../api'
import { fetchAttendanceConfig, fetchAttendanceRecords } from '../attendance'
import type { Employee } from '../employees'
import { searchOrders, subscribeActiveOrders, type Order } from '../orders'
import { fetchOverview } from '../overview'
import { fetchPayments } from '../payments'
import { buildPipeline } from '../pipeline'
import { todayKey, type DateRange } from '../uz-dates'
import { subscribeWarehouseDays } from '../warehouse'
import { fetchWorkPeriod } from '../work-period'
import type { AgentSource } from './engine'

/** Jonli obunadan bitta javob olib, obunani yopadi; aloqa bo'lmasa kutib qolmaydi. */
function once<T>(subscribe: (cb: (value: T) => void) => () => void, timeoutMs = 12_000): Promise<T> {
  return new Promise((resolve, reject) => {
    let stop: (() => void) | null = null
    let done = false
    const finish = (settle: () => void) => {
      if (done) return
      done = true
      clearTimeout(timer)
      stop?.()
      settle()
    }
    const timer = setTimeout(() => finish(() => reject(new Error('timeout'))), timeoutMs)
    stop = subscribe((value) => finish(() => resolve(value)))
    if (done) stop()
  })
}

/**
 * Selta Agent uchun ma'lumot manbasi. Hammasi React Query keshi orqali:
 * bosh sahifa yoki Maosh sahifasida allaqachon yuklangan davr qayta
 * so'ralmaydi, agent so'ragani esa sahifalarga ham tayyor bo'lib qoladi.
 */
export function createAgentSource(qc: QueryClient): AgentSource {
  const fresh = (r: DateRange) => (r.to >= todayKey() ? 45_000 : 10 * 60_000)

  return {
    today: todayKey,
    overview: (r) =>
      qc.fetchQuery({ queryKey: ['overview', r.from, r.to], queryFn: () => fetchOverview(r), staleTime: fresh(r) }),
    work: (r) =>
      qc.fetchQuery({ queryKey: ['workPeriod', r.from, r.to], queryFn: () => fetchWorkPeriod(r), staleTime: fresh(r) }),
    employees: async () => {
      const res = await qc.fetchQuery({
        queryKey: ['employees'],
        queryFn: () => apiPost<{ employees: Employee[] }>('/adminListEmployees'),
        staleTime: 5 * 60_000,
      })
      return res.employees.map((e) => ({
        id: e.id,
        fullName: e.fullName,
        department: e.department,
        status: e.status,
        attendanceEnabled: e.attendanceEnabled,
      }))
    },
    attendance: (r) =>
      qc.fetchQuery({
        queryKey: ['agent', 'attendance', r.from, r.to],
        queryFn: async () =>
          (await fetchAttendanceRecords(r.from, r.to)).map((x) => ({
            employeeId: x.employeeId,
            date: x.date,
            status: x.status,
            time: x.checkedInTime,
          })),
        staleTime: 60_000,
      }),
    attendanceConfig: () =>
      qc.fetchQuery({ queryKey: ['agent', 'attendanceConfig'], queryFn: fetchAttendanceConfig, staleTime: 5 * 60_000 }),
    orderByNumber: async (n) => {
      const found = (await searchOrders(String(n))).find((o) => o.orderNumber === n)
      if (!found) return null
      return {
        id: found.id,
        orderNumber: found.orderNumber,
        customerName: found.customerName,
        phone: found.phone,
        status: found.status,
        totalPrice: found.totalPrice,
        itemCount: found.itemCount,
        createdAt: found.createdAt ?? null,
        location: found.location,
        paidTotal: found.paidTotal ?? 0,
        debtTotal: found.debtTotal ?? 0,
        prepaidAmount: found.prepaidAmount ?? 0,
      }
    },
    pipeline: () =>
      qc.fetchQuery({
        queryKey: ['agent', 'pipeline'],
        queryFn: async () => {
          const [orders, days] = await Promise.all([once<Order[]>(subscribeActiveOrders), once<number>(subscribeWarehouseDays)])
          return buildPipeline(orders, days)
        },
        staleTime: 20_000,
      }),
    debts: async () => {
      const res = await qc.fetchQuery({
        queryKey: ['agent', 'outstanding'],
        queryFn: () => fetchPayments({ scope: 'outstanding' }),
        staleTime: 60_000,
      })
      return {
        count: res.totals.debtCount + res.totals.partialCount,
        amount: res.totals.debtAmount + res.totals.partialAmount,
      }
    },
  }
}
