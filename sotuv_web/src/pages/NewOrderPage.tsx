import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  UserCheck,
  UserPlus,
  MapPin,
  Home,
  Truck,
  Store,
  Plus,
  X,
  Info,
  Loader2,
  RotateCw,
  Check,
  Circle,
  Ruler,
} from 'lucide-react'
import { TARIFF_CONFIG, TARIFF_ORDER } from '@/lib/status-config'
import { useOrderSources } from '@/hooks/useOrderSources'
import { useAuth } from '@/lib/auth-context'
import { formatUzPhoneInput, phoneDigits } from '@/lib/phone'
import { createOrder } from '@/lib/orders-api'
import { customerProfile, searchOrdersByPhone, type Order } from '@/lib/orders'
import { formatDateUz } from '@/lib/date-utils'
import { addComment } from '@/lib/order-items'
import { describeApiError } from '@/lib/api'
import { groupDigits } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CatalogItemModal, type DraftLine } from '@/components/CatalogItemModal'
import { useToast } from '@/components/ui/Toast'
import { Sheet } from '@/components/ui/primitives'
import { AffixInput, Field, TextArea, TextInput } from '@/components/ui/form'

type ServiceType = 'onsite' | 'pickup' | 'walkin'

const SERVICE_OPTIONS: { key: ServiceType; label: string; hint: string; icon: typeof Home }[] = [
  { key: 'pickup', label: 'Olib kelish', hint: 'Dastavchik olib keladi', icon: Truck },
  { key: 'onsite', label: 'Joyida yuvish', hint: 'Jamoa mijoz uyiga boradi', icon: Home },
  { key: 'walkin', label: "O'zi keldi", hint: "Mijoz do'konga keldi", icon: Store },
]

const money = (v: number) => `${groupDigits(v)} so'm`

/** Telefon bo'yicha mijoz tekshiruvi; `failed` — mijoz yangi ekani ANIQ emas. */
type Lookup =
  | { status: 'idle' }
  | { status: 'loading'; digits: string }
  | { status: 'found'; digits: string; orders: Order[] }
  | { status: 'new'; digits: string }
  | { status: 'failed'; digits: string }

const sameAddress = (a: string, b: string) => {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
  return norm(a) === norm(b)
}

export default function NewOrderPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const toast = useToast()
  const { claims, fullName } = useAuth()
  const { sources } = useOrderSources()

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [location, setLocation] = useState('')
  const [comment, setComment] = useState('')
  const [notedItems, setNotedItems] = useState('')
  const [estimatedPrice, setEstimatedPrice] = useState('')
  const [serviceType, setServiceType] = useState<ServiceType | null>(null)
  const [source, setSource] = useState<string | null>(null)
  const [onsiteTariff, setOnsiteTariff] = useState('standart')
  const [lines, setLines] = useState<DraftLine[]>([])
  const [itemModalOpen, setItemModalOpen] = useState(false)
  const [zeroItemsConfirmOpen, setZeroItemsConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const phoneRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const locationRef = useRef<HTMLTextAreaElement>(null)
  const serviceRef = useRef<HTMLDivElement>(null)

  // --- Telefon bo'yicha mijozni tekshirish ---
  const [lookup, setLookup] = useState<Lookup>({ status: 'idle' })
  // Avtomatik yozilgan qiymatlar: xodim ularni o'zgartirmagan bo'lsa raqam
  // almashganda (boshqa mijoz) tozalanadi, o'zi yozganiga tegilmaydi.
  const [filled, setFilled] = useState<{ name: string | null; location: string | null }>({ name: null, location: null })
  const [gps, setGps] = useState<{ gps: string; location: string } | null>(null)
  // Javobi kelguncha raqam o'zgarsa eski javob tashlab yuboriladi.
  const lookupSeq = useRef(0)

  // GPS faqat manzil u olingan buyurtmadagidek qolsa yuboriladi.
  const effectiveGps = gps && sameAddress(location, gps.location) ? gps.gps : null

  // Mijoz topilganda bo'sh (yoki avvalgi avtomatik) maydonlar to'ldiriladi.
  useEffect(() => {
    if (lookup.status !== 'found') return
    const profile = customerProfile(lookup.orders)
    const untouched = (current: string, prev: string | null) => current.trim() === '' || current === prev
    const fillName = profile.name !== '' && untouched(name, filled.name)
    const fillLocation = profile.location !== '' && untouched(location, filled.location)
    if (fillName) setName(profile.name)
    if (fillLocation) setLocation(profile.location)
    setFilled({ name: fillName ? profile.name : null, location: fillLocation ? profile.location : null })
    setGps(profile.gps)
    // Faqat yangi natija kelganda — maydonlarni xodim keyin o'zi o'zgartiradi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup])

  // Mijozlar sahifasidan "Buyurtma" — /yangi?tel=901234567
  useEffect(() => {
    const tel = params.get('tel')
    if (tel && phoneDigits(tel).slice(-9).length === 9) handlePhoneChange(phoneDigits(tel).slice(-9))
    // Faqat ochilganda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function lookUpCustomer(digits: string) {
    const seq = ++lookupSeq.current
    setLookup({ status: 'loading', digits })
    try {
      const orders = await searchOrdersByPhone(digits)
      if (seq !== lookupSeq.current) return
      setLookup(orders.length > 0 ? { status: 'found', digits, orders } : { status: 'new', digits })
    } catch {
      if (seq === lookupSeq.current) setLookup({ status: 'failed', digits })
    }
  }

  function clearLookup() {
    lookupSeq.current++
    setLookup({ status: 'idle' })
    setFilled({ name: null, location: null })
    setGps(null)
  }

  function handlePhoneChange(raw: string) {
    const formatted = formatUzPhoneInput(raw)
    setPhone(formatted)
    const digits = phoneDigits(formatted)
    const checkedDigits = lookup.status === 'idle' ? null : lookup.digits
    if (checkedDigits === digits) return
    if (checkedDigits !== null) {
      // Boshqa raqam — avvalgi mijoz uchun yozilganlar olib tashlanadi.
      if (filled.name !== null && name === filled.name) setName('')
      if (filled.location !== null && location === filled.location) setLocation('')
      clearLookup()
    }
    if (digits.length === 9) void lookUpCustomer(digits)
  }

  const isPickup = serviceType === 'pickup' || serviceType === 'walkin'
  const isWalkIn = serviceType === 'walkin'
  const itemsTotal = lines.reduce((s, l) => s + l.estimate, 0)
  const unmeasured = lines.filter((l) => l.draft.calcType !== 'fixed' && l.draft.calcType !== 'size' && !l.measure).length
  const estPrice = Number(estimatedPrice.replace(/\D/g, '')) || 0

  const errors = {
    phone: phoneDigits(phone).length !== 9 ? '9 xonali telefon raqam kiriting' : null,
    name: !name.trim() ? 'Mijozning ismini kiriting' : null,
    location: !location.trim() ? 'Manzilni kiriting' : null,
    service: !serviceType ? 'Xizmat turini tanlang' : null,
  }
  const show = (k: keyof typeof errors) => (submitted ? errors[k] : null)
  const customerDone = !errors.phone && !errors.name && !errors.location

  function resetForm() {
    setName('')
    setPhone('')
    setLocation('')
    setComment('')
    setNotedItems('')
    setEstimatedPrice('')
    setServiceType(null)
    setSource(null)
    setOnsiteTariff('standart')
    setLines([])
    setSubmitted(false)
    clearLookup()
  }

  function handleSubmit() {
    setError(null)
    setSubmitted(true)
    const firstInvalid = errors.phone
      ? phoneRef.current
      : errors.name
        ? nameRef.current
        : errors.location
          ? locationRef.current
          : errors.service
            ? serviceRef.current
            : null
    if (firstInvalid) {
      firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' })
      firstInvalid.focus({ preventScroll: true })
      return
    }
    // Mahsulot qo'shish ixtiyoriy — lekin unutmaslik uchun tasdiqlash so'raladi.
    if (isPickup && lines.length === 0) {
      setZeroItemsConfirmOpen(true)
      return
    }
    void doSubmit()
  }

  // Ctrl/Cmd + Enter — buyurtmani qabul qilish.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !saving && !itemModalOpen) {
        e.preventDefault()
        handleSubmit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  async function doSubmit() {
    setError(null)
    setSaving(true)
    try {
      const notedList = notedItems
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      // Mijoz tekshirilgan bo'lsa GPS haqida forma o'zi qaror qiladi;
      // aks holda server eski GPS'ni o'zi topadi.
      const digits = phoneDigits(phone)
      const gpsChecked = (lookup.status === 'found' || lookup.status === 'new') && lookup.digits === digits

      const result = await createOrder({
        customerName: name.trim(),
        phone: `+998${digits}`,
        location: location.trim(),
        serviceType: isPickup ? 'pickup' : 'onsite',
        tariff: isPickup ? undefined : onsiteTariff,
        gpsCoords: gpsChecked ? effectiveGps : undefined,
        items: isPickup ? lines.map((l) => l.draft) : undefined,
        notedItems: isPickup ? undefined : notedList,
        estimatedPrice: isPickup ? undefined : estPrice || undefined,
        source: source ?? undefined,
        walkIn: isWalkIn,
        actorName: fullName ?? undefined,
      })

      const commentText = comment.trim()
      if (commentText && claims) {
        await addComment(result.orderId, claims.employeeId, fullName ?? 'Xodim', commentText)
      }

      resetForm()
      toast.show(`Buyurtma #${result.orderNumber} qabul qilindi`)
      navigate(`/buyurtmalar?b=${result.orderId}`)
    } catch (e) {
      setError(describeApiError(e))
      setSaving(false)
    }
  }

  const serviceInfo = SERVICE_OPTIONS.find((o) => o.key === serviceType)
  const checklist: { label: string; done: boolean }[] = [
    { label: 'Telefon raqam', done: !errors.phone },
    { label: 'Mijoz ismi', done: !errors.name },
    { label: 'Manzil', done: !errors.location },
    { label: 'Xizmat turi', done: !errors.service },
  ]

  return (
    <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-5">
        <h1 className="font-heading text-xl font-extrabold text-ink sm:text-2xl">Yangi buyurtma</h1>
        <p className="mt-1 text-sm text-gray-dark">Telefon raqamdan boshlang — avval kelgan mijozning ma'lumotlari o'zi to'ldiriladi</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-5">
          {/* 1. Mijoz */}
          <Section step={1} title="Mijoz" done={customerDone}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Telefon raqam" htmlFor="no-phone" error={show('phone')}>
                <AffixInput
                  ref={phoneRef}
                  id="no-phone"
                  value={phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="90 123 45 67"
                  autoFocus
                  prefix="+998"
                  suffix={lookup.status === 'loading' ? <Loader2 size={16} className="animate-spin" aria-label="Tekshirilmoqda" /> : undefined}
                  invalid={!!show('phone')}
                />
              </Field>
              <Field label="Ism familiya" htmlFor="no-name" error={show('name')}>
                <TextInput
                  ref={nameRef}
                  id="no-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mijozning to'liq ismi"
                  autoComplete="off"
                  invalid={!!show('name')}
                />
              </Field>
            </div>

            <LookupResult lookup={lookup} onRetry={(digits) => void lookUpCustomer(digits)} />

            <Field label="Manzil" htmlFor="no-location" error={show('location')} className="mt-4">
              <TextArea
                ref={locationRef}
                id="no-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                rows={2}
                className="min-h-[72px]"
                placeholder="Ko'cha, uy, mo'ljal"
                invalid={!!show('location')}
              />
            </Field>
            {effectiveGps && (
              <div className="mt-2.5 flex items-center gap-2.5 rounded-xl bg-info-bg py-1.5 pl-3.5 pr-1.5">
                <MapPin size={15} className="shrink-0 text-info" />
                <p className="min-w-0 flex-1 truncate text-xs font-bold text-ink">GPS joylashuv avvalgi buyurtmadan olindi</p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${effectiveGps}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-extrabold text-info hover:bg-info/10"
                >
                  Xaritada
                </a>
                <button onClick={() => setGps(null)} aria-label="GPS ni olib tashlash" className="shrink-0 rounded-lg p-1.5 text-gray-dark hover:bg-surface">
                  <X size={14} />
                </button>
              </div>
            )}
          </Section>

          {/* 2. Xizmat turi */}
          <Section step={2} title="Xizmat turi" done={!errors.service}>
            <div ref={serviceRef} tabIndex={-1} role="radiogroup" aria-label="Xizmat turi" className="grid grid-cols-3 gap-2.5 outline-none sm:gap-3">
              {SERVICE_OPTIONS.map((opt) => {
                const selected = serviceType === opt.key
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setServiceType(opt.key)}
                    className={cn(
                      'group flex flex-col items-center gap-2 rounded-2xl border-[1.5px] px-2 py-4 text-center transition-colors sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:text-left',
                      selected ? 'border-brand-primary bg-brand-primary/[0.06]' : 'border-border bg-surface hover:border-brand-primary/35',
                      show('service') && 'border-danger/60',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors',
                        selected ? 'bg-brand-primary text-white' : 'bg-bg text-gray-dark group-hover:text-brand-primary',
                      )}
                    >
                      <opt.icon size={21} />
                    </span>
                    <span className="min-w-0">
                      <span className={cn('block text-sm font-extrabold', selected ? 'text-brand-primary' : 'text-ink')}>{opt.label}</span>
                      <span className="hidden text-xs text-gray-dark sm:block">{opt.hint}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {show('service') && <p className="mt-2 text-xs font-semibold text-danger">{errors.service}</p>}
            {isWalkIn && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-brand-accent/15 px-4 py-3">
                <Info size={16} className="mt-0.5 shrink-0 text-brand-primary-dark" />
                <p className="text-xs font-semibold leading-relaxed text-ink">
                  Mijoz do'konga o'zi keldi — buyurtma dastavchiklarga ko'rinmaydi, to'g'ridan-to'g'ri ishchilar navbatiga (Kutilmoqda)
                  tushadi.
                </p>
              </div>
            )}
          </Section>

          {/* 3. Tafsilotlar */}
          {serviceType === 'onsite' && (
            <Section step={3} title="Joyida yuvish tafsilotlari" done>
              <Field label="Tarif">
                <TariffPicker value={onsiteTariff} onChange={setOnsiteTariff} />
              </Field>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Mahsulotlar" optional htmlFor="no-noted" hint="Vergul bilan ajrating. Jamoa joyida aniqlashtiradi.">
                  <TextInput id="no-noted" value={notedItems} onChange={(e) => setNotedItems(e.target.value)} placeholder="Gilam, Parda, Yakandoz" />
                </Field>
                <Field label="Taxminiy summa" optional htmlFor="no-est" hint="Mijozga aytilgan taxminiy narx">
                  <AffixInput
                    id="no-est"
                    value={estPrice ? groupDigits(estPrice) : ''}
                    onChange={(e) => setEstimatedPrice(e.target.value.replace(/\D/g, ''))}
                    inputMode="numeric"
                    placeholder="0"
                    suffix="so'm"
                  />
                </Field>
              </div>
            </Section>
          )}

          {isPickup && (
            <Section
              step={3}
              title="Mahsulotlar"
              hint={lines.length ? `${lines.length} ta mahsulot` : "Ixtiyoriy — keyin ham qo'shish mumkin"}
              done={lines.length > 0}
              action={
                lines.length > 0 && (
                  <button
                    onClick={() => setItemModalOpen(true)}
                    className="flex h-9 items-center gap-1.5 rounded-xl bg-brand-primary/10 px-3 text-xs font-extrabold text-brand-primary hover:bg-brand-primary/15"
                  >
                    <Plus size={14} />
                    Mahsulot qo'shish
                  </button>
                )
              }
            >
              {lines.length === 0 ? (
                <button
                  onClick={() => setItemModalOpen(true)}
                  className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border py-8 text-gray-dark transition-colors hover:border-brand-primary/40 hover:text-brand-primary"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-primary/10 text-brand-primary">
                    <Plus size={20} />
                  </span>
                  <span className="text-sm font-bold">Mahsulot qo'shish</span>
                  <span className="text-xs">Gilam, parda, ko'rpa va boshqalar</span>
                </button>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {lines.map((l, i) => {
                    const t = l.draft.tariff ? TARIFF_CONFIG[l.draft.tariff] : null
                    const needsMeasure = l.draft.calcType !== 'fixed' && l.draft.calcType !== 'size' && !l.measure
                    return (
                      <li key={i} className="flex items-center gap-3 bg-surface px-3 py-2.5 sm:px-4">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-bg text-xs font-extrabold tabular-nums text-gray-dark">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink">
                            <span className="truncate">{l.draft.name}</span>
                            {t && (
                              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-gray-dark">
                                <span className="h-2 w-2 rounded-full" style={{ background: t.color }} aria-hidden />
                                {t.label}
                              </span>
                            )}
                          </p>
                          <p className={cn('truncate text-xs', needsMeasure ? 'flex items-center gap-1 font-semibold text-[#B45309]' : 'text-gray-dark')}>
                            {needsMeasure ? (
                              <>
                                <Ruler size={12} /> O'lchov sexda kiritiladi
                              </>
                            ) : (
                              (l.measure ?? "Qo'lda kiritilgan narx")
                            )}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold tabular-nums text-ink">{needsMeasure ? '—' : money(l.estimate)}</span>
                        <button
                          onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}
                          className="shrink-0 rounded-lg p-1.5 text-gray-dark transition-colors hover:bg-danger-bg hover:text-danger"
                          aria-label={`${l.draft.name} — olib tashlash`}
                        >
                          <X size={16} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Section>
          )}

          {/* 4. Qo'shimcha */}
          <Section step={serviceType ? 4 : 3} title="Qo'shimcha" hint="Ixtiyoriy" done={!!source || !!comment.trim()}>
            {sources.length > 0 && (
              <Field label="Manba" hint="Mijoz biz haqimizda qayerdan bildi — marketing statistikasi uchun" className="mb-5">
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Manba">
                  {sources.map((s) => {
                    const active = source === s.id
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSource(active ? null : s.id)}
                        className={cn(
                          'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-xs font-bold transition-colors',
                          active ? 'border-transparent text-white shadow-sm' : 'border-border bg-surface text-ink hover:border-brand-primary/40',
                        )}
                        style={active ? { background: s.color } : undefined}
                      >
                        {!active && <span className="h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden />}
                        {s.name}
                      </button>
                    )
                  })}
                </div>
              </Field>
            )}
            <Field label="Izoh" htmlFor="no-comment" hint="Jamoa uchun eslatma: qachon uyda, domofon, maxsus talablar">
              <TextArea id="no-comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} className="min-h-[72px]" placeholder="Masalan: kechki 18:00 dan keyin uyda" />
            </Field>
          </Section>
        </div>

        {/* Xulosa */}
        <aside className="lg:sticky lg:top-6">
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-md">
            <div className="bg-brand-primary px-5 py-4 text-white">
              <p className="text-xs font-semibold text-white/70">Buyurtma xulosasi</p>
              <p className="mt-0.5 truncate font-heading text-lg font-extrabold">{name.trim() || 'Yangi mijoz'}</p>
              <p className="text-sm text-white/80">{phone ? `+998 ${phone}` : 'Telefon kiritilmagan'}</p>
            </div>

            <div className="p-5">
              <ul className="space-y-2">
                {checklist.map((c) => (
                  <li key={c.label} className="flex items-center gap-2.5 text-sm">
                    {c.done ? <Check size={16} className="shrink-0 text-success" /> : <Circle size={16} className="shrink-0 text-gray" />}
                    <span className={c.done ? 'text-ink' : 'text-gray-dark'}>{c.label}</span>
                    {c.label === 'Xizmat turi' && serviceInfo && <span className="ml-auto text-xs font-bold text-ink">{serviceInfo.label}</span>}
                  </li>
                ))}
              </ul>

              {isPickup && (
                <div className="mt-4 space-y-1.5 border-t border-dashed border-border pt-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-dark">Mahsulotlar</span>
                    <span className="font-bold text-ink">{lines.length} ta</span>
                  </div>
                  {unmeasured > 0 && (
                    <div className="flex justify-between text-xs">
                      <span className="text-[#B45309]">O'lchanmagan</span>
                      <span className="font-bold text-[#B45309]">{unmeasured} ta</span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="font-bold text-ink">Taxminiy summa</span>
                    <span className="font-heading text-xl font-extrabold text-brand-primary">{money(itemsTotal)}</span>
                  </div>
                </div>
              )}
              {serviceType === 'onsite' && (
                <div className="mt-4 space-y-1.5 border-t border-dashed border-border pt-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-dark">Tarif</span>
                    <span className="font-bold text-ink">{TARIFF_CONFIG[onsiteTariff]?.label}</span>
                  </div>
                  {estPrice > 0 && (
                    <div className="flex items-baseline justify-between pt-1">
                      <span className="font-bold text-ink">Taxminiy summa</span>
                      <span className="font-heading text-xl font-extrabold text-brand-primary">{money(estPrice)}</span>
                    </div>
                  )}
                </div>
              )}

              {error && <p className="mt-4 rounded-xl bg-danger-bg px-3 py-2 text-xs font-bold text-danger" role="alert">{error}</p>}

              <button
                onClick={handleSubmit}
                disabled={saving}
                className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-primary text-sm font-extrabold text-white shadow-sm transition hover:bg-brand-primary-dark active:scale-[0.99] disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Saqlanmoqda
                  </>
                ) : (
                  'Buyurtmani qabul qilish'
                )}
              </button>
              <p className="mt-2 hidden text-center text-[11px] text-gray-dark lg:block">
                Tezkor: <kbd className="rounded border border-border bg-bg px-1 font-sans">Ctrl</kbd> + <kbd className="rounded border border-border bg-bg px-1 font-sans">Enter</kbd>
              </p>
              {isPickup && lines.length > 0 && (
                <p className="mt-3 text-[11px] leading-relaxed text-gray-dark">Narx taxminiy — aniq narx o'lchovdan keyin katalog bo'yicha hisoblanadi.</p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {itemModalOpen && <CatalogItemModal onClose={() => setItemModalOpen(false)} onAdd={(line) => setLines((prev) => [...prev, line])} />}

      {zeroItemsConfirmOpen && (
        <Sheet
          onClose={() => setZeroItemsConfirmOpen(false)}
          title="Mahsulot qo'shilmagan"
          width="max-w-sm"
          footer={
            <div className="flex flex-col-reverse gap-2 min-[400px]:flex-row">
              <button
                onClick={() => {
                  setZeroItemsConfirmOpen(false)
                  setItemModalOpen(true)
                }}
                className="h-11 shrink-0 rounded-xl border border-border px-4 text-sm font-bold text-ink hover:bg-bg min-[400px]:flex-1"
              >
                Mahsulot qo'shish
              </button>
              <button
                onClick={() => {
                  setZeroItemsConfirmOpen(false)
                  void doSubmit()
                }}
                className="h-11 shrink-0 rounded-xl bg-brand-primary px-4 text-sm font-extrabold text-white hover:bg-brand-primary-dark min-[400px]:flex-1"
              >
                Mahsulotsiz qabul qilish
              </button>
            </div>
          }
        >
          <p className="px-5 py-4 text-sm text-gray-dark">
            Buyurtmaga hali mahsulot qo'shilmagan. Mahsulotlarni keyin dastavchik yoki sex ham qo'shishi mumkin.
          </p>
        </Sheet>
      )}
    </div>
  )
}

function TariffPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Tarif">
      {TARIFF_ORDER.map((key) => {
        const info = TARIFF_CONFIG[key]
        const selected = value === key
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(key)}
            className={cn(
              'flex h-14 flex-col justify-center rounded-xl border-[1.5px] px-3.5 text-left transition-colors',
              selected ? 'border-transparent text-white shadow-sm' : 'border-border bg-surface hover:border-brand-primary/30',
            )}
            style={selected ? { background: info.color } : undefined}
          >
            <span className="flex items-center gap-1.5 text-sm font-extrabold">
              {!selected && <span className="h-2.5 w-2.5 rounded-full" style={{ background: info.color }} aria-hidden />}
              <span className={selected ? 'text-white' : 'text-ink'}>{info.label}</span>
            </span>
            <span className={cn('text-xs', selected ? 'text-white/85' : 'text-gray-dark')}>{info.days}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Telefon maydoni ostidagi natija: "Bu mijozga oldin ham xizmat ko'rsatilgan" va h.k. */
function LookupResult({ lookup, onRetry }: { lookup: Lookup; onRetry: (digits: string) => void }) {
  if (lookup.status === 'found') {
    const { orders, digits } = lookup
    const last = orders[0].createdAt
    const lastLabel = last.getFullYear() === new Date().getFullYear() ? formatDateUz(last) : `${formatDateUz(last)} ${last.getFullYear()}`
    const active = orders.filter((o) => o.status !== 'done').length
    const details = [`${orders.length} ta buyurtma`, `oxirgisi ${lastLabel}`, ...(active > 0 ? [`${active} tasi faol`] : [])].join(', ')
    return (
      <div className="mt-4 flex items-center gap-3 rounded-xl border border-success/35 bg-success-bg px-4 py-3">
        <UserCheck size={18} className="shrink-0 text-success" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-ink">Bu mijozga oldin ham xizmat ko'rsatilgan</p>
          <p className="truncate text-xs font-semibold text-gray-dark">{details}</p>
        </div>
        <a
          href={`/mijozlar?tel=${digits}`}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-extrabold text-brand-primary hover:bg-brand-primary/10"
        >
          Ko'rish
        </a>
      </div>
    )
  }
  if (lookup.status === 'new') {
    return (
      <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-gray-dark">
        <UserPlus size={14} className="shrink-0" />
        Yangi mijoz — avval buyurtma bermagan
      </p>
    )
  }
  if (lookup.status === 'failed') {
    return (
      <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-gray-dark">
        Mijozni tekshirib bo'lmadi
        <button onClick={() => onRetry(lookup.digits)} className="inline-flex items-center gap-1 font-extrabold text-brand-primary hover:underline">
          <RotateCw size={12} />
          Qayta tekshirish
        </button>
      </p>
    )
  }
  return null
}

/** Formaning bir qadami: raqam (bajarilganda — belgi), sarlavha, izoh. */
function Section({
  step,
  title,
  hint,
  action,
  done,
  children,
}: {
  step: number
  title: string
  hint?: string
  action?: ReactNode
  done?: boolean
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface shadow-sm">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3.5 sm:px-6">
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold',
            done ? 'bg-success text-white' : 'bg-brand-primary/10 text-brand-primary',
          )}
          aria-hidden
        >
          {done ? <Check size={14} strokeWidth={3} /> : step}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-[15px] font-extrabold text-ink">{title}</h2>
          {hint && <p className="text-xs text-gray-dark">{hint}</p>}
        </div>
        {action}
      </header>
      <div className="px-4 py-5 sm:px-6">{children}</div>
    </section>
  )
}
