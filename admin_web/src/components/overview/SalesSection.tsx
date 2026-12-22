import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  ChevronDown,
  ClipboardPlus,
  CreditCard,
  Factory,
  HandCoins,
  Receipt,
  Truck,
  Wallet,
  CheckCircle2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatQty } from '@/lib/units'
import { fetchDailyReport, setCashHandover } from '@/lib/daily-report'
import { STATUS_CONFIG } from '@/lib/status-config'
import type { DateRange } from '@/lib/uz-dates'
import type { Overview, OverviewDriver } from '@/lib/overview'
import { DailyReportDrawer } from '@/components/dashboard/DailyReportDrawer'
import { Sheet } from '@/components/ui/Sheet'
import { useConfirm } from '@/hooks/useConfirm'
import { Avatar, EmptyNote, FitMoney, IconBadge, OrderDrawerById, Price, SectionHeading, StatTile, UnitsText } from './bits'
import { groupNum, money, shortDate, timeOf } from './format'

type SheetKind = 'created' | 'intake' | 'prepaid' | 'expenses' | 'delivered' | null

export function SalesSection({ data, range }: { data: Overview; range: DateRange }) {
  const [sheet, setSheet] = useState<SheetKind>(null)
  const [orderId, setOrderId] = useState<string | null>(null)
  const single = range.from === range.to
  const o = data.orders
  const allCreated = data.dispatchers.flatMap((d) => d.orders.map((x) => ({ ...x, by: d.name }))).sort((a, b) => b.orderNumber - a.orderNumber)

  return (
    <section aria-labelledby="sales-title">
      <SectionHeading title={single ? 'Kunlik savdo' : 'Savdo'} description="Buyurtmalar, sexga kelgan hajm va kassa" />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4 [&>*]:min-w-0">
        {/* 1. Buyurtma olindi */}
        <StatTile
          icon={ClipboardPlus}
          tone="primary"
          label="Buyurtma olindi"
          value={o.created.count}
          unit="ta"
          muted={o.created.count === 0}
          onOpen={o.created.count > 0 ? () => setSheet('created') : undefined}
        >
          {o.created.count === 0 ? (
            <p>Yangi buyurtma yo'q</p>
          ) : o.created.total > 0 ? (
            <p>
              Jami <b className="font-bold text-ink">{money(o.created.total)}</b>
            </p>
          ) : (
            <p>Narxi o'lchangach chiqadi</p>
          )}
        </StatTile>

        {/* 2. Olib kelindi */}
        <StatTile
          icon={Truck}
          tone="info"
          label="Olib kelindi"
          value={o.broughtIn.count}
          unit="buyurtma"
          muted={o.broughtIn.count === 0}
          onOpen={o.broughtIn.count > 0 ? () => setSheet('intake') : undefined}
        >
          <p>
            <b className="font-bold text-ink">{o.broughtIn.items}</b> ta mahsulot
          </p>
          {o.broughtIn.walkIn > 0 && <p>{o.broughtIn.walkIn} tasini mijozning o'zi olib keldi</p>}
        </StatTile>

        {/* 3. Sexga keldi — toifalar bo'yicha */}
        <IntakeCard data={data} className="col-span-2 xl:row-span-2" />

        {/* 4. Yetkazildi */}
        <StatTile
          icon={CheckCircle2}
          tone="success"
          label="Yetkazildi"
          value={o.delivered.count}
          unit="buyurtma"
          muted={o.delivered.count === 0}
          onOpen={single && o.delivered.count > 0 ? () => setSheet('delivered') : undefined}
        >
          <p>
            <b className="font-bold text-ink">{money(o.delivered.amount)}</b> olindi
          </p>
          <p>
            {o.delivered.items} ta mahsulot{o.delivered.onsite > 0 ? `, ${o.delivered.onsite} ta joyida yuvish` : ''}
          </p>
        </StatTile>

        {/* 5. Oldindan to'landi */}
        <StatTile
          icon={HandCoins}
          tone="violet"
          label="Oldindan to'landi"
          amount={data.prepayments.total}
          muted={data.prepayments.total === 0}
          onOpen={data.prepayments.count > 0 ? () => setSheet('prepaid') : undefined}
        >
          <p>{data.prepayments.count > 0 ? `${data.prepayments.count} ta mijozdan` : "Oldindan to'lov bo'lmadi"}</p>
        </StatTile>

        {/* 6. Chiqimlar — kim qilgani bilan */}
        <ExpensesCard data={data} onOpen={() => setSheet('expenses')} className="col-span-2 xl:col-span-4" />
      </div>

      {/* 7. Sof foyda */}
      <MoneyBand data={data} className="mt-4" />

      {/* 8. Dastavchiklar qo'lidagi pul */}
      <DriversCash data={data} range={range} className="mt-4" />

      {sheet === 'created' && (
        <Sheet
          title="Olingan buyurtmalar"
          subtitle={o.created.total > 0 ? `${o.created.count} ta, jami ${money(o.created.total)}` : `${o.created.count} ta, narxi o'lchangach chiqadi`}
          onClose={() => setSheet(null)}
        >
          <OrderList rows={allCreated.map((x) => ({ id: x.id, number: x.orderNumber, title: x.customerName || 'Mijoz', meta: `${x.by}${x.at ? `, ${timeOf(x.at)}` : ''}`, amount: x.total, status: x.status, date: single ? null : x.at }))} onOpen={setOrderId} />
        </Sheet>
      )}
      {sheet === 'intake' && (
        <Sheet title="Sexga olib kelinganlar" subtitle={`${o.broughtIn.count} ta buyurtma, ${o.broughtIn.items} ta mahsulot`} onClose={() => setSheet(null)}>
          <OrderList
            rows={data.intake.orders.map((x) => ({
              id: x.id,
              number: x.orderNumber,
              title: x.customerName || 'Mijoz',
              meta: x.walkIn ? "Mijozning o'zi olib keldi" : x.broughtBy || '',
              amount: x.price,
              units: x.units,
              date: single ? null : x.at,
              time: x.at,
            }))}
            onOpen={setOrderId}
          />
        </Sheet>
      )}
      {sheet === 'prepaid' && (
        <Sheet title="Oldindan to'lovlar" subtitle={`${data.prepayments.count} ta, jami ${money(data.prepayments.total)}`} onClose={() => setSheet(null)}>
          <OrderList
            rows={data.prepayments.rows.map((x) => ({
              id: x.orderId,
              number: x.orderNumber,
              title: x.customerName || 'Mijoz',
              meta: `Qabul qildi: ${x.employeeName}${!single && x.dateKey ? `, ${shortDate(x.dateKey)}` : ''}`,
              amount: x.amount,
            }))}
            onOpen={setOrderId}
          />
        </Sheet>
      )}
      {sheet === 'expenses' && <ExpensesSheet data={data} single={single} onClose={() => setSheet(null)} />}
      {sheet === 'delivered' && <DeliveredSheet date={range.to} onClose={() => setSheet(null)} />}
      {orderId && <OrderDrawerById orderId={orderId} onClose={() => setOrderId(null)} />}
    </section>
  )
}

// ---------------------------------------------------------------- Sexga keldi

function IntakeCard({ data, className }: { data: Overview; className?: string }) {
  const [showOthers, setShowOthers] = useState(false)
  const intake = data.intake
  const main = intake.categories.filter((c) => c.key === 'gilam' || c.key === 'parda')
  const others = intake.categories.find((c) => c.key === 'boshqa')
  const otherProducts = intake.products.filter((p) => p.category === 'boshqa')
  const sqm = intake.units.sqm
  const extraUnits = (['meter', 'kg', 'dona'] as const).filter((u) => intake.units[u] > 0)

  return (
    <div className={cn('flex min-w-0 flex-col rounded-[20px] border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5', className)}>
      <div className="flex items-center gap-2.5">
        <IconBadge icon={Factory} tone="primary" />
        <span className="text-[15px] font-semibold text-ink">Sexga keldi</span>
        <span className="ml-auto text-sm text-gray-dark">{intake.items} ta mahsulot</span>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={cn('font-heading text-[34px] font-bold leading-none tracking-tight sm:text-[38px]', sqm > 0 ? 'text-ink' : 'text-gray')}>
          {formatQty(sqm, 'sqm')}
        </span>
        <span className="text-[15px] font-semibold text-gray-dark">m²</span>
        {extraUnits.map((u) => (
          <span key={u} className="rounded-lg bg-bg px-2 py-0.5 text-sm text-gray-dark">
            + <b className="font-bold text-ink">{formatQty(intake.units[u], u)}</b> {u === 'meter' ? 'metr' : u}
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-sm text-gray-dark">
        Umumiy narxi <b className="font-bold text-ink">{money(intake.price)}</b>
      </p>

      <div className="mt-3 divide-y divide-border rounded-2xl border border-border">
        {main.map((c) => (
          <CategoryRow key={c.key} label={c.label} items={c.items} units={c.units} price={c.price} dot={c.key === 'gilam' ? 'bg-brand-primary' : 'bg-[#0e9488]'} />
        ))}
        {others && others.items > 0 && (
          <>
            <button
              onClick={() => setShowOthers((v) => !v)}
              className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-bg/60"
              aria-expanded={showOthers}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#c2410c]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">Boshqa mahsulotlar</span>
                <span className="block text-sm text-gray-dark">
                  {others.items} ta: <UnitsText units={others.units} />
                </span>
              </span>
              <span className="text-right">
                <span className="block text-[15px] font-bold tabular-nums text-ink">{money(others.price)}</span>
              </span>
              <ChevronDown size={18} className={cn('shrink-0 text-gray-dark transition-transform', showOthers && 'rotate-180')} />
            </button>
            {showOthers && (
              <div className="bg-bg/60 px-3.5 py-2">
                {otherProducts.map((p) => (
                  <div key={p.name} className="flex items-baseline gap-3 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 font-medium leading-snug text-ink [overflow-wrap:anywhere]">{p.name}</span>
                    <span className="shrink-0 text-gray-dark">
                      <UnitsText units={p.units} />
                    </span>
                    <span className="w-28 shrink-0 text-right font-semibold tabular-nums text-ink">{money(p.price)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {intake.unmeasured > 0 && (
        <p className="mt-2.5 flex items-center gap-1.5 text-sm font-semibold text-[#a86a00]">
          <AlertTriangle size={15} className="shrink-0" />
          {intake.unmeasured} ta mahsulot hali o'lchanmagan, narxi keyin qo'shiladi
        </p>
      )}
    </div>
  )
}

function CategoryRow({ label, items, units, price, dot }: { label: string; items: number; units: Overview['intake']['units']; price: number; dot: string }) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-3">
      <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', dot)} />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{label}</span>
        <span className="block text-sm text-gray-dark">{items > 0 ? `${items} ta mahsulot` : 'Kelmadi'}</span>
      </span>
      <span className="text-right">
        <span className="block text-[15px] text-gray-dark">
          <UnitsText units={units} empty="0 m²" />
        </span>
        <span className="block text-sm font-bold tabular-nums text-ink">{money(price)}</span>
      </span>
    </div>
  )
}

// ---------------------------------------------------------------- Chiqimlar

function ExpensesCard({ data, onOpen, className }: { data: Overview; onOpen: () => void; className?: string }) {
  const people = data.expenses.byPerson.slice(0, 3)
  const rest = data.expenses.byPerson.length - people.length
  const empty = data.expenses.count === 0
  return (
    <button
      onClick={empty ? undefined : onOpen}
      disabled={empty}
      className={cn(
        'group flex min-w-0 flex-col rounded-[20px] border border-border bg-surface p-4 text-left shadow-[var(--shadow-card)] transition-[border-color,box-shadow] enabled:hover:border-brand-primary/40 enabled:hover:shadow-md sm:p-5 xl:flex-row xl:items-center xl:gap-8',
        className,
      )}
    >
      <span className="flex min-w-0 flex-col xl:w-[260px] xl:shrink-0">
        <span className="flex items-center gap-2.5">
          <IconBadge icon={Receipt} tone="amber" />
          <span className="text-[15px] font-semibold text-ink">Chiqimlar</span>
          {!empty && <span className="ml-auto text-sm text-gray-dark">{data.expenses.count} ta</span>}
        </span>
        <span className="mt-3 block font-heading font-bold tracking-tight text-ink">
          <FitMoney value={data.expenses.total} max={34} className={empty ? 'text-gray' : ''} />
        </span>
      </span>
      {empty ? (
        <span className="mt-2.5 block text-sm text-gray-dark xl:mt-0">Chiqim qilinmadi</span>
      ) : (
        <>
          <span className="mt-3 flex min-w-0 flex-1 flex-col gap-1.5 xl:mt-0 xl:border-l xl:border-border xl:pl-8">
            {people.map((p) => (
              <span key={p.employeeId ?? 'admin'} className="flex items-baseline gap-3 text-sm xl:max-w-md">
                <span className="min-w-0 flex-1 leading-snug text-ink [overflow-wrap:anywhere]">{p.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-ink">{money(p.amount)}</span>
              </span>
            ))}
            {rest > 0 && <span className="text-sm text-gray-dark">yana {rest} kishi</span>}
          </span>
          <span className="mt-auto flex shrink-0 items-center gap-1 pt-3 text-sm font-bold text-brand-primary xl:my-auto xl:pt-0">
            Kim nima qilganini ko'rish
            <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </>
      )}
    </button>
  )
}

function ExpensesSheet({ data, single, onClose }: { data: Overview; single: boolean; onClose: () => void }) {
  return (
    <Sheet
      title="Chiqimlar"
      subtitle={`${data.expenses.count} ta, jami ${money(data.expenses.total)}`}
      onClose={onClose}
      footer={
        <Link to="/expenses" className="flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-primary text-sm font-bold text-white hover:bg-brand-primary-dark">
          Chiqimlar bo'limiga o'tish <ArrowRight size={16} />
        </Link>
      }
    >
      <h3 className="mb-2 text-sm font-bold text-gray-dark">Kim qancha chiqim qildi</h3>
      <div className="mb-5 divide-y divide-border rounded-2xl border border-border">
        {data.expenses.byPerson.map((p) => (
          <div key={p.employeeId ?? 'admin'} className="flex items-center gap-3 px-3.5 py-3">
            <Avatar name={p.name} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{p.name}</span>
              <span className="block text-sm text-gray-dark">{p.count} ta chiqim</span>
            </span>
            <span className="font-heading text-lg font-bold text-ink">{money(p.amount)}</span>
          </div>
        ))}
      </div>
      <h3 className="mb-2 text-sm font-bold text-gray-dark">Barcha chiqimlar</h3>
      <div className="divide-y divide-border rounded-2xl border border-border">
        {data.expenses.items.map((x, i) => (
          <div key={i} className="flex items-start gap-3 px-3.5 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{x.name}</span>
              <span className="block text-sm text-gray-dark">
                {x.who ?? 'Admin'}
                {!single && x.dateKey ? `, ${shortDate(x.dateKey)}` : ''}
                {x.fromCash && <span className="ml-1.5 rounded-md bg-warning-bg px-1.5 py-0.5 text-xs font-semibold text-[#8a5a00]">qo'lidagi naqddan</span>}
              </span>
            </span>
            <span className="shrink-0 font-bold tabular-nums text-ink">{money(x.amount)}</span>
          </div>
        ))}
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------- Sof foyda

/**
 * Kassa tenglamasi: Tushum − Chiqimlar = Sof foyda. Sahifadagi yagona
 * "baland ovozli" element — qolgani tinch turadi.
 */
function MoneyBand({ data, className }: { data: Overview; className?: string }) {
  const m = data.money
  const parts = [
    { label: 'Yetkazilganlardan', value: m.fromDelivery },
    { label: "Oldindan to'lov", value: m.prepaid },
    { label: 'Qarz qaytishi', value: m.settled },
  ].filter((p) => p.value > 0)
  const negative = m.net < 0

  return (
    <div className={cn('relative overflow-hidden rounded-[24px] bg-brand-deep text-white shadow-[var(--shadow-float)]', className)}>
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-primary/50 blur-3xl" aria-hidden />
      <div className="relative grid gap-5 p-5 sm:p-7 lg:grid-cols-[1fr_auto_1fr_auto_1.45fr] lg:items-center lg:gap-6">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-white/75">
            <Wallet size={17} /> Tushum
          </p>
          <p className="mt-2 font-heading font-bold tracking-tight">
            <FitMoney value={m.collected} max={36} unitClassName="opacity-60" />
          </p>
          <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-sm text-white/70">
            {parts.length === 0 ? <span>Pul tushmadi</span> : parts.map((p) => (
              <span key={p.label}>
                {p.label}: <b className="font-semibold text-white">{groupNum(p.value)}</b>
              </span>
            ))}
          </div>
          {(m.cash > 0 || m.card > 0) && (
            <div className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-white/70">
              <span className="inline-flex items-center gap-1">
                <Banknote size={14} /> naqd <b className="font-semibold text-white">{groupNum(m.cash)}</b>
              </span>
              <span className="inline-flex items-center gap-1">
                <CreditCard size={14} /> karta <b className="font-semibold text-white">{groupNum(m.card)}</b>
              </span>
            </div>
          )}
        </div>

        <span className="hidden font-heading text-4xl font-light text-white/40 lg:block" aria-hidden>
          −
        </span>

        <div className="min-w-0 border-t border-white/10 pt-4 lg:border-0 lg:pt-0">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-white/75">
            <Receipt size={17} /> Chiqimlar
          </p>
          <p className="mt-2 font-heading font-bold tracking-tight">
            <FitMoney value={m.expenses} max={36} unitClassName="opacity-60" />
          </p>
          <p className="mt-2.5 text-sm text-white/70">{data.expenses.count > 0 ? `${data.expenses.count} ta chiqim` : 'Chiqim yo\'q'}</p>
        </div>

        <span className="hidden font-heading text-4xl font-light text-white/40 lg:block" aria-hidden>
          =
        </span>

        <div className="min-w-0 rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/10 sm:p-5">
          <p className="text-[15px] font-semibold text-white/85">Sof foyda</p>
          <p className={cn('mt-2 font-heading font-bold tracking-tight', negative ? 'text-[#ff9b9b]' : 'text-brand-accent')}>
            <FitMoney value={m.net} max={52} unitClassName="opacity-70" />
          </p>
          <p className="mt-2 text-sm text-white/65">Tushumdan chiqimlar ayrilgan. Maosh va oylik doimiy xarajatlar (ijara) bunga kirmaydi.</p>
        </div>
      </div>
      {(m.debt > 0 || m.discount > 0) && (
        <div className="relative flex flex-wrap gap-x-5 gap-y-1 border-t border-white/10 px-5 py-3 text-sm text-white/70 sm:px-7">
          {m.debt > 0 && (
            <span>
              Qarzga qoldi: <b className="font-semibold text-white">{money(m.debt)}</b>
            </span>
          )}
          {m.discount > 0 && (
            <span>
              Chegirma berildi: <b className="font-semibold text-white">{money(m.discount)}</b>
            </span>
          )}
          <Link to="/finance" className="ml-auto font-semibold text-brand-accent hover:underline">
            Qarzlar bo'limi
          </Link>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Dastavchiklar

function DriversCash({ data, range, className }: { data: Overview; range: DateRange; className?: string }) {
  const single = range.from === range.to
  const drivers = data.drivers
  const totalInHand = drivers.reduce((s, d) => s + (single && d.handedOver ? 0 : Math.max(d.cashInHand, 0)), 0)

  return (
    <div className={cn('rounded-[20px] border border-border bg-surface shadow-[var(--shadow-card)]', className)}>
      <div className="flex flex-col gap-3 px-4 pt-4 sm:flex-row sm:items-center sm:px-5 sm:pt-5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <IconBadge icon={Banknote} tone="success" />
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-ink">Dastavchiklar qo'lidagi pul</h3>
            <p className="text-[13.5px] leading-snug text-gray-dark sm:text-sm">{single ? 'Kassaga topshirilishi kerak bo\'lgan naqd' : 'Davr davomida yig\'ilgan naqd (kunlik topshirish belgisi alohida)'}</p>
          </div>
        </div>
        <div className="flex items-baseline justify-between gap-3 rounded-2xl bg-bg px-3.5 py-2.5 sm:block sm:bg-transparent sm:p-0 sm:text-right">
          <p className="text-sm text-gray-dark">{single ? 'Topshirilmagan' : 'Jami naqd'}</p>
          <p className="whitespace-nowrap font-heading text-[22px] font-bold text-ink sm:text-2xl">{money(totalInHand)}</p>
        </div>
      </div>
      {drivers.length === 0 ? (
        <div className="p-4 sm:p-5">
          <EmptyNote>Bu davrda dastavchiklar pul olmagan</EmptyNote>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-border border-t border-border">
          {drivers.map((d) => (
            <DriverRow key={d.id} d={d} single={single} date={range.to} />
          ))}
        </ul>
      )}
    </div>
  )
}

function DriverRow({ d, single, date }: { d: OverviewDriver; single: boolean; date: string }) {
  const queryClient = useQueryClient()
  const [confirmUi, confirm] = useConfirm()
  const [busy, setBusy] = useState(false)
  const handed = single && d.handedOver === true
  const owed = d.cashInHand < 0

  async function toggle() {
    const ok = await confirm({
      title: handed ? 'Topshirish belgisini olib tashlash' : 'Pul topshirildi',
      message: handed
        ? `${d.name} uchun "topshirildi" belgisi olib tashlanadi.`
        : `${d.name} kassaga ${money(Math.max(d.cashInHand, 0))} topshirdi deb belgilanadi.`,
      confirmLabel: handed ? 'Olib tashlash' : 'Topshirildi',
      danger: handed,
    })
    if (!ok) return
    setBusy(true)
    try {
      await setCashHandover(date, d.id, !handed, d.cashInHand)
      await queryClient.invalidateQueries({ queryKey: ['overview'] })
      await queryClient.invalidateQueries({ queryKey: ['dailyReport', date] })
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5 sm:flex-nowrap sm:px-5">
      <Avatar name={d.name} />
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{d.name}</p>
        <p className="text-sm text-gray-dark">
          {d.deliveredOrders > 0 ? `${d.deliveredOrders} ta buyurtma yetkazdi` : 'Yetkazish yo\'q'}
          {d.pickedUpOrders > 0 ? `, ${d.pickedUpOrders} ta olib keldi` : ''}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3 text-right sm:w-[360px] sm:shrink-0">
        <div>
          <p className="text-xs text-gray-dark">Karta</p>
          <p className="text-sm font-semibold tabular-nums text-ink">{groupNum(d.card)}</p>
        </div>
        <div>
          <p className="text-xs text-gray-dark">Chiqim</p>
          <p className="text-sm font-semibold tabular-nums text-ink">{d.cashExpenses > 0 ? `−${groupNum(d.cashExpenses)}` : '0'}</p>
        </div>
        <div>
          <p className="text-xs text-gray-dark">{owed ? 'Unga qaytariladi' : 'Qo\'lida naqd'}</p>
          <p className={cn('font-heading text-lg font-bold tabular-nums', handed ? 'text-gray line-through decoration-2' : owed ? 'text-danger' : 'text-ink')}>
            {groupNum(Math.abs(d.cashInHand))}
          </p>
        </div>
      </div>
      {single &&
        (d.cashInHand > 0 ? (
          <button
            onClick={toggle}
            disabled={busy}
            title={handed ? 'Belgini olib tashlash' : 'Kassaga topshirdi deb belgilash'}
            className={cn(
              'flex h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-bold transition-colors disabled:opacity-50 sm:w-32',
              handed ? 'bg-success-bg text-success hover:bg-success/15' : 'border border-brand-primary text-brand-primary hover:bg-brand-primary/5',
            )}
          >
            {handed ? (
              <>
                <CheckCircle2 size={16} /> Topshirdi
              </>
            ) : (
              'Pulni oldim'
            )}
          </button>
        ) : (
          <span className="hidden w-32 shrink-0 sm:block" aria-hidden />
        ))}
      {confirmUi}
    </li>
  )
}

// ---------------------------------------------------------------- Ro'yxatlar

interface ListRow {
  id: string
  number: number
  title: string
  meta?: string
  amount: number
  status?: string
  units?: Overview['intake']['units']
  date?: string | null
  time?: string | null
}

function OrderList({ rows, onOpen }: { rows: ListRow[]; onOpen: (id: string) => void }) {
  if (rows.length === 0) return <EmptyNote>Ro'yxat bo'sh</EmptyNote>
  return (
    <div className="divide-y divide-border rounded-2xl border border-border">
      {rows.map((r, i) => {
        const status = r.status ? STATUS_CONFIG[r.status] : null
        return (
          <button key={`${r.id}-${i}`} onClick={() => onOpen(r.id)} className="flex w-full items-start gap-3 px-3.5 py-3 text-left hover:bg-bg/70">
            <span className="mt-0.5 shrink-0 rounded-lg bg-brand-primary/10 px-2 py-1 font-heading text-sm font-bold text-brand-primary">#{r.number}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{r.title}</span>
              <span className="block text-sm text-gray-dark">
                {r.meta}
                {r.date ? `${r.meta ? ', ' : ''}${shortDate(r.date)}` : r.time ? `${r.meta ? ', ' : ''}${timeOf(r.time)}` : ''}
              </span>
              {r.units && (
                <span className="block text-sm text-gray-dark">
                  <UnitsText units={r.units} />
                </span>
              )}
            </span>
            <span className="shrink-0 text-right">
              <Price value={r.amount} />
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
  )
}

function DeliveredSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const report = useQuery({ queryKey: ['dailyReport', date], queryFn: () => fetchDailyReport(date) })
  if (!report.data) {
    return (
      <Sheet title="Yetkazilganlar" onClose={onClose}>
        <EmptyNote>{report.isError ? "Ro'yxatni yuklab bo'lmadi" : 'Yuklanmoqda...'}</EmptyNote>
      </Sheet>
    )
  }
  return (
    <DailyReportDrawer
      kind="delivered"
      date={date}
      rows={report.data.delivered.rows}
      intakeOrders={report.data.intake.orders}
      totals={report.data.delivered.totals}
      onClose={onClose}
    />
  )
}
