import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Plus,
  Search,
  Inbox,
  Factory,
  PackageCheck,
  AlertTriangle,
  CalendarClock,
  Radio,
  Users,
  Droplets,
  Package,
  Truck,
  ArrowRight,
  Sparkles,
  RotateCcw,
  Ruler,
  ShieldAlert,
  Clock,
  Megaphone,
  CheckCircle2,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { useOrdersData } from '@/lib/data-context'
import { useOrderDrawer } from '@/lib/drawer-context'
import { useOrdersInRange } from '@/hooks/useOrdersInRange'
import { useTeamActivity } from '@/hooks/useTeamActivity'
import { useNow } from '@/hooks/useUi'
import type { Order } from '@/lib/orders'
import {
  ITEM_STAGES,
  SERVICE_LABEL,
  effectiveDueDate,
  flagsOf,
  orderAmount,
  phaseOf,
  serviceKind,
  type ServiceKind,
} from '@/lib/order-view'
import { addDays, dateKey, diffDays, longDayLabel, timeAgo, todayKey, UZ_WEEKDAYS_SHORT, weekdayIndex } from '@/lib/uz-dates'
import { formatMoney, formatMoneyShort, formatUnitTotals, groupDigits } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Avatar, Card, CardHeader, StageBar } from '@/components/ui/primitives'
import { PhaseBadge, SERVICE_ICON } from '@/components/orders/OrderBits'
import { Spinner } from '@/components/Spinner'
import type { TeamActivity } from '@/lib/team'

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Tashkent' }).format(new Date()))
  if (h < 5) return 'Xayrli tun'
  if (h < 12) return 'Xayrli tong'
  if (h < 18) return 'Xayrli kun'
  return 'Xayrli kech'
}

export default function DashboardPage() {
  const { fullName, claims } = useAuth()
  const { active, orders, loading } = useOrdersData()
  const navigate = useNavigate()
  const drawer = useOrderDrawer()
  useNow(60_000)
  const today = todayKey()
  const todayRange = useMemo(() => ({ from: today, to: today }), [today])
  const { orders: todayOrders, loading: todayLoading } = useOrdersInRange(todayRange)
  const team = useTeamActivity(todayRange, { live: true, intervalMs: 10 * 60_000 })
  const me = claims?.employeeId

  const stats = useMemo(() => {
    let overdue = 0
    let dueToday = 0
    let readyItems = 0
    let readyOrders = 0
    let workshopItems = 0
    let workshopOrders = 0
    let needsTeam = 0
    let activeSum = 0
    const stageTotals: Record<string, number> = {}
    const onsite = { needs: 0, planned: 0, working: 0 }
    for (const o of active) {
      const f = flagsOf(o)
      if (f.overdue) overdue++
      if (f.dueToday) dueToday++
      if (f.needsTeam) needsTeam++
      activeSum += orderAmount(o)
      const ph = phaseOf(o)
      if (ph === 'needs_team') onsite.needs++
      if (ph === 'onsite_planned') onsite.planned++
      if (ph === 'onsite_working') onsite.working++
      if (o.serviceType === 'pickup') {
        for (const s of ITEM_STAGES) stageTotals[s.key] = (stageTotals[s.key] ?? 0) + (o.itemStatusCounts[s.key] ?? 0)
        const c = o.itemStatusCounts
        const inWork = (c.pending ?? 0) + (c.washing ?? 0) + (c.packing ?? 0) + (c.returned ?? 0)
        if (inWork > 0) {
          workshopItems += inWork
          workshopOrders++
        }
        if ((c.ready ?? 0) > 0) {
          readyItems += c.ready
          readyOrders++
        }
      }
    }
    const awaitingPickup = active.filter((o) => phaseOf(o) === 'awaiting_pickup').length
    return { overdue, dueToday, readyItems, readyOrders, workshopItems, workshopOrders, needsTeam, activeSum, stageTotals, onsite, awaitingPickup }
  }, [active])

  const todayStats = useMemo(() => {
    const byKind: Record<ServiceKind, number> = { onsite: 0, pickup: 0, walkin: 0 }
    const bySource = new Map<string, number>()
    let sum = 0
    let mine = 0
    for (const o of todayOrders) {
      byKind[serviceKind(o)]++
      sum += orderAmount(o)
      if (o.createdBy === me) mine++
      const src = o.source ?? "Ko'rsatilmagan"
      bySource.set(src, (bySource.get(src) ?? 0) + 1)
    }
    return { byKind, sum, mine, sources: [...bySource.entries()].sort((a, b) => b[1] - a[1]) }
  }, [todayOrders, me])

  const attention = useMemo(() => {
    const rank = (o: Order) => {
      const f = flagsOf(o)
      return (f.needsTeam ? 50 : 0) + (f.overdue ? 40 : 0) + (f.rewash ? 30 : 0) + (f.qcFailed ? 25 : 0) + (f.dueToday ? 20 : 0) + (f.unmeasured ? 10 : 0)
    }
    return active
      .map((o) => ({ o, r: rank(o) }))
      .filter((x) => x.r > 0)
      .sort((a, b) => b.r - a.r || (effectiveDueDate(a.o)?.getTime() ?? 0) - (effectiveDueDate(b.o)?.getTime() ?? 0))
      .map((x) => x.o)
  }, [active])

  const week = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, i))
    const map = new Map(days.map((d) => [d, { count: 0, sum: 0 }]))
    let later = 0
    for (const o of active) {
      const due = effectiveDueDate(o)
      if (!due) continue
      const k = dateKey(due)
      const slot = map.get(k)
      if (slot) {
        slot.count++
        slot.sum += orderAmount(o)
      } else if (k > days[6]) later++
    }
    return { days: days.map((d) => ({ key: d, ...map.get(d)! })), later }
  }, [active, today])

  const firstName = (fullName ?? '').split(/\s+/)[1] ?? (fullName ?? '').split(/\s+/)[0] ?? ''

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 px-3 py-4 sm:px-6 sm:py-6">
      {/* Salomlashish */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-primary via-brand-primary to-brand-secondary p-5 text-white shadow-lg sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 right-24 h-44 w-44 rounded-full bg-brand-accent/20" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white/75">{longDayLabel(today)}</p>
            <h1 className="mt-1 font-heading text-2xl font-extrabold sm:text-3xl">
              {greeting()}
              {firstName && `, ${firstName}`}!
            </h1>
            <p className="mt-1.5 text-sm text-white/80">
              Bugun <b className="text-white">{todayLoading ? '…' : todayOrders.length}</b> ta buyurtma qabul qilindi
              {todayStats.mine > 0 && <>, shundan <b className="text-white">{todayStats.mine}</b> tasi sizniki</>}.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => navigate('/yangi')}
              className="flex h-11 items-center gap-2 rounded-xl bg-brand-accent px-4 text-sm font-extrabold text-brand-primary-dark shadow-md transition-transform hover:brightness-105 active:scale-[0.98]"
            >
              <Plus size={18} />
              Yangi buyurtma
            </button>
            <button
              onClick={() => navigate('/mijozlar')}
              className="flex h-11 items-center gap-2 rounded-xl bg-white/15 px-4 text-sm font-bold text-white backdrop-blur hover:bg-white/25"
            >
              <Search size={17} />
              <span className="hidden sm:inline">Mijoz qidirish</span>
            </button>
          </div>
        </div>
      </div>

      {/* Ko'rsatkichlar */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi
          icon={Inbox}
          label="Bugun qabul qilindi"
          value={todayLoading ? '…' : groupDigits(todayOrders.length)}
          hint={todayLoading ? '' : `${formatMoneyShort(todayStats.sum)} so'm`}
          tone="brand"
          onClick={() => navigate('/kalendar')}
        />
        <Kpi
          icon={Radio}
          label="Faol buyurtmalar"
          value={loading ? '…' : groupDigits(active.length)}
          hint={`${formatMoneyShort(stats.activeSum)} so'm`}
          tone="info"
          onClick={() => navigate('/buyurtmalar')}
        />
        <Kpi
          icon={Factory}
          label="Sexda ishlanmoqda"
          value={groupDigits(stats.workshopItems)}
          hint={`${stats.workshopOrders} ta buyurtmada`}
          tone="warning"
          onClick={() => navigate('/buyurtmalar?phase=workshop')}
        />
        <Kpi
          icon={PackageCheck}
          label="Yetkazishga tayyor"
          value={groupDigits(stats.readyItems)}
          hint={`${stats.readyOrders} ta buyurtmada`}
          tone="success"
          onClick={() => navigate('/buyurtmalar?flag=ready')}
        />
        <Kpi
          icon={AlertTriangle}
          label="Kechikkan"
          value={groupDigits(stats.overdue)}
          hint={stats.overdue ? 'zudlik bilan' : 'hammasi vaqtida'}
          tone={stats.overdue ? 'danger' : 'neutral'}
          onClick={() => navigate('/buyurtmalar?flag=overdue')}
        />
        <Kpi
          icon={CalendarClock}
          label="Muddati bugun"
          value={groupDigits(stats.dueToday)}
          hint={stats.needsTeam ? `${stats.needsTeam} ta jamoasiz` : 'buyurtma'}
          tone={stats.dueToday ? 'warning' : 'neutral'}
          onClick={() => navigate('/buyurtmalar?flag=dueToday')}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.35fr_1fr]">
        {/* Diqqat talab qiladi */}
        <Card>
          <CardHeader
            icon={AlertTriangle}
            title="Diqqat talab qiladi"
            subtitle={attention.length ? `${attention.length} ta buyurtma` : 'Muammoli buyurtma yo\'q'}
            action={
              attention.length > 0 && (
                <Link to="/buyurtmalar?flag=overdue" className="text-xs font-extrabold text-brand-primary hover:underline">
                  Barchasi
                </Link>
              )
            }
          />
          <div className="p-2 sm:p-3">
            {loading ? (
              <Spinner className="py-10" />
            ) : attention.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <CheckCircle2 size={28} className="text-success" />
                <p className="text-sm font-bold text-ink">Hammasi joyida</p>
                <p className="text-xs text-gray-dark">Kechikkan, jamoasiz yoki qayta yuvishdagi buyurtma yo'q</p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {attention.slice(0, 8).map((o) => (
                  <AttentionRow key={o.id} order={o} onOpen={() => drawer.open(o.id)} />
                ))}
              </ul>
            )}
          </div>
        </Card>

        {/* Ishlab chiqarish chizig'i */}
        <Card>
          <CardHeader icon={Factory} title="Sexdagi mahsulotlar" subtitle="Olib kelingan buyurtmalardagi barcha mahsulotlar holati" />
          <div className="space-y-4 p-4 sm:p-5">
            <ProductionLine totals={stats.stageTotals} />
            <div className="grid grid-cols-3 gap-2">
              <MiniStat label="Olib kelish kerak" value={stats.awaitingPickup} icon={Truck} onClick={() => navigate('/buyurtmalar?phase=awaiting_pickup')} />
              <MiniStat label="Joyida: jamoasiz" value={stats.onsite.needs} icon={Users} danger={stats.onsite.needs > 0} onClick={() => navigate('/buyurtmalar?phase=needs_team')} />
              <MiniStat label="Joyida: jarayonda" value={stats.onsite.working + stats.onsite.planned} icon={Sparkles} onClick={() => navigate('/buyurtmalar?kind=onsite')} />
            </div>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <TeamToday data={team.data} loading={team.loading} error={team.error} />

        {/* Yaqin muddatlar */}
        <Card>
          <CardHeader
            icon={CalendarClock}
            title="Yaqin 7 kun muddatlari"
            subtitle={week.later ? `Keyinroq yana ${week.later} ta` : 'Faol buyurtmalar muddati'}
            action={
              <Link to="/kalendar" className="text-xs font-extrabold text-brand-primary hover:underline">
                Kalendar
              </Link>
            }
          />
          <div className="p-4 sm:p-5">
            <WeekBars days={week.days} overdue={stats.overdue} />
          </div>
        </Card>

        {/* Bugungi qabul */}
        <Card>
          <CardHeader icon={Megaphone} title="Bugungi qabul" subtitle="Xizmat turi va manba bo'yicha" />
          <div className="space-y-4 p-4 sm:p-5">
            <div className="grid grid-cols-3 gap-2">
              {(['pickup', 'onsite', 'walkin'] as ServiceKind[]).map((k) => {
                const Icon = SERVICE_ICON[k]
                return (
                  <div key={k} className="rounded-xl bg-bg px-3 py-2.5 text-center">
                    <Icon size={16} className="mx-auto text-brand-primary" />
                    <p className="mt-1 font-heading text-lg font-extrabold text-ink">{todayStats.byKind[k]}</p>
                    <p className="truncate text-[10px] font-semibold text-gray-dark">{SERVICE_LABEL[k]}</p>
                  </div>
                )
              })}
            </div>
            {todayStats.sources.length === 0 ? (
              <p className="py-2 text-center text-xs text-gray-dark">Bugun hali buyurtma yo'q</p>
            ) : (
              <ul className="space-y-2">
                {todayStats.sources.slice(0, 5).map(([src, n]) => (
                  <li key={src}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="truncate font-semibold text-ink">{src}</span>
                      <span className="font-extrabold text-ink">{n}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-bg">
                      <div className="h-full rounded-full bg-brand-secondary" style={{ width: `${(n / todayOrders.length) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {/* So'nggi buyurtmalar */}
      <Card>
        <CardHeader
          icon={Clock}
          title="So'nggi buyurtmalar"
          subtitle="Jonli — yangi buyurtma darhol paydo bo'ladi"
          action={
            <Link to="/buyurtmalar" className="flex items-center gap-1 text-xs font-extrabold text-brand-primary hover:underline">
              Barchasi <ArrowRight size={13} />
            </Link>
          }
        />
        <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 sm:p-4 xl:grid-cols-3 2xl:grid-cols-4">
          {orders.slice(0, 8).map((o) => (
            <button
              key={o.id}
              onClick={() => drawer.open(o.id)}
              className="flex items-center gap-3 rounded-xl border border-border bg-bg/50 p-3 text-left transition-colors hover:border-brand-primary/40 hover:bg-surface"
            >
              <Avatar name={o.customerName || '?'} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink" title={o.customerName}>
                  <span className="text-brand-primary">#{o.orderNumber}</span> {o.customerName}
                </p>
                <p className="truncate text-xs text-gray-dark">
                  {timeAgo(o.createdAt)} · {formatMoneyShort(orderAmount(o))} so'm
                </p>
                <PhaseBadge order={o} className="mt-1 px-2 py-0.5 text-[10px]" />
              </div>
            </button>
          ))}
        </div>
      </Card>
    </div>
  )
}

const TONES = {
  brand: 'bg-brand-primary/10 text-brand-primary',
  info: 'bg-info-bg text-info',
  warning: 'bg-warning-bg text-[#B45309]',
  success: 'bg-success-bg text-success',
  danger: 'bg-danger-bg text-danger',
  neutral: 'bg-bg text-gray-dark',
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  onClick,
}: {
  icon: typeof Inbox
  label: string
  value: string
  hint?: string
  tone: keyof typeof TONES
  onClick?: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'group rounded-2xl border bg-surface p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md',
        tone === 'danger' ? 'border-danger/40' : 'border-border',
      )}
    >
      <div className={cn('flex h-9 w-9 items-center justify-center rounded-xl', TONES[tone])}>
        <Icon size={18} />
      </div>
      <p className={cn('mt-3 font-heading text-2xl font-extrabold', tone === 'danger' ? 'text-danger' : 'text-ink')}>{value}</p>
      <p className="truncate text-xs font-bold text-ink/80">{label}</p>
      {hint && <p className="truncate text-[11px] font-semibold text-gray-dark">{hint}</p>}
    </button>
  )
}

function MiniStat({ label, value, icon: Icon, danger, onClick }: { label: string; value: number; icon: typeof Inbox; danger?: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn('rounded-xl border px-3 py-2.5 text-left transition-colors hover:border-brand-primary/40', danger ? 'border-danger/40 bg-danger-bg/50' : 'border-border bg-bg/60')}
    >
      <Icon size={15} className={danger ? 'text-danger' : 'text-brand-primary'} />
      <p className={cn('mt-1 font-heading text-lg font-extrabold', danger ? 'text-danger' : 'text-ink')}>{value}</p>
      <p className="text-[10px] font-semibold leading-tight text-gray-dark">{label}</p>
    </button>
  )
}

function ProductionLine({ totals }: { totals: Record<string, number> }) {
  const stages = ITEM_STAGES.map((s) => ({ ...s, count: totals[s.key] ?? 0 }))
  const inWorkshop = stages.filter((s) => s.key !== 'done')
  const total = inWorkshop.reduce((a, s) => a + s.count, 0)
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-xs font-bold text-gray-dark">Sexda jami</span>
        <span className="font-heading text-xl font-extrabold text-ink">{groupDigits(total)} ta</span>
      </div>
      <StageBar stages={inWorkshop.filter((s) => s.count > 0)} total={total} className="h-3" />
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        {inWorkshop.map((s) => (
          <div key={s.key} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-dark">{s.label}</span>
            <span className="text-sm font-extrabold text-ink">{s.count}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function AttentionRow({ order, onOpen }: { order: Order; onOpen: () => void }) {
  const f = flagsOf(order)
  const due = effectiveDueDate(order)
  const reasons: { icon: typeof Inbox; text: string; cls: string }[] = []
  if (f.needsTeam) reasons.push({ icon: Users, text: 'Jamoa biriktirilmagan', cls: 'text-danger' })
  if (f.overdue && due) reasons.push({ icon: AlertTriangle, text: `${Math.abs(diffDays(todayKey(), dateKey(due)))} kun kechikdi`, cls: 'text-danger' })
  if (f.rewash) reasons.push({ icon: RotateCcw, text: `${order.itemStatusCounts.returned} ta qayta yuvishda`, cls: 'text-danger' })
  if (f.qcFailed) reasons.push({ icon: ShieldAlert, text: 'Sifat nazorati rad etgan', cls: 'text-danger' })
  if (f.dueToday) reasons.push({ icon: CalendarClock, text: 'Muddati bugun', cls: 'text-[#B45309]' })
  if (f.unmeasured) reasons.push({ icon: Ruler, text: `${order.zeroPriceItemCount} ta o'lchanmagan`, cls: 'text-[#B45309]' })
  return (
    <li>
      <button onClick={onOpen} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-bg">
        <span className="w-14 shrink-0 font-heading text-sm font-extrabold text-brand-primary">#{order.orderNumber}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-ink">{order.customerName || "Noma'lum mijoz"}</p>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5">
            {reasons.slice(0, 2).map((r) => (
              <span key={r.text} className={cn('inline-flex items-center gap-1 text-[11px] font-bold', r.cls)}>
                <r.icon size={11} />
                {r.text}
              </span>
            ))}
          </div>
        </div>
        <PhaseBadge order={order} className="hidden sm:inline-flex" />
        <ArrowRight size={15} className="shrink-0 text-gray" />
      </button>
    </li>
  )
}

function WeekBars({ days, overdue }: { days: { key: string; count: number; sum: number }[]; overdue: number }) {
  const navigate = useNavigate()
  const max = Math.max(1, ...days.map((d) => d.count))
  return (
    <div>
      {overdue > 0 && (
        <button
          onClick={() => navigate('/buyurtmalar?flag=overdue')}
          className="mb-3 flex w-full items-center justify-between rounded-xl bg-danger-bg px-3 py-2 text-xs font-extrabold text-danger"
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={13} /> Muddati o'tgan
          </span>
          <span>{overdue} ta</span>
        </button>
      )}
      <div className="flex h-40 items-end gap-1.5">
        {days.map((d, i) => (
          <button
            key={d.key}
            onClick={() => navigate(`/kalendar?kun=${d.key}`)}
            className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            title={`${d.count} ta · ${formatMoney(d.sum)}`}
          >
            <span className="text-xs font-extrabold text-ink">{d.count || ''}</span>
            <div
              className={cn('w-full rounded-t-lg transition-colors', i === 0 ? 'bg-warning group-hover:bg-warning/80' : 'bg-brand-secondary/70 group-hover:bg-brand-primary')}
              style={{ height: `${Math.max(4, (d.count / max) * 100)}%`, opacity: d.count ? 1 : 0.25 }}
            />
            <span className={cn('text-[10px] font-bold', weekdayIndex(d.key) >= 5 ? 'text-danger/80' : 'text-gray-dark')}>
              {i === 0 ? 'Bugun' : UZ_WEEKDAYS_SHORT[weekdayIndex(d.key)]}
            </span>
            <span className="text-[10px] font-semibold text-gray">{Number(d.key.slice(8))}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function TeamToday({ data, loading, error }: { data: TeamActivity | null; loading: boolean; error: string | null }) {
  const summary = useMemo(() => {
    if (!data) return null
    const sum = (pick: (e: TeamActivity['employees'][number]) => number) => data.employees.reduce((s, e) => s + pick(e), 0)
    const unitSum = (stage: 'washed' | 'packed') => {
      const map = new Map<string, number>()
      for (const e of data.employees) for (const t of e[stage].totals) map.set(t.unit, (map.get(t.unit) ?? 0) + t.amount)
      return [...map.entries()].map(([unit, amount]) => ({ unit, amount }))
    }
    const topWash = [...data.employees].filter((e) => e.washed.count > 0).sort((a, b) => b.washed.count - a.washed.count).slice(0, 3)
    const topDeliver = [...data.employees].filter((e) => e.delivered.count > 0).sort((a, b) => b.delivered.count - a.delivered.count).slice(0, 3)
    return {
      washed: sum((e) => e.washed.count),
      washedUnits: unitSum('washed'),
      packed: sum((e) => e.packed.count),
      packedUnits: unitSum('packed'),
      delivered: sum((e) => e.delivered.count),
      deliveredValue: sum((e) => e.delivered.value),
      topWash,
      topDeliver,
    }
  }, [data])

  return (
    <Card>
      <CardHeader
        icon={Users}
        title="Jamoa bugun"
        subtitle="Kim qancha yuvdi, qadoqladi, yetkazdi"
        action={
          <Link to="/jamoa" className="text-xs font-extrabold text-brand-primary hover:underline">
            Batafsil
          </Link>
        }
      />
      <div className="p-4 sm:p-5">
        {loading && !summary ? (
          <Spinner className="py-10" />
        ) : error ? (
          <p className="py-8 text-center text-xs font-semibold text-danger">{error}</p>
        ) : summary ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <TeamStat icon={Droplets} label="Yuvildi" value={summary.washed} hint={formatUnitTotals(summary.washedUnits)} color="#2F80D6" />
              <TeamStat icon={Package} label="Qadoqlandi" value={summary.packed} hint={formatUnitTotals(summary.packedUnits)} color="#B07400" />
              <TeamStat icon={Truck} label="Yetkazildi" value={summary.delivered} hint={`${formatMoneyShort(summary.deliveredValue)} so'm`} color="#1E9E5A" />
            </div>
            <Leaders title="Eng ko'p yuvganlar" rows={summary.topWash.map((e) => ({ name: e.name, value: `${e.washed.count} ta`, hint: formatUnitTotals(e.washed.totals) }))} />
            <Leaders title="Eng ko'p yetkazganlar" rows={summary.topDeliver.map((e) => ({ name: e.name, value: `${e.delivered.count} ta`, hint: `${e.delivered.orders} buyurtma` }))} />
          </div>
        ) : null}
      </div>
    </Card>
  )
}

function TeamStat({ icon: Icon, label, value, hint, color }: { icon: typeof Inbox; label: string; value: number; hint: string; color: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-bg px-3 py-2.5">
      <Icon size={15} style={{ color }} />
      <p className="mt-1 font-heading text-lg font-extrabold text-ink">{value}</p>
      <p className="text-[10px] font-bold text-gray-dark">{label}</p>
      <p className="truncate text-[10px] font-semibold text-gray" title={hint}>
        {hint || '—'}
      </p>
    </div>
  )
}

function Leaders({ title, rows }: { title: string; rows: { name: string; value: string; hint: string }[] }) {
  if (rows.length === 0) return null
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-gray-dark">{title}</p>
      <ul className="space-y-1.5">
        {rows.map((r, i) => (
          <li key={r.name} className="flex items-center gap-2.5">
            <span className={cn('w-4 text-center text-xs font-extrabold', i === 0 ? 'text-brand-accent' : 'text-gray')}>{i + 1}</span>
            <Avatar name={r.name} size={26} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{r.name}</span>
            <span className="text-right">
              <span className="block text-sm font-extrabold text-ink">{r.value}</span>
              <span className="block text-[10px] text-gray-dark">{r.hint}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
