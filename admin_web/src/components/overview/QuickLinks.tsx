import { Link } from 'react-router-dom'
import { CalendarCheck, CalendarRange, ChevronRight, ClipboardList, HandCoins, Package, Receipt, Users, Wallet, type LucideIcon } from 'lucide-react'
import { SectionHeading } from './bits'
import { money } from './format'
import type { Overview } from '@/lib/overview'

interface QuickLink {
  to: string
  label: string
  hint: string
  icon: LucideIcon
  tone: string
}

/** Bosh sahifadan tez o'tish — egasi eng ko'p tekshiradigan bo'limlar birinchi. */
export function QuickLinks({ data }: { data: Overview | undefined }) {
  const links: QuickLink[] = [
    {
      to: '/expenses',
      label: 'Chiqimlar',
      hint: data && data.expenses.count > 0 ? `${data.expenses.count} ta, ${money(data.expenses.total)}` : "Kim, qachon, nimaga sarfladi",
      icon: Receipt,
      tone: 'bg-warning-bg text-[#a86a00]',
    },
    { to: '/payroll', label: 'Maosh', hint: "Har bir xodimning ishi va oyligi", icon: Wallet, tone: 'bg-brand-primary/10 text-brand-primary' },
    { to: '/attendance', label: 'Davomat', hint: 'Kim keldi, kim kechikdi', icon: CalendarCheck, tone: 'bg-success-bg text-success' },
    { to: '/orders', label: 'Buyurtmalar', hint: 'Qidirish, holat, to\'lovlar', icon: ClipboardList, tone: 'bg-info-bg text-info' },
    { to: '/employees', label: 'Xodimlar', hint: "Ro'yxat, ruxsatlar, PIN", icon: Users, tone: 'bg-[#efe6f8] text-brand-secondary' },
    { to: '/monthly-report', label: 'Oylik hisobot', hint: 'Daromad, maosh, ijara bilan', icon: CalendarRange, tone: 'bg-brand-primary/10 text-brand-primary' },
    {
      to: '/finance',
      label: 'Qarz va chegirmalar',
      hint: data && data.money.debt > 0 ? `Bu davrda qarzga: ${money(data.money.debt)}` : 'Yopilmagan to\'lovlar',
      icon: HandCoins,
      tone: 'bg-danger-bg text-danger',
    },
    { to: '/products', label: 'Mahsulotlar', hint: 'Narxlar va ishbay haqi', icon: Package, tone: 'bg-bg text-ink' },
  ]

  return (
    <section>
      <SectionHeading title="Bo'limlar" description="Batafsil tekshirish uchun" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        {links.map((l) => (
          <Link
            key={l.to}
            to={l.to}
            className="group flex min-h-[112px] flex-col rounded-[20px] border border-border bg-surface p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] hover:border-brand-primary/40 hover:shadow-md sm:p-5"
          >
            <span className="flex items-center justify-between">
              <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${l.tone}`}>
                <l.icon size={22} strokeWidth={2.1} />
              </span>
              <ChevronRight size={18} className="text-gray transition-transform group-hover:translate-x-0.5 group-hover:text-brand-primary" />
            </span>
            <span className="mt-3 font-heading text-[17px] font-bold leading-tight text-ink">{l.label}</span>
            <span className="mt-1 line-clamp-2 text-sm leading-snug text-gray-dark">{l.hint}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
