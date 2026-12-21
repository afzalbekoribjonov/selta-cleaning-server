import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  ListChecks,
  PlusCircle,
  CalendarDays,
  Users,
  UserSearch,
  LogOut,
  Search,
  Plus,
  Menu,
  X,
  BellRing,
  Wifi,
  WifiOff,
  UserRound,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { useProfile } from '@/lib/profile-context'
import { useOrdersData } from '@/lib/data-context'
import { useOrderDrawer } from '@/lib/drawer-context'
import { formatTime, todayKey, longDayLabel } from '@/lib/uz-dates'
import { flagsOf, SERVICE_LABEL, serviceKind } from '@/lib/order-view'
import { cn } from '@/lib/utils'
import { useNow } from '@/hooks/useUi'
import { Avatar } from '@/components/ui/primitives'
import { CommandPalette } from '@/components/CommandPalette'
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer'

const NAV = [
  { to: '/', label: 'Bosh sahifa', short: 'Asosiy', icon: LayoutDashboard, end: true },
  { to: '/buyurtmalar', label: 'Buyurtmalar', short: 'Buyurtmalar', icon: ListChecks, end: false },
  { to: '/yangi', label: 'Yangi buyurtma', short: 'Yangi', icon: PlusCircle, end: false },
  { to: '/kalendar', label: 'Kalendar', short: 'Kalendar', icon: CalendarDays, end: false },
  { to: '/jamoa', label: 'Jamoa ishi', short: 'Jamoa', icon: Users, end: false },
  { to: '/mijozlar', label: 'Mijozlar', short: 'Mijozlar', icon: UserSearch, end: false },
]

export function AppShell({ children }: { children: ReactNode }) {
  const { logout } = useAuth()
  const me = useProfile()
  const { active } = useOrdersData()
  const drawer = useOrderDrawer()
  const navigate = useNavigate()
  const location = useLocation()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const closePalette = useCallback(() => setPaletteOpen(false), [])

  const attention = active.filter((o) => {
    const f = flagsOf(o)
    return f.overdue || f.needsTeam || f.rewash
  }).length

  // Klaviatura: Ctrl/Cmd+K yoki "/" — qidiruv, "N" — yangi buyurtma.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      } else if (!typing && e.key === '/') {
        e.preventDefault()
        setPaletteOpen(true)
      } else if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n' && !drawer.openId) {
        navigate('/yangi')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, drawer.openId])

  useEffect(() => setMoreOpen(false), [location.pathname])

  return (
    <div className="flex min-h-dvh bg-bg lg:h-dvh lg:overflow-hidden">
      {/* --- Kompyuter: yon menyu --- */}
      <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <Logo />
          <div className="min-w-0">
            <p className="font-heading text-sm font-extrabold text-ink">Selta Cleaning</p>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-secondary">Sotuv paneli</p>
          </div>
        </div>

        <button
          onClick={() => navigate('/yangi')}
          className="mx-4 mb-4 flex items-center justify-center gap-2 rounded-xl bg-brand-primary py-2.5 text-sm font-extrabold text-white shadow-sm transition-transform hover:bg-brand-primary-dark active:scale-[0.98]"
        >
          <Plus size={18} />
          Yangi buyurtma
          <kbd className="ml-1 rounded bg-white/20 px-1.5 text-[10px] font-bold">N</kbd>
        </button>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {NAV.filter((n) => n.to !== '/yangi').map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors',
                  isActive ? 'bg-brand-primary/10 text-brand-primary' : 'text-ink/70 hover:bg-bg hover:text-ink',
                )
              }
            >
              <item.icon size={18} />
              <span className="flex-1">{item.label}</span>
              {item.to === '/buyurtmalar' && active.length > 0 && (
                <span className="rounded-full bg-bg px-2 py-0.5 text-[11px] font-extrabold text-gray-dark">{active.length}</span>
              )}
              {item.to === '/' && attention > 0 && (
                <span className="rounded-full bg-danger px-2 py-0.5 text-[11px] font-extrabold text-white" title="Diqqat talab qiladi">
                  {attention}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          <div className="flex items-center gap-1">
            <NavLink
              to="/profil"
              className={({ isActive }) =>
                cn('flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-bg', isActive && 'bg-brand-primary/10')
              }
              title="Profil"
            >
              <span className="relative shrink-0">
                <Avatar name={me.name || '?'} src={me.photoUrl} size={36} />
                {!me.loading && !me.complete && (
                  <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-warning ring-2 ring-surface" aria-hidden />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-ink">{me.name || '...'}</span>
                <span className={cn('block text-[11px] font-semibold', !me.loading && !me.complete ? 'text-[#B45309]' : 'text-gray-dark')}>
                  {!me.loading && !me.complete ? "Profilni to'ldiring" : 'Sotuv menejeri'}
                </span>
              </span>
            </NavLink>
            <button
              onClick={() => logout()}
              className="rounded-lg p-2 text-gray-dark hover:bg-danger-bg hover:text-danger"
              title="Chiqish"
              aria-label="Chiqish"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:h-full">
        {/* --- Yuqori panel --- */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-surface/90 px-3 backdrop-blur sm:px-5 lg:h-16">
          <div className="flex items-center gap-2.5 lg:hidden">
            <Logo small />
            <span className="font-heading text-sm font-extrabold text-ink">Selta</span>
          </div>
          <button
            onClick={() => setPaletteOpen(true)}
            className="ml-auto flex h-10 min-w-0 items-center gap-2.5 rounded-xl border border-border bg-bg px-3 text-sm text-gray-dark transition-colors hover:border-brand-primary/40 lg:ml-0 lg:w-full lg:max-w-md"
            aria-label="Qidiruv"
          >
            <Search size={17} className="shrink-0 text-brand-primary" />
            <span className="hidden truncate sm:inline">Buyurtma, telefon, ism yoki mahsulot…</span>
            <span className="sm:hidden">Qidiruv</span>
            <kbd className="ml-auto hidden rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-bold lg:block">Ctrl K</kbd>
          </button>
          <Clock />
          <NavLink to="/profil" className="relative shrink-0 rounded-full lg:hidden" aria-label="Profil">
            <Avatar name={me.name || '?'} src={me.photoUrl} size={32} />
            {!me.loading && !me.complete && (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-warning ring-2 ring-surface" aria-hidden />
            )}
          </NavLink>
        </header>

        <main className="min-w-0 flex-1 pb-24 lg:overflow-y-auto lg:pb-0">{children}</main>
      </div>

      {/* --- Telefon: pastki menyu --- */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end">
          <BottomLink to="/" icon={LayoutDashboard} label="Asosiy" end badge={attention} />
          <BottomLink to="/buyurtmalar" icon={ListChecks} label="Buyurtmalar" />
          <div className="flex justify-center">
            <button
              onClick={() => navigate('/yangi')}
              className="-mt-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-primary text-white shadow-lg shadow-brand-primary/30 active:scale-95"
              aria-label="Yangi buyurtma"
            >
              <Plus size={26} />
            </button>
          </div>
          <BottomLink to="/jamoa" icon={Users} label="Jamoa" />
          <button
            onClick={() => setMoreOpen(true)}
            className={cn(
              'flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold',
              ['/kalendar', '/mijozlar', '/profil'].some((p) => location.pathname.startsWith(p)) ? 'text-brand-primary' : 'text-gray-dark',
            )}
          >
            <Menu size={21} />
            Ko'proq
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-40 flex items-end bg-ink/40 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center gap-3">
              <Avatar name={me.name || '?'} src={me.photoUrl} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-extrabold text-ink">{me.name}</p>
                <p className="text-xs text-gray-dark">Sotuv menejeri</p>
              </div>
              <button onClick={() => setMoreOpen(false)} className="rounded-xl p-2 text-gray-dark" aria-label="Yopish">
                <X size={20} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {NAV.filter((n) => ['/kalendar', '/mijozlar'].includes(n.to)).map((n) => (
                <NavLink key={n.to} to={n.to} className="flex items-center gap-2.5 rounded-2xl bg-bg px-4 py-3.5 text-sm font-bold text-ink">
                  <n.icon size={18} className="text-brand-primary" />
                  {n.label}
                </NavLink>
              ))}
              <NavLink to="/profil" className="col-span-2 flex items-center gap-2.5 rounded-2xl bg-bg px-4 py-3.5 text-sm font-bold text-ink">
                <UserRound size={18} className="text-brand-primary" />
                Profil
                {!me.loading && !me.complete && <span className="ml-auto text-xs font-bold text-[#B45309]">to'ldirilmagan</span>}
              </NavLink>
            </div>
            <button
              onClick={() => logout()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-danger/30 py-3 text-sm font-bold text-danger"
            >
              <LogOut size={16} />
              Chiqish
            </button>
          </div>
        </div>
      )}

      <FreshOrders />
      {paletteOpen && <CommandPalette onClose={closePalette} />}
      {drawer.openId && <OrderDetailDrawer orderId={drawer.openId} onClose={drawer.close} />}
    </div>
  )
}

function Logo({ small }: { small?: boolean }) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-primary to-brand-secondary font-heading font-extrabold text-white shadow-sm',
        small ? 'h-8 w-8 text-sm' : 'h-10 w-10 text-lg',
      )}
    >
      S
    </div>
  )
}

function BottomLink({ to, icon: Icon, label, end, badge }: { to: string; icon: typeof Plus; label: string; end?: boolean; badge?: number }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => cn('relative flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold', isActive ? 'text-brand-primary' : 'text-gray-dark')}
    >
      <Icon size={21} />
      {label}
      {!!badge && badge > 0 && (
        <span className="absolute right-[18%] top-1 min-w-4 rounded-full bg-danger px-1 text-center text-[9px] font-extrabold leading-4 text-white">
          {badge}
        </span>
      )}
    </NavLink>
  )
}

function Clock() {
  const now = useNow(30_000)
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return (
    <div className="flex shrink-0 items-center gap-2 lg:ml-auto">
      <span
        className={cn(
          'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold',
          online ? 'bg-success-bg text-success' : 'bg-danger-bg text-danger',
        )}
        title={online ? "Ma'lumotlar jonli yangilanmoqda" : "Internet yo'q"}
      >
        {online ? <Wifi size={12} /> : <WifiOff size={12} />}
        <span className="hidden sm:inline">{online ? 'Jonli' : 'Oflayn'}</span>
      </span>
      <div className="hidden text-right leading-tight sm:block">
        <p className="text-sm font-extrabold text-ink">{formatTime(new Date(now))}</p>
        <p className="text-[11px] font-semibold text-gray-dark">{longDayLabel(todayKey())}</p>
      </div>
    </div>
  )
}

/** Boshqa xodim ochgan yangi buyurtma — o'ng pastda qisqa bildirishnoma. */
function FreshOrders() {
  const { fresh, dismissFresh } = useOrdersData()
  const drawer = useOrderDrawer()
  useEffect(() => {
    if (fresh.length === 0) return
    const t = setTimeout(() => dismissFresh(fresh[fresh.length - 1].id), 12_000)
    return () => clearTimeout(t)
  }, [fresh, dismissFresh])
  if (fresh.length === 0) return null
  return (
    <div className="fixed right-3 top-16 z-[45] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2 lg:right-5 lg:top-20">
      {fresh.map((o) => (
        <div key={o.id} className="flex items-start gap-3 rounded-2xl border border-brand-primary/20 bg-surface p-3.5 shadow-xl animate-[fadeUp_.2s_ease-out]">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-accent/30 text-brand-primary-dark">
            <BellRing size={17} />
          </div>
          <button
            className="min-w-0 flex-1 text-left"
            onClick={() => {
              dismissFresh(o.id)
              drawer.open(o.id)
            }}
          >
            <p className="text-sm font-extrabold text-ink">Yangi buyurtma #{o.orderNumber}</p>
            <p className="truncate text-xs text-gray-dark">
              {o.customerName || "Noma'lum mijoz"} · {SERVICE_LABEL[serviceKind(o)]}
            </p>
          </button>
          <button onClick={() => dismissFresh(o.id)} className="rounded-lg p-1 text-gray-dark hover:bg-bg" aria-label="Yopish">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  )
}
