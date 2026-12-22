import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Car,
  CircleDashed,
  Droplets,
  House,
  PackageCheck,
  PackageOpen,
  Ruler,
  Sparkles,
  Undo2,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import { useActiveOrders } from '@/hooks/useRecentOrders'
import { useWarehouseDays } from '@/hooks/useWarehouseDays'
import { buildPipeline, type PipelineKey } from '@/lib/pipeline'
import { cn } from '@/lib/utils'
import { Panel } from '@/components/ui/Panel'

type Tone = 'blue' | 'teal' | 'red' | 'gray' | 'violet' | 'amber' | 'green'

const LOOK: Record<PipelineKey, { icon: LucideIcon; tone: Tone }> = {
  new: { icon: CircleDashed, tone: 'blue' },
  picked: { icon: Car, tone: 'teal' },
  unmeasured: { icon: Ruler, tone: 'red' },
  pending: { icon: PackageOpen, tone: 'gray' },
  washing: { icon: Droplets, tone: 'blue' },
  packing: { icon: PackageCheck, tone: 'amber' },
  returned: { icon: Undo2, tone: 'red' },
  ready: { icon: Sparkles, tone: 'green' },
  warehouse: { icon: Warehouse, tone: 'gray' },
  onsite: { icon: House, tone: 'violet' },
  overdue: { icon: AlertTriangle, tone: 'red' },
}

const TONE: Record<Tone, string> = {
  blue: 'bg-info-bg text-info',
  teal: 'bg-[#e3f8f6] text-[#0e9488]',
  red: 'bg-danger-bg text-danger',
  gray: 'bg-bg text-gray-dark',
  violet: 'bg-[#f1e9f8] text-brand-secondary',
  amber: 'bg-warning-bg text-[#8a5a00]',
  green: 'bg-success-bg text-success',
}

/**
 * "Hozirgi holat" — barcha FAOL buyurtmalar qaysi bosqichda turgani, jonli.
 * Hisob lib/pipeline.ts'da; bosqich bosilsa buyurtmalar ro'yxati shu filtr
 * bilan ochiladi.
 */
export function PipelineOverview() {
  const { orders, loading } = useActiveOrders()
  const warehouseDays = useWarehouseDays()

  const { stages, total } = useMemo(() => buildPipeline(orders ?? [], warehouseDays), [orders, warehouseDays])

  return (
    <Panel
      title="Bosqichlar bo'yicha"
      subtitle={loading ? 'Jonli · yuklanmoqda…' : `Jonli · ${total} ta faol buyurtma`}
      actions={
        <Link to="/orders" className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-brand-primary hover:bg-brand-primary/5">
          Buyurtmalar
          <ArrowRight size={14} />
        </Link>
      }
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {stages.map((s) => {
          const { icon: Icon, tone } = LOOK[s.key]
          return loading ? (
            <div key={s.key} className="h-[86px] animate-pulse rounded-xl bg-bg" />
          ) : (
            <Link
              key={s.key}
              to={s.to}
              className={cn(
                'group flex min-w-0 flex-col gap-1 rounded-xl border border-border px-3 py-2.5 transition-all hover:border-brand-primary/40 hover:shadow-sm',
                s.value === 0 && 'opacity-60',
                (s.key === 'overdue' || s.key === 'unmeasured') && s.value > 0 && 'border-danger/30 bg-danger-bg/30',
              )}
            >
              {/* Belgi raqam yonida — nom butun kenglikdan foydalanadi (telefonda
                  "O'lchanmagan" kabi uzun nom katakdan chiqib ketmaydi). */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-1">
                  <span className="font-heading text-xl font-extrabold leading-tight tabular-nums text-ink">{s.value}</span>
                  <span className="text-[12px] font-semibold text-gray-dark">{s.unit}</span>
                </div>
                <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', TONE[tone])}>
                  <Icon size={16} />
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[12.5px] font-bold leading-snug text-ink [overflow-wrap:anywhere]">{s.label}</div>
                <div className="text-[12px] leading-snug text-gray-dark">{s.hint}</div>
              </div>
            </Link>
          )
        })}
      </div>
    </Panel>
  )
}
