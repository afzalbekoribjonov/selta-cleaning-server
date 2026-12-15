import { MessageSquare, Phone, ChevronRight } from 'lucide-react'
import type { Order } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/format'
import { formatPhoneDisplay } from '@/lib/phone'
import { formatDateTime, timeAgo } from '@/lib/uz-dates'
import { distinctTariffs, flagsOf, orderAmount } from '@/lib/order-view'
import { useStaff } from '@/lib/data-context'
import { DueInfo, FlagPills, ItemsProgress, PhaseBadge, ServiceLabel, TariffDots } from './OrderBits'

/** Telefon va kichik ekranlar uchun buyurtma kartasi. */
export function OrderCard({ order, onOpen, highlight }: { order: Order; onOpen: () => void; highlight?: string }) {
  const f = flagsOf(order)
  const urgent = f.overdue || f.needsTeam || f.rewash
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      className={cn(
        'group relative cursor-pointer rounded-2xl border bg-surface p-3.5 shadow-sm transition-all hover:-translate-y-px hover:border-brand-primary/40 hover:shadow-md',
        urgent ? 'border-danger/35' : 'border-border',
      )}
    >
      {urgent && <span className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-danger" />}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-heading text-[15px] font-extrabold text-brand-primary">#{order.orderNumber}</span>
            <TariffDots tariffs={distinctTariffs(order)} />
            <PhaseBadge order={order} className="ml-auto" />
          </div>
          <p className="mt-1 truncate text-sm font-bold text-ink">
            <Highlight text={order.customerName || "Noma'lum mijoz"} q={highlight} />
          </p>
          <p className="truncate text-xs text-gray-dark">
            {formatPhoneDisplay(order.phone)}
            {order.location && <> · {order.location}</>}
          </p>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <ServiceLabel order={order} short />
        <DueInfo order={order} compact />
        <span className="ml-auto text-sm font-extrabold text-ink">{formatMoney(orderAmount(order))}</span>
      </div>
      {order.serviceType === 'pickup' && (order.itemCount ?? 0) > 0 && (
        <div className="mt-2.5">
          <ItemsProgress order={order} />
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <FlagPills order={order} />
      </div>
      {order.lastComment && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-bg px-2.5 py-1.5 text-xs text-ink/80">
          <MessageSquare size={12} className="mt-0.5 shrink-0 text-gray-dark" />
          <span className="line-clamp-2 min-w-0">
            <b className="font-bold">{order.lastComment.authorName || 'Izoh'}:</b> {order.lastComment.text}
          </span>
        </p>
      )}
    </div>
  )
}

/** Kompyuter uchun jadval. */
export function OrdersTable({ orders, onOpen, highlight }: { orders: Order[]; onOpen: (id: string) => void; highlight?: string }) {
  const { nameOf } = useStaff()
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-sm" data-scroll-x>
      <table className="w-full min-w-[980px] text-sm">
        <thead>
          <tr className="border-b border-border bg-bg/70 text-left text-[11px] font-extrabold uppercase tracking-wide text-gray-dark">
            <th className="py-3 pl-4 pr-2">#</th>
            <th className="px-3 py-3">Mijoz</th>
            <th className="px-3 py-3">Holat</th>
            <th className="px-3 py-3">Mahsulotlar</th>
            <th className="px-3 py-3">Muddat</th>
            <th className="px-3 py-3">Qabul qilindi</th>
            <th className="px-3 py-3 text-right">Summa</th>
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const f = flagsOf(o)
            const urgent = f.overdue || f.needsTeam || f.rewash
            return (
              <tr
                key={o.id}
                onClick={() => onOpen(o.id)}
                className={cn('group cursor-pointer border-b border-border last:border-0 hover:bg-brand-primary/[0.035]', urgent && 'bg-danger-bg/35')}
              >
                <td className="py-3 pl-4 pr-2 align-top">
                  <div className="font-heading font-extrabold text-brand-primary">#{o.orderNumber}</div>
                  <div className="mt-1">
                    <TariffDots tariffs={distinctTariffs(o)} />
                  </div>
                </td>
                <td className="max-w-[260px] px-3 py-3 align-top">
                  <div className="truncate font-bold text-ink">
                    <Highlight text={o.customerName || "Noma'lum mijoz"} q={highlight} />
                  </div>
                  <div className="flex items-center gap-1 text-xs text-gray-dark">
                    <Phone size={11} className="shrink-0" />
                    <span className="whitespace-nowrap">{formatPhoneDisplay(o.phone)}</span>
                  </div>
                  {o.location && <div className="truncate text-xs text-gray-dark">{o.location}</div>}
                  <div className="mt-1">
                    <FlagPills order={o} max={2} />
                  </div>
                </td>
                <td className="px-3 py-3 align-top">
                  <PhaseBadge order={o} />
                  <div className="mt-1.5">
                    <ServiceLabel order={o} short />
                  </div>
                </td>
                <td className="px-3 py-3 align-top">
                  <ItemsProgress order={o} />
                </td>
                <td className="px-3 py-3 align-top">
                  <DueInfo order={o} />
                </td>
                <td className="px-3 py-3 align-top">
                  <div className="whitespace-nowrap text-xs font-semibold text-ink">{formatDateTime(o.createdAt)}</div>
                  <div className="truncate text-[11px] text-gray-dark" title={nameOf(o.createdBy, '')}>
                    {o.createdBy ? nameOf(o.createdBy, timeAgo(o.createdAt)) : timeAgo(o.createdAt)}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right align-top">
                  <div className="font-extrabold text-ink">{formatMoney(orderAmount(o))}</div>
                  {o.totalPrice <= 0 && o.estimatedPrice ? <div className="text-[11px] font-semibold text-gray-dark">taxminiy</div> : null}
                  {o.prepaidAmount > 0 && <div className="text-[11px] font-bold text-brand-primary">−{formatMoney(o.prepaidAmount)} oldindan</div>}
                </td>
                <td className="pr-3 align-middle text-gray group-hover:text-brand-primary">
                  <ChevronRight size={16} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Qidiruvdagi so'zni ajratib ko'rsatadi. */
export function Highlight({ text, q }: { text: string; q?: string }) {
  const term = q?.trim().split(/\s+/).find((t) => t.length >= 2 && !/^[#\d/]+$/.test(t))
  if (!term) return <>{text}</>
  const idx = text.toLowerCase().indexOf(term.toLowerCase())
  if (idx < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-brand-accent/40 px-0.5 text-ink">{text.slice(idx, idx + term.length)}</mark>
      {text.slice(idx + term.length)}
    </>
  )
}
