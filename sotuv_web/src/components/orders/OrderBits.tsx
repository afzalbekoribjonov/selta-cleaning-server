import { Home, Store, Truck, CalendarClock, AlertTriangle, Users, Ruler, RotateCcw, ShieldAlert, PackageCheck, Wallet } from 'lucide-react'
import type { Order } from '@/lib/orders'
import { TARIFF_CONFIG } from '@/lib/status-config'
import { cn } from '@/lib/utils'
import { dueLabel, daysUntilDate, formatDayKey, dateKey } from '@/lib/uz-dates'
import {
  PHASE_BY_KEY,
  SERVICE_LABEL,
  effectiveDueDate,
  flagsOf,
  itemStageCounts,
  itemTotal,
  phaseOf,
  serviceKind,
  type ServiceKind,
} from '@/lib/order-view'
import { StageBar } from '@/components/ui/primitives'

export const SERVICE_ICON: Record<ServiceKind, typeof Home> = { onsite: Home, pickup: Truck, walkin: Store }

export function PhaseBadge({ order, className }: { order: Order; className?: string }) {
  const p = PHASE_BY_KEY[phaseOf(order)]
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-extrabold', className)}
      style={{ color: p.color, background: p.bg }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.color }} />
      {p.short}
    </span>
  )
}

export function ServiceLabel({ order, short }: { order: Order; short?: boolean }) {
  const kind = serviceKind(order)
  const Icon = SERVICE_ICON[kind]
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-gray-dark">
      <Icon size={13} className="shrink-0" />
      {short ? (kind === 'onsite' ? 'Joyida' : kind === 'walkin' ? "O'zi keldi" : 'Olib kelish') : SERVICE_LABEL[kind]}
    </span>
  )
}

export function TariffDots({ tariffs, withLabel }: { tariffs: string[]; withLabel?: boolean }) {
  if (tariffs.length === 0) return <span className="text-xs text-gray">—</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {tariffs.map((t) => {
        const info = TARIFF_CONFIG[t]
        return withLabel ? (
          <span
            key={t}
            className="rounded-md px-1.5 py-0.5 text-[10px] font-extrabold"
            style={{ color: info?.color ?? '#7A7482', background: info?.bg ?? '#F1EFF3' }}
          >
            {info?.label ?? t}
          </span>
        ) : (
          <span key={t} title={info?.label ?? t} className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: info?.color ?? '#7A7482' }} />
        )
      })}
    </span>
  )
}

export function DueInfo({ order, compact }: { order: Order; compact?: boolean }) {
  const due = effectiveDueDate(order)
  if (!due || order.status === 'done') return <span className="text-xs text-gray">—</span>
  const d = daysUntilDate(due)
  const tone = d < 0 ? 'text-danger' : d === 0 ? 'text-[#B45309]' : d === 1 ? 'text-warning' : 'text-gray-dark'
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold', tone)}>
      <CalendarClock size={13} className="shrink-0" />
      {compact ? dueLabel(due) : `${formatDayKey(dateKey(due))} · ${dueLabel(due)}`}
    </span>
  )
}

/** Diqqat talab qiladigan belgilar — kichik rangli yorliqlar. */
export function FlagPills({ order, max = 3 }: { order: Order; max?: number }) {
  const f = flagsOf(order)
  const pills: { key: string; label: string; icon: typeof Home; cls: string }[] = []
  if (f.needsTeam) pills.push({ key: 'team', label: 'Jamoa yo\'q', icon: Users, cls: 'bg-danger-bg text-danger' })
  if (f.overdue) pills.push({ key: 'over', label: 'Kechikkan', icon: AlertTriangle, cls: 'bg-danger-bg text-danger' })
  if (f.rewash) pills.push({ key: 'rw', label: 'Qayta yuvishda', icon: RotateCcw, cls: 'bg-danger-bg text-danger' })
  if (f.qcFailed) pills.push({ key: 'qc', label: 'Sifat rad etdi', icon: ShieldAlert, cls: 'bg-danger-bg text-danger' })
  if (f.unmeasured) pills.push({ key: 'm', label: `${order.zeroPriceItemCount} ta o'lchanmagan`, icon: Ruler, cls: 'bg-warning-bg text-[#B45309]' })
  if (f.ready) pills.push({ key: 'rd', label: `${order.itemStatusCounts.ready} ta tayyor`, icon: PackageCheck, cls: 'bg-success-bg text-success' })
  if (f.prepaid) pills.push({ key: 'pp', label: 'Oldindan to\'lov', icon: Wallet, cls: 'bg-brand-primary/10 text-brand-primary' })
  if (pills.length === 0) return null
  return (
    <span className="inline-flex flex-wrap gap-1">
      {pills.slice(0, max).map((p) => (
        <span key={p.key} className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-extrabold', p.cls)}>
          <p.icon size={11} className="shrink-0" />
          {p.label}
        </span>
      ))}
      {pills.length > max && <span className="rounded-md bg-bg px-1.5 py-0.5 text-[10px] font-extrabold text-gray-dark">+{pills.length - max}</span>}
    </span>
  )
}

/** Mahsulotlar holati: chiziq + "3/5 topshirildi". */
export function ItemsProgress({ order, showLabel = true }: { order: Order; showLabel?: boolean }) {
  const total = itemTotal(order)
  if (order.serviceType === 'onsite' || total === 0) {
    return showLabel ? <span className="text-xs text-gray">{order.serviceType === 'onsite' ? '—' : 'Mahsulot yo\'q'}</span> : null
  }
  const stages = itemStageCounts(order)
  const done = order.itemStatusCounts.done ?? 0
  const ready = order.itemStatusCounts.ready ?? 0
  return (
    <div className="min-w-[96px]">
      <StageBar stages={stages} total={total} />
      {showLabel && (
        <p className="mt-1 whitespace-nowrap text-[11px] font-semibold text-gray-dark">
          {total} ta
          {ready > 0 && <span className="font-bold text-success"> · {ready} tayyor</span>}
          {done > 0 && <span> · {done} topshirildi</span>}
        </p>
      )}
    </div>
  )
}
