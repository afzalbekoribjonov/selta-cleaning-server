import { CheckCircle2, Users } from 'lucide-react'
import type { ManagerStats } from '@/lib/sales-stats'
import { sortedUnits } from '@/lib/sales-stats'
import { formatAmount, formatMoneyShort, groupDigits, UNIT_LABELS } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Avatar, Card, CardHeader } from '@/components/ui/primitives'

export interface LeaderPerson {
  name: string
  photoUrl: string | null
}

/**
 * Sotuv menejerlari taqqoslashi: buyurtmalar soni bo'yicha o'rin, reja
 * bajarilishi, mahsulotlar, hajm va qiymat. "Siz" qatori ajratib turadi.
 * Kompyuterda jadval, telefonda ixcham kartalar.
 */
export function Leaderboard({
  ranked,
  meId,
  person,
  limit,
  singleDay,
  periodLabel,
  otherOrders,
  totalOrders,
}: {
  ranked: ManagerStats[]
  meId: string
  person: (id: string) => LeaderPerson
  limit: number
  singleDay: boolean
  periodLabel: string
  otherOrders: number
  totalOrders: number
}) {
  const managerOrders = ranked.reduce((s, m) => s + m.orders, 0)
  const average = ranked.length ? managerOrders / ranked.length : 0
  // O'rin: teng natija — bir xil o'rin.
  const places = ranked.map((m) => ranked.filter((o) => o.orders > m.orders || (o.orders === m.orders && o.value > m.value)).length + 1)

  return (
    <Card>
      <CardHeader icon={Users} title="Jamoa bilan taqqoslash" subtitle={`Sotuv menejerlari — ${periodLabel}`} />

      {ranked.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-gray-dark">Sotuv menejerlari topilmadi</p>
      ) : (
        <div className="mt-3">
          <div
            className="hidden grid-cols-[44px_minmax(0,1.7fr)_88px_minmax(0,1.3fr)_88px_minmax(0,1fr)_96px] gap-3 border-y border-border bg-bg/60 px-5 py-2 text-xs font-bold text-gray-dark @4xl:grid"
            aria-hidden
          >
            <span>O'rin</span>
            <span>Menejer</span>
            <span className="text-right">
              Buyurtma
            </span>
            <span>{singleDay ? 'Kunlik reja' : 'Reja bajarilgan kunlar'}</span>
            <span className="text-right">
              Mahsulot
            </span>
            <span>Hajm</span>
            <span className="text-right">
              Qiymat
            </span>
          </div>

          <ol className="divide-y divide-border">
            {ranked.map((m, i) => {
              const p = person(m.id)
              const me = m.id === meId
              const units = sortedUnits(m.units)
              return (
                <li
                  key={m.id}
                  className={cn(
                    'grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 @4xl:grid-cols-[44px_minmax(0,1.7fr)_88px_minmax(0,1.3fr)_88px_minmax(0,1fr)_96px] @4xl:px-5',
                    me && 'bg-brand-primary/[0.05]',
                  )}
                >
                  <Place n={places[i]} />

                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={p.name} src={p.photoUrl} size={34} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink" title={p.name}>
                        {p.name}
                      </p>
                      {me && <span className="text-[11px] font-extrabold text-brand-primary">Siz</span>}
                    </div>
                  </div>

                  <p className="text-right font-heading text-lg font-extrabold tabular-nums text-ink @4xl:text-base">
                    {groupDigits(m.orders)}
                    <span className="ml-1 text-xs font-semibold text-gray-dark @4xl:hidden">ta</span>
                  </p>

                  <div className="col-span-3 col-start-1 @4xl:col-span-1 @4xl:col-start-auto">
                    <QuotaCell stats={m} limit={limit} singleDay={singleDay} />
                  </div>

                  <p className="hidden text-right text-sm font-bold tabular-nums text-ink @4xl:block">{groupDigits(m.items)}</p>
                  <p className="hidden truncate text-sm font-semibold text-ink @4xl:block" title={units.map((u) => `${formatAmount(u.amount)} ${UNIT_LABELS[u.unit]}`).join(', ')}>
                    {units.length ? units.slice(0, 2).map((u) => `${formatAmount(u.amount)} ${UNIT_LABELS[u.unit]}`).join(', ') : '—'}
                  </p>
                  <p className="hidden text-right text-sm font-bold tabular-nums text-ink @4xl:block">{formatMoneyShort(m.value)}</p>

                  {/* Telefon: qolgan ko'rsatkichlar bitta qatorda. */}
                  <p className="col-span-3 col-start-1 -mt-1 text-xs text-gray-dark @4xl:hidden">
                    {groupDigits(m.items)} ta mahsulot
                    {units.length > 0 && `, ${units.slice(0, 2).map((u) => `${formatAmount(u.amount)} ${UNIT_LABELS[u.unit]}`).join(', ')}`}
                    {`, ${formatMoneyShort(m.value)} so'm`}
                  </p>
                </li>
              )
            })}
          </ol>

          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border px-5 py-3 text-xs text-gray-dark">
            <span>
              Menejerlar jami: <b className="text-ink">{groupDigits(managerOrders)} ta</b>
            </span>
            <span>
              Bir menejerga o'rtacha: <b className="text-ink">{formatAmount(Math.round(average * 10) / 10)} ta</b>
            </span>
            {otherOrders > 0 && (
              <span>
                Boshqa xodimlar ochgan: <b className="text-ink">{otherOrders} ta</b> (jami {totalOrders} ta)
              </span>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}

function Place({ n }: { n: number }) {
  return (
    <span
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-full text-sm font-extrabold tabular-nums',
        n === 1 ? 'bg-brand-accent text-brand-primary-dark' : n === 2 ? 'bg-brand-primary/12 text-brand-primary' : 'bg-bg text-gray-dark',
      )}
      aria-label={`${n}-o'rin`}
    >
      {n}
    </span>
  )
}

function QuotaCell({ stats, limit, singleDay }: { stats: ManagerStats; limit: number; singleDay: boolean }) {
  if (singleDay) {
    const ratio = Math.min(1, stats.orders / limit)
    const met = stats.orders >= limit
    return (
      <div className="flex items-center gap-2.5">
        <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-brand-primary/10" aria-hidden>
          <div className="h-full rounded-full bg-brand-primary" style={{ width: `${ratio * 100}%` }} />
        </div>
        <span className={cn('flex shrink-0 items-center gap-1 text-xs font-bold tabular-nums', met ? 'text-success' : 'text-gray-dark')}>
          {met && <CheckCircle2 size={13} />}
          {stats.orders}/{limit}
        </span>
      </div>
    )
  }
  const ratio = stats.activeDays ? stats.daysMet / stats.activeDays : 0
  const avg = stats.activeDays ? stats.orders / stats.activeDays : 0
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-brand-primary/10" aria-hidden>
        <div className="h-full rounded-full bg-brand-primary" style={{ width: `${ratio * 100}%` }} />
      </div>
      <span className="shrink-0 text-right text-xs leading-tight text-gray-dark">
        <b className="tabular-nums text-ink">
          {stats.daysMet}/{stats.activeDays}
        </b>{' '}
        kun
        <span className="block text-[11px]">kuniga {formatAmount(Math.round(avg * 10) / 10)} ta</span>
      </span>
    </div>
  )
}
