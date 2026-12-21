import { useEffect, useState, type ReactNode } from 'react'
import { X, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useEscapeClose } from '@/hooks/useUi'

export type Tone = 'danger' | 'warning' | 'info' | 'success' | 'brand' | 'neutral'

export const TONE_CLASSES: Record<Tone, { text: string; bg: string; border: string; solid: string }> = {
  danger: { text: 'text-danger', bg: 'bg-danger-bg', border: 'border-danger/30', solid: 'bg-danger text-white' },
  warning: { text: 'text-[#B45309]', bg: 'bg-warning-bg', border: 'border-warning/40', solid: 'bg-warning text-white' },
  info: { text: 'text-info', bg: 'bg-info-bg', border: 'border-info/30', solid: 'bg-info text-white' },
  success: { text: 'text-success', bg: 'bg-success-bg', border: 'border-success/30', solid: 'bg-success text-white' },
  brand: { text: 'text-brand-primary', bg: 'bg-brand-primary/10', border: 'border-brand-primary/30', solid: 'bg-brand-primary text-white' },
  neutral: { text: 'text-gray-dark', bg: 'bg-bg', border: 'border-border', solid: 'bg-ink text-white' },
}

/** Modal oyna: kompyuterda markazda, telefonda pastdan chiqadi. */
export function Sheet({
  open = true,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 'max-w-lg',
  side = 'center',
}: {
  open?: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  width?: string
  /** `right` — o'ng tomondan panel (buyurtma kartasi). */
  side?: 'center' | 'right'
}) {
  useEscapeClose(onClose, open)
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])
  if (!open) return null
  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex bg-ink/40 backdrop-blur-[2px]',
        side === 'right' ? 'justify-end' : 'items-end justify-center sm:items-center sm:p-4',
      )}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={cn(
          'flex w-full flex-col overflow-hidden bg-surface shadow-2xl',
          side === 'right'
            ? 'h-full sm:max-w-2xl animate-[slideIn_.18s_ease-out]'
            : cn('max-h-[94dvh] rounded-t-3xl sm:rounded-3xl', width),
        )}
      >
        {title !== undefined && (
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <h2 className="font-heading text-lg font-extrabold text-ink">{title}</h2>
              {subtitle && <div className="mt-0.5 text-xs font-medium text-gray-dark">{subtitle}</div>}
            </div>
            <button onClick={onClose} className="-mr-1 rounded-xl p-2 text-gray-dark hover:bg-bg hover:text-ink" aria-label="Yopish">
              <X size={20} />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="border-t border-border px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  )
}

export function Chip({
  active,
  onClick,
  children,
  icon: Icon,
  count,
  tone = 'brand',
  className,
  dot,
}: {
  active?: boolean
  onClick?: () => void
  children: ReactNode
  icon?: LucideIcon
  count?: number
  tone?: Tone
  className?: string
  dot?: string
}) {
  const t = TONE_CLASSES[tone]
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition-colors sm:text-[13px]',
        active ? cn(t.solid, 'border-transparent shadow-sm') : 'border-border bg-surface text-ink hover:border-brand-primary/40',
        className,
      )}
    >
      {dot && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dot }} />}
      {Icon && <Icon size={14} className="shrink-0" />}
      {children}
      {count !== undefined && (
        <span
          className={cn(
            'min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-extrabold leading-none',
            active ? 'bg-white/25 text-white' : count > 0 ? cn(t.bg, t.text) : 'bg-bg text-gray',
          )}
        >
          {count}
        </span>
      )}
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { key: T; label: ReactNode; icon?: LucideIcon; count?: number }[]
  className?: string
}) {
  return (
    <div className={cn('inline-flex max-w-full overflow-x-auto rounded-xl bg-surface p-1 shadow-sm ring-1 ring-border [scrollbar-width:none]', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.key}
          role="tab"
          aria-selected={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn(
            'flex shrink-0 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition-colors sm:px-3 sm:text-sm',
            value === o.key ? 'bg-brand-primary text-white shadow-sm' : 'text-gray-dark hover:text-ink',
          )}
        >
          {o.icon && <o.icon size={15} className="hidden shrink-0 sm:block" />}
          <span className="truncate">{o.label}</span>
          {o.count !== undefined && (
            <span className={cn('rounded-full px-1.5 text-[10px] leading-4', value === o.key ? 'bg-white/25' : 'bg-bg text-gray-dark')}>
              {o.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, hint, action }: { icon: LucideIcon; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-primary/10 text-brand-primary">
        <Icon size={22} />
      </div>
      <p className="mt-3 text-sm font-extrabold text-ink">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-xs text-gray-dark">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

const AVATAR_COLORS = ['#5A148C', '#2F80D6', '#0E9488', '#B07400', '#DC2626', '#8C5AC3', '#1E9E5A', '#E8590C']

export function Avatar({
  name,
  size = 36,
  className,
  src,
}: {
  name: string
  size?: number
  className?: string
  /** Profil rasmi; yuklanmasa bosh harflar ko'rsatiladi. */
  src?: string | null
}) {
  const [failed, setFailed] = useState<string | null>(null)
  if (src && failed !== src) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(src)}
        className={cn('shrink-0 rounded-full bg-bg object-cover', className)}
        style={{ width: size, height: size }}
      />
    )
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const color = AVATAR_COLORS[h % AVATAR_COLORS.length]
  return (
    <div
      className={cn('flex shrink-0 items-center justify-center rounded-full font-extrabold text-white', className)}
      style={{ width: size, height: size, background: color, fontSize: size * 0.36 }}
      aria-hidden
    >
      {initials || '?'}
    </div>
  )
}

/** Mahsulot bosqichlari chizig'i (navbatda → yuvilmoqda → … → topshirildi). */
export function StageBar({
  stages,
  total,
  className,
}: {
  stages: { key: string; label: string; color: string; count: number }[]
  total: number
  className?: string
}) {
  if (total <= 0) return null
  return (
    <div
      className={cn('flex h-1.5 w-full overflow-hidden rounded-full bg-border/70', className)}
      title={stages.map((s) => `${s.label}: ${s.count}`).join(' · ')}
    >
      {stages.map((s) => (
        <div key={s.key} style={{ width: `${(s.count / total) * 100}%`, background: s.color }} />
      ))}
    </div>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-2xl border border-border bg-surface shadow-sm', className)}>{children}</div>
}

export function CardHeader({
  title,
  icon: Icon,
  action,
  subtitle,
}: {
  title: ReactNode
  icon?: LucideIcon
  action?: ReactNode
  subtitle?: ReactNode
}) {
  return (
    <div className="flex items-center gap-2.5 px-4 pt-4 sm:px-5">
      {Icon && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary/10 text-brand-primary">
          <Icon size={16} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-extrabold text-ink">{title}</h3>
        {subtitle && <p className="line-clamp-2 text-xs text-gray-dark">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-heading text-xl font-extrabold text-ink sm:text-2xl">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-gray-dark">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
