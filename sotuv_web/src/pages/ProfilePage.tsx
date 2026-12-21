import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, CheckCircle2, Circle, KeyRound, Loader2, Mars, Venus } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { useProfile } from '@/lib/profile-context'
import { describeApiError } from '@/lib/api'
import {
  GENDER_LABEL,
  MAX_AGE,
  MIN_AGE,
  PROFILE_FIELDS,
  PhotoError,
  ageOf,
  loadImage,
  updateMyProfile,
  type Gender,
} from '@/lib/profile'
import { UZ_MONTHS, todayKey } from '@/lib/uz-dates'
import { cn } from '@/lib/utils'
import { Avatar, Card, PageHeader } from '@/components/ui/primitives'
import { ChoiceGroup, Field, Select, TextInput } from '@/components/ui/form'
import { PhotoCropDialog } from '@/components/PhotoCropDialog'
import { useToast } from '@/components/ui/Toast'

const NAME_RE = /^[\p{L}][\p{L}'ʻʼ’`‘\- ]*[\p{L}'ʻʼ’`‘]$/u

function nameError(v: string, label: string): string | null {
  if (!v) return `${label}ni kiriting`
  if (v.length < 2) return `${label} kamida 2 ta harf bo'lsin`
  if (v.length > 40) return `${label} 40 ta belgidan oshmasin`
  if (!NAME_RE.test(v)) return `${label}da faqat harflar bo'lsin`
  return null
}

const clean = (v: string) => v.trim().replace(/\s+/g, ' ')

/** "dilnoza" -> "Dilnoza": har so'zning bosh harfi katta (qolgani o'zgarmaydi). */
const capitalize = (v: string) => clean(v).replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase('uz'))

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

export default function ProfilePage() {
  const { claims } = useAuth()
  const p = useProfile()
  const toast = useToast()
  const fileInput = useRef<HTMLInputElement>(null)
  const [crop, setCrop] = useState<HTMLImageElement | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)

  // --- Forma ---
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [day, setDay] = useState('')
  const [month, setMonth] = useState('')
  const [year, setYear] = useState('')
  const [gender, setGender] = useState<Gender | null>(null)
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  const loadedFor = useRef<string | null>(null)

  // Profil kelganda forma bir marta to'ldiriladi (keyingi jonli yangilanishlar yozilayotganini bosmaydi).
  useEffect(() => {
    if (p.loading || loadedFor.current === claims?.employeeId) return
    loadedFor.current = claims?.employeeId ?? null
    setFirstName(p.profile.firstName ?? '')
    setLastName(p.profile.lastName ?? '')
    if (p.profile.birthDate) {
      const [y, m, d] = p.profile.birthDate.split('-')
      setYear(y)
      setMonth(String(Number(m)))
      setDay(String(Number(d)))
    }
    setGender(p.profile.gender)
  }, [p.loading, p.profile, claims?.employeeId])

  const thisYear = Number(todayKey().slice(0, 4))
  const years = useMemo(() => Array.from({ length: MAX_AGE - MIN_AGE + 1 }, (_, i) => thisYear - MIN_AGE - i), [thisYear])
  const maxDay = year && month ? daysIn(Number(year), Number(month)) : 31

  const birthDate = day && month && year ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}` : null
  const partialDate = !birthDate && (day || month || year)
  const age = birthDate ? ageOf(birthDate) : null

  const errors = {
    firstName: nameError(clean(firstName), 'Ism'),
    lastName: nameError(clean(lastName), 'Familiya'),
    birthDate: partialDate
      ? "Kun, oy va yilni to'liq tanlang"
      : !birthDate
        ? "Tug'ilgan sanani tanlang"
        : age !== null && (age < MIN_AGE || age > MAX_AGE)
          ? `Yosh ${MIN_AGE} dan ${MAX_AGE} gacha bo'lishi kerak`
          : null,
    gender: gender ? null : 'Jinsni tanlang',
  }
  const valid = !errors.firstName && !errors.lastName && !errors.birthDate && !errors.gender
  const dirty =
    clean(firstName) !== (p.profile.firstName ?? '') ||
    clean(lastName) !== (p.profile.lastName ?? '') ||
    birthDate !== p.profile.birthDate ||
    gender !== p.profile.gender

  async function save() {
    setTouched(true)
    setSaveError(null)
    if (!valid) return
    setSaving(true)
    try {
      const f = capitalize(firstName)
      const l = capitalize(lastName)
      await updateMyProfile({ firstName: f, lastName: l, birthDate, gender })
      setFirstName(f)
      setLastName(l)
      setTouched(false)
      setJustSaved(true)
      toast.show("Profil ma'lumotlari saqlandi")
    } catch (e) {
      setSaveError(describeApiError(e))
    } finally {
      setSaving(false)
    }
  }

  async function pickFile(file: File | undefined) {
    if (!file) return
    setPhotoError(null)
    setPhotoBusy(true)
    try {
      setCrop(await loadImage(file))
    } catch (e) {
      setPhotoError(e instanceof PhotoError ? e.message : "Rasmni o'qib bo'lmadi")
    } finally {
      setPhotoBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const doneCount = PROFILE_FIELDS.length - p.missing.length
  const show = (k: keyof typeof errors) => (touched ? errors[k] : null)

  return (
    <div className="mx-auto max-w-5xl px-3 py-4 sm:px-6 sm:py-6">
      <PageHeader title="Profil" subtitle="Shaxsiy ma'lumotlaringiz. Ism-familiya va rasmingiz jamoa bilan taqqoslashda ko'rinadi." />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          {/* Kim ekanligi va rasm */}
          <Card className="p-5 sm:p-6">
            <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
              <button
                onClick={() => fileInput.current?.click()}
                disabled={photoBusy}
                className="group relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-primary/25"
                aria-label={p.photoUrl ? 'Rasmni almashtirish' : 'Rasm yuklash'}
              >
                {p.photoUrl ? (
                  <Avatar name={p.name} src={p.photoUrl} size={112} className="ring-4 ring-surface" />
                ) : (
                  <span className="flex h-28 w-28 flex-col items-center justify-center gap-1 rounded-full border-2 border-dashed border-brand-primary/35 bg-brand-primary/[0.04] text-brand-primary">
                    <Camera size={26} />
                    <span className="text-[11px] font-bold">Rasm qo'shish</span>
                  </span>
                )}
                {p.photoUrl && (
                  <span className="absolute bottom-1 right-1 flex h-9 w-9 items-center justify-center rounded-full bg-brand-primary text-white shadow-md ring-2 ring-surface transition group-hover:bg-brand-primary-dark">
                    {photoBusy ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
                  </span>
                )}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                className="hidden"
                onChange={(e) => void pickFile(e.target.files?.[0])}
              />
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-heading text-2xl font-extrabold text-ink">{p.name || '—'}</h2>
                <p className="mt-0.5 text-sm font-semibold text-gray-dark">
                  Sotuv menejeri
                  {p.profile.birthDate && `, ${ageOf(p.profile.birthDate)} yosh`}
                </p>
                <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-bg px-2.5 py-1 text-xs font-semibold text-gray-dark">
                  <KeyRound size={13} />
                  Kirish nomi: <b className="text-ink">{p.loginName || '—'}</b>
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                  <button
                    onClick={() => fileInput.current?.click()}
                    disabled={photoBusy}
                    className="h-9 rounded-xl border border-border px-3.5 text-sm font-bold text-ink hover:border-brand-primary/40 disabled:opacity-60"
                  >
                    {p.photoUrl ? 'Rasmni almashtirish' : 'Rasm yuklash'}
                  </button>
                </div>
                {photoError && <p className="mt-2 text-xs font-semibold text-danger">{photoError}</p>}
              </div>
            </div>
          </Card>

          {/* Shaxsiy ma'lumotlar */}
          <Card>
            <div className="border-b border-border px-5 py-4 sm:px-6">
              <h2 className="font-heading text-base font-extrabold text-ink">Shaxsiy ma'lumotlar</h2>
              <p className="mt-0.5 text-xs text-gray-dark">Hamma maydonlar majburiy</p>
            </div>
            <form
              className="space-y-5 px-5 py-5 sm:px-6"
              onSubmit={(e) => {
                e.preventDefault()
                void save()
              }}
              noValidate
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Ism" htmlFor="pf-first" error={show('firstName')}>
                  <TextInput
                    id="pf-first"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    onBlur={() => firstName.trim() && setFirstName(capitalize(firstName))}
                    placeholder="Masalan: Dilnoza"
                    autoComplete="given-name"
                    maxLength={40}
                    invalid={!!show('firstName')}
                  />
                </Field>
                <Field label="Familiya" htmlFor="pf-last" error={show('lastName')}>
                  <TextInput
                    id="pf-last"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    onBlur={() => lastName.trim() && setLastName(capitalize(lastName))}
                    placeholder="Masalan: Karimova"
                    autoComplete="family-name"
                    maxLength={40}
                    invalid={!!show('lastName')}
                  />
                </Field>
              </div>

              <Field
                label="Tug'ilgan sana"
                error={show('birthDate')}
                hint={age !== null && !errors.birthDate ? `${age} yosh` : 'Yoshingiz shu sanadan hisoblanadi'}
              >
                <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-2.5">
                  <Select value={day} onChange={(e) => setDay(e.target.value)} aria-label="Kun" invalid={!!show('birthDate') && !day}>
                    <option value="">Kun</option>
                    {Array.from({ length: maxDay }, (_, i) => (
                      <option key={i + 1} value={String(i + 1)}>
                        {i + 1}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={month}
                    onChange={(e) => {
                      const m = e.target.value
                      setMonth(m)
                      if (m && year && Number(day) > daysIn(Number(year), Number(m))) setDay('')
                    }}
                    aria-label="Oy"
                    invalid={!!show('birthDate') && !month}
                  >
                    <option value="">Oy</option>
                    {UZ_MONTHS.map((name, i) => (
                      <option key={name} value={String(i + 1)}>
                        {name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={year}
                    onChange={(e) => {
                      const y = e.target.value
                      setYear(y)
                      if (y && month && Number(day) > daysIn(Number(y), Number(month))) setDay('')
                    }}
                    aria-label="Yil"
                    invalid={!!show('birthDate') && !year}
                  >
                    <option value="">Yil</option>
                    {years.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </Select>
                </div>
              </Field>

              <Field label="Jins" error={show('gender')}>
                <ChoiceGroup<Gender>
                  label="Jins"
                  value={gender}
                  onChange={setGender}
                  options={[
                    { key: 'male', label: GENDER_LABEL.male, icon: Mars },
                    { key: 'female', label: GENDER_LABEL.female, icon: Venus },
                  ]}
                />
              </Field>

              <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5">
                <button
                  type="submit"
                  disabled={saving || (!dirty && !p.missing.some((m) => m !== 'photo'))}
                  className="flex h-11 min-w-[150px] items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-extrabold text-white shadow-sm hover:bg-brand-primary-dark disabled:opacity-50"
                >
                  {saving && <Loader2 size={16} className="animate-spin" />}
                  {saving ? 'Saqlanmoqda' : "Ma'lumotlarni saqlash"}
                </button>
                {justSaved && !dirty && !saving && (
                  <span className="flex items-center gap-1.5 text-xs font-bold text-success">
                    <CheckCircle2 size={14} />
                    Saqlangan
                  </span>
                )}
                {saveError && <span className="text-xs font-semibold text-danger">{saveError}</span>}
              </div>
            </form>
          </Card>
        </div>

        {/* To'liqlik */}
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <Card className="p-5">
            <div className="flex items-center gap-4">
              <CompletionRing done={doneCount} total={PROFILE_FIELDS.length} />
              <div className="min-w-0">
                <p className="font-heading text-base font-extrabold text-ink">{p.complete ? "Profil to'liq" : "Profil to'liq emas"}</p>
                <p className="text-xs text-gray-dark">
                  {p.complete ? "Hamma ma'lumot kiritilgan" : `${PROFILE_FIELDS.length} tadan ${doneCount} tasi kiritilgan`}
                </p>
              </div>
            </div>
            <ul className="mt-4 space-y-2.5">
              {PROFILE_FIELDS.map((f) => {
                const done = !p.missing.includes(f.key)
                return (
                  <li key={f.key} className="flex items-center gap-2.5 text-sm">
                    {done ? <CheckCircle2 size={17} className="shrink-0 text-success" /> : <Circle size={17} className="shrink-0 text-gray" />}
                    <span className={cn(done ? 'text-gray-dark' : 'font-bold text-ink')}>{f.label}</span>
                  </li>
                )
              })}
            </ul>
            <p className="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-gray-dark">
              Kirish nomi va PIN kod o'zgarmaydi — saytga avvalgidek kirasiz. Ularni faqat administrator o'zgartiradi.
            </p>
          </Card>
        </aside>
      </div>

      {crop && (
        <PhotoCropDialog
          image={crop}
          onClose={() => setCrop(null)}
          onSaved={() => {
            setCrop(null)
            toast.show('Profil rasmi saqlandi')
          }}
        />
      )}
    </div>
  )
}

function CompletionRing({ done, total }: { done: number; total: number }) {
  const r = 22
  const c = 2 * Math.PI * r
  const ratio = total ? done / total : 0
  return (
    <svg width={56} height={56} viewBox="0 0 56 56" className="shrink-0" role="img" aria-label={`${total} tadan ${done} tasi`}>
      <circle cx={28} cy={28} r={r} fill="none" stroke="var(--color-border)" strokeWidth={6} />
      <circle
        cx={28}
        cy={28}
        r={r}
        fill="none"
        stroke={ratio === 1 ? 'var(--color-success)' : 'var(--color-brand-primary)'}
        strokeWidth={6}
        strokeLinecap="round"
        strokeDasharray={`${c * ratio} ${c}`}
        transform="rotate(-90 28 28)"
      />
      <text x={28} y={28} dy="0.35em" textAnchor="middle" className="fill-ink text-[13px] font-extrabold">
        {done}/{total}
      </text>
    </svg>
  )
}
