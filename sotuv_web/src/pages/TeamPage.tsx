import { useMemo, useState } from 'react'
import {
  RefreshCw,
  Droplets,
  Package,
  Truck,
  Inbox,
  RotateCcw,
  PackagePlus,
  Search,
  Users,
  ChevronDown,
  Activity,
  Hammer,
  Headset,
  X,
} from 'lucide-react'
import { useTeamActivity } from '@/hooks/useTeamActivity'
import { useSessionState } from '@/hooks/useUi'
import { useOrderDrawer } from '@/lib/drawer-context'
import { EVENT_META, TEAM_MAX_DAYS, type TeamActivity, type TeamEvent, type TeamEventType, type TeamMember, type TeamOrderRow } from '@/lib/team'
import { formatRange, todayKey, formatTime, formatDateTime, dateKey, type DateRange, daysInRange } from '@/lib/uz-dates'
import { formatAmount, formatMoney, formatMoneyShort, formatUnitTotals, groupDigits } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Avatar, Chip, EmptyState, PageHeader, Segmented } from '@/components/ui/primitives'
import { DatePicker } from '@/components/ui/DatePicker'
import { Spinner } from '@/components/Spinner'

type Tab = 'workers' | 'drivers' | 'sales' | 'feed'

export default function TeamPage() {
  const [range, setRange] = useSessionState<DateRange>('team.range', { from: todayKey(), to: todayKey() })
  const isToday = range.from === todayKey() && range.to === todayKey()
  const { data, loading, error, refresh } = useTeamActivity(range, { live: isToday, intervalMs: 3 * 60_000 })
  const [tab, setTab] = useSessionState<Tab>('team.tab', 'workers')
  const [q, setQ] = useState('')

  const totals = useMemo(() => (data ? summarize(data) : null), [data])

  const groups = useMemo(() => {
    if (!data) return { workers: [], drivers: [], sales: [] }
    const needle = q.trim().toLowerCase()
    const match = (e: TeamMember) => !needle || e.name.toLowerCase().includes(needle)
    const workers = data.employees
      .filter((e) => (e.department === 'worker' || e.washed.count + e.packed.count + e.rewashed.count + e.returned > 0 || e.onsite.count > 0) && match(e))
      .sort((a, b) => b.washed.count + b.packed.count + b.onsite.count - (a.washed.count + a.packed.count + a.onsite.count) || a.name.localeCompare(b.name))
    const drivers = data.employees
      .filter((e) => (e.department === 'delivery' || e.delivered.count + e.pickedUp.orders > 0) && match(e))
      .sort((a, b) => b.delivered.count + b.pickedUp.orders - (a.delivered.count + a.pickedUp.orders) || a.name.localeCompare(b.name))
    const sales = data.employees.filter((e) => e.created.orders > 0 && match(e)).sort((a, b) => b.created.orders - a.created.orders)
    return { workers, drivers, sales }
  }, [data, q])

  return (
    <div className="mx-auto max-w-[1400px] px-3 py-4 sm:px-6 sm:py-6">
      <PageHeader
        title="Jamoa ishi"
        subtitle={
          data ? (
            <>
              {formatRange(range)}
              {daysInRange(range) > 1 && ` · ${daysInRange(range)} kun`} · yangilandi {formatTime(new Date(data.generatedAt))}
              {isToday && <span className="ml-1 font-bold text-success">· har 3 daqiqada yangilanadi</span>}
            </>
          ) : (
            'Kim qaysi buyurtmani yuvdi, qadoqladi va yetkazdi'
          )
        }
        actions={
          <>
            <DatePicker value={range} onChange={(r) => r && setRange(r)} maxDays={TEAM_MAX_DAYS} title="Davrni tanlang" />
            <button
              onClick={refresh}
              disabled={loading}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-brand-primary shadow-sm hover:border-brand-primary/40 disabled:opacity-50"
              aria-label="Yangilash"
              title="Yangilash"
            >
              <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
            </button>
          </>
        }
      />

      {error ? (
        <EmptyState icon={Users} title="Ma'lumotni yuklab bo'lmadi" hint={error} action={<button onClick={refresh} className="rounded-xl bg-brand-primary px-4 py-2 text-sm font-bold text-white">Qayta urinish</button>} />
      ) : !data || !totals ? (
        <Spinner className="py-24" />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat icon={Droplets} color="#2F80D6" label="Yuvildi" value={`${groupDigits(totals.washed.count)} ta`} hint={formatUnitTotals(totals.washed.units) || '—'} />
            <Stat icon={Package} color="#B07400" label="Qadoqlandi" value={`${groupDigits(totals.packed.count)} ta`} hint={formatUnitTotals(totals.packed.units) || '—'} />
            <Stat icon={Truck} color="#1E9E5A" label="Yetkazildi" value={`${groupDigits(totals.delivered.count)} ta`} hint={`${totals.delivered.orders} buyurtma · ${formatMoneyShort(totals.delivered.value)} so'm`} />
            <Stat icon={PackagePlus} color="#0E9488" label="Olib kelindi" value={`${groupDigits(totals.pickedUp.orders)} buyurtma`} hint={`${totals.pickedUp.items} ta mahsulot`} />
            <Stat icon={Inbox} color="#5A148C" label="Yangi buyurtma" value={`${groupDigits(totals.created.orders)} ta`} hint={`${formatMoneyShort(totals.created.value)} so'm`} />
            <Stat
              icon={RotateCcw}
              color="#DC2626"
              label="Qayta yuvish"
              value={`${totals.returned} ta qaytdi`}
              hint={`${totals.rewashed} ta qayta yuvildi`}
              danger={totals.returned > 0}
            />
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { key: 'workers', label: 'Ishchilar', icon: Hammer, count: groups.workers.length },
                { key: 'drivers', label: 'Dastavchilar', icon: Truck, count: groups.drivers.length },
                { key: 'sales', label: 'Sotuv', icon: Headset, count: groups.sales.length },
                { key: 'feed', label: 'Lenta', icon: Activity, count: data.events.length },
              ]}
              className="w-full overflow-x-auto sm:w-auto"
            />
            {tab !== 'feed' && (
              <div className="relative ml-auto w-full sm:w-64">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-dark" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Xodim ismi…"
                  className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            )}
          </div>

          {tab === 'feed' ? (
            <Feed data={data} />
          ) : (
            <MemberGrid
              members={tab === 'workers' ? groups.workers : tab === 'drivers' ? groups.drivers : groups.sales}
              kind={tab}
              data={data}
            />
          )}
          {data.truncated && <p className="mt-4 text-center text-xs font-bold text-warning">Davr juda katta — hodisalar ro'yxati qisqartirildi. Davrni qisqartiring.</p>}
        </>
      )}
    </div>
  )
}

function summarize(data: TeamActivity) {
  const units = (stage: 'washed' | 'packed') => {
    const m = new Map<string, number>()
    for (const e of data.employees) for (const t of e[stage].totals) m.set(t.unit, (m.get(t.unit) ?? 0) + t.amount)
    return [...m.entries()].map(([unit, amount]) => ({ unit, amount }))
  }
  const s = (f: (e: TeamMember) => number) => data.employees.reduce((a, e) => a + f(e), 0)
  return {
    washed: { count: s((e) => e.washed.count), units: units('washed') },
    packed: { count: s((e) => e.packed.count), units: units('packed') },
    delivered: { count: s((e) => e.delivered.count), orders: new Set(data.events.filter((e) => e.type === 'delivered').map((e) => e.orderId)).size, value: s((e) => e.delivered.value) },
    pickedUp: { orders: s((e) => e.pickedUp.orders), items: s((e) => e.pickedUp.items) },
    created: { orders: s((e) => e.created.orders), value: s((e) => e.created.value) },
    returned: s((e) => e.returned),
    rewashed: s((e) => e.rewashed.count),
  }
}

function Stat({ icon: Icon, color, label, value, hint, danger }: { icon: typeof Inbox; color: string; label: string; value: string; hint: string; danger?: boolean }) {
  return (
    <div className={cn('rounded-2xl border bg-surface p-4 shadow-sm', danger ? 'border-danger/40' : 'border-border')}>
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: `${color}1A`, color }}>
          <Icon size={16} />
        </div>
        <span className="text-xs font-bold text-gray-dark">{label}</span>
      </div>
      <p className="mt-2 truncate font-heading text-xl font-extrabold text-ink">{value}</p>
      <p className="truncate text-[11px] font-semibold text-gray-dark" title={hint}>
        {hint}
      </p>
    </div>
  )
}

function MemberGrid({ members, kind, data }: { members: TeamMember[]; kind: Exclude<Tab, 'feed'>; data: TeamActivity }) {
  if (members.length === 0) {
    return <EmptyState icon={Users} title="Bu davrda ma'lumot yo'q" hint="Boshqa kun yoki davrni tanlab ko'ring" />
  }
  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
      {members.map((m) => (
        <MemberCard key={m.id} member={m} kind={kind} data={data} />
      ))}
    </div>
  )
}

type Part = { key: string; label: string; count: number; events?: TeamEvent[]; orders?: TeamOrderRow[] }

function MemberCard({ member: m, kind, data }: { member: TeamMember; kind: Exclude<Tab, 'feed'>; data: TeamActivity }) {
  const [open, setOpen] = useState(false)
  const mine = useMemo(() => data.events.filter((e) => e.employeeId === m.id), [data.events, m.id])
  const byType = (t: TeamEventType) => mine.filter((e) => e.type === t)

  const parts: Part[] = (
    kind === 'workers'
      ? [
          { key: 'washed', label: 'Yuvdi', count: m.washed.count, events: byType('washed') },
          { key: 'packed', label: 'Qadoqladi', count: m.packed.count, events: byType('packed') },
          { key: 'onsite', label: 'Joyida', count: m.onsite.count, events: byType('onsite_done') },
          { key: 'rewashed', label: 'Qayta yuvdi', count: m.rewashed.count, events: byType('rewashed') },
          { key: 'returned', label: 'Qaytarildi', count: m.returned, events: byType('returned') },
        ]
      : kind === 'drivers'
        ? [
            { key: 'delivered', label: 'Yetkazdi', count: m.delivered.count, events: byType('delivered') },
            { key: 'picked', label: 'Olib keldi', count: m.pickedUp.orders, orders: data.pickedUp.filter((o) => o.employeeId === m.id) },
            { key: 'onsite', label: 'Joyida', count: m.onsite.count, events: byType('onsite_done') },
          ]
        : [{ key: 'created', label: 'Qabul qildi', count: m.created.orders, orders: data.created.filter((o) => o.employeeId === m.id) }]
  ).filter((p) => p.count > 0)

  const [part, setPart] = useState<string | null>(null)
  const current = parts.find((p) => p.key === part) ?? parts[0]
  const idle = parts.length === 0

  return (
    <div className={cn('rounded-2xl border bg-surface shadow-sm', idle ? 'border-dashed border-border opacity-70' : 'border-border')}>
      <button onClick={() => !idle && setOpen((v) => !v)} className="flex w-full items-center gap-3 p-4 text-left" disabled={idle}>
        <Avatar name={m.name} size={42} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold text-ink">{m.name}</p>
          <p className="truncate text-xs text-gray-dark">{m.departmentLabel || 'Xodim'}{!m.active && ' · ishdan ketgan'}</p>
        </div>
        {!idle && <ChevronDown size={18} className={cn('shrink-0 text-gray-dark transition-transform', open && 'rotate-180')} />}
      </button>

      <div className="grid grid-cols-3 gap-2 px-4 pb-4">
        {kind === 'workers' && (
          <>
            <Cell label="Yuvdi" value={m.washed.count} hint={formatUnitTotals(m.washed.totals)} color="#2F80D6" />
            <Cell label="Qadoqladi" value={m.packed.count} hint={formatUnitTotals(m.packed.totals)} color="#B07400" />
            <Cell
              label={m.onsite.count ? 'Joyida' : 'Qayta yuvish'}
              value={m.onsite.count || m.rewashed.count}
              hint={m.onsite.count ? formatMoneyShort(m.onsite.value) + " so'm" : m.returned ? `${m.returned} ta qaytdi` : ''}
              color={m.onsite.count ? '#0E9488' : '#DC2626'}
            />
          </>
        )}
        {kind === 'drivers' && (
          <>
            <Cell label="Yetkazdi" value={m.delivered.count} hint={`${m.delivered.orders} buyurtma`} color="#1E9E5A" />
            <Cell label="Qiymati" value={formatMoneyShort(m.delivered.value)} hint="so'm" color="#5A148C" />
            <Cell label="Olib keldi" value={m.pickedUp.orders} hint={`${m.pickedUp.items} mahsulot`} color="#0E9488" />
          </>
        )}
        {kind === 'sales' && (
          <>
            <Cell label="Buyurtma" value={m.created.orders} hint="qabul qildi" color="#5A148C" />
            <Cell label="Summasi" value={formatMoneyShort(m.created.value)} hint="so'm" color="#1E9E5A" />
            <Cell label="O'rtacha" value={formatMoneyShort(m.created.orders ? m.created.value / m.created.orders : 0)} hint="so'm" color="#2F80D6" />
          </>
        )}
      </div>

      {idle && <p className="-mt-2 px-4 pb-4 text-xs font-semibold text-gray-dark">Bu davrda qayd etilgan ish yo'q</p>}

      {open && current && (
        <div className="border-t border-border">
          {parts.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto px-4 pt-3 [scrollbar-width:none]">
              {parts.map((p) => (
                <Chip key={p.key} active={current.key === p.key} count={p.count} onClick={() => setPart(p.key)}>
                  {p.label}
                </Chip>
              ))}
            </div>
          )}
          <div className="max-h-[420px] overflow-y-auto p-3">
            {current.events ? <EventGroups events={current.events} multiDay={data.days > 1} /> : <OrderRows orders={current.orders ?? []} />}
          </div>
        </div>
      )}
    </div>
  )
}

function Cell({ label, value, hint, color }: { label: string; value: number | string; hint: string; color: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-bg px-2.5 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color }}>
        {label}
      </p>
      <p className="font-heading text-lg font-extrabold text-ink">{value}</p>
      <p className="truncate text-[10px] font-semibold text-gray-dark" title={hint}>
        {hint || '—'}
      </p>
    </div>
  )
}

/** Hodisalar buyurtma bo'yicha guruhlanadi: "#1201 Aziz — 3 ta mahsulot". */
function EventGroups({ events, multiDay }: { events: TeamEvent[]; multiDay: boolean }) {
  const drawer = useOrderDrawer()
  const groups = useMemo(() => {
    const map = new Map<string, TeamEvent[]>()
    for (const e of events) map.set(e.orderId, [...(map.get(e.orderId) ?? []), e])
    return [...map.values()]
  }, [events])
  if (groups.length === 0) return <p className="py-4 text-center text-xs text-gray-dark">Yozuv yo'q</p>
  return (
    <ul className="space-y-2">
      {groups.map((g) => {
        const first = g[0]
        const units = new Map<string, number>()
        for (const e of g) units.set(e.unit, (units.get(e.unit) ?? 0) + e.unitAmount)
        return (
          <li key={first.orderId} className="rounded-xl border border-border">
            <button onClick={() => drawer.open(first.orderId)} className="flex w-full items-center gap-2 rounded-t-xl bg-bg/60 px-3 py-2 text-left hover:bg-brand-primary/5">
              <span className="font-heading text-sm font-extrabold text-brand-primary">#{first.orderNumber}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{first.customerName || 'Mijoz'}</span>
              <span className="shrink-0 text-xs font-bold text-gray-dark">{formatUnitTotals([...units].map(([unit, amount]) => ({ unit, amount })))}</span>
            </button>
            <ul className="divide-y divide-border">
              {g.map((e) => (
                <li key={e.id} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                  <span className="w-14 shrink-0 font-bold text-brand-primary/80">{e.itemNumber != null ? `${e.orderNumber}/${e.itemNumber}` : '—'}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink">{e.itemName ?? (e.type === 'onsite_done' ? 'Joyida yuvish' : 'Mahsulot')}</span>
                  <span className="shrink-0 text-gray-dark">{e.unit === 'dona' && e.unitAmount === 1 ? '1 dona' : `${formatAmount(e.unitAmount)} ${e.unitLabel}`}</span>
                  <span className={cn('shrink-0 text-right text-gray', multiDay ? 'w-24' : 'w-11')}>
                    {e.at ? (multiDay ? formatDateTime(new Date(e.at)) : formatTime(new Date(e.at))) : ''}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        )
      })}
    </ul>
  )
}

function OrderRows({ orders }: { orders: TeamOrderRow[] }) {
  const drawer = useOrderDrawer()
  if (orders.length === 0) return <p className="py-4 text-center text-xs text-gray-dark">Yozuv yo'q</p>
  return (
    <ul className="space-y-1.5">
      {orders.map((o) => (
        <li key={o.orderId}>
          <button onClick={() => drawer.open(o.orderId)} className="flex w-full items-center gap-2 rounded-xl border border-border px-3 py-2 text-left hover:border-brand-primary/40">
            <span className="font-heading text-sm font-extrabold text-brand-primary">#{o.orderNumber}</span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{o.customerName || 'Mijoz'}</span>
            <span className="shrink-0 text-xs text-gray-dark">{o.itemCount ? `${o.itemCount} ta · ` : ''}{formatMoneyShort(o.totalPrice)}</span>
            <span className="w-16 shrink-0 text-right text-[11px] text-gray">{o.at ? formatDateTime(new Date(o.at)).replace(/^Bugun, /, '') : ''}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

const FEED_TYPES: TeamEventType[] = ['washed', 'packed', 'delivered', 'onsite_done', 'returned', 'rewashed']

function Feed({ data }: { data: TeamActivity }) {
  const drawer = useOrderDrawer()
  const [types, setTypes] = useState<TeamEventType[]>([])
  const [person, setPerson] = useState('')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(150)
  const names = useMemo(() => new Map(data.employees.map((e) => [e.id, e.name])), [data.employees])

  const list = useMemo(() => {
    const needle = q.trim().replace('#', '')
    return data.events.filter(
      (e) =>
        (types.length === 0 || types.includes(e.type)) &&
        (!person || e.employeeId === person) &&
        (!needle || String(e.orderNumber).startsWith(needle) || e.customerName.toLowerCase().includes(needle.toLowerCase())),
    )
  }, [data.events, types, person, q])

  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const e of data.events) c[e.type] = (c[e.type] ?? 0) + 1
    return c
  }, [data.events])

  const people = useMemo(() => [...new Set(data.events.map((e) => e.employeeId))].map((id) => ({ id, name: names.get(id) ?? 'Xodim' })).sort((a, b) => a.name.localeCompare(b.name)), [data.events, names])
  const multiDay = data.days > 1

  return (
    <div className="rounded-2xl border border-border bg-surface shadow-sm">
      <div className="space-y-2 border-b border-border p-3 sm:p-4">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">
          {FEED_TYPES.filter((t) => counts[t]).map((t) => (
            <Chip key={t} dot={EVENT_META[t].color} active={types.includes(t)} count={counts[t]} onClick={() => setTypes(types.includes(t) ? types.filter((x) => x !== t) : [...types, t])}>
              {EVENT_META[t].label}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={person} onChange={(e) => setPerson(e.target.value)} className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 text-sm font-semibold outline-none sm:max-w-xs" aria-label="Xodim">
            <option value="">Barcha xodimlar</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-dark" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="#raqam yoki mijoz" className="h-9 w-full rounded-xl border border-border pl-8 pr-8 text-sm outline-none focus:border-brand-primary" />
            {q && (
              <button onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-dark" aria-label="Tozalash">
                <X size={14} />
              </button>
            )}
          </div>
          <span className="self-center text-xs font-bold text-gray-dark">{groupDigits(list.length)} ta yozuv</span>
        </div>
      </div>
      {list.length === 0 ? (
        <p className="py-12 text-center text-sm text-gray-dark">Yozuv topilmadi</p>
      ) : (
        <ul className="divide-y divide-border">
          {list.slice(0, limit).map((e, i) => {
            const meta = EVENT_META[e.type]
            const prevDay = i > 0 && list[i - 1].at ? dateKey(new Date(list[i - 1].at!)) : null
            const day = e.at ? dateKey(new Date(e.at)) : null
            return (
              <li key={e.id}>
                {multiDay && day && day !== prevDay && (
                  <p className="bg-bg px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-gray-dark">{formatRange({ from: day, to: day })}</p>
                )}
                <button onClick={() => drawer.open(e.orderId)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-bg/60 sm:px-4">
                  <span className="w-11 shrink-0 text-xs font-bold text-gray-dark">{e.at ? formatTime(new Date(e.at)) : ''}</span>
                  <span className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold" style={{ color: meta.color, background: meta.bg }}>
                    {meta.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-ink">
                      <b className="font-extrabold text-brand-primary">#{e.orderNumber}{e.itemNumber != null ? `/${e.itemNumber}` : ''}</b>{' '}
                      <span className="font-semibold">{e.itemName ?? e.customerName}</span>
                    </p>
                    <p className="truncate text-xs text-gray-dark">
                      {names.get(e.employeeId) ?? 'Xodim'} {meta.verb}
                      {e.type === 'returned' && e.recordedBy && ` · qaytardi: ${names.get(e.recordedBy) ?? 'xodim'}`}
                      {e.note && ` · ${e.note}`}
                      {' · '}
                      {e.customerName}
                    </p>
                  </div>
                  <span className="hidden shrink-0 text-right text-xs font-bold text-ink sm:block">
                    {e.unit === 'dona' && e.unitAmount === 1 ? '1 dona' : `${formatAmount(e.unitAmount)} ${e.unitLabel}`}
                    {e.price > 0 && <span className="block text-[10px] font-semibold text-gray-dark">{formatMoney(e.price)}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {list.length > limit && (
        <div className="border-t border-border p-3 text-center">
          <button onClick={() => setLimit((n) => n + 150)} className="text-sm font-bold text-brand-primary hover:underline">
            Yana ko'rsatish ({groupDigits(list.length - limit)})
          </button>
        </div>
      )}
    </div>
  )
}
