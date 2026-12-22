import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronRight, Droplets, Headset, PackageCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatQty } from '@/lib/units'
import { STATUS_CONFIG } from '@/lib/status-config'
import type { DateRange } from '@/lib/uz-dates'
import { UNIT_LABEL, unitEntries, type Overview, type OverviewDispatcher, type OverviewWorker, type Units, type WorkLine } from '@/lib/overview'
import { Sheet } from '@/components/ui/Sheet'
import { Avatar, EmptyNote, IconBadge, OrderDrawerById, Price, SectionHeading, UnitsText } from './bits'
import { money, shortDate, timeOf } from './format'

export function TeamSection({ data, range }: { data: Overview; range: DateRange }) {
  const single = range.from === range.to
  return (
    <section aria-labelledby="team-title">
      <SectionHeading
        title="Jamoa ish ko'rsatkichi"
        description={single ? 'Kim nechta buyurtma oldi, kim qancha yuvdi va qadoqladi' : 'Tanlangan davr bo\'yicha jami'}
        action={
          <Link to="/payroll" className="inline-flex items-center gap-1 text-sm font-bold text-brand-primary hover:underline">
            Maosh va statistika <ArrowRight size={15} />
          </Link>
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <DispatchersCard rows={data.dispatchers} single={single} />
        <WorkersCard rows={data.workers} />
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- Dispetcherlar

function DispatchersCard({ rows, single }: { rows: OverviewDispatcher[]; single: boolean }) {
  const [open, setOpen] = useState<OverviewDispatcher | null>(null)
  const [orderId, setOrderId] = useState<string | null>(null)
  const max = Math.max(1, ...rows.map((r) => r.count))
  const total = rows.reduce((s, r) => s + r.count, 0)
  const totalSum = rows.reduce((s, r) => s + r.total, 0)

  return (
    <div className="rounded-[20px] border border-border bg-surface shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
        <IconBadge icon={Headset} tone="primary" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-ink">Dispetcherlar</h3>
          <p className="text-sm text-gray-dark">Olingan buyurtmalar va ularning summasi</p>
        </div>
        <div className="text-right">
          <p className="font-heading text-2xl font-bold leading-none text-ink">{total}</p>
          <p className="mt-1 text-sm text-gray-dark">{total > 0 && totalSum === 0 ? 'ta buyurtma' : money(totalSum)}</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="p-4 sm:p-5">
          <EmptyNote>Dispetcherlar ro'yxati bo'sh</EmptyNote>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-border border-t border-border">
          {rows.map((r) => (
            <li key={r.id || 'admin'}>
              <button
                onClick={() => r.count > 0 && setOpen(r)}
                disabled={r.count === 0}
                className="group flex w-full items-center gap-3 px-4 py-3.5 text-left enabled:hover:bg-bg/60 sm:px-5"
              >
                <Avatar name={r.name} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                      {r.name}
                      {!r.isDispatcher && <span className="ml-1.5 text-xs font-medium text-gray-dark">(boshqa bo'lim)</span>}
                    </span>
                    <span className="shrink-0 font-heading text-xl font-bold tabular-nums text-ink">{r.count}</span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-3">
                    <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-brand-primary/10">
                      <span className="block h-full rounded-full bg-brand-primary" style={{ width: `${(r.count / max) * 100}%` }} />
                    </span>
                    <span className="min-w-28 shrink-0 whitespace-nowrap text-right text-sm font-semibold tabular-nums text-gray-dark">{r.count > 0 && r.total === 0 ? 'narxi hali yo\'q' : money(r.total)}</span>
                  </span>
                </span>
                <ChevronRight size={18} className={cn('shrink-0 text-gray', r.count === 0 && 'invisible')} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <Sheet title={open.name} subtitle={open.total > 0 ? `${open.count} ta buyurtma, jami ${money(open.total)}` : `${open.count} ta buyurtma`} onClose={() => setOpen(null)}>
          <div className="divide-y divide-border rounded-2xl border border-border">
            {open.orders.map((x) => {
              const status = STATUS_CONFIG[x.status]
              return (
                <button key={x.id} onClick={() => setOrderId(x.id)} className="flex w-full items-start gap-3 px-3.5 py-3 text-left hover:bg-bg/70">
                  <span className="mt-0.5 shrink-0 rounded-lg bg-brand-primary/10 px-2 py-1 font-heading text-sm font-bold text-brand-primary">#{x.orderNumber}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{x.customerName || 'Mijoz'}</span>
                    <span className="block text-sm text-gray-dark">
                      {x.phone}
                      {x.at ? `${x.phone ? ', ' : ''}${single ? timeOf(x.at) : shortDate(x.at)}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <Price value={x.total} />
                    {status && (
                      <span className="mt-1 inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold" style={{ color: status.color, background: status.bg }}>
                        {status.label}
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        </Sheet>
      )}
      {orderId && <OrderDrawerById orderId={orderId} onClose={() => setOrderId(null)} />}
    </div>
  )
}

// ---------------------------------------------------------------- Ishchilar

function WorkersCard({ rows }: { rows: OverviewWorker[] }) {
  const [open, setOpen] = useState<OverviewWorker | null>(null)
  const washed: Units = { sqm: 0, meter: 0, kg: 0, dona: 0 }
  for (const r of rows) for (const u of Object.keys(washed) as (keyof Units)[]) washed[u] += r.washed.units[u]
  // Bosh raqam — m²; faqat boshqa birlikda (kg, dona) yuvilgan bo'lsa — o'sha.
  const lead = unitEntries(washed)[0] ?? { unit: 'sqm' as const, amount: 0, label: 'm²' }
  const totalItems = rows.reduce((s, r) => s + r.washed.items, 0)
  const max = Math.max(1, ...rows.map((r) => r.washed.units.sqm || r.washed.items))
  const bySqm = rows.some((r) => r.washed.units.sqm > 0)

  return (
    <div className="@container rounded-[20px] border border-border bg-surface shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
        <IconBadge icon={Droplets} tone="info" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-ink">Ishchilar</h3>
          <p className="text-sm text-gray-dark">Yuvgani va qadoqlagani</p>
        </div>
        <div className="text-right">
          <p className="font-heading text-2xl font-bold leading-none text-ink">
            {formatQty(lead.amount, lead.unit)} <span className="text-base font-semibold text-gray-dark">{lead.label}</span>
          </p>
          <p className="mt-1 text-sm text-gray-dark">{totalItems} ta mahsulot yuvildi</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="p-4 sm:p-5">
          <EmptyNote>Ishchilar ro'yxati bo'sh</EmptyNote>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-border border-t border-border">
          {rows.map((r) => {
            const value = bySqm ? r.washed.units.sqm : r.washed.items
            const idle = r.washed.items === 0 && r.packed.items === 0 && r.onsite.orders === 0
            return (
              <li key={r.id}>
                <button onClick={() => !idle && setOpen(r)} disabled={idle} className="group flex w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5 text-left enabled:hover:bg-bg/60 sm:px-5">
                  <Avatar name={r.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{r.name}</span>
                    {idle ? (
                      <span className="block text-sm text-gray-dark">Ish qayd etilmagan</span>
                    ) : (
                      <>
                        {value > 0 && (
                          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-info/10">
                            <span className="block h-full rounded-full bg-info" style={{ width: `${(value / max) * 100}%` }} />
                          </span>
                        )}
                        {(r.onsite.orders > 0 || r.rewashed > 0) && (
                          <span className="mt-1 flex flex-wrap gap-x-3 text-sm text-gray-dark">
                            {r.onsite.orders > 0 && <span>Joyida yuvish: {r.onsite.orders} ta</span>}
                            {r.rewashed > 0 && <span className="text-danger">Qayta yuvdi: {r.rewashed}</span>}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                  {!idle && (
                    <span className="order-last grid w-full grid-cols-2 gap-3 pl-[52px] @[34rem]:order-none @[34rem]:w-[210px] @[34rem]:shrink-0 @[34rem]:pl-0 @[34rem]:text-right">
                      <span>
                        <span className="block text-xs text-gray-dark">Yuvdi</span>
                        <span className="block text-sm leading-snug">
                          <UnitsText units={r.washed.units} empty="0" />
                        </span>
                      </span>
                      <span>
                        <span className="block text-xs text-gray-dark">Qadoqladi</span>
                        <span className="block text-sm leading-snug">
                          <UnitsText units={r.packed.units} empty="0" />
                        </span>
                      </span>
                    </span>
                  )}
                  <ChevronRight size={18} className={cn('shrink-0 text-gray', idle && 'invisible')} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {open && <WorkerSheet worker={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function WorkerSheet({ worker, onClose }: { worker: OverviewWorker; onClose: () => void }) {
  return (
    <Sheet
      title={worker.name}
      subtitle={`${worker.washed.items} ta yuvdi, ${worker.packed.items} ta qadoqladi`}
      onClose={onClose}
      footer={
        <Link to={`/employees/${worker.id}`} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-primary text-sm font-bold text-white hover:bg-brand-primary-dark">
          Xodim sahifasi <ArrowRight size={16} />
        </Link>
      }
    >
      <WorkLines title="Yuvdi" icon={<Droplets size={16} className="text-info" />} lines={worker.products.washed} />
      <div className="h-5" />
      <WorkLines title="Qadoqladi" icon={<PackageCheck size={16} className="text-[#a86a00]" />} lines={worker.products.packed} />
      {worker.rewashed > 0 && (
        <p className="mt-5 rounded-2xl bg-danger-bg px-4 py-3 text-sm text-danger">
          {worker.rewashed} ta mahsulotni qayta yuvdi. Qayta yuvish haqi to'lanmaydi va "Yuvdi"ga qo'shilmaydi.
        </p>
      )}
      {worker.onsite.orders > 0 && (
        <p className="mt-5 rounded-2xl bg-bg px-4 py-3 text-sm text-ink">
          Joyida yuvish: <b>{worker.onsite.orders} ta buyurtma</b>, {money(worker.onsite.price)}
        </p>
      )}
    </Sheet>
  )
}

function WorkLines({ title, icon, lines }: { title: string; icon: React.ReactNode; lines: WorkLine[] }) {
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-gray-dark">
        {icon}
        {title}
      </h3>
      {lines.length === 0 ? (
        <EmptyNote>Yozuv yo'q</EmptyNote>
      ) : (
        <div className="divide-y divide-border rounded-2xl border border-border">
          {lines.map((l) => (
            <div key={`${l.name}|${l.unit}`} className="flex items-baseline gap-3 px-3.5 py-3">
              <span className="min-w-0 flex-1 font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{l.name}</span>
              <span className="shrink-0 text-sm text-gray-dark">{l.items} ta</span>
              <span className="w-24 shrink-0 text-right font-heading text-lg font-bold tabular-nums text-ink">
                {formatQty(l.amount, l.unit)} <span className="text-sm font-semibold text-gray-dark">{UNIT_LABEL[l.unit]}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
