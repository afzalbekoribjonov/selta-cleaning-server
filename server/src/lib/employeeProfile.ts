import { businessDateString } from "./businessTime";

/**
 * Xodimning shaxsiy profili — `employees/{id}.profile` maydoni.
 *
 * Kirish (login) nomi — `fullName` — admin belgilaydi va o'zgarmaydi: u
 * PIN bilan kirish ro'yxatida turadi. Profilni xodimning O'ZI to'ldiradi:
 * to'liq ism-familiya, tug'ilgan sana (yosh shundan hisoblanadi — yil
 * o'tsa ham to'g'ri qoladi), jins va rasm (ImageKit).
 *
 * Bitta ham maydon bo'sh bo'lsa profil "to'liq emas" — sotuv sayti har
 * kirishda "Profilingizni to'ldiring" deb so'raydi.
 */
export type Gender = "male" | "female";

export interface ProfilePhoto {
  fileId: string;
  url: string;
  width?: number;
  height?: number;
  size?: number;
  uploadedAt: unknown;
}

export interface EmployeeProfile {
  firstName: string | null;
  lastName: string | null;
  birthDate: string | null;
  gender: Gender | null;
  photo: ProfilePhoto | null;
  updatedAt?: unknown;
}

export const MIN_AGE = 16;
export const MAX_AGE = 80;
export const NAME_MIN = 2;
export const NAME_MAX = 40;

/** Profil rasmi chegarasi — klient ~512×512 JPEG (≈60-150 KB) qilib siqadi. */
export const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * Lotin va kirill harflari, o'zbekcha tutuq belgilari (o', g', ʻ, ’),
 * chiziqcha va bo'sh joy. Raqam va boshqa belgilar — yo'q.
 */
const NAME_RE = /^[\p{L}][\p{L}'ʻʼ’`‘\- ]*[\p{L}'ʻʼ’`‘]$/u;

export function normalizeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().replace(/\s+/g, " ");
  return v === "" ? null : v;
}

export function nameError(value: string): string | null {
  if (value.length < NAME_MIN) return `kamida ${NAME_MIN} ta harf`;
  if (value.length > NAME_MAX) return `ko'pi bilan ${NAME_MAX} ta belgi`;
  if (!NAME_RE.test(value)) return "faqat harflar bo'lsin";
  return null;
}

/** To'liq yillar — biznes kuni (Toshkent) bo'yicha. */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

function isRealDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

export function birthDateError(value: string, today = businessDateString(new Date())): string | null {
  if (!isRealDate(value)) return "sana noto'g'ri";
  const age = ageOn(value, today);
  if (age < MIN_AGE) return `yosh kamida ${MIN_AGE} bo'lishi kerak`;
  if (age > MAX_AGE) return `yosh ${MAX_AGE} dan oshmasin`;
  return null;
}

export function isGender(value: unknown): value is Gender {
  return value === "male" || value === "female";
}

/** Bazadagi qiymatni ishonchli shaklga keltiradi (buzuq maydonlar — `null`). */
export function profileOf(employee: Record<string, unknown> | undefined): EmployeeProfile {
  const raw = (employee?.profile ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const photo = raw.photo as Record<string, unknown> | undefined;
  return {
    firstName: str(raw.firstName),
    lastName: str(raw.lastName),
    birthDate: typeof raw.birthDate === "string" && isRealDate(raw.birthDate) ? raw.birthDate : null,
    gender: isGender(raw.gender) ? raw.gender : null,
    photo:
      photo && typeof photo.fileId === "string" && typeof photo.url === "string" && photo.url
        ? (photo as unknown as ProfilePhoto)
        : null,
  };
}

/** Profilda yetishmayotgan maydonlar — bo'sh ro'yxat = to'liq. */
export function missingProfileFields(p: EmployeeProfile): ("name" | "birthDate" | "gender" | "photo")[] {
  const missing: ("name" | "birthDate" | "gender" | "photo")[] = [];
  if (!p.firstName || !p.lastName) missing.push("name");
  if (!p.birthDate) missing.push("birthDate");
  if (!p.gender) missing.push("gender");
  if (!p.photo) missing.push("photo");
  return missing;
}

/** Ko'rsatiladigan ism: profil to'ldirilgan bo'lsa "Ism Familiya", aks holda kirish nomi. */
export function displayNameOf(employee: Record<string, unknown> | undefined): string {
  const p = profileOf(employee);
  if (p.firstName && p.lastName) return `${p.firstName} ${p.lastName}`;
  return (employee?.fullName as string | undefined) ?? "Xodim";
}

/** Rasmlar papkasi — biriktirishda fayl aynan shu yerdaligi tekshiriladi. */
export function profilePhotoFolder(employeeId: string): string {
  return `/selta/employees/${employeeId}`;
}
