/**
 * DEMO REJIM — `firebase/auth` o'rniga: sotuv menejeri doim tizimga kirgan.
 * Haqiqiy hisobga hech narsa yuborilmaydi.
 */
export const DEMO_EMPLOYEE_ID = 'disp1'

export interface User {
  uid: string
  getIdToken: () => Promise<string>
  getIdTokenResult: (force?: boolean) => Promise<{ claims: Record<string, unknown> }>
}

const demoUser: User = {
  uid: 'demo-dispatcher',
  getIdToken: async () => 'demo-token',
  getIdTokenResult: async () => ({ claims: { employeeId: DEMO_EMPLOYEE_ID, role: 'dispatcher', department: 'dispatcher' } }),
}

export const auth = { currentUser: demoUser as User | null }

export const browserLocalPersistence = {}

export function getAuth() {
  return auth
}

export async function setPersistence() {}

export function onAuthStateChanged(_auth: unknown, callback: (user: User | null) => void) {
  const timer = setTimeout(() => callback(auth.currentUser), 50)
  return () => clearTimeout(timer)
}

export async function signInWithCustomToken() {
  auth.currentUser = demoUser
  return { user: demoUser }
}

export async function signOut() {
  // Demo: chiqib ketmaydi — sahifalarni ko'rish davom etsin.
}
