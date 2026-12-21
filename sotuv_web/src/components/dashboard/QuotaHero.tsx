import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Plus, Search, Trophy } from 'lucide-react'
import type { Order } from '@/lib/orders'
import { SERVICE_LABEL, serviceKind } from '@/lib/order-view'
import { SERVICE_ICON } from '@/components/orders/OrderBits'
import { formatTime, longDayLabel, todayKey } from '@/lib/uz-dates'
import { formatAmount } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useOrderDrawer } from '@/lib/drawer-context'

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Tashkent' }).format(new Date()))
  if (h < 5) return 'Xayrli tun'
  if (h < 12) return 'Xayrli tong'
  if (h < 18) return 'Xayrli kun'
  return 'Xayrli kech'
}

/** Ko'pi bilan shuncha katak — undan ortig'i "+N" bo'lib turadi. */
const MAX_SLOTS = 12

/**
 * Bosh sahifa boshi: bugungi reja. Har bir katak — rejadagi bitta buyurtma;
 * qabul qilingan buyurtma katakni o'z raqami va vaqti bilan to'ldiradi
 * (bosilsa buyurtma ochiladi), rejadan ortig'i sariq katak bo'lib qo'shiladi.
 */
export function QuotaHero({
  firstName,
  limit,
  myToday,
  loading,
  place,
  managers,
  teamAverage,
  teamTotal,
}: {
  firstName: string
  limit: number
  /** Bugun men qabul qilgan buyurtmalar — eng eskisi birinchi. */
  myToday: Order[]
  loading: boolean
  place: number
  managers: number
  teamAverage: number
  teamTotal: number
}) {
  const navigate = useNavigate()
  const drawer = useOrderDrawer()
  const count = myToday.length
  const left = Math.max(0, limit - count)
  const extra = Math.max(0, count - limit)
  const slots = Math.min(MAX_SLOTS, Math.max(limit, count))
  const hidden = Math.max(0, count - slots)

  return (
    <section className="overflow-hidden rounded-3xl bg-brand-primary text-white shadow-lg shadow-brand-primary/20">
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5 sm:px-7 sm:pt-6">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white/70">{longDayLabel(todayKey())}</p>
          <h1 className="mt-0.5 font-heading text-2xl font-extrabold tracking-tight sm:text-[28px]">
            {greeting()}
            {firstName && `, ${firstName}`}
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => navigate('/yangi')}
            className="flex h-11 items-center gap-2 rounded-xl bg-brand-accent px-4 text-sm font-extrabold text-brand-primary-dark shadow-md transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
          >
            <Plus size={18} />
            Yangi buyurtma
          </button>
          <button
            onClick={() => navigate('/mijozlar')}
            className="flex h-11 items-center gap-2 rounded-xl bg-white/12 px-3.5 text-sm font-bold text-white ring-1 ring-white/20 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            aria-label="Mijoz qidirish"
          >
            <Search size={17} />
            <span className="hidden sm:inline">Mijoz qidirish</span>
          </button>
        </div>
      </div>

      <div className="grid gap-5 px-5 pb-5 pt-6 sm:px-7 @4xl:grid-cols-[200px_minmax(0,1fr)] @4xl:items-center @4xl:gap-8">
        <div>
          <p className="text-sm font-semibold text-white/75">Bugungi reja</p>
          <p className="mt-1 flex items-baseline gap-1 font-heading font-extrabold leading-none" aria-live="polite">
            <span className="text-[52px]">{loading ? '–' : count}</span>
            <span className="text-2xl text-white/55">/ {limit}</span>
          </p>
          <p className={cn('mt-2.5 flex items-center gap-1.5 text-sm font-bold', count >= limit ? 'text-brand-accent' : 'text-white/85')}>
            {loading ? (
              'Yuklanmoqda…'
            ) : count >= limit ? (
              <>
                <CheckCircle2 size={16} className="shrink-0" />
                {extra > 0 ? `Reja bajarildi, ${extra} ta ortiq` : 'Reja bajarildi'}
              </>
            ) : count === 0 ? (
              `Bugun ${limit} ta buyurtma qabul qilish kerak`
            ) : (
              `Rejagacha yana ${left} ta buyurtma`
            )}
          </p>
        </div>

        <ol className="grid grid-cols-3 gap-2 @xl:grid-cols-6" aria-label={`Bugungi reja: ${limit} tadan ${count} ta buyurtma`}>
          {Array.from({ length: slots }, (_, i) => {
            const order = myToday[i]
            const overLimit = i >= limit
            if (!order) {
              return (
                <li
                  key={`empty-${i}`}
                  className="flex h-[62px] items-center justify-center rounded-xl border border-dashed border-white/30 text-sm font-bold text-white/45"
                >
                  {i + 1}
                </li>
              )
            }
            const isLast = i === slots - 1 && hidden > 0
            const kind = serviceKind(order)
            const KindIcon = SERVICE_ICON[kind]
            return (
              <li key={order.id}>
                <button
                  onClick={() => drawer.open(order.id)}
                  className={cn(
                    'flex h-[62px] w-full flex-col justify-center rounded-xl px-3 text-left shadow-sm transition hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent',
                    overLimit ? 'bg-brand-accent text-brand-primary-dark' : 'bg-white text-brand-primary',
                  )}
                  title={`#${order.orderNumber}, ${order.customerName || "Noma'lum mijoz"} (${SERVICE_LABEL[kind]})`}
                >
                  <span className="font-heading text-[15px] font-extrabold leading-tight">
                    #{order.orderNumber}
                    {isLast && <span className="ml-1 text-xs font-bold opacity-70">+{hidden}</span>}
                  </span>
                  <span className={cn('flex items-center gap-1 text-[11px] font-semibold', overLimit ? 'text-brand-primary-dark/70' : 'text-gray-dark')}>
                    <KindIcon size={11} className="shrink-0" aria-hidden />
                    {formatTime(order.createdAt)}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      {managers > 1 && !loading && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-white/12 bg-brand-primary-dark/40 px-5 py-3 text-sm text-white/80 sm:px-7">
          <span className="flex items-center gap-1.5">
            <Trophy size={15} className="text-brand-accent" />
            Bugun jamoada <b className="text-white">{place > 0 ? `${place}-o'rin` : '—'}</b>
            <span className="text-white/60">({managers} menejer)</span>
          </span>
          <span>
            Jamoa o'rtachasi <b className="text-white">{formatAmount(teamAverage)} ta</b>
          </span>
          <span>
            Jamoa bugun jami <b className="text-white">{teamTotal} ta</b>
          </span>
        </div>
      )}
    </section>
  )
}
