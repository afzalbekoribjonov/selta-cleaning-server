import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle2, Circle, UserRoundPen } from 'lucide-react'
import { useProfile } from '@/lib/profile-context'
import { PROFILE_FIELDS } from '@/lib/profile'
import { Sheet } from '@/components/ui/primitives'

/**
 * Sayt har ochilganda (sahifa yangilanganda ham) bir marta: profil to'liq
 * bo'lmasa "Profilingizni to'ldiring" oynasi. Sayt ichida sahifadan
 * sahifaga o'tganda qayta chiqmaydi — xotiradagi belgi faqat shu ochilish
 * uchun.
 */
let shownThisVisit = false

export function ProfilePrompt() {
  const { loading, complete, missing, name } = useProfile()
  const location = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (loading || complete || shownThisVisit || location.pathname.startsWith('/profil')) return
    // Sahifa chizilib bo'lgach — kirgan zahoti ko'z oldida "sakramasin".
    const t = setTimeout(() => {
      shownThisVisit = true
      setOpen(true)
    }, 700)
    return () => clearTimeout(t)
  }, [loading, complete, location.pathname])

  useEffect(() => {
    if (complete) setOpen(false)
  }, [complete])

  if (!open) return null
  const close = () => setOpen(false)
  return (
    <Sheet
      onClose={close}
      width="max-w-md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={close} className="h-11 rounded-xl px-4 text-sm font-bold text-gray-dark hover:bg-bg">
            Keyinroq
          </button>
          <button
            onClick={() => {
              close()
              navigate('/profil')
            }}
            className="h-11 rounded-xl bg-brand-primary px-5 text-sm font-extrabold text-white shadow-sm hover:bg-brand-primary-dark"
            autoFocus
          >
            Profilni to'ldirish
          </button>
        </div>
      }
    >
      <div className="px-6 pb-2 pt-7 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-accent/35 text-brand-primary-dark">
          <UserRoundPen size={26} />
        </div>
        <h2 className="mt-4 font-heading text-xl font-extrabold text-ink">Profilingizni to'ldiring</h2>
        <p className="mx-auto mt-1.5 max-w-sm text-sm text-gray-dark">
          {name ? `${name}, profilingizda` : 'Profilingizda'} quyidagi ma'lumotlar yetishmayapti. Ism-familiya va rasmingiz
          jamoa bilan taqqoslashda ko'rinadi.
        </p>
      </div>
      <ul className="mx-6 mb-5 mt-4 divide-y divide-border rounded-2xl border border-border">
        {PROFILE_FIELDS.map((f) => {
          const done = !missing.includes(f.key)
          return (
            <li key={f.key} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              {done ? <CheckCircle2 size={18} className="shrink-0 text-success" /> : <Circle size={18} className="shrink-0 text-gray" />}
              <span className={done ? 'text-gray-dark line-through decoration-gray/60' : 'font-bold text-ink'}>{f.label}</span>
              {!done && <span className="ml-auto text-xs font-semibold text-[#B45309]">kiritilmagan</span>}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
