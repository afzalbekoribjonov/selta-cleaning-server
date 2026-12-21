import { useState } from 'react'
import { CheckCircle2, MinusCircle } from 'lucide-react'
import { useElementWidth } from '@/hooks/useUi'
import { longDayLabel, todayKey, UZ_MONTHS } from '@/lib/uz-dates'
import { cn } from '@/lib/utils'

export interface DayPoint {
  key: string
  count: number
}

const H = 210
const M = { top: 14, right: 58, bottom: 30, left: 30 }
const BAR_MAX = 24

function niceScale(maxValue: number): { max: number; step: number } {
  const step = maxValue <= 8 ? 2 : maxValue <= 20 ? 5 : maxValue <= 50 ? 10 : 20
  return { max: Math.max(step, Math.ceil((maxValue + 1) / step) * step), step }
}

/** 4px yumaloq uchli, asosi to'g'ri ustun. */
function barPath(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return ''
  const r = Math.min(4, h, w / 2)
  const base = y + h
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`
}

/**
 * Kunlar bo'yicha qabul qilingan buyurtmalar va kunlik reja chizig'i.
 * Bitta qator ma'lumot — afsona (legend) kerak emas; har bir kun ustida
 * sichqoncha/barmoq bilan aniq son va reja holati ko'rinadi, "Jadval"
 * ko'rinishida hammasi matn sifatida.
 */
export function DailyChart({ days, limit }: { days: DayPoint[]; limit: number }) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const today = todayKey()
  const n = days.length
  const maxCount = Math.max(0, ...days.map((d) => d.count))
  const { max, step } = niceScale(Math.max(limit, maxCount))
  const plotW = Math.max(0, width - M.left - M.right)
  const plotH = H - M.top - M.bottom
  const band = n > 0 ? plotW / n : 0
  const barW = Math.max(3, Math.min(BAR_MAX, band * 0.62))
  const y = (v: number) => M.top + plotH - (v / max) * plotH
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step)
  // Pastki yozuvlar bir-biriga tegmasin: har k-kunda bittasi (bugun — doim).
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 30))))
  const hovered = hover !== null ? days[hover] : null

  return (
    <div ref={ref} className="relative w-full select-none" onMouseLeave={() => setHover(null)}>
      {width > 0 && (
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={`Kunlik buyurtmalar: ${days.map((d) => `${Number(d.key.slice(8))}-${UZ_MONTHS[Number(d.key.slice(5, 7)) - 1].toLowerCase()} — ${d.count} ta`).join(', ')}. Kunlik reja ${limit} ta.`}
          className="block"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + plotW} y1={y(t)} y2={y(t)} stroke="var(--color-border)" strokeWidth={1} />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-gray-dark text-[11px] tabular-nums">
                {t}
              </text>
            </g>
          ))}

          {hover !== null && (
            <rect x={M.left + hover * band} y={M.top} width={band} height={plotH} rx={6} fill="var(--color-brand-primary)" opacity={0.06} />
          )}

          {days.map((d, i) => {
            const x = M.left + i * band + (band - barW) / 2
            const top = y(d.count)
            return (
              <path
                key={d.key}
                d={barPath(x, top, barW, M.top + plotH - top)}
                fill={hover === i ? 'var(--color-brand-primary-dark)' : 'var(--color-brand-primary)'}
              />
            )
          })}

          {/* Reja chizig'i — ustunlar ustidan, butun kenglikda; oxirida nomi va soni. */}
          <line
            x1={M.left}
            x2={M.left + plotW}
            y1={y(limit)}
            y2={y(limit)}
            stroke="var(--color-gray-dark)"
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
          <text x={M.left + plotW + 8} y={y(limit)} dy="0.32em" className="fill-gray-dark text-[11px] font-bold">
            Reja {limit}
          </text>

          {days.map((d, i) => {
            const isToday = d.key === today
            if (!isToday && i % every !== 0 && i !== n - 1) return null
            const cx = M.left + i * band + band / 2
            return (
              <text
                key={d.key}
                x={cx}
                y={H - 10}
                textAnchor="middle"
                className={cn('text-[11px] tabular-nums', isToday ? 'fill-ink font-extrabold' : 'fill-gray-dark')}
              >
                {isToday && n <= 14 ? 'Bugun' : Number(d.key.slice(8))}
              </text>
            )
          })}

          {/* Sezgir maydonlar — ustundan kattaroq, butun kun ustuni bo'ylab. */}
          {days.map((d, i) => (
            <rect
              key={d.key}
              x={M.left + i * band}
              y={M.top}
              width={band}
              height={plotH + M.bottom - 4}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onTouchStart={() => setHover(i)}
            />
          ))}
        </svg>
      )}

      {hovered && hover !== null && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-[220px] -translate-x-1/2 rounded-xl border border-border bg-surface px-3 py-2 shadow-lg"
          style={{
            left: Math.min(Math.max(M.left + hover * band + band / 2, 90), width - 90),
            top: Math.max(0, y(hovered.count) - 70),
          }}
        >
          <p className="text-xs font-semibold text-gray-dark">{longDayLabel(hovered.key)}</p>
          <p className="text-sm font-extrabold text-ink">{hovered.count} ta buyurtma</p>
          <p className={cn('mt-0.5 flex items-center gap-1 text-xs font-bold', hovered.count >= limit ? 'text-success' : 'text-gray-dark')}>
            {hovered.count >= limit ? <CheckCircle2 size={12} /> : <MinusCircle size={12} />}
            {hovered.count >= limit
              ? 'Reja bajarildi'
              : hovered.key === today
                ? `Rejagacha ${limit - hovered.count} ta`
                : `Rejadan ${limit - hovered.count} ta kam`}
          </p>
        </div>
      )}
    </div>
  )
}

/** Grafik o'rniga jadval — har bir kun matn sifatida (ekran o'quvchi va aniq raqamlar uchun). */
export function DailyTable({ days, limit }: { days: DayPoint[]; limit: number }) {
  const today = todayKey()
  return (
    <div className="max-h-[260px] overflow-y-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-bg text-left text-xs text-gray-dark">
          <tr>
            <th className="px-3 py-2 font-bold">Kun</th>
            <th className="px-3 py-2 text-right font-bold">Buyurtma</th>
            <th className="px-3 py-2 font-bold">Reja ({limit} ta)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {[...days].reverse().map((d) => (
            <tr key={d.key}>
              <td className="px-3 py-2 font-semibold text-ink">{longDayLabel(d.key)}</td>
              <td className="px-3 py-2 text-right font-extrabold tabular-nums text-ink">{d.count}</td>
              <td className={cn('px-3 py-2 text-xs font-bold', d.count >= limit ? 'text-success' : 'text-gray-dark')}>
                {d.count >= limit ? 'Bajarildi' : d.key === today ? 'Davom etmoqda' : `${limit - d.count} ta kam`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
