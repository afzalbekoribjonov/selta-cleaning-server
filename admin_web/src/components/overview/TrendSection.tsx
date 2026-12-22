import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { cn } from '@/lib/utils'
import { UZ_MONTHS_SHORT } from '@/lib/date-utils'
import { formatMoneyShort } from '@/lib/units'
import { useDailyTrend } from '@/lib/daily-trend'
import type { DateRange } from '@/lib/uz-dates'
import type { Overview } from '@/lib/overview'
import { SectionHeading } from './bits'
import { groupNum, money } from './format'

/** dataviz validatoridan o'tgan juftlik (index.css: --color-chart-*). */
const INCOME = '#6a2bb0'
const EXPENSE = '#f2a600'
const GRID = '#ece6f3'
const AXIS_INK = '#5f5869'

function dayLabel(key: string): string {
  const [, m, d] = key.split('-').map(Number)
  return `${d}-${(UZ_MONTHS_SHORT[m - 1] ?? '').toLowerCase()}`
}

/**
 * "Kunlar kesimida": oraliq tanlanganda — har kunning tushumi va chiqimi
 * (ikki qator, legenda, jadval ko'rinishi); bitta kun tanlanganda — shu
 * kungacha 14 kunlik tushum, ustuni bosilsa o'sha kun ochiladi.
 */
export function TrendSection({ data, range, onPickDay }: { data: Overview; range: DateRange; onPickDay: (day: string) => void }) {
  const single = range.from === range.to
  return (
    <section>
      <SectionHeading title="Kunlar kesimida" description={single ? "Oxirgi 14 kunlik tushum. Ustunni bossangiz, o'sha kun ochiladi" : 'Har kunning tushumi va chiqimi'} />
      <div className="rounded-[20px] border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5">
        {single ? <SingleDayTrend day={range.to} onPickDay={onPickDay} /> : <RangeTrend data={data} onPickDay={onPickDay} />}
      </div>
    </section>
  )
}

function SingleDayTrend({ day, onPickDay }: { day: string; onPickDay: (day: string) => void }) {
  const trend = useDailyTrend(day, 14)
  const rows = useMemo(
    () => (trend.data ?? []).map((d) => ({ date: d.date, label: dayLabel(d.date), income: d.collected.amount, orders: d.delivered.orderCount })),
    [trend.data],
  )
  const total = rows.reduce((s, r) => s + r.income, 0)
  const avg = rows.length ? total / rows.length : 0

  if (trend.isLoading) return <div className="h-[260px] animate-pulse rounded-2xl bg-bg" />
  if (trend.isError) return <p className="py-10 text-center text-sm text-danger">Grafikni yuklab bo'lmadi</p>

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-dark">
        <span>
          14 kunda jami <b className="font-bold text-ink">{money(total)}</b>
        </span>
        <span>
          Kuniga o'rtacha <b className="font-bold text-ink">{money(avg)}</b>
        </span>
      </div>
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#d8d0e2' }} tick={{ fill: AXIS_INK, fontSize: 12, fontWeight: 600 }} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tickLine={false} axisLine={false} width={68} tick={{ fill: AXIS_INK, fontSize: 12 }} tickFormatter={(v: number) => formatMoneyShort(v)} />
            <Tooltip cursor={{ fill: 'rgba(106,43,176,0.06)' }} content={<IncomeTip />} />
            <Bar
              dataKey="income"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              onClick={(entry: { payload?: { date?: string } }) => entry?.payload?.date && onPickDay(entry.payload.date)}
              className="cursor-pointer"
            >
              {rows.map((r) => (
                <Cell key={r.date} fill={r.date === day ? INCOME : '#c9b3e6'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

function IncomeTip({ active, payload }: { active?: boolean; payload?: { payload: { date: string; income: number; orders: number } }[] }) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="font-bold text-ink">{dayLabel(r.date)}</p>
      <p className="text-gray-dark">
        Tushum: <b className="text-ink">{money(r.income)}</b>
      </p>
      <p className="text-gray-dark">Yetkazildi: {r.orders} ta buyurtma</p>
    </div>
  )
}

function RangeTrend({ data, onPickDay }: { data: Overview; onPickDay: (day: string) => void }) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const rows = data.series.map((d) => ({ ...d, label: dayLabel(d.date) }))
  // Qismlab (ikki kunda) yetkazilgan buyurtma har kunda sanaladi, jamida — bir marta.
  const splitDeliveries = rows.reduce((s, r) => s + r.delivered, 0) > data.orders.delivered.count
  const best = rows.reduce<(typeof rows)[number] | null>((b, r) => (!b || r.collected > b.collected ? r : b), null)

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Legend color={INCOME} label="Tushum" />
        <Legend color={EXPENSE} label="Chiqim" />
        {best && best.collected > 0 && (
          <span className="text-sm text-gray-dark">
            Eng yaxshi kun: <b className="text-ink">{best.label}</b>, {money(best.collected)}
          </span>
        )}
        <div className="ml-auto flex rounded-xl bg-bg p-1">
          {(['chart', 'table'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn('h-8 rounded-lg px-3 text-sm font-bold', view === v ? 'bg-surface text-brand-primary shadow-sm' : 'text-gray-dark hover:text-ink')}
              aria-pressed={view === v}
            >
              {v === 'chart' ? 'Grafik' : 'Jadval'}
            </button>
          ))}
        </div>
      </div>

      {view === 'chart' ? (
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#d8d0e2' }} tick={{ fill: AXIS_INK, fontSize: 12, fontWeight: 600 }} interval="preserveStartEnd" minTickGap={10} />
              <YAxis tickLine={false} axisLine={false} width={68} tick={{ fill: AXIS_INK, fontSize: 12 }} tickFormatter={(v: number) => formatMoneyShort(v)} />
              <Tooltip cursor={{ fill: 'rgba(106,43,176,0.06)' }} content={<RangeTip />} />
              <Bar dataKey="collected" fill={INCOME} radius={[4, 4, 0, 0]} maxBarSize={22} onClick={(e: { payload?: { date?: string } }) => e?.payload?.date && onPickDay(e.payload.date)} className="cursor-pointer" />
              <Bar dataKey="expenses" fill={EXPENSE} radius={[4, 4, 0, 0]} maxBarSize={22} onClick={(e: { payload?: { date?: string } }) => e?.payload?.date && onPickDay(e.payload.date)} className="cursor-pointer" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="-mx-4 overflow-x-auto sm:mx-0">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-gray-dark">
                <th className="px-4 py-2 font-semibold sm:px-3">Kun</th>
                <th className="px-3 py-2 text-right font-semibold">Olindi</th>
                <th className="px-3 py-2 text-right font-semibold">Yetkazildi</th>
                <th className="px-3 py-2 text-right font-semibold">Tushum</th>
                <th className="px-3 py-2 text-right font-semibold">Chiqim</th>
                <th className="px-4 py-2 text-right font-semibold sm:px-3">Sof</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...rows].reverse().map((r) => (
                <tr key={r.date} className="cursor-pointer border-b border-border/70 hover:bg-bg/60" onClick={() => onPickDay(r.date)}>
                  <td className="px-4 py-2.5 font-semibold text-ink sm:px-3">{r.label}</td>
                  <td className="px-3 py-2.5 text-right text-ink">{r.created}</td>
                  <td className="px-3 py-2.5 text-right text-ink">{r.delivered}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-ink">{groupNum(r.collected)}</td>
                  <td className="px-3 py-2.5 text-right text-ink">{groupNum(r.expenses)}</td>
                  <td className={cn('px-4 py-2.5 text-right font-bold sm:px-3', r.net < 0 ? 'text-danger' : 'text-ink')}>{groupNum(r.net)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold text-ink">
                <td className="px-4 py-2.5 sm:px-3">Jami</td>
                <td className="px-3 py-2.5 text-right">{data.orders.created.count}</td>
                <td className="px-3 py-2.5 text-right">{data.orders.delivered.count}</td>
                <td className="px-3 py-2.5 text-right">{groupNum(data.money.collected)}</td>
                <td className="px-3 py-2.5 text-right">{groupNum(data.money.expenses)}</td>
                <td className="px-4 py-2.5 text-right sm:px-3">{groupNum(data.money.net)}</td>
              </tr>
            </tfoot>
          </table>
          {splitDeliveries && (
            <p className="px-4 pt-2 text-[13px] text-gray-dark sm:px-3">Bo'lib-bo'lib yetkazilgan buyurtma har kuni sanaladi, jamida esa bir marta.</p>
          )}
        </div>
      )}
    </>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
      <span className="h-3 w-3 rounded-[4px]" style={{ background: color }} />
      {label}
    </span>
  )
}

function RangeTip({ active, payload }: { active?: boolean; payload?: { payload: Overview['series'][number] }[] }) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  return (
    <div className="min-w-[190px] rounded-xl border border-border bg-surface px-3 py-2.5 text-sm shadow-lg">
      <p className="mb-1 font-bold text-ink">{dayLabel(r.date)}</p>
      <TipRow color={INCOME} label="Tushum" value={money(r.collected)} />
      <TipRow color={EXPENSE} label="Chiqim" value={money(r.expenses)} />
      <div className="mt-1.5 border-t border-border pt-1.5 text-gray-dark">
        Sof: <b className={r.net < 0 ? 'text-danger' : 'text-ink'}>{money(r.net)}</b>
      </div>
      <p className="text-gray-dark">
        Olindi {r.created}, yetkazildi {r.delivered}
      </p>
    </div>
  )
}

function TipRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <p className="flex items-center gap-2 text-gray-dark">
      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />
      {label}: <b className="ml-auto text-ink">{value}</b>
    </p>
  )
}

