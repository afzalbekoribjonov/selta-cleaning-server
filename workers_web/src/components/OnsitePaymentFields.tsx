import { onsiteDue, parseAmount, shortfallOf, type OnsitePaymentForm, type PayMethod, type ShortfallKind } from '@/lib/onsite-payment'
import { cn } from '@/lib/utils'

const spaced = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const money = (v: number) => `${spaced(v)} so'm`

const METHODS: { key: PayMethod; label: string }[] = [
  { key: 'cash', label: 'Naqd' },
  { key: 'card', label: 'Karta' },
  { key: 'mixed', label: 'Aralash' },
]

const KINDS: { key: ShortfallKind; label: string; hint: string }[] = [
  { key: 'debt', label: 'Qarz qilish', hint: 'Ish bajarildi, pul qarzga qoldi' },
  { key: 'discount', label: 'Skidka qilish', hint: 'Farq chegirma sifatida hisobdan chiqadi' },
]

/** "Yakunlash" oynasidagi majburiy to'lov maydonlari. */
export function OnsitePaymentFields({
  order,
  value,
  onChange,
}: {
  order: { totalPrice: number; prepaidCredit: number }
  value: OnsitePaymentForm
  onChange: (next: OnsitePaymentForm) => void
}) {
  const due = onsiteDue(order)
  const paid = parseAmount(value.amount)
  const shortfall = shortfallOf(value, due)
  const cashPart = parseAmount(value.cash)
  // Summa o'zgarsa kamomad sababi qaytadan tanlanadi.
  const setAmount = (amount: string) => onChange({ ...value, amount, kind: null })

  return (
    <div className="space-y-4">
      {due.amountIsOnlyRecord ? (
        <p className="rounded-xl border border-warning/40 bg-warning-bg px-3 py-2.5 text-xs font-semibold leading-relaxed text-ink">
          Buyurtmada narxli mahsulot yo'q. Avval mahsulotlarni narxi bilan qo'shsangiz, buyurtma summasi hisobotda to'g'ri
          chiqadi.
        </p>
      ) : (
        <div className="space-y-1 text-sm">
          {due.prepaidApplied > 0 && (
            <>
              <Line label="Mahsulotlar" value={money(order.totalPrice)} />
              <Line label="Oldindan to'lov va bonus" value={`−${money(due.prepaidApplied)}`} />
            </>
          )}
          <Line label="To'lanishi kerak" value={money(due.due)} strong />
        </div>
      )}

      <div>
        <label htmlFor="onsite-amount" className="text-sm font-extrabold text-ink">
          Mijozdan olingan summa
        </label>
        <AmountInput id="onsite-amount" value={value.amount} onChange={setAmount} autoFocus />
        {due.due > 0 && paid !== Math.round(due.due) && (
          <button
            type="button"
            onClick={() => setAmount(String(Math.round(due.due)))}
            className="mt-1.5 min-h-10 text-sm font-bold text-brand-primary"
          >
            To'liq summani kiritish
          </button>
        )}
      </div>

      {paid !== null && paid > 0 && (
        <fieldset>
          <legend className="text-sm font-extrabold text-ink">Qanday to'landi?</legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={value.method === m.key}
                onClick={() => onChange({ ...value, method: m.key })}
                className={cn(
                  'h-11 rounded-xl border text-sm font-bold',
                  value.method === m.key
                    ? 'border-brand-primary bg-brand-primary/10 text-brand-primary'
                    : 'border-border text-gray-dark',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
          {value.method === 'mixed' && (
            <div className="mt-3">
              <label htmlFor="onsite-cash" className="text-sm font-bold text-gray-dark">
                Naqd qismi
              </label>
              <AmountInput id="onsite-cash" value={value.cash} onChange={(cash) => onChange({ ...value, cash })} />
              {cashPart !== null && (
                <p className={cn('mt-1.5 text-xs font-bold', cashPart > paid ? 'text-danger' : 'text-gray-dark')}>
                  {cashPart > paid ? 'Naqd qismi olingan summadan katta' : `Karta orqali: ${money(paid - cashPart)}`}
                </p>
              )}
            </div>
          )}
        </fieldset>
      )}

      {shortfall > 0 && (
        <fieldset className="rounded-2xl border border-danger/30 bg-danger-bg p-3.5">
          <Line label="Kam to'landi" value={money(shortfall)} strong />
          <p className="mb-2 mt-2 text-sm font-extrabold text-ink">Farq qayerga ketdi?</p>
          <div className="space-y-2">
            {KINDS.map((k) => (
              <button
                key={k.key}
                type="button"
                aria-pressed={value.kind === k.key}
                onClick={() => onChange({ ...value, kind: k.key })}
                className={cn(
                  'block w-full rounded-xl border bg-surface px-3 py-2.5 text-left',
                  value.kind === k.key ? 'border-brand-primary ring-1 ring-brand-primary' : 'border-border',
                )}
              >
                <span className="block text-sm font-extrabold text-ink">{k.label}</span>
                <span className="block text-xs text-gray-dark">{k.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  )
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-sm font-semibold text-gray-dark">{label}</span>
      <span className={cn('whitespace-nowrap text-ink', strong ? 'text-base font-extrabold' : 'text-sm font-bold')}>
        {value}
      </span>
    </div>
  )
}

function AmountInput({
  id,
  value,
  onChange,
  autoFocus,
}: {
  id: string
  value: string
  onChange: (digits: string) => void
  autoFocus?: boolean
}) {
  const parsed = parseAmount(value)
  return (
    <div className="mt-1.5 flex h-13 items-center rounded-2xl border border-border bg-surface px-4 focus-within:border-brand-primary">
      <input
        id={id}
        autoFocus={autoFocus}
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={parsed === null ? '' : spaced(parsed)}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 9))}
        className="w-full min-w-0 bg-transparent text-xl font-extrabold text-ink outline-none"
      />
      <span className="shrink-0 pl-2 text-sm font-semibold text-gray-dark">so'm</span>
    </div>
  )
}
