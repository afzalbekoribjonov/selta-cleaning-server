import { useMemo, useState } from 'react'
import { ArrowLeft, Minus, PencilLine, Plus } from 'lucide-react'
import { TARIFF_CONFIG, TARIFF_ORDER } from '@/lib/status-config'
import { useProducts, useConditionSurcharges } from '@/hooks/useProducts'
import { priceFor, appliesToTariff, percentFor, CALC_TYPE_LABELS, type Product } from '@/lib/products'
import type { CatalogItemDraft } from '@/lib/order-items'
import { formatAmount, groupDigits } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Sheet } from '@/components/ui/primitives'
import { AffixInput, Field, TextInput } from '@/components/ui/form'

const CONDITIONS: { key: string | null; label: string }[] = [
  { key: null, label: 'Yaxshi' },
  { key: 'average', label: "O'rtacha" },
  { key: 'bad', label: 'Yomon' },
  { key: 'veryBad', label: 'Juda yomon' },
]

/** Qo'shilgan mahsulot + ro'yxatda ko'rsatish uchun taxminiy narx va o'lchov matni. */
export interface DraftLine {
  draft: CatalogItemDraft
  /** Taxminiy narx — haqiqiy narxni server katalogdan qayta hisoblaydi. */
  estimate: number
  /** "2 × 3 m = 6 m²", "5 kg", "Katta" … yoki null (o'lchov sexda kiritiladi). */
  measure: string | null
}

interface Props {
  onClose: () => void
  onAdd: (line: DraftLine) => void
}

const num = (v: string) => parseFloat(v.replace(',', '.')) || 0
/** Faqat raqam, vergul va nuqta. */
const decimalInput = (v: string) => v.replace(/[^\d.,]/g, '')

/**
 * Yangi buyurtmaga mahsulot qo'shish (buyurtma hali yaratilmagan — mahalliy
 * ro'yxatga). mobile new_order_tab.dart:openDraftItemSheet bilan bir xil
 * maydonlar. Narx bu yerda faqat TAXMINIY ko'rsatiladi — server katalogdan
 * o'zi hisoblaydi (qo'lda kiritilgan mahsulotdan tashqari).
 *
 * "Qo'shib, yana" — ketma-ket bir nechta mahsulot kiritish uchun: tarif
 * saqlanadi, qolgan maydonlar tozalanadi.
 */
export function CatalogItemModal({ onClose, onAdd }: Props) {
  const { products, loading } = useProducts()
  const surcharges = useConditionSurcharges()

  const [tariff, setTariff] = useState('standart')
  const [product, setProduct] = useState<Product | null>(null)
  const [customMode, setCustomMode] = useState(false)
  const [name, setName] = useState('')
  const [customPrice, setCustomPrice] = useState('')
  const [width, setWidth] = useState('')
  const [height, setHeight] = useState('')
  const [directArea, setDirectArea] = useState('')
  const [sqmDirect, setSqmDirect] = useState(false)
  const [qty, setQty] = useState('1')
  const [sizeVariant, setSizeVariant] = useState<'small' | 'large'>('small')
  const [condition, setCondition] = useState<string | null>(null)
  const [added, setAdded] = useState(0)

  const filtered = useMemo(() => products.filter((p) => appliesToTariff(p, tariff)), [products, tariff])
  const calc = product?.calcType
  const tp = product ? priceFor(product, tariff) : null

  const measured = (): number => {
    if (calc === 'sqm') return sqmDirect ? num(directArea) : Math.round(num(width) * num(height) * 100) / 100
    return num(qty)
  }

  const estimate = (): number => {
    if (customMode || !product || !tp) return num(customPrice)
    const base = calc === 'size' ? ((sizeVariant === 'large' ? tp.largePrice : tp.smallPrice) ?? 0) : (tp.unitPrice ?? 0) * measured()
    return Math.round(base * (1 + percentFor(surcharges, condition) / 100))
  }

  const measureLabel = (): string | null => {
    if (customMode || !product) return null
    if (calc === 'size') return sizeVariant === 'large' ? 'Katta' : 'Kichik'
    const q = measured()
    if (q <= 0) return null
    if (calc === 'sqm') return sqmDirect ? `${formatAmount(q)} m²` : `${formatAmount(num(width))} × ${formatAmount(num(height))} m = ${formatAmount(q)} m²`
    if (calc === 'count') return `${formatAmount(q)} dona`
    return `${formatAmount(q)} ${CALC_TYPE_LABELS[calc!]}`
  }

  const canAdd = customMode ? name.trim().length > 0 && num(customPrice) > 0 : product !== null

  function buildDraft(): CatalogItemDraft {
    const finalName = name.trim() || product?.name || 'Mahsulot'
    if (customMode || !product) {
      return { name: finalName, calcType: 'fixed', tariff, price: num(customPrice) }
    }
    return {
      name: finalName,
      productId: product.id,
      calcType: product.calcType,
      tariff,
      width: calc === 'sqm' && !sqmDirect ? num(width) || undefined : undefined,
      height: calc === 'sqm' && !sqmDirect ? num(height) || undefined : undefined,
      qty: calc === 'size' ? undefined : measured(),
      sizeVariant: calc === 'size' ? sizeVariant : undefined,
      condition: condition ?? undefined,
    }
  }

  function reset() {
    setProduct(null)
    setName('')
    setCustomPrice('')
    setWidth('')
    setHeight('')
    setDirectArea('')
    setQty('1')
    setSizeVariant('small')
    setCondition(null)
  }

  function add(more: boolean) {
    if (!canAdd) return
    onAdd({ draft: buildDraft(), estimate: estimate(), measure: measureLabel() })
    if (more) {
      reset()
      setAdded((n) => n + 1)
    } else onClose()
  }

  function pick(p: Product) {
    setProduct(p)
    setName(p.name)
    setCondition(null)
    setQty('1')
    setWidth('')
    setHeight('')
    setDirectArea('')
  }

  const price = estimate()

  return (
    <Sheet
      onClose={onClose}
      title="Mahsulot qo'shish"
      subtitle={added > 0 ? `Shu oynadan ${added} ta mahsulot qo'shildi` : 'Tarif, mahsulot va o\'lchovni tanlang'}
      width="max-w-xl"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto min-w-0">
            <p className="text-xs font-semibold text-gray-dark">Taxminiy narx</p>
            <p className="font-heading text-lg font-extrabold text-brand-primary">{groupDigits(price)} so'm</p>
          </div>
          <button
            onClick={() => add(true)}
            disabled={!canAdd}
            className="h-11 rounded-xl border border-border px-4 text-sm font-bold text-ink hover:border-brand-primary/40 disabled:opacity-40"
          >
            Qo'shib, yana
          </button>
          <button
            onClick={() => add(false)}
            disabled={!canAdd}
            className="h-11 rounded-xl bg-brand-primary px-5 text-sm font-extrabold text-white shadow-sm hover:bg-brand-primary-dark disabled:opacity-40"
          >
            Qo'shish
          </button>
        </div>
      }
    >
      <div className="space-y-6 px-5 py-5 sm:px-6">
        <Field label="Tarif" hint="Har bir mahsulot o'z tarifiga ega bo'ladi">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Tarif">
            {TARIFF_ORDER.map((key) => {
              const info = TARIFF_CONFIG[key]
              const selected = tariff === key
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setTariff(key)
                    if (product && !appliesToTariff(product, key)) setProduct(null)
                  }}
                  className={cn(
                    'flex min-h-[52px] flex-col justify-center gap-0.5 rounded-xl border-[1.5px] px-3 py-2 text-left transition-colors',
                    selected ? 'border-transparent text-white shadow-sm' : 'border-border bg-surface text-ink hover:border-brand-primary/30',
                  )}
                  style={selected ? { background: info.color } : undefined}
                >
                  <span className="truncate text-sm font-bold">{info.label}</span>
                  <span className={cn('flex items-center gap-1.5 text-[11px] font-semibold', selected ? 'text-white/85' : 'text-gray-dark')}>
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: selected ? 'white' : info.color }} />
                    {info.days.replace('kunlik', 'kun')}
                  </span>
                </button>
              )
            })}
          </div>
        </Field>

        {!customMode ? (
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-bold text-ink">Mahsulot</span>
              <button
                type="button"
                onClick={() => {
                  setCustomMode(true)
                  setProduct(null)
                  setName('')
                }}
                className="flex items-center gap-1 text-xs font-bold text-brand-primary hover:underline"
              >
                <PencilLine size={13} />
                Katalogda yo'q — qo'lda kiritish
              </button>
            </div>
            {loading ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-bg" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <p className="rounded-xl bg-bg px-4 py-3 text-sm text-gray-dark">
                {products.length === 0 ? "Katalogda hali mahsulot yo'q" : "Bu tarif uchun katalogda mahsulot yo'q"}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Mahsulot">
                {filtered.map((p) => {
                  const selected = product?.id === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => pick(p)}
                      className={cn(
                        'flex min-h-14 flex-col justify-center rounded-xl border-[1.5px] px-3 py-2 text-left transition-colors',
                        selected ? 'border-brand-primary bg-brand-primary/[0.06]' : 'border-border bg-surface hover:border-brand-primary/30',
                      )}
                    >
                      <span className={cn('truncate text-sm font-bold', selected ? 'text-brand-primary' : 'text-ink')}>{p.name}</span>
                      <span className="text-[11px] font-semibold text-gray-dark">{CALC_TYPE_LABELS[p.calcType]} bo'yicha</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setCustomMode(false)
                setName('')
                setCustomPrice('')
              }}
              className="flex items-center gap-1 text-xs font-bold text-brand-primary hover:underline"
            >
              <ArrowLeft size={13} />
              Katalogdan tanlash
            </button>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Nomi" htmlFor="ci-name">
                <TextInput id="ci-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Kreslo qopqog'i" autoFocus />
              </Field>
              <Field label="Narx" htmlFor="ci-price">
                <AffixInput
                  id="ci-price"
                  value={customPrice ? groupDigits(Number(customPrice.replace(/\D/g, '')) || 0) : ''}
                  onChange={(e) => setCustomPrice(e.target.value.replace(/\D/g, ''))}
                  inputMode="numeric"
                  placeholder="0"
                  suffix="so'm"
                />
              </Field>
            </div>
          </div>
        )}

        {product && tp && (
          <>
            {calc === 'sqm' ? (
              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-bold text-ink">O'lcham</span>
                  <button type="button" onClick={() => setSqmDirect(!sqmDirect)} className="text-xs font-bold text-brand-primary hover:underline">
                    {sqmDirect ? "Eni va bo'yini kiritish" : "Maydonni (m²) kiritish"}
                  </button>
                </div>
                {sqmDirect ? (
                  <AffixInput value={directArea} onChange={(e) => setDirectArea(decimalInput(e.target.value))} inputMode="decimal" placeholder="0" suffix="m²" aria-label="Maydon" />
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <AffixInput value={width} onChange={(e) => setWidth(decimalInput(e.target.value))} inputMode="decimal" placeholder="Eni" suffix="m" aria-label="Eni (metr)" />
                    <AffixInput value={height} onChange={(e) => setHeight(decimalInput(e.target.value))} inputMode="decimal" placeholder="Bo'yi" suffix="m" aria-label="Bo'yi (metr)" />
                  </div>
                )}
                <p className="mt-1.5 text-xs text-gray-dark">
                  {measured() > 0 ? (
                    <>
                      {formatAmount(measured())} m² × {groupDigits(tp.unitPrice ?? 0)} so'm
                    </>
                  ) : (
                    "Bo'sh qoldirsa ham bo'ladi — o'lchov sexda kiritiladi"
                  )}
                </p>
              </div>
            ) : calc === 'size' ? (
              <Field label="Hajmi">
                <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Hajmi">
                  {(['small', 'large'] as const).map((v) => {
                    const selected = sizeVariant === v
                    return (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setSizeVariant(v)}
                        className={cn(
                          'flex h-14 flex-col items-start justify-center rounded-xl border-[1.5px] px-3.5 text-left transition-colors',
                          selected ? 'border-brand-primary bg-brand-primary/[0.06]' : 'border-border bg-surface hover:border-brand-primary/30',
                        )}
                      >
                        <span className={cn('text-sm font-extrabold', selected ? 'text-brand-primary' : 'text-ink')}>{v === 'small' ? 'Kichik' : 'Katta'}</span>
                        <span className="text-xs text-gray-dark">{groupDigits((v === 'small' ? tp.smallPrice : tp.largePrice) ?? 0)} so'm</span>
                      </button>
                    )
                  })}
                </div>
              </Field>
            ) : (
              <Field
                label={calc === 'meter' ? 'Uzunligi' : calc === 'kg' ? "Og'irligi" : 'Soni'}
                hint={`${CALC_TYPE_LABELS[calc!]} narxi: ${groupDigits(tp.unitPrice ?? 0)} so'm`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQty(String(Math.max(0, Math.round((num(qty) - (calc === 'count' ? 1 : 0.5)) * 100) / 100)))}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border text-brand-primary hover:bg-brand-primary/5"
                    aria-label="Kamaytirish"
                  >
                    <Minus size={16} />
                  </button>
                  <AffixInput
                    value={qty}
                    onChange={(e) => setQty(calc === 'count' ? e.target.value.replace(/\D/g, '') : decimalInput(e.target.value))}
                    inputMode={calc === 'count' ? 'numeric' : 'decimal'}
                    suffix={calc === 'count' ? 'dona' : CALC_TYPE_LABELS[calc!]}
                    className="max-w-[180px]"
                    inputClassName="text-center font-bold"
                    aria-label="Miqdor"
                  />
                  <button
                    type="button"
                    onClick={() => setQty(String(Math.round((num(qty) + (calc === 'count' ? 1 : 0.5)) * 100) / 100))}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border text-brand-primary hover:bg-brand-primary/5"
                    aria-label="Ko'paytirish"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </Field>
            )}

            <Field label="Holati" hint="Ifloslanish darajasi — narxga ustama qo'shadi">
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Holati">
                {CONDITIONS.map((c) => {
                  const percent = percentFor(surcharges, c.key)
                  const selected = condition === c.key
                  return (
                    <button
                      key={c.key ?? 'good'}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setCondition(c.key)}
                      className={cn(
                        'h-9 rounded-full border px-3.5 text-xs font-bold transition-colors',
                        selected ? 'border-brand-primary bg-brand-primary text-white' : 'border-border bg-surface text-ink hover:border-brand-primary/40',
                      )}
                    >
                      {c.label}
                      {percent > 0 && <span className={selected ? 'text-white/80' : 'text-gray-dark'}> +{percent}%</span>}
                    </button>
                  )
                })}
              </div>
            </Field>

            <Field label="Nomi" hint="Kerak bo'lsa aniqlashtiring, masalan: Gilam (zal)" htmlFor="ci-pname">
              <TextInput id="ci-pname" value={name} onChange={(e) => setName(e.target.value)} placeholder={product.name} />
            </Field>
          </>
        )}
      </div>
    </Sheet>
  )
}
