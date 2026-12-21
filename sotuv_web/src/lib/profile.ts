import { doc, onSnapshot } from 'firebase/firestore'
import { db } from './firebase'
import { apiPost } from './api'
import { uploadToImageKit, type UploadAuth } from './imagekit-upload'
import { todayKey } from './uz-dates'

/**
 * Xodimning shaxsiy profili — `employees/{id}.profile` (server:
 * lib/employeeProfile.ts). Kirish nomi (`fullName`) admin belgilaydi va
 * o'zgarmaydi; profilni xodimning o'zi to'ldiradi. O'qish — o'z hujjatiga
 * jonli obuna (firestore.rules: xodim o'z hujjatini o'qiy oladi), yozish —
 * faqat server orqali.
 */
export type Gender = 'male' | 'female'

export interface Profile {
  firstName: string | null
  lastName: string | null
  /** YYYY-MM-DD */
  birthDate: string | null
  gender: Gender | null
  photoUrl: string | null
}

export type ProfileField = 'name' | 'birthDate' | 'gender' | 'photo'

export const PROFILE_FIELDS: { key: ProfileField; label: string }[] = [
  { key: 'name', label: 'Ism va familiya' },
  { key: 'birthDate', label: "Tug'ilgan sana" },
  { key: 'gender', label: 'Jins' },
  { key: 'photo', label: 'Profil rasmi' },
]

export const GENDER_LABEL: Record<Gender, string> = { male: 'Erkak', female: 'Ayol' }

export const MIN_AGE = 16
export const MAX_AGE = 80

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

export function profileOf(employee: Record<string, unknown> | undefined): Profile {
  const raw = (employee?.profile ?? {}) as Record<string, unknown>
  const photo = raw.photo as Record<string, unknown> | null | undefined
  return {
    firstName: str(raw.firstName),
    lastName: str(raw.lastName),
    birthDate: typeof raw.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.birthDate) ? raw.birthDate : null,
    gender: raw.gender === 'male' || raw.gender === 'female' ? raw.gender : null,
    photoUrl: photo && typeof photo.url === 'string' && photo.url ? photo.url : null,
  }
}

export function missingFields(p: Profile): ProfileField[] {
  const out: ProfileField[] = []
  if (!p.firstName || !p.lastName) out.push('name')
  if (!p.birthDate) out.push('birthDate')
  if (!p.gender) out.push('gender')
  if (!p.photoUrl) out.push('photo')
  return out
}

/** To'liq yillar — Toshkent sanasi bo'yicha. */
export function ageOf(birthDate: string, today = todayKey()): number {
  const [by, bm, bd] = birthDate.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

/** "Ism Familiya" yoki (profil to'ldirilmagan bo'lsa) kirish nomi. */
export function displayName(p: Profile, loginName: string | null): string {
  if (p.firstName && p.lastName) return `${p.firstName} ${p.lastName}`
  return loginName ?? ''
}

export interface MyEmployeeDoc {
  loginName: string | null
  profile: Profile
}

export function subscribeMyEmployee(
  employeeId: string,
  callback: (data: MyEmployeeDoc) => void,
  onError?: () => void,
): () => void {
  return onSnapshot(
    doc(db, 'employees', employeeId),
    (snap) => {
      const data = snap.data()
      callback({ loginName: str(data?.fullName), profile: profileOf(data) })
    },
    () => onError?.(),
  )
}

export interface ProfileInput {
  firstName: string
  lastName: string
  birthDate: string | null
  gender: Gender | null
}

export function updateMyProfile(input: ProfileInput) {
  return apiPost<{ ok: true }>('/updateMyProfile', { ...input })
}

// --- Rasm ---------------------------------------------------------------

/** Profil rasmi tomoni (px) — kichik, tez yuklanadi, ekranda aniq ko'rinadi. */
export const AVATAR_SIZE = 512

export class PhotoError extends Error {}

/** Tanlangan faylni o'qib, kesish oynasi uchun rasm sifatida beradi. */
export async function loadImage(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) throw new PhotoError('Faqat rasm faylini tanlang (JPG yoki PNG)')
  if (file.size > 25 * 1024 * 1024) throw new PhotoError('Rasm juda katta — 25 MB dan kichikrog\'ini tanlang')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    if (img.naturalWidth < 64 || img.naturalHeight < 64) throw new PhotoError('Rasm juda kichik — kattaroq rasm tanlang')
    return img
  } catch (e) {
    URL.revokeObjectURL(url)
    if (e instanceof PhotoError) throw e
    throw new PhotoError("Bu rasmni o'qib bo'lmadi — JPG yoki PNG formatdagi rasm tanlang")
  }
}

/** Rasmning tanlangan kvadrat qismi (manba piksellarida). */
export interface CropRect {
  x: number
  y: number
  size: number
}

/** Kesilgan kvadratni AVATAR_SIZE gacha kichraytirib JPEG qiladi. */
export async function renderAvatar(img: HTMLImageElement, crop: CropRect): Promise<Blob> {
  const side = Math.max(1, Math.round(Math.min(AVATAR_SIZE, crop.size)))
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PhotoError("Rasmni tayyorlab bo'lmadi")
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, side, side)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, crop.x, crop.y, crop.size, crop.size, 0, 0, side, side)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
  if (!blob) throw new PhotoError("Rasmni tayyorlab bo'lmadi")
  return blob
}

/** Imzo → ImageKit'ga yuklash → serverda profilga biriktirish. */
export async function uploadProfilePhoto(blob: Blob, onProgress?: (fraction: number) => void): Promise<void> {
  const auth = await apiPost<UploadAuth>('/myProfilePhotoUploadAuth')
  const { fileId } = await uploadToImageKit(auth, blob, onProgress)
  await apiPost('/setMyProfilePhoto', { fileId })
}
