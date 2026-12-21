import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Search,
  X,
  SlidersHorizontal,
  LayoutList,
  LayoutGrid,
  Download,
  Radio,
  CalendarRange,
  UserRound,
  Inbox,
  ArrowDownWideNarrow,
  Home,
  Truck,
  Store,
  ChevronDown,
} from 'lucide-react'
import { useOrdersData } from '@/lib/data-context'
import { useAuth } from '@/lib/auth-context'
import { useOrderDrawer } from '@/lib/drawer-context'
import { useOrdersInRange } from '@/hooks/useOrdersInRange'
import { useOrderSources } from '@/hooks/useOrderSources'
import { useLocalState, useMediaQuery, useSessionState } from '@/hooks/useUi'
import type { Order } from '@/lib/orders'
import { TARIFF_CONFIG, TARIFF_ORDER } from '@/lib/status-config'
import {
  ATTENTION,
  PHASES,
  distinctTariffs,
  effectiveDueDate,
  flagsOf,
  itemTotal,
  matchesQuery,
  orderAmount,
  phaseOf,
  serviceKind,
  SERVICE_LABEL,
  type AttentionKey,
  type Phase,
  type ServiceKind,
} from '@/lib/order-view'
import { dateKey, formatRange, todayKey, type DateRange, formatDateTime, inRange } from '@/lib/uz-dates'
import { formatMoney, formatMoneyShort, groupDigits } from '@/lib/format'
import { formatPhoneDisplay } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { Chip, EmptyState, PageHeader, Segmented, Sheet } from '@/components/ui/primitives'
import { DatePicker } from '@/components/ui/DatePicker'
import { OrderCard, OrdersTable } from '@/components/orders/OrderList'
import { Spinner } from '@/components/Spinner'

type Scope = 'active' | 'range'
type SortKey = 'latest' | 'earliest' | 'due' | 'expensive' | 'cheap' | 'number'

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'latest', label: 'Eng yangilari' },
  { key: 'earliest', label: 'Eng eskilari' },
  { key: 'due', label: 'Muddati yaqinlari' },
  { key: 'expensive', label: 'Summa: kattadan' },
  { key: 'cheap', label: 'Summa: kichikdan' },
  { key: 'number', label: "Raqam bo'yicha" },
]

const KINDS: { key: ServiceKind; icon: typeof Home }[] = [
  { key: 'onsite', icon: Home },
  { key: 'pickup', icon: Truck },
  { key: 'walkin', icon: Store },
]

interface Filters {
  phases: Phase[]
  kinds: ServiceKind[]
  flags: AttentionKey[]
  tariffs: string[]
  mine: boolean
  due: DateRange | null
  source: string | null
}

const EMPTY: Filters = { phases: [], kinds: [], flags: [], tariffs: [], mine: false, due: null, source: null }
const PAGE = 60

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v]
}

function activeFilterCount(f: Filters): number {
  return f.phases.length + f.kinds.length + f.flags.length + f.tariffs.length + (f.mine ? 1 : 0) + (f.due ? 1 : 0) + (f.source ? 1 : 0)
}

export default function OrdersPage() {
  const { active, orders: recent, loading: activeLoading } = useOrdersData()
  const { claims } = useAuth()
  const drawer = useOrderDrawer()
  const [params, setParams] = useSearchParams()
  const desktop = useMediaQuery('(min-width: 1024px)')
  const { nameOf: sourceName } = useOrderSources()

  const [scope, setScope] = useSessionState<Scope>('orders.scope', 'active')
  const [range, setRange] = useSessionState<DateRange>('orders.range', { from: todayKey(), to: todayKey() })
  const [q, setQ] = useSessionState('orders.q', '')
  const [filters, setFilters] = useSessionState<Filters>('orders.filters', EMPTY)
  const [sort, setSort] = useSessionState<SortKey>('orders.sort', 'latest')
  const [view, setView] = useLocalState<'table' | 'cards'>('orders.view', 'table')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useLocalState('orders.panel', true)
  const [shown, setShown] = useState(PAGE)

  // Bosh sahifadagi havolalar: /buyurtmalar?phase=ready, ?flag=overdue, ?kind=onsite, ?mine=1
  useEffect(() => {
    const phase = params.get('phase') as Phase | null
    const flag = params.get('flag') as AttentionKey | null
    const kind = params.get('kind') as ServiceKind | null
    const mine = params.get('mine')
    const due = params.get('due')
    if (!phase && !flag && !kind && !mine && !due) return
    setScope('active')
    setQ('')
    setFilters({
      ...EMPTY,
      phases: phase ? [phase] : [],
      flags: flag ? [flag] : [],
      kinds: kind ? [kind] : [],
      mine: mine === '1',
      due: due === 'today' ? { from: todayKey(), to: todayKey() } : null,
    })
    const next = new URLSearchParams(params)
    for (const k of ['phase', 'flag', 'kind', 'mine', 'due']) next.delete(k)
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const rangeData = useOrdersInRange(scope === 'range' ? range : null)
  // Faol ro'yxatda qidirilganda yaqinda yakunlanganlar ham topilsin.
  const base: Order[] = scope === 'range' ? rangeData.orders : q.trim() ? recent : active
  const loading = scope === 'range' ? rangeData.loading : activeLoading

  const searched = useMemo(() => (q.trim() ? base.filter((o) => matchesQuery(o, q)) : base), [base, q])

  const sources = useMemo(
    () =>
      [...new Set(base.map((o) => o.source).filter(Boolean) as string[])]
        .map((id) => ({ id, name: sourceName(id) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [base, sourceName],
  )

  /** Har bir filtr guruhi uchun: boshqa guruhlar qo'llangandagi natija (sonlar to'g'ri chiqishi uchun). */
  const passes = useMemo(() => {
    const me = claims?.employeeId
    return (o: Order, skip?: keyof Filters) => {
      if (skip !== 'phases' && filters.phases.length && !filters.phases.includes(phaseOf(o))) return false
      if (skip !== 'kinds' && filters.kinds.length && !filters.kinds.includes(serviceKind(o))) return false
      if (skip !== 'tariffs' && filters.tariffs.length && !distinctTariffs(o).some((t) => filters.tariffs.includes(t))) return false
      if (skip !== 'flags' && filters.flags.length) {
        const f = flagsOf(o)
        if (!filters.flags.some((k) => f[k])) return false
      }
      if (skip !== 'mine' && filters.mine && o.createdBy !== me) return false
      if (skip !== 'source' && filters.source && o.source !== filters.source) return false
      if (skip !== 'due' && filters.due) {
        const due = effectiveDueDate(o)
        if (!due || o.status === 'done' || !inRange(dateKey(due), filters.due)) return false
      }
      return true
    }
  }, [filters, claims])

  const counts = useMemo(() => {
    const phase: Record<string, number> = {}
    const kind: Record<string, number> = {}
    const flag: Record<string, number> = {}
    const tariff: Record<string, number> = {}
    for (const o of searched) {
      if (passes(o, 'phases')) phase[phaseOf(o)] = (phase[phaseOf(o)] ?? 0) + 1
      if (passes(o, 'kinds')) kind[serviceKind(o)] = (kind[serviceKind(o)] ?? 0) + 1
      if (passes(o, 'tariffs')) for (const t of distinctTariffs(o)) tariff[t] = (tariff[t] ?? 0) + 1
      if (passes(o, 'flags')) {
        const f = flagsOf(o)
        for (const a of ATTENTION) if (f[a.key]) flag[a.key] = (flag[a.key] ?? 0) + 1
      }
    }
    return { phase, kind, flag, tariff }
  }, [searched, passes])

  const result = useMemo(() => {
    const list = searched.filter((o) => passes(o))
    const dueOf = (o: Order) => effectiveDueDate(o)?.getTime() ?? Number.POSITIVE_INFINITY
    return list.sort((a, b) => {
      switch (sort) {
        case 'earliest':
          return a.createdAt.getTime() - b.createdAt.getTime()
        case 'due':
          return dueOf(a) - dueOf(b) || b.createdAt.getTime() - a.createdAt.getTime()
        case 'expensive':
          return orderAmount(b) - orderAmount(a)
        case 'cheap':
          return orderAmount(a) - orderAmount(b)
        case 'number':
          return b.orderNumber - a.orderNumber
        default:
          return b.createdAt.getTime() - a.createdAt.getTime()
      }
    })
  }, [searched, passes, sort])

  useEffect(() => setShown(PAGE), [scope, q, filters, sort, range])

  const totals = useMemo(
    () => ({
      sum: result.reduce((s, o) => s + orderAmount(o), 0),
      items: result.reduce((s, o) => s + itemTotal(o), 0),
    }),
    [result],
  )

  const nFilters = activeFilterCount(filters)
  const visible = result.slice(0, shown)
  const useTable = desktop && view === 'table'

  function exportCsv() {
    const header = ['Raqam', 'Mijoz', 'Telefon', 'Manzil', 'Xizmat', 'Bosqich', 'Tarif', 'Mahsulotlar', 'Muddat', 'Qabul qilindi', 'Manba', 'Summa']
    const rows = result.map((o) => {
      const due = effectiveDueDate(o)
      return [
        o.orderNumber,
        o.customerName,
        formatPhoneDisplay(o.phone),
        o.location,
        SERVICE_LABEL[serviceKind(o)],
        PHASES.find((p) => p.key === phaseOf(o))?.label ?? '',
        distinctTariffs(o).map((t) => TARIFF_CONFIG[t]?.label ?? t).join(', '),
        itemTotal(o),
        due ? dateKey(due) : '',
        formatDateTime(o.createdAt),
        sourceName(o.source),
        Math.round(orderAmount(o)),
      ]
    })
    const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `buyurtmalar_${scope === 'range' ? `${range.from}_${range.to}` : todayKey()}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const filterPanel = (
    <FilterGroups
      filters={filters}
      setFilters={setFilters}
      counts={counts}
      sources={sources}
      scope={scope}
    />
  )

  return (
    <div className="mx-auto max-w-[1400px] px-3 py-4 sm:px-6 sm:py-6">
      <PageHeader
        title="Buyurtmalar"
        subtitle={
          scope === 'active' ? (
            <span className="inline-flex items-center gap-1.5">
              <Radio size={14} className="text-success" />
              Faol buyurtmalar jonli yangilanadi
            </span>
          ) : (
            `Qabul qilingan sana: ${formatRange(range)}`
          )
        }
        actions={
          <>
            <Segmented
              value={scope}
              onChange={(v) => setScope(v)}
              options={[
                { key: 'active', label: 'Faol', icon: Radio, count: active.length },
                { key: 'range', label: "Davr bo'yicha", icon: CalendarRange },
              ]}
            />
            {scope === 'range' && <DatePicker value={range} onChange={(r) => r && setRange(r)} maxDays={366} title="Qabul qilingan davr" />}
          </>
        }
      />

      <div className="sticky top-14 z-20 -mx-3 mb-3 bg-bg/95 px-3 pb-2 pt-1 backdrop-blur sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-dark" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ism, telefon, #raqam, 1204/2, manzil, mahsulot…"
              className="h-11 w-full rounded-xl border border-border bg-surface pl-10 pr-10 text-sm shadow-sm outline-none focus:border-brand-primary"
            />
            {q && (
              <button onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-gray-dark hover:bg-bg" aria-label="Tozalash">
                <X size={16} />
              </button>
            )}
          </div>
          <button
            onClick={() => setFiltersOpen(true)}
            className={cn(
              'flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-sm font-bold shadow-sm lg:hidden',
              nFilters ? 'border-brand-primary bg-brand-primary text-white' : 'border-border bg-surface text-ink',
            )}
          >
            <SlidersHorizontal size={17} />
            <span className="hidden sm:inline">Filtrlar</span>
            {nFilters > 0 && <span className="rounded-full bg-white/25 px-1.5 text-xs">{nFilters}</span>}
          </button>
        </div>
        {/* Telefonda: bosqichlar gorizontal qatorda tez almashtiriladi */}
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none] lg:hidden">
          <Chip active={filters.phases.length === 0} onClick={() => setFilters({ ...filters, phases: [] })}>
            Hammasi
          </Chip>
          {PHASES.filter((p) => scope === 'range' || p.key !== 'done').map((p) => (
            <Chip
              key={p.key}
              dot={p.color}
              active={filters.phases.includes(p.key)}
              count={counts.phase[p.key] ?? 0}
              onClick={() => setFilters({ ...filters, phases: toggle(filters.phases, p.key) })}
            >
              {p.short}
            </Chip>
          ))}
        </div>
      </div>

      <div className="hidden lg:block">
        <button
          onClick={() => setPanelOpen(!panelOpen)}
          className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-gray-dark hover:text-brand-primary"
        >
          <SlidersHorizontal size={14} />
          Filtrlar{nFilters > 0 && <span className="rounded-full bg-brand-primary px-1.5 text-[10px] text-white">{nFilters}</span>}
          <ChevronDown size={14} className={cn('transition-transform', panelOpen && 'rotate-180')} />
        </button>
        {panelOpen && filterPanel}
      </div>

      <div className="mb-3 mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-sm text-gray-dark">
          <b className="font-extrabold text-ink">{groupDigits(result.length)}</b> ta buyurtma
          {totals.items > 0 && <> · {groupDigits(totals.items)} ta mahsulot</>} · jami{' '}
          <b className="font-extrabold text-brand-primary" title={formatMoney(totals.sum)}>
            {formatMoneyShort(totals.sum)} so'm
          </b>
          {scope === 'range' && rangeData.capped && <span className="ml-1 font-bold text-warning">· ko'p natija, davrni qisqartiring</span>}
        </p>
        {(nFilters > 0 || q) && (
          <button
            onClick={() => {
              setFilters(EMPTY)
              setQ('')
            }}
            className="text-xs font-extrabold text-danger hover:underline"
          >
            Filtrlarni tozalash
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <label className="relative flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface pl-2.5 pr-2 text-xs font-bold text-ink shadow-sm">
            <ArrowDownWideNarrow size={15} className="text-brand-primary" />
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="cursor-pointer bg-transparent pr-1 outline-none" aria-label="Saralash">
              {SORTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <div className="hidden rounded-xl border border-border bg-surface p-0.5 shadow-sm lg:flex">
            <button
              onClick={() => setView('table')}
              className={cn('rounded-lg p-1.5', view === 'table' ? 'bg-brand-primary text-white' : 'text-gray-dark')}
              title="Jadval"
              aria-label="Jadval ko'rinishi"
            >
              <LayoutList size={16} />
            </button>
            <button
              onClick={() => setView('cards')}
              className={cn('rounded-lg p-1.5', view === 'cards' ? 'bg-brand-primary text-white' : 'text-gray-dark')}
              title="Kartalar"
              aria-label="Kartalar ko'rinishi"
            >
              <LayoutGrid size={16} />
            </button>
          </div>
          <button
            onClick={exportCsv}
            disabled={result.length === 0}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink shadow-sm hover:border-brand-primary/40 disabled:opacity-40"
            title="Excel (CSV) faylga yuklab olish"
          >
            <Download size={15} className="text-brand-primary" />
            <span className="hidden sm:inline">Excel</span>
          </button>
        </div>
      </div>

      {loading ? (
        <Spinner className="py-20" />
      ) : result.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={q || nFilters ? "Mos buyurtma yo'q" : scope === 'active' ? "Faol buyurtma yo'q" : "Bu davrda buyurtma yo'q"}
          hint={q || nFilters ? "Qidiruv so'zini yoki filtrlarni o'zgartirib ko'ring" : undefined}
          action={
            (q || nFilters > 0) && (
              <button
                onClick={() => {
                  setFilters(EMPTY)
                  setQ('')
                }}
                className="rounded-xl bg-brand-primary px-4 py-2 text-sm font-bold text-white"
              >
                Filtrlarni tozalash
              </button>
            )
          }
        />
      ) : useTable ? (
        <OrdersTable orders={visible} onOpen={drawer.open} highlight={q} />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((o) => (
            <OrderCard key={o.id} order={o} onOpen={() => drawer.open(o.id)} highlight={q} />
          ))}
        </div>
      )}

      {result.length > shown && (
        <div className="mt-4 flex justify-center">
          <button
            onClick={() => setShown((n) => n + PAGE)}
            className="rounded-xl border border-border bg-surface px-5 py-2.5 text-sm font-bold text-brand-primary shadow-sm hover:border-brand-primary/40"
          >
            Yana ko'rsatish · {groupDigits(result.length - shown)} ta qoldi
          </button>
        </div>
      )}

      {filtersOpen && (
        <Sheet
          onClose={() => setFiltersOpen(false)}
          title="Filtrlar"
          subtitle={`${groupDigits(result.length)} ta buyurtma mos keladi`}
          footer={
            <div className="flex gap-2">
              <button onClick={() => setFilters(EMPTY)} className="h-11 flex-1 rounded-xl border border-border text-sm font-bold text-danger">
                Tozalash
              </button>
              <button onClick={() => setFiltersOpen(false)} className="h-11 flex-[2] rounded-xl bg-brand-primary text-sm font-bold text-white">
                Ko'rsatish ({groupDigits(result.length)})
              </button>
            </div>
          }
        >
          <div className="p-4">{filterPanel}</div>
        </Sheet>
      )}
    </div>
  )
}

function FilterGroups({
  filters,
  setFilters,
  counts,
  sources,
  scope,
}: {
  filters: Filters
  setFilters: (f: Filters) => void
  counts: { phase: Record<string, number>; kind: Record<string, number>; flag: Record<string, number>; tariff: Record<string, number> }
  sources: { id: string; name: string }[]
  scope: Scope
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-3.5 shadow-sm lg:mb-3 lg:space-y-2.5">
      <Group label="Bosqich">
        {PHASES.filter((p) => scope === 'range' || p.key !== 'done').map((p) => (
          <Chip
            key={p.key}
            dot={p.color}
            active={filters.phases.includes(p.key)}
            count={counts.phase[p.key] ?? 0}
            onClick={() => setFilters({ ...filters, phases: toggle(filters.phases, p.key) })}
          >
            {p.label}
          </Chip>
        ))}
      </Group>
      <Group label="Diqqat">
        {ATTENTION.map((a) => (
          <Chip
            key={a.key}
            tone={a.tone}
            active={filters.flags.includes(a.key)}
            count={counts.flag[a.key] ?? 0}
            onClick={() => setFilters({ ...filters, flags: toggle(filters.flags, a.key) })}
          >
            {a.label}
          </Chip>
        ))}
      </Group>
      <Group label="Xizmat va tarif">
        {KINDS.map((k) => (
          <Chip
            key={k.key}
            icon={k.icon}
            active={filters.kinds.includes(k.key)}
            count={counts.kind[k.key] ?? 0}
            onClick={() => setFilters({ ...filters, kinds: toggle(filters.kinds, k.key) })}
          >
            {SERVICE_LABEL[k.key]}
          </Chip>
        ))}
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" />
        {TARIFF_ORDER.map((t) => (
          <Chip
            key={t}
            dot={TARIFF_CONFIG[t].color}
            active={filters.tariffs.includes(t)}
            count={counts.tariff[t] ?? 0}
            onClick={() => setFilters({ ...filters, tariffs: toggle(filters.tariffs, t) })}
          >
            {TARIFF_CONFIG[t].label}
          </Chip>
        ))}
      </Group>
      <Group label="Boshqa">
        <Chip icon={UserRound} active={filters.mine} onClick={() => setFilters({ ...filters, mine: !filters.mine })}>
          Men qabul qilganlar
        </Chip>
        <DatePicker
          value={filters.due}
          onChange={(r) => setFilters({ ...filters, due: r })}
          allowFuture
          clearable
          size="sm"
          placeholder="Muddat bo'yicha"
          title="Muddat oralig'i"
        />
        {sources.length > 0 && (
          <select
            value={filters.source ?? ''}
            onChange={(e) => setFilters({ ...filters, source: e.target.value || null })}
            className={cn(
              'h-9 rounded-full border px-3 text-xs font-bold outline-none sm:text-[13px]',
              filters.source ? 'border-brand-primary bg-brand-primary text-white' : 'border-border bg-surface text-ink',
            )}
            aria-label="Manba"
          >
            <option value="">Barcha manbalar</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </Group>
    </div>
  )
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="lg:flex lg:items-start lg:gap-3">
      <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-gray-dark lg:mb-0 lg:w-28 lg:shrink-0 lg:pt-2.5">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}
