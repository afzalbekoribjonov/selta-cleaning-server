/**
 * Faylni ImageKit'ga TO'G'RIDAN-TO'G'RI yuklash (server orqali emas) —
 * server bergan bir martalik imzo bilan (server: lib/imagekit.ts uploadAuth).
 * Mobil ilovadagi ImageKitUploader bilan bir xil maydonlar.
 *
 * Demo rejimda bu fayl src/demo/imagekit-upload.ts bilan almashtiriladi.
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

const TIMEOUT_MS = 90_000

export function uploadToImageKit(auth: UploadAuth, blob: Blob, onProgress?: (fraction: number) => void): Promise<{ fileId: string; url: string }> {
  let url: URL
  try {
    url = new URL(auth.uploadUrl)
  } catch {
    return Promise.reject(new UploadError("Yuklash manzili noto'g'ri"))
  }
  // Rasm faqat ImageKit'ga ketadi — boshqa manzilga hech qachon.
  if (url.protocol !== 'https:' || url.hostname !== 'upload.imagekit.io') {
    return Promise.reject(new UploadError("Yuklash manzili noto'g'ri"))
  }

  const form = new FormData()
  form.append('file', blob, auth.fileName)
  form.append('fileName', auth.fileName)
  form.append('publicKey', auth.publicKey)
  form.append('signature', auth.signature)
  form.append('expire', String(auth.expire))
  form.append('token', auth.token)
  form.append('folder', auth.folder)
  form.append('useUniqueFileName', 'true')

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url.toString())
    xhr.timeout = TIMEOUT_MS
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total)
    }
    xhr.onerror = () => reject(new UploadError("Internet bilan muammo — rasm yuklanmadi"))
    xhr.ontimeout = () => reject(new UploadError('Yuklash juda uzoq davom etdi — qayta urinib ko\'ring'))
    xhr.onload = () => {
      let body: Record<string, unknown> = {}
      try {
        body = JSON.parse(xhr.responseText || '{}')
      } catch {
        // pastda umumiy xato
      }
      if (xhr.status === 200 && typeof body.fileId === 'string' && typeof body.url === 'string') {
        resolve({ fileId: body.fileId, url: body.url })
        return
      }
      if (xhr.status === 429 || xhr.status >= 500) {
        reject(new UploadError("Rasm xizmati band — birozdan so'ng qayta urinib ko'ring"))
        return
      }
      const message = typeof body.message === 'string' && body.message ? `: ${body.message}` : ''
      reject(new UploadError(`Rasmni yuklab bo'lmadi${message}`))
    }
    xhr.send(form)
  })
}
