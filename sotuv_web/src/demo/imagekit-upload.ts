/**
 * DEMO REJIM — `lib/imagekit-upload.ts` o'rniga: rasm hech qayerga
 * yuborilmaydi, brauzer xotirasida qoladi (sahifa yangilanguncha).
 */
export interface UploadAuth {
  uploadUrl: string
  publicKey: string
  token: string
  expire: number
  signature: string
  folder: string
  fileName: string
}

export class UploadError extends Error {}

/** fileId -> brauzer ichidagi rasm manzili (demo api.ts o'qiydi). */
export const demoUploads = new Map<string, string>()
let n = 0

export async function uploadToImageKit(_auth: UploadAuth, blob: Blob, onProgress?: (fraction: number) => void) {
  for (const f of [0.2, 0.5, 0.8, 1]) {
    await new Promise((r) => setTimeout(r, 120))
    onProgress?.(f)
  }
  const fileId = `demo_photo_${++n}`
  const url = URL.createObjectURL(blob)
  demoUploads.set(fileId, url)
  return { fileId, url }
}
