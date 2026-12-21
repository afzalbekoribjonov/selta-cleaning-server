import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Forma qismlari — saytdagi barcha maydonlar bir xil: balandlik 44px (h-11),
 * yorliq maydon ustida, izoh/xato ostida. Yonma-yon turgan maydonlar shu
 * tufayli bir chiziqda turadi (avval har bir forma o'z o'lchamini
 * ishlatardi va qatorlar notekis chiqardi).
 */

const CONTROL =
  'w-full rounded-xl border border-border bg-bg text-sm text-ink outline-none transition-colors placeholder:text-gray focus:border-brand-primary focus:bg-surface focus:ring-4 focus:ring-brand-primary/10 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:focus:border-danger aria-[invalid=true]:focus:ring-danger/10'

export function Field({
  label,
  hint,
  error,
  optional,
  htmlFor,
  className,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  optional?: boolean
  htmlFor?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] font-bold text-ink">
        <span>{label}</span>
        {optional && <span className="text-xs font-semibold text-gray">ixtiyoriy</span>}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs font-semibold text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-gray-dark">{hint}</p>
      ) : null}
    </div>
  )
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function TextInput({ className, invalid, ...props }, ref) {
    return <input ref={ref} aria-invalid={invalid || undefined} className={cn(CONTROL, 'h-11 px-3.5', className)} {...props} />
  },
)

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function TextArea({ className, invalid, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(CONTROL, 'block min-h-[88px] resize-y px-3.5 py-2.5 leading-relaxed', className)}
        {...props}
      />
    )
  },
)

/** Old/orqa qo'shimchali maydon: "+998 | 90 123 45 67", "500 000 | so'm". */
type AffixProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> & {
  prefix?: ReactNode
  suffix?: ReactNode
  invalid?: boolean
  inputClassName?: string
}

export const AffixInput = forwardRef<HTMLInputElement, AffixProps>(function AffixInput(
  { prefix, suffix, invalid, className, inputClassName, ...props },
  ref,
) {
  return (
    <div
      className={cn(
        'flex h-11 w-full items-center rounded-xl border bg-bg transition-colors focus-within:bg-surface focus-within:ring-4',
        invalid
          ? 'border-danger focus-within:border-danger focus-within:ring-danger/10'
          : 'border-border focus-within:border-brand-primary focus-within:ring-brand-primary/10',
        className,
      )}
    >
      {prefix && <span className="flex h-full shrink-0 items-center border-r border-border pl-3.5 pr-3 text-sm font-bold text-gray-dark">{prefix}</span>}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn('h-full min-w-0 flex-1 bg-transparent px-3.5 text-sm text-ink outline-none placeholder:text-gray', inputClassName)}
        {...props}
      />
      {suffix && <span className="flex h-full shrink-0 items-center pr-3.5 text-sm font-semibold text-gray-dark">{suffix}</span>}
    </div>
  )
})

export function Select({ className, invalid, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <select aria-invalid={invalid || undefined} className={cn(CONTROL, 'h-11 cursor-pointer appearance-none pl-3.5 pr-9', className)} {...props}>
        {children}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-dark" />
    </div>
  )
}

/** Bir nechta katta tanlov (radio) — masalan jins yoki xizmat turi. */
export function ChoiceGroup<T extends string>({
  value,
  onChange,
  options,
  label,
  columns = 2,
}: {
  value: T | null
  onChange: (v: T) => void
  options: { key: T; label: string; hint?: string; icon?: React.ComponentType<{ size?: number; className?: string }> }[]
  label: string
  columns?: 2 | 3
}) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-2.5', columns === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
      {options.map((o) => {
        const selected = value === o.key
        return (
          <label
            key={o.key}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-2.5 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-primary/15',
              selected ? 'border-brand-primary bg-brand-primary/[0.06]' : 'border-border bg-bg hover:border-brand-primary/40',
            )}
          >
            <input type="radio" name={name} className="sr-only" checked={selected} onChange={() => onChange(o.key)} />
            {o.icon && (
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                  selected ? 'bg-brand-primary text-white' : 'bg-surface text-gray-dark',
                )}
              >
                <o.icon size={17} />
              </span>
            )}
            <span className="min-w-0">
              <span className={cn('block text-sm font-extrabold', selected ? 'text-brand-primary' : 'text-ink')}>{o.label}</span>
              {o.hint && <span className="block text-xs text-gray-dark">{o.hint}</span>}
            </span>
          </label>
        )
      })}
    </div>
  )
}
