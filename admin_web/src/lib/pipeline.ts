import type { Order } from './orders'
import { isOrderOverdue } from './order-tariffs'
import { warehouseItemCount } from './warehouse'

/**
 * Faol buyurtmalar hozir qaysi bosqichda — bosh sahifadagi "Bosqichlar
 * bo'yicha" va Selta Agent AYNAN shu hisobdan foydalanadi (ikki joyda
 * ikki xil raqam chiqmasin).
 *
 * Olib kelish buyurtmasining o'zi butun umri "Sexga keldi"da turadi: haqiqiy
 * jarayon (o'lchash → yuvish → upakovka → tayyor) MAHSULOT darajasida. Shuning
 * uchun sex bosqichlari mahsulot sonida, mijoz tomoni esa buyurtma sonida.
 */
export type PipelineKey =
  | 'new'
  | 'picked'
  | 'unmeasured'
  | 'pending'
  | 'washing'
  | 'packing'
  | 'returned'
  | 'ready'
  | 'warehouse'
  | 'onsite'
  | 'overdue'

export interface PipelineStage {
  key: PipelineKey
  label: string
  hint: string
  value: number
  unit: 'buyurtma' | 'mahsulot'
  to: string
}

export interface Pipeline {
  total: number
  stages: PipelineStage[]
}

/** Bo'sh bo'lsa ko'rsatilmaydigan bosqichlar. */
const HIDE_WHEN_ZERO: PipelineKey[] = ['returned', 'warehouse']

export function buildPipeline(active: Order[], warehouseDays: number, now = new Date()): Pipeline {
  const pickup = active.filter((o) => o.serviceType === 'pickup')
  const sum = (status: string) => pickup.reduce((s, o) => s + (o.itemStatusCounts[status] ?? 0), 0)
  const unmeasured = pickup.reduce((s, o) => s + (o.zeroPriceItemCount ?? 0), 0)
  // Omborga tushgan mahsulotlar "Tayyor"da sanalmaydi — alohida bosqich.
  const inWarehouse = pickup.reduce((s, o) => s + warehouseItemCount(o, warehouseDays, now), 0)
  const stages: PipelineStage[] = [
    { key: 'new', label: 'Olib ketilmagan', hint: 'mijozdan', value: pickup.filter((o) => o.status === 'new').length, unit: 'buyurtma', to: '/orders?status=order:new&service=pickup' },
    { key: 'picked', label: "Yo'lda", hint: 'sexga kelmoqda', value: pickup.filter((o) => o.status === 'picked_up').length, unit: 'buyurtma', to: '/orders?status=order:picked_up' },
    { key: 'unmeasured', label: "O'lchanmagan", hint: "narxi yo'q", value: unmeasured, unit: 'mahsulot', to: '/orders?unmeasured=1' },
    { key: 'pending', label: 'Yuvish navbatida', hint: "o'lchangan", value: Math.max(0, sum('pending') - unmeasured), unit: 'mahsulot', to: '/orders?status=item:pending' },
    { key: 'washing', label: 'Yuvilmoqda', hint: 'sexda', value: sum('washing'), unit: 'mahsulot', to: '/orders?status=item:washing' },
    { key: 'packing', label: 'Upakovkada', hint: 'sexda', value: sum('packing'), unit: 'mahsulot', to: '/orders?status=item:packing' },
    { key: 'returned', label: 'Qayta ishlovda', hint: 'sifatdan qaytgan', value: sum('returned'), unit: 'mahsulot', to: '/orders?status=item:returned' },
    { key: 'ready', label: 'Tayyor', hint: 'yetkazishga tayyor', value: Math.max(0, sum('ready') - inWarehouse), unit: 'mahsulot', to: '/orders?status=item:ready' },
    { key: 'warehouse', label: 'Omborda', hint: `${warehouseDays}+ kun olib ketilmagan`, value: inWarehouse, unit: 'mahsulot', to: '/orders?status=item:warehouse' },
    { key: 'onsite', label: 'Joyida yuvish', hint: 'faol ishlar', value: active.filter((o) => o.serviceType === 'onsite').length, unit: 'buyurtma', to: '/orders?service=onsite' },
    { key: 'overdue', label: 'Kechikkan', hint: "muddati o'tgan", value: active.filter((o) => isOrderOverdue(o)).length, unit: 'buyurtma', to: '/orders?overdue=1' },
  ]
  return { total: active.length, stages: stages.filter((s) => s.value > 0 || !HIDE_WHEN_ZERO.includes(s.key)) }
}
