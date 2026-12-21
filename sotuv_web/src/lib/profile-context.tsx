import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from './auth-context'
import { displayName, missingFields, subscribeMyEmployee, type MyEmployeeDoc, type Profile, type ProfileField } from './profile'
import { DEFAULT_DAILY_ORDER_LIMIT, subscribeDailyOrderLimit } from './sales-settings'

interface ProfileData {
  loading: boolean
  /** Kirish nomi (admin belgilagan, PIN ro'yxatidagi). */
  loginName: string
  profile: Profile
  /** "Ism Familiya" yoki kirish nomi. */
  name: string
  photoUrl: string | null
  missing: ProfileField[]
  complete: boolean
  /** Kunlik buyurtma rejasi (admin sozlamasi). */
  dailyLimit: number
}

const EMPTY: Profile = { firstName: null, lastName: null, birthDate: null, gender: null, photoUrl: null }
const ProfileContext = createContext<ProfileData | null>(null)

/**
 * Xodimning o'z hujjati va kunlik reja — butun sayt uchun BITTA jonli
 * obuna: profil saqlangan zahoti yon menyu, bosh sahifa va ogohlantirish
 * birdaniga yangilanadi.
 */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const { claims, fullName } = useAuth()
  const employeeId = claims?.employeeId ?? null
  const [doc, setDoc] = useState<{ id: string; data: MyEmployeeDoc } | null>(null)
  const [dailyLimit, setDailyLimit] = useState(DEFAULT_DAILY_ORDER_LIMIT)

  useEffect(() => {
    if (!employeeId) return
    return subscribeMyEmployee(employeeId, (data) => setDoc({ id: employeeId, data }))
  }, [employeeId])

  useEffect(() => subscribeDailyOrderLimit(setDailyLimit), [])

  const value = useMemo<ProfileData>(() => {
    const current = doc && doc.id === employeeId ? doc.data : null
    const profile = current?.profile ?? EMPTY
    const loginName = current?.loginName ?? fullName ?? ''
    const missing = missingFields(profile)
    return {
      loading: current === null,
      loginName,
      profile,
      name: displayName(profile, loginName),
      photoUrl: profile.photoUrl,
      missing,
      complete: missing.length === 0,
      dailyLimit,
    }
  }, [doc, employeeId, fullName, dailyLimit])

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile(): ProfileData {
  const ctx = useContext(ProfileContext)
  if (!ctx) throw new Error('useProfile must be used within ProfileProvider')
  return ctx
}
