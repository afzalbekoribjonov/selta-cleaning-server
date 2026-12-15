import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Hash, Phone, PlusCircle, LayoutDashboard, ListChecks, CalendarDays, Users, UserSearch, Loader2, CornerDownLeft } from 'lucide-react'
import { useOrdersData } from '@/lib/data-context'
import { useOrderDrawer } from '@/lib/drawer-context'
import { findOrderByNumber, type Order } from '@/lib/orders'
import { matchesQuery, orderAmount } from '@/lib/order-view'
import { formatPhoneDisplay } from '@/lib/phone'
import { formatMoney } from '@/lib/format'
import { formatDateTime } from '@/lib/uz-dates'
import { cn } from '@/lib/utils'
import { useEscapeClose } from '@/hooks/useUi'
import { PhaseBadge } from '@/components/orders/OrderBits'

interface Entry {
  key: string
  icon: typeof Search
  title: string
  hint?: string
  order?: Order
  run: () => void
}

const PAGES = [
  { to: '/', label: 'Bosh sahifa', icon: LayoutDashboard },
  { to: '/buyurtmalar', label: 'Buyurtmalar', icon: ListChecks },
  { to: '/yangi', label: 'Yangi buyurtma', icon: PlusCircle },
  { to: '/kalendar', label: 'Kalendar', icon: CalendarDays },
  { to: '/jamoa', label: 'Jamoa ishi', icon: Users },
  { to: '/mijozlar', label: 'Mijozlar', icon: UserSearch },
]

/**
 * Tezkor qidiruv (Ctrl+K yoki "/"): buyurtma raqami, mahsulot raqami
 * (1204/2), telefon, ism, manzil yoki mahsulot nomi bo'yicha; bo'limlarga
 * o'tish. Ro'yxatda yo'q eski buyurtma raqami serverdan topiladi.
 */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  useEscapeClose(onClose)
  const navigate = useNavigate()
  const { orders } = useOrdersData()
  const drawer = useOrderDrawer()
  const [q, setQ] = useState('')
  const [cursor, setCursor] = useState(0)
  const [remote, setRemote] = useState<{ q: string; order: Order | null; loading: boolean } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const trimmed = q.trim()
  const digits = trimmed.replace(/\D/g, '')
  const numberQuery = /^#?\d{1,7}$/.test(trimmed) ? Number(digits) : null

  const local = useMemo(() => {
    if (!trimmed) return orders.slice(0, 6)
    return orders.filter((o) => matchesQuery(o, trimmed)).slice(0, 30)
  }, [orders, trimmed])

  // Raqam ro'yxatda bo'lmasa — serverdan (eski buyurtma).
  useEffect(() => {
    if (numberQuery === null || local.some((o) => o.orderNumber === numberQuery)) {
      setRemote(null)
      return
    }
    let alive = true
    setRemote({ q: trimmed, order: null, loading: true })
    const t = setTimeout(() => {
      findOrderByNumber(numberQuery)
        .then((order) => alive && setRemote({ q: trimmed, order, loading: false }))
        .catch(() => alive && setRemote({ q: trimmed, order: null, loading: false }))
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [numberQuery, trimmed, local])

  const entries: Entry[] = useMemo(() => {
    const list: Entry[] = []
    const open = (o: Order) => () => {
      onClose()
      drawer.open(o.id)
    }
    for (const o of local) {
      list.push({ key: o.id, icon: Hash, title: `#${o.orderNumber} · ${o.customerName || "Noma'lum mijoz"}`, hint: formatPhoneDisplay(o.phone), order: o, run: open(o) })
    }
    if (remote?.order && !list.some((e) => e.key === remote.order!.id)) {
      const o = remote.order
      list.unshift({ key: o.id, icon: Hash, title: `#${o.orderNumber} · ${o.customerName || "Noma'lum mijoz"}`, hint: formatPhoneDisplay(o.phone), order: o, run: open(o) })
    }
    if (digits.length >= 9 || (digits.length >= 7 && !numberQuery)) {
      const last9 = digits.slice(-9)
      list.push({
        key: 'phone',
        icon: Phone,
        title: `Mijozning barcha buyurtmalari: ${formatPhoneDisplay(last9)}`,
        hint: 'Istalgan vaqtdagi',
        run: () => {
          onClose()
          navigate(`/mijozlar?tel=${last9}`)
        },
      })
    }
    for (const p of PAGES) {
      if (!trimmed || p.label.toLowerCase().includes(trimmed.toLowerCase())) {
        list.push({
          key: p.to,
          icon: p.icon,
          title: p.label,
          hint: "Bo'limga o'tish",
          run: () => {
            onClose()
            navigate(p.to)
          },
        })
      }
    }
    return list
  }, [local, remote, digits, numberQuery, trimmed, onClose, drawer, navigate])

  useEffect(() => setCursor(0), [trimmed])
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/40 px-3 pt-[8vh] backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Tezkor qidiruv"
    >
      <div className="flex max-h-[80dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search size={18} className="shrink-0 text-brand-primary" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setCursor((c) => Math.min(entries.length - 1, c + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setCursor((c) => Math.max(0, c - 1))
              } else if (e.key === 'Enter') {
                entries[cursor]?.run()
              }
            }}
            placeholder="#raqam, 1204/2, telefon, ism, manzil yoki mahsulot…"
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-gray"
          />
          {remote?.loading && <Loader2 size={16} className="shrink-0 animate-spin text-gray-dark" />}
          <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 text-[10px] font-bold text-gray-dark sm:block">Esc</kbd>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-2">
          {!trimmed && <p className="px-3 pb-1 pt-2 text-[11px] font-extrabold uppercase tracking-wide text-gray-dark">Oxirgi buyurtmalar</p>}
          {entries.length === 0 && (
            <p className="px-3 py-10 text-center text-sm text-gray-dark">
              {remote?.loading ? 'Qidirilmoqda…' : 'Hech narsa topilmadi'}
            </p>
          )}
          {entries.map((e, idx) => (
            <button
              key={e.key}
              data-idx={idx}
              onMouseEnter={() => setCursor(idx)}
              onClick={e.run}
              className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left', idx === cursor ? 'bg-brand-primary/[0.07]' : '')}
            >
              <div
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                  e.order ? 'bg-brand-primary/10 text-brand-primary' : 'bg-bg text-gray-dark',
                )}
              >
                <e.icon size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink">{e.title}</p>
                <p className="truncate text-xs text-gray-dark">
                  {e.order ? `${e.hint} · ${formatDateTime(e.order.createdAt)}${e.order.location ? ` · ${e.order.location}` : ''}` : e.hint}
                </p>
              </div>
              {e.order && (
                <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
                  <PhaseBadge order={e.order} />
                  <span className="text-xs font-bold text-ink">{formatMoney(orderAmount(e.order))}</span>
                </div>
              )}
              {idx === cursor && <CornerDownLeft size={14} className="hidden shrink-0 text-gray-dark sm:block" />}
            </button>
          ))}
        </div>
        <div className="hidden items-center gap-4 border-t border-border px-4 py-2 text-[11px] font-semibold text-gray-dark sm:flex">
          <span>↑↓ tanlash</span>
          <span>Enter ochish</span>
          <span>Esc yopish</span>
          <span className="ml-auto">Maslahat: "1204/2" — mahsulot, "90 123" — telefon qismi</span>
        </div>
      </div>
    </div>
  )
}
