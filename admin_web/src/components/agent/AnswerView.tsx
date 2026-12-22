import { ArrowUpRight, Info } from 'lucide-react'
import type { AgentAnswer, AgentBlock, Tone } from '@/lib/agent/engine'
import { cn } from '@/lib/utils'

const TONE: Record<Tone, string> = {
  good: 'text-success',
  bad: 'text-danger',
  accent: 'text-brand-primary',
}

/** Selta Agent belgisi: brend sariq doirasida "S". */
export function AgentMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('relative inline-flex shrink-0 items-center justify-center rounded-[30%] bg-brand-deep font-heading font-extrabold text-brand-accent', className)}
      style={{ width: size, height: size, fontSize: size * 0.5 }}
    >
      S
      <span className="absolute -right-0.5 -top-0.5 rounded-full bg-brand-accent ring-2 ring-surface" style={{ width: size * 0.26, height: size * 0.26 }} />
    </span>
  )
}

function BlockTitle({ children }: { children: string }) {
  return <div className="mb-1.5 px-0.5 text-[13px] font-semibold text-gray-dark">{children}</div>
}

/** "162,6 m², 28,1 metr, 18 dona" — har bir birlik alohida qatorda, ustun bo'lib o'qiladi. */
function Value({ text }: { text: string }) {
  const parts = text.split(', ')
  if (parts.length < 2 || !parts.every((p) => /^[\d\s\u202f,−-]+ (m²|metr|kg|dona)$/.test(p))) return <>{text}</>
  return (
    <>
      {parts.map((p) => (
        <span key={p} className="block whitespace-nowrap">
          {p}
        </span>
      ))}
    </>
  )
}

function Stats({ block }: { block: Extract<AgentBlock, { kind: 'stats' }> }) {
  return (
    <div>
      {block.title && <BlockTitle>{block.title}</BlockTitle>}
      <dl className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {block.rows.map((r, i) => (
          <div key={i} className={cn('flex items-start justify-between gap-4 px-3.5 py-2.5', r.strong && 'bg-brand-primary/[0.04]')}>
            <dt className={cn('min-w-0 pt-px text-[14px] leading-snug text-gray-dark', r.strong && 'font-semibold text-ink')}>{r.label}</dt>
            <dd className="min-w-0 text-right">
              <div
                className={cn(
                  'font-heading font-semibold leading-snug text-ink tabular-nums',
                  r.value.length <= 22 && 'whitespace-nowrap',
                  r.strong ? 'text-[18px]' : 'text-[15px]',
                  r.tone && TONE[r.tone],
                )}
              >
                <Value text={r.value} />
              </div>
              {r.hint && <div className="mt-0.5 text-[12.5px] leading-snug text-gray">{r.hint}</div>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function List({ block }: { block: Extract<AgentBlock, { kind: 'list' }> }) {
  return (
    <div>
      {block.title && <BlockTitle>{block.title}</BlockTitle>}
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {block.items.map((it, i) => (
          <li key={i} className="flex items-start justify-between gap-4 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-[14.5px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">{it.title}</div>
              {it.subtitle && <div className="mt-0.5 text-[12.5px] leading-snug text-gray-dark">{it.subtitle}</div>}
            </div>
            {it.value && (
              <div className={cn('shrink-0 pt-px text-right font-heading text-[14.5px] font-semibold text-ink tabular-nums', it.tone && TONE[it.tone])}>{it.value}</div>
            )}
          </li>
        ))}
        {(block.more ?? 0) > 0 && <li className="px-3.5 py-2 text-[13px] text-gray-dark">yana {block.more} ta</li>}
      </ul>
    </div>
  )
}

export function AnswerView({
  answer,
  time,
  onLink,
}: {
  answer: AgentAnswer
  time?: string
  onLink: (to: string) => void
}) {
  return (
    <div className="min-w-0 flex-1 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-heading text-[16.5px] font-semibold leading-snug text-ink">{answer.title}</h3>
        {time && <span className="shrink-0 text-[12px] text-gray tabular-nums">{time}</span>}
      </div>
      {answer.blocks.map((b, i) => {
        switch (b.kind) {
          case 'text':
            return (
              <p key={i} className="text-[15px] leading-relaxed text-ink/85">
                {b.text}
              </p>
            )
          case 'note':
            return (
              <p key={i} className="flex gap-2 rounded-xl bg-bg px-3 py-2.5 text-[13px] leading-snug text-gray-dark">
                <Info size={15} className="mt-px shrink-0 text-gray" aria-hidden />
                <span>{b.text}</span>
              </p>
            )
          case 'stats':
            return <Stats key={i} block={b} />
          case 'list':
            return <List key={i} block={b} />
          default:
            return null
        }
      })}
      {answer.links.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-0.5">
          {answer.links.map((l) =>
            /^https?:/.test(l.to) ? (
              <a
                key={l.to}
                href={l.to}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-[13.5px] font-semibold text-brand-primary hover:border-brand-primary/40"
              >
                {l.label}
                <ArrowUpRight size={15} aria-hidden />
              </a>
            ) : (
              <button
                key={l.to}
                type="button"
                onClick={() => onLink(l.to)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-[13.5px] font-semibold text-brand-primary hover:border-brand-primary/40"
              >
                {l.label}
                <ArrowUpRight size={15} aria-hidden />
              </button>
            ),
          )}
        </div>
      )}
    </div>
  )
}
