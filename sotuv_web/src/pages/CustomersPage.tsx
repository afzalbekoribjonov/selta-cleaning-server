import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Search, Phone, Copy, Plus, MapPin, Gift, Receipt, CalendarClock, Repeat, UserSearch, Loader2, Users, ArrowRight } from 'lucide-react'
import { searchOrdersByPhone, type Order } from '@/lib/orders'
import { apiPost, describeApiError } from '@/lib/api'
import { formatPhoneDisplay } from '@/lib/phone'
import { formatMoney, formatMoneyShort, groupDigits } from '@/lib/format'
import { dateKey, formatDayKey, timeAgo } from '@/lib/uz-dates'
import { orderAmount, serviceKind, SERVICE_LABEL } from '@/lib/order-view'
import { useOrdersData } from '@/lib/data-context'
import { useOrderDrawer } from '@/lib/drawer-context'
import { cn } from '@/lib/utils'
import { Avatar, EmptyState, PageHeader } from '@/components/ui/primitives'
import { useCopy } from '@/components/ui/Toast'
import { OrderCard } from '@/components/orders/OrderList'
import { Spinner } from '@/components/Spinner'

interface CustomerBonus {
  balance: number
  earnedTotal: number
  spentTotal: number
}

const last9 = (s: string) => s.replace(/\D/g, '').slice(-9)

export default function CustomersPage() {
  const [params, setParams] = useSearchParams()
  const [input, setInput] = useState(() => params.get('tel') ?? '')
  const [phone, setPhone] = useState<string | null>(() => {
    const t = params.get('tel')
    return t && last9(t).length === 9 ? last9(t) : null
  })
  const [results, setResults] = useState<Order[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { orders } = useOrdersData()

  useEffect(() => {
    if (!phone) return
    let alive = true
    setLoading(true)
    setError(null)
    searchOrdersByPhone(phone)
      .then((r) => alive && setResults(r))
      .catch((e) => alive && setError(describeApiError(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [phone])

  function submit(raw = input) {
    const digits = last9(raw)
    if (digits.length === 9) {
      setPhone(digits)
      setParams({ tel: digits }, { replace: true })
    }
  }

  const text = input.trim()
  const isPhoneish = /^[\d\s+()-]+$/.test(text)

  // Yuklangan buyurtmalar ichidan mijozlar (telefon bo'yicha birlashtirilgan).
  const localCustomers = useMemo(() => {
    const map = new Map<string, { phone: string; name: string; count: number; last: Date; location: string }>()
    for (const o of orders) {
      const p = last9(o.phone)
      if (p.length !== 9) continue
      const cur = map.get(p)
      if (cur) {
        cur.count++
        if (o.createdAt > cur.last) cur.last = o.createdAt
      } else map.set(p, { phone: p, name: o.customerName, count: 1, last: o.createdAt, location: o.location })
    }
    let list = [...map.values()]
    if (text) {
      const needle = text.toLowerCase()
      const digits = text.replace(/\D/g, '')
      list = list.filter((c) => (isPhoneish ? digits.length >= 2 && c.phone.includes(digits) : c.name.toLowerCase().includes(needle) || c.location.toLowerCase().includes(needle)))
    }
    return list.sort((a, b) => b.last.getTime() - a.last.getTime()).slice(0, 24)
  }, [orders, text, isPhoneish])

  const showProfile = phone && (loading || results !== null)

  return (
    <div className="mx-auto max-w-[1200px] px-3 py-4 sm:px-6 sm:py-6">
      <PageHeader title="Mijozlar" subtitle="Telefon raqam yoki ism bo'yicha — mijozning butun tarixi" />

      <div className="mb-5 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-primary" />
          <input
            autoFocus
            value={input}
            onChange={(e) => {
              const v = e.target.value
              setInput(v)
              const phoneLike = /^[\d\s+()-]+$/.test(v.trim())
              if (last9(v).length === 9 && phoneLike) submit(v)
              else if (phone) {
                // Boshqa narsa yozilsa — profil yopilib, ro'yxat qidiruviga qaytadi.
                setPhone(null)
                setResults(null)
                setParams({}, { replace: true })
              }
            }}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            inputMode="search"
            placeholder="90 123 45 67 yoki mijoz ismi"
            className="h-12 w-full rounded-2xl border border-border bg-surface pl-11 pr-4 text-[15px] shadow-sm outline-none focus:border-brand-primary"
          />
        </div>
        <button
          onClick={() => submit()}
          disabled={last9(input).length !== 9}
          className="flex h-12 shrink-0 items-center gap-2 rounded-2xl bg-brand-primary px-5 text-sm font-extrabold text-white shadow-sm disabled:opacity-40"
        >
          {loading ? <Loader2 size={17} className="animate-spin" /> : <Search size={17} />}
          <span className="hidden sm:inline">Qidirish</span>
        </button>
      </div>

      {error && <p className="mb-4 rounded-xl bg-danger-bg px-4 py-3 text-sm font-bold text-danger">{error}</p>}

      {showProfile ? (
        loading || !results ? (
          <Spinner className="py-20" />
        ) : results.length === 0 ? (
          <NewCustomer phone={phone!} />
        ) : (
          <Profile phone={phone!} orders={results} />
        )
      ) : (
        <div>
          <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-gray-dark">{text ? 'Mos mijozlar' : "So'nggi mijozlar"}</p>
          {localCustomers.length === 0 ? (
            <EmptyState icon={UserSearch} title="Mijoz topilmadi" hint="To'liq telefon raqamni kiriting — barcha davrlar bo'yicha qidiriladi" />
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {localCustomers.map((c) => (
                <button
                  key={c.phone}
                  onClick={() => {
                    setInput(formatPhoneDisplay(c.phone))
                    submit(c.phone)
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-left shadow-sm hover:border-brand-primary/40"
                >
                  <Avatar name={c.name || '?'} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{c.name || "Noma'lum mijoz"}</p>
                    <p className="truncate text-xs text-gray-dark">{formatPhoneDisplay(c.phone)}</p>
                    <p className="truncate text-[11px] text-gray">
                      {c.count} ta buyurtma · {timeAgo(c.last)}
                    </p>
                  </div>
                  <ArrowRight size={16} className="shrink-0 text-gray" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function NewCustomer({ phone }: { phone: string }) {
  const navigate = useNavigate()
  return (
    <EmptyState
      icon={Users}
      title="Yangi mijoz"
      hint={`${formatPhoneDisplay(phone)} raqamiga hali buyurtma bo'lmagan`}
      action={
        <button onClick={() => navigate(`/yangi?tel=${phone}`)} className="flex items-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-bold text-white">
          <Plus size={16} />
          Buyurtma ochish
        </button>
      }
    />
  )
}

function Profile({ phone, orders }: { phone: string; orders: Order[] }) {
  const navigate = useNavigate()
  const drawer = useOrderDrawer()
  const copy = useCopy()
  const [bonus, setBonus] = useState<CustomerBonus | null>(null)
  const [tab, setTab] = useState<'all' | 'active' | 'done'>('all')

  useEffect(() => {
    let alive = true
    apiPost<CustomerBonus>('/customerBonus', { phone: `+998${phone}` })
      .then((b) => alive && setBonus(b))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [phone])

  const p = useMemo(() => {
    const done = orders.filter((o) => o.status === 'done')
    const active = orders.filter((o) => o.status !== 'done')
    const spent = done.reduce((s, o) => s + o.totalPrice, 0)
    const locations = [...new Set(orders.map((o) => o.location.trim()).filter(Boolean))]
    const kinds = new Map<string, number>()
    for (const o of orders) kinds.set(SERVICE_LABEL[serviceKind(o)], (kinds.get(SERVICE_LABEL[serviceKind(o)]) ?? 0) + 1)
    const favorite = [...kinds.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—'
    const first = orders[orders.length - 1].createdAt
    const last = orders[0].createdAt
    return {
      name: orders.map((o) => o.customerName.trim()).find(Boolean) ?? "Noma'lum mijoz",
      done,
      active,
      spent,
      avg: done.length ? spent / done.length : 0,
      locations,
      favorite,
      first,
      last,
    }
  }, [orders])

  const list = tab === 'all' ? orders : tab === 'active' ? p.active : p.done

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_1fr]">
      <div className="space-y-3 lg:sticky lg:top-4">
        <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
          <div className="bg-gradient-to-br from-brand-primary to-brand-secondary p-5 text-white">
            <div className="flex items-center gap-3">
              <Avatar name={p.name} size={52} className="ring-2 ring-white/40" />
              <div className="min-w-0">
                <p className="truncate font-heading text-lg font-extrabold">{p.name}</p>
                <p className="text-sm text-white/85">{formatPhoneDisplay(phone)}</p>
                <p className="mt-0.5 text-xs text-white/70">
                  Mijoz {formatDayKey(dateKey(p.first))} dan beri
                </p>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <a href={`tel:+998${phone}`} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-success text-sm font-extrabold">
                <Phone size={15} /> Qo'ng'iroq
              </a>
              <button onClick={() => copy(formatPhoneDisplay(phone), 'Raqam nusxalandi')} className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15" aria-label="Raqamni nusxalash">
                <Copy size={16} />
              </button>
              <button onClick={() => navigate(`/yangi?tel=${phone}`)} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-accent text-sm font-extrabold text-brand-primary-dark">
                <Plus size={16} /> Buyurtma
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-px bg-border">
            <Fact icon={Receipt} label="Buyurtmalar" value={`${orders.length} ta`} hint={`${p.active.length} faol · ${p.done.length} yakunlangan`} />
            <Fact icon={Repeat} label="Jami to'lagan" value={`${formatMoneyShort(p.spent)} so'm`} hint={`O'rtacha: ${formatMoneyShort(p.avg)}`} />
            <Fact icon={CalendarClock} label="Oxirgi buyurtma" value={timeAgo(p.last)} hint={formatDayKey(dateKey(p.last))} />
            <Fact icon={Gift} label="Bonus" value={bonus ? `${formatMoneyShort(bonus.balance)} so'm` : '…'} hint={bonus ? `Jami yig'gan: ${formatMoneyShort(bonus.earnedTotal)}` : ''} accent={!!bonus && bonus.balance > 0} />
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-gray-dark">Manzillar</p>
          <ul className="space-y-1.5">
            {p.locations.map((l) => (
              <li key={l} className="flex items-start gap-2 text-sm text-ink">
                <MapPin size={14} className="mt-0.5 shrink-0 text-brand-primary" />
                <span className="min-w-0 flex-1">{l}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-gray-dark">
            Ko'p tanlaydigan xizmati: <b className="text-ink">{p.favorite}</b>
          </p>
        </div>
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {([
            ['all', 'Hammasi', orders.length],
            ['active', 'Faol', p.active.length],
            ['done', 'Yakunlangan', p.done.length],
          ] as const).map(([k, label, n]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={cn('flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-bold', tab === k ? 'border-brand-primary bg-brand-primary text-white' : 'border-border bg-surface text-ink')}
            >
              {label}
              <span className={cn('text-xs', tab === k ? 'text-white/80' : 'text-gray-dark')}>{n}</span>
            </button>
          ))}
          <span className="ml-auto text-sm text-gray-dark">
            Jami: <b className="text-ink">{formatMoney(list.reduce((s, o) => s + orderAmount(o), 0))}</b>
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {list.map((o) => (
            <OrderCard key={o.id} order={o} onOpen={() => drawer.open(o.id)} />
          ))}
        </div>
        {list.length === 0 && <p className="py-10 text-center text-sm text-gray-dark">Buyurtma yo'q</p>}
        <p className="mt-4 text-center text-xs text-gray">{groupDigits(orders.length)} ta buyurtma — istalgan vaqt va holat</p>
      </div>
    </div>
  )
}

function Fact({ icon: Icon, label, value, hint, accent }: { icon: typeof Phone; label: string; value: string; hint: string; accent?: boolean }) {
  return (
    <div className="bg-surface p-3.5">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-dark">
        <Icon size={12} className={accent ? 'text-brand-accent' : 'text-brand-primary'} />
        {label}
      </p>
      <p className={cn('mt-1 truncate font-heading text-base font-extrabold', accent ? 'text-success' : 'text-ink')}>{value}</p>
      <p className="truncate text-[11px] text-gray-dark">{hint}</p>
    </div>
  )
}
