import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useEscapeClose } from '@/hooks/useEscapeClose'
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock'

/**
 * Batafsil ro'yxatlar uchun varaq: kompyuterda o'ngdan chiqadi, telefonda
 * butun ekranni egallaydi (pastdan ko'tariladi). Escape, fon bosilishi va
 * "Yopish" tugmasi bilan yopiladi; ochilganda fokus varaqqa o'tadi.
 */
export function Sheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 'md',
  headerExtra,
}: {
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: 'md' | 'lg'
  headerExtra?: ReactNode
}) {
  useEscapeClose(onClose)
  useBodyScrollLock()
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => prev?.focus?.()
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div className="absolute inset-0 animate-[fade-in_150ms_ease-out] bg-brand-deep/45 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        className={cn(
          'relative flex h-[100dvh] w-full flex-col bg-surface shadow-2xl outline-none',
          'animate-[sheet-up_220ms_cubic-bezier(.2,.8,.2,1)] sm:animate-[slide-in-right_220ms_cubic-bezier(.2,.8,.2,1)]',
          width === 'lg' ? 'sm:max-w-[640px]' : 'sm:max-w-[520px]',
        )}
      >
        <header className="flex items-start gap-3 border-b border-border px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6 sm:pb-4 sm:pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-lg font-bold leading-tight text-ink sm:text-xl">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-gray-dark">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-gray-dark hover:bg-bg hover:text-ink"
            aria-label="Yopish"
          >
            <X size={22} />
          </button>
        </header>
        {headerExtra && <div className="border-b border-border px-4 py-3 sm:px-6">{headerExtra}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">{children}</div>
        {footer && <div className="border-t border-border px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6">{footer}</div>}
      </div>
    </div>
  )
}
