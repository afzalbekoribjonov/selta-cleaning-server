import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDownRight, ArrowUpRight, ChevronDown, Inbox, Layers, Plus, Ruler } from 'lucide-react'
import type { Order } from '@/lib/orders'
import type { ManagerStats, ProductRow } from '@/lib/sales-stats'
import { sortedUnits } from '@/lib/sales-stats'
import { SERVICE_LABEL, orderAmount, serviceKind, type ServiceKind } from '@/lib/order-view'
import { TARIFF_CONFIG } from '@/lib/status-config'
import { formatAmount, formatMoney, formatMoneyShort, groupDigits, UNIT_LABELS } from '@/lib/format'
import { formatTime } from '@/lib/uz-dates'
import { cn } from '@/lib/utils'
import { Card, CardHeader } from '@/components/ui/primitives'
import { PhaseBadge, SERVICE_ICON } from '@/components/orders/OrderBits'
import { useOrderDrawer } from '@/lib/drawer-context'

const KINDS: ServiceKind[] = ['pickup', 'onsite', 'walkin']

/**
 * Tanlangan davrdagi asosiy ko'rsatkichlar — bitta yaxlit panel, to'rt
 * bo'lak: buyurtmalar (oldingi davr bilan farqi), mahsulotlar, hajm, qiymat.
 */
export function StatStrip({
  stats,
  previous,
  previousLabel,
  loading,
}: {
  stats: ManagerStats | null
  previous: number | null
  previousLabel: string
  loading: boolean
}) {
  const s = stats
  const units = s ? sortedUnits(s.units) : []
  const delta = s && previous !== null ? s.orders - previous : null
  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-2 gap-px bg-border @4xl:grid-cols-4">
      <Cell label="Buyurtmalar" loading={loading}>
        <p className="font-heading text-[26px] font-extrabold leading-none @xl:text-[32px] text-ink">{groupDigits(s?.orders ?? 0)}</p>
        {delta !== null && (
          <p className="mt-2 text-xs">
            <span
              className={cn(
                'inline-flex items-center gap-0.5 font-bold',
                delta > 0 ? 'text-success' : delta < 0 ? 'text-danger' : 'text-gray-dark',
              )}
            >
              {delta > 0 ? <ArrowUpRight size={14} /> : delta < 0 ? <ArrowDownRight size={14} /> : null}
              {delta === 0 ? "O'zgarishsiz" : `${Math.abs(delta)} ta ${delta > 0 ? "ko'p" : 'kam'}`}
            </span>
            <span className="text-gray-dark">
              {' '}
              ({previousLabel.toLowerCase()} {previous} ta)
            </span>
          </p>
        )}
        {s && s.orders > 0 && (
          <ul className="mt-2.5 space-y-1">
            {KINDS.filter((k) => s.byKind[k] > 0).map((k) => {
              const Icon = SERVICE_ICON[k]
              return (
                <li key={k} className="flex items-center gap-1.5 text-xs text-gray-dark">
                  <Icon size={13} className="shrink-0 text-brand-secondary" />
                  <span className="min-w-0 flex-1 truncate">{SERVICE_LABEL[k]}</span>
                  <b className="tabular-nums text-ink">{s.byKind[k]}</b>
                </li>
              )
            })}
          </ul>
        )}
      </Cell>

      <Cell label="Mahsulotlar" loading={loading}>
        <p className="font-heading text-[26px] font-extrabold leading-none @xl:text-[32px] text-ink">
          {groupDigits(s?.items ?? 0)}
          <span className="ml-1 text-base font-bold text-gray-dark">ta</span>
        </p>
        {s && s.orders > 0 && (
          <p className="mt-2 text-xs text-gray-dark">
            Buyurtmaga o'rtacha <b className="text-ink">{formatAmount(Math.round((s.items / s.orders) * 10) / 10)} ta</b>
          </p>
        )}
        {s && s.unmeasured > 0 && (
          <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-[#B45309]">
            <Ruler size={12} />
            {s.unmeasured} tasi hali o'lchanmagan
          </p>
        )}
      </Cell>

      <Cell label="Hajm" loading={loading}>
        {units.length === 0 ? (
          <p className="font-heading text-[26px] font-extrabold leading-none @xl:text-[32px] text-gray">—</p>
        ) : (
          <ul className="space-y-1">
            {units.map((u, i) => (
              <li key={u.unit} className="flex items-baseline gap-1.5">
                <span className={cn('font-heading font-extrabold tabular-nums text-ink', i === 0 ? 'text-[24px] leading-none @xl:text-[28px]' : 'text-base')}>
                  {formatAmount(u.amount)}
                </span>
                <span className={cn('font-bold text-gray-dark', i === 0 ? 'text-base' : 'text-xs')}>{UNIT_LABELS[u.unit]}</span>
              </li>
            ))}
          </ul>
        )}
      </Cell>

      <Cell label="Buyurtmalar qiymati" loading={loading}>
        <p className="font-heading text-[26px] font-extrabold leading-none @xl:text-[32px] text-ink" title={formatMoney(s?.value ?? 0)}>
          {formatMoneyShort(s?.value ?? 0).replace(' ', '\u00a0')}{' '}
          <span className="text-base font-bold text-gray-dark">so'm</span>
        </p>
        {s && s.orders > 0 && (
          <p className="mt-2 text-xs text-gray-dark">
            O'rtacha chek <b className="text-ink">{formatMoneyShort(s.value / s.orders)} so'm</b>
          </p>
        )}
      </Cell>
      </div>
    </Card>
  )
}

function Cell({ label, loading, children }: { label: string; loading: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0 bg-surface p-4 sm:p-5">
      <p className="mb-2.5 text-xs font-bold text-gray-dark">{label}</p>
      {loading ? <div className="h-8 w-20 animate-pulse rounded-lg bg-bg" /> : children}
    </div>
  )
}

const VISIBLE_PRODUCTS = 7

/** "Gilam · Premium — 456 m², 23 ta" ko'rinishidagi mahsulotlar ro'yxati. */
export function ProductBreakdown({ rows, loading }: { rows: ProductRow[]; loading: boolean }) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, VISIBLE_PRODUCTS)
  const maxItems = Math.max(1, ...rows.map((r) => r.items))
  const totals = new Map<string, number>()
  for (const r of rows) totals.set(r.unit, (totals.get(r.unit) ?? 0) + r.amount)
  const totalItems = rows.reduce((s, r) => s + r.items, 0)

  return (
    <Card className="flex flex-col">
      <CardHeader icon={Layers} title="Mahsulotlar bo'yicha" subtitle="Siz qabul qilgan mahsulotlar, nomi va tarifi bo'yicha" />
      <div className="flex-1 p-4 sm:p-5">
        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-9 animate-pulse rounded-lg bg-bg" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 py-8 text-center">
            <Layers size={22} className="text-gray" />
            <p className="text-sm font-bold text-ink">Mahsulot yo'q</p>
            <p className="max-w-[240px] text-xs text-gray-dark">Bu davrdagi buyurtmalaringizga hali mahsulot qo'shilmagan</p>
          </div>
        ) : (
          <>
            <ul className="space-y-3">
              {shown.map((r) => {
                const tariff = r.tariff ? TARIFF_CONFIG[r.tariff] : null
                return (
                  <li key={r.key}>
                    <div className="flex items-baseline gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-bold text-ink" title={`${r.name}${tariff ? ` (${tariff.label})` : ''}`}>
                        {r.name}
                        {tariff && (
                          <span className="ml-1.5 inline-flex items-center gap-1 align-middle text-xs font-semibold text-gray-dark">
                            <span className="h-2 w-2 rounded-full" style={{ background: tariff.color }} aria-hidden />
                            {tariff.label}
                          </span>
                        )}
                      </p>
                      <span className="shrink-0 text-sm font-extrabold tabular-nums text-ink">
                        {r.unit === 'dona' ? `${groupDigits(r.amount)} dona` : `${formatAmount(r.amount)} ${UNIT_LABELS[r.unit]}`}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2.5">
                      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-brand-primary/10" aria-hidden>
                        <div className="h-full rounded-full bg-brand-secondary" style={{ width: `${(r.items / maxItems) * 100}%` }} />
                      </div>
                      <span className="flex w-[72px] shrink-0 items-center justify-end gap-1.5 whitespace-nowrap text-[11px] font-semibold text-gray-dark">
                        {r.unmeasured > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[#B45309]" title={`${r.unmeasured} tasi hali o'lchanmagan`}>
                            <Ruler size={11} aria-hidden />
                            {r.unmeasured}
                            <span className="sr-only"> tasi o'lchanmagan</span>
                          </span>
                        )}
                        {r.items} ta
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
            {rows.length > VISIBLE_PRODUCTS && (
              <button
                onClick={() => setAll(!all)}
                className="mt-3 flex items-center gap-1 text-xs font-extrabold text-brand-primary hover:underline"
                aria-expanded={all}
              >
                <ChevronDown size={14} className={cn('transition-transform', all && 'rotate-180')} />
                {all ? 'Qisqaroq' : `Yana ${rows.length - VISIBLE_PRODUCTS} ta mahsulot`}
              </button>
            )}
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-dashed border-border pt-3 text-xs text-gray-dark">
              <span>
                Jami <b className="text-ink">{totalItems} ta</b>
              </span>
              {['sqm', 'meter', 'kg', 'dona']
                .filter((u) => (totals.get(u) ?? 0) > 0)
                .map((u) => (
                  <span key={u}>
                    <b className="text-ink">{formatAmount(totals.get(u)!)}</b> {UNIT_LABELS[u]}
                  </span>
                ))}
            </div>
          </>
        )}
      </div>
    </Card>
  )
}

/** Bitta kun tanlanganda: shu kuni qabul qilgan buyurtmalarim. */
export function DayOrders({ orders, isToday, loading }: { orders: Order[]; isToday: boolean; loading: boolean }) {
  const drawer = useOrderDrawer()
  const navigate = useNavigate()
  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={Inbox}
        title={isToday ? 'Bugun qabul qilgan buyurtmalarim' : 'Shu kuni qabul qilgan buyurtmalarim'}
        subtitle={loading ? 'Yuklanmoqda…' : orders.length ? `${orders.length} ta buyurtma` : "Buyurtma yo'q"}
      />
      <div className="flex-1 p-2 sm:p-3">
        {loading ? (
          <div className="space-y-2 p-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-bg" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <Inbox size={24} className="text-gray" />
            <p className="text-sm font-bold text-ink">{isToday ? 'Bugun hali buyurtma qabul qilmadingiz' : 'Bu kuni buyurtma qabul qilmagansiz'}</p>
            {isToday && (
              <button
                onClick={() => navigate('/yangi')}
                className="mt-1 inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white hover:bg-brand-primary-dark"
              >
                <Plus size={16} />
                Yangi buyurtma
              </button>
            )}
          </div>
        ) : (
          <ul className="max-h-[340px] divide-y divide-border overflow-y-auto">
            {orders.map((o) => {
              const Icon = SERVICE_ICON[serviceKind(o)]
              return (
                <li key={o.id}>
                  <button onClick={() => drawer.open(o.id)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left hover:bg-bg">
                    <span className="w-12 shrink-0 text-xs font-bold tabular-nums text-gray-dark">{formatTime(o.createdAt)}</span>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary/8 text-brand-primary">
                      <Icon size={15} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">
                        <span className="text-brand-primary">#{o.orderNumber}</span> {o.customerName || "Noma'lum mijoz"}
                      </p>
                      <p className="truncate text-xs text-gray-dark">
                        {SERVICE_LABEL[serviceKind(o)]}
                        {o.items.length > 0 && `, ${o.items.length} ta mahsulot`}
                        {orderAmount(o) > 0 && `, ${formatMoneyShort(orderAmount(o))} so'm`}
                      </p>
                    </div>
                    <PhaseBadge order={o} className="hidden shrink-0 sm:inline-flex" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Card>
  )
}
