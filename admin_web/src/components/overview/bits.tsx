import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatQty } from '@/lib/units'
import { subscribeOrder, type Order } from '@/lib/orders'
import { unitEntries, type Units } from '@/lib/overview'
import { OrderDetailDrawer } from '@/components/orders/OrderDetailDrawer'
import { Spinner } from '@/components/ui/Spinner'
import { groupNum } from './format'

/** Yirik pul: raqam katta, "so'm" kichik. */
export function Money({ value, className, unitClassName }: { value: number; className?: string; unitClassName?: string }) {
  return (
    <span className={cn('whitespace-nowrap', className)}>
      {groupNum(value)}
      <span className={cn('ml-1 text-[0.5em] font-semibold opacity-70', unitClassName)}>so'm</span>
    </span>
  )
}

/**
 * Kartadagi asosiy summa: joy yetsa `max` o'lchamda, raqam uzun bo'lsa
 * (oylik tushum, katta zarar) kartaga sig'adigan qilib kichrayadi —
 * hech qachon kesilmaydi va chetidan chiqmaydi.
 */
export function FitMoney({ value, max, className, unitClassName }: { value: number; max: number; className?: string; unitClassName?: string }) {
  const text = groupNum(value)
  const digits = text.replace(/\D/g, '').length
  const em = digits * 0.61 + (text.length - digits) * 0.3 + 1.5
  return (
    <span className="block w-full [container-type:inline-size]">
      <span className={cn('block leading-none', className)} style={{ fontSize: `min(${max}px, calc(100cqw / ${em.toFixed(2)}))` }}>
        <Money value={value} unitClassName={unitClassName} />
      </span>
    </span>
  )
}

/** Ro'yxatdagi buyurtma narxi. Mahsulot o'lchanmaguncha narx 0 bo'ladi — "0 so'm" chalg'itadi. */
export function Price({ value }: { value: number }) {
  if (value <= 0) return <span className="block text-sm font-medium text-gray-dark">Hali o'lchanmagan</span>
  return (
    <span className="block whitespace-nowrap font-bold tabular-nums text-ink">
      {groupNum(value)} so'm
    </span>
  )
}

/** "45,5 m² · 12 metr · 3 dona" — birliklar hech qachon qo'shilmaydi. */
export function UnitsText({ units, empty = '—', className }: { units: Units | null | undefined; empty?: string; className?: string }) {
  const list = unitEntries(units)
  if (list.length === 0) return <span className={className}>{empty}</span>
  return (
    <span className={className}>
      {list.map((u, i) => (
        // Bo'shliq birliklar orasida: tor joyda aynan shu yerdan yangi qatorga o'tadi.
        <Fragment key={u.unit}>
          <span className="whitespace-nowrap">
            <b className="font-bold text-ink">{formatQty(u.amount, u.unit)}</b> {u.label}
            {i < list.length - 1 && <span className="pl-1 text-gray">·</span>}
          </span>{' '}
        </Fragment>
      ))}
    </span>
  )
}

export function SectionHeading({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 sm:mb-4">
      <div className="min-w-0">
        <h2 className="font-heading text-[21px] font-bold leading-tight text-ink sm:text-2xl">{title}</h2>
        {description && <p className="mt-1 text-sm text-gray-dark">{description}</p>}
      </div>
      {action}
    </div>
  )
}

const TONES = {
  primary: 'bg-brand-primary/10 text-brand-primary',
  violet: 'bg-[#efe6f8] text-brand-secondary',
  info: 'bg-info-bg text-info',
  success: 'bg-success-bg text-success',
  amber: 'bg-warning-bg text-[#a86a00]',
  danger: 'bg-danger-bg text-danger',
} as const
export type Tone = keyof typeof TONES

export function IconBadge({ icon: Icon, tone = 'primary', size = 'md' }: { icon: LucideIcon; tone?: Tone; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center rounded-xl', TONES[tone], size === 'lg' ? 'h-11 w-11' : size === 'sm' ? 'h-8 w-8 rounded-[10px]' : 'h-9 w-9')}>
      <Icon size={size === 'lg' ? 22 : size === 'sm' ? 16 : 18} strokeWidth={2.2} />
    </span>
  )
}

/**
 * Ko'rsatkich kartasi: nom, katta qiymat, izoh qatorlari va (bo'lsa)
 * "Ko'rish" — butun karta bosiladi.
 */
export function StatTile({
  icon,
  tone = 'primary',
  label,
  value,
  amount,
  unit,
  children,
  onOpen,
  openLabel = "Ro'yxatni ko'rish",
  className,
  muted,
}: {
  icon: LucideIcon
  tone?: Tone
  label: string
  /** Oddiy qiymat; pul bo'lsa `amount` ishlatiladi (kartaga sig'diriladi). */
  value?: ReactNode
  amount?: number
  unit?: string
  children?: ReactNode
  onOpen?: () => void
  openLabel?: string
  className?: string
  muted?: boolean
}) {
  const body = (
    <>
      <div className="flex items-center gap-2 sm:gap-2.5">
        <span className="hidden sm:contents">
          <IconBadge icon={icon} tone={tone} />
        </span>
        <span className="sm:hidden">
          <IconBadge icon={icon} tone={tone} size="sm" />
        </span>
        <span className="min-w-0 text-[14px] font-semibold leading-tight text-ink sm:text-[15px]">{label}</span>
      </div>
      {amount !== undefined ? (
        <div className={cn('mt-3 font-heading font-bold tracking-tight', muted ? 'text-gray' : 'text-ink')}>
          <FitMoney value={amount} max={34} />
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-baseline gap-x-1.5">
          <span className={cn('font-heading text-[34px] font-bold leading-none tracking-tight sm:text-[38px]', muted ? 'text-gray' : 'text-ink')}>
            {value}
          </span>
          {unit && <span className="text-[15px] font-semibold text-gray-dark">{unit}</span>}
        </div>
      )}
      {children && <div className="mt-2.5 space-y-1 text-[13.5px] text-gray-dark sm:text-sm">{children}</div>}
      {onOpen && (
        <span className="mt-auto flex items-center gap-1 pt-3 text-sm font-bold text-brand-primary">
          <span className="sm:hidden">{openLabel === "Ro'yxatni ko'rish" ? "Ko'rish" : openLabel}</span>
          <span className="hidden sm:inline">{openLabel}</span>
          <ChevronRight size={16} className="transition-transform group-hover:translate-x-0.5" />
        </span>
      )}
    </>
  )
  const base = cn('group flex min-w-0 flex-col rounded-[20px] border border-border bg-surface p-3.5 text-left shadow-[var(--shadow-card)] sm:p-5', className)
  if (!onOpen) return <div className={base}>{body}</div>
  return (
    <button onClick={onOpen} className={cn(base, 'transition-[border-color,box-shadow] hover:border-brand-primary/40 hover:shadow-md')}>
      {body}
    </button>
  )
}

const AVATAR_COLORS = ['#5a148c', '#8c5ac3', '#0e9488', '#2f80d6', '#c2410c', '#a07a00', '#be185d', '#15803d']

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const parts = name.trim().split(/\s+/)
  const initials = ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
  const color = AVATAR_COLORS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_COLORS.length]
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-heading font-bold text-white"
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}
      aria-hidden
    >
      {initials}
    </span>
  )
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-bg px-4 py-6 text-center text-sm text-gray-dark">{children}</p>
}

/** Buyurtmani ID bo'yicha ochadi (ro'yxatlarda faqat ID bor). */
export function OrderDrawerById({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const [order, setOrder] = useState<Order | null | undefined>(undefined)
  useEffect(() => subscribeOrder(orderId, (o) => setOrder(o)), [orderId])
  if (order === undefined) {
    return (
      <div className="fixed inset-0 z-[55] flex items-center justify-center bg-brand-deep/30">
        <div className="rounded-2xl bg-surface px-5 py-4 shadow-xl">
          <Spinner label="Buyurtma ochilmoqda..." />
        </div>
      </div>
    )
  }
  if (order === null) {
    return (
      <div className="fixed inset-0 z-[55] flex items-center justify-center bg-brand-deep/40 p-4" onClick={onClose}>
        <div className="rounded-2xl bg-surface px-6 py-5 text-center shadow-xl">
          <p className="font-bold text-ink">Buyurtma topilmadi</p>
          <p className="mt-1 text-sm text-gray-dark">U o'chirilgan bo'lishi mumkin.</p>
        </div>
      </div>
    )
  }
  return <OrderDetailDrawer order={order} onClose={onClose} />
}
