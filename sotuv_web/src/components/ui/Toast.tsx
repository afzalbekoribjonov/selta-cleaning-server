import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ToastItem {
  id: number
  text: string
  tone: 'success' | 'error'
}

const ToastContext = createContext<{ show: (text: string, tone?: 'success' | 'error') => void } | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)

  const show = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    const id = ++seq.current
    setItems((prev) => [...prev.slice(-2), { id, text, tone }])
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 2600)
  }, [])

  const value = useMemo(() => ({ show }), [show])
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[80] flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              'flex max-w-sm items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-lg animate-[fadeUp_.18s_ease-out]',
              t.tone === 'success' ? 'bg-ink' : 'bg-danger',
            )}
            role="status"
          >
            {t.tone === 'success' ? <CheckCircle2 size={16} className="shrink-0 text-success" /> : <AlertCircle size={16} className="shrink-0" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}

/** Matnni nusxalaydi va xabar ko'rsatadi. */
export function useCopy() {
  const { show } = useToast()
  return useCallback(
    async (text: string, label = 'Nusxa olindi') => {
      try {
        await navigator.clipboard.writeText(text)
        show(label)
      } catch {
        show("Nusxa olib bo'lmadi", 'error')
      }
    },
    [show],
  )
}
