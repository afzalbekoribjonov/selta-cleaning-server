import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Loader2, ZoomIn, ZoomOut } from 'lucide-react'
import { Sheet } from '@/components/ui/primitives'
import { renderAvatar, uploadProfilePhoto } from '@/lib/profile'
import { describeApiError, ApiError } from '@/lib/api'

const VIEW = 280
const MAX_ZOOM = 3

/**
 * Profil rasmini kesish: rasm doira ichida suriladi (sichqoncha, barmoq
 * yoki strelka tugmalari) va kattalashtiriladi; "Saqlash" — tanlangan
 * kvadrat 512×512 JPEG bo'lib yuklanadi.
 */
export function PhotoCropDialog({ image, onClose, onSaved }: { image: HTMLImageElement; onClose: () => void; onSaved: () => void }) {
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const drag = useRef<{ id: number; x: number; y: number; ox: number; oy: number } | null>(null)

  const w = image.naturalWidth
  const h = image.naturalHeight
  const scale = (VIEW / Math.min(w, h)) * zoom
  const dw = w * scale
  const dh = h * scale

  const clamp = (o: { x: number; y: number }, s = scale) => {
    const mx = Math.max(0, (w * s - VIEW) / 2)
    const my = Math.max(0, (h * s - VIEW) / 2)
    return { x: Math.min(mx, Math.max(-mx, o.x)), y: Math.min(my, Math.max(-my, o.y)) }
  }

  // Kattalik o'zgarsa rasm doiradan chiqib ketmasin.
  useEffect(() => setOffset((o) => clamp(o)), [zoom]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => URL.revokeObjectURL(image.src), [image])

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (saving) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    setOffset(clamp({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }))
  }
  function onPointerUp() {
    drag.current = null
  }

  async function save() {
    setError(null)
    setSaving(true)
    setProgress(0)
    try {
      const left = (VIEW - dw) / 2 + offset.x
      const top = (VIEW - dh) / 2 + offset.y
      const blob = await renderAvatar(image, { x: -left / scale, y: -top / scale, size: VIEW / scale })
      await uploadProfilePhoto(blob, setProgress)
      onSaved()
    } catch (e) {
      setError(e instanceof ApiError ? describeApiError(e) : e instanceof Error && e.message ? e.message : "Rasmni saqlab bo'lmadi")
      setSaving(false)
    }
  }

  return (
    <Sheet
      onClose={() => !saving && onClose()}
      title="Profil rasmi"
      subtitle="Rasmni surib, doira ichiga joylashtiring"
      width="max-w-md"
      footer={
        <div className="flex items-center gap-2">
          {error && <p className="min-w-0 flex-1 text-xs font-semibold text-danger">{error}</p>}
          <button onClick={onClose} disabled={saving} className="ml-auto h-11 rounded-xl px-4 text-sm font-bold text-gray-dark hover:bg-bg disabled:opacity-50">
            Bekor qilish
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="flex h-11 min-w-[132px] items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-extrabold text-white shadow-sm hover:bg-brand-primary-dark disabled:opacity-70"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                {progress > 0 && progress < 1 ? `${Math.round(progress * 100)}%` : 'Saqlanmoqda'}
              </>
            ) : (
              'Rasmni saqlash'
            )}
          </button>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-5 px-5 py-6">
        <div
          className="relative cursor-grab touch-none overflow-hidden rounded-2xl bg-ink outline-none focus-visible:ring-4 focus-visible:ring-brand-primary/30 active:cursor-grabbing"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={(e) => setZoom((z) => Math.min(MAX_ZOOM, Math.max(1, z - e.deltaY * 0.0015)))}
          tabIndex={0}
          role="application"
          aria-label="Rasm joylashuvi: strelka tugmalari bilan suring, + va − bilan kattalashtiring"
          onKeyDown={(e) => {
            const step = 12
            const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
            if (moves[e.key]) {
              e.preventDefault()
              setOffset((o) => clamp({ x: o.x + moves[e.key][0], y: o.y + moves[e.key][1] }))
            } else if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(MAX_ZOOM, z + 0.1))
            else if (e.key === '-') setZoom((z) => Math.max(1, z - 0.1))
          }}
        >
          <img
            src={image.src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none select-none"
            style={{ width: dw, height: dh, left: (VIEW - dw) / 2 + offset.x, top: (VIEW - dh) / 2 + offset.y }}
          />
          {/* Doira tashqarisi xiralashtiriladi — natija aynan doiradagi qism. */}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(20,20,20,0.55)] ring-2 ring-white/80" />
        </div>

        <div className="flex w-full max-w-[280px] items-center gap-3">
          <button
            onClick={() => setZoom((z) => Math.max(1, z - 0.2))}
            className="rounded-lg p-1.5 text-gray-dark hover:bg-bg hover:text-ink"
            aria-label="Kichiklashtirish"
          >
            <ZoomOut size={18} />
          </button>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-brand-primary"
            aria-label="Kattalik"
          />
          <button
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 0.2))}
            className="rounded-lg p-1.5 text-gray-dark hover:bg-bg hover:text-ink"
            aria-label="Kattalashtirish"
          >
            <ZoomIn size={18} />
          </button>
        </div>
      </div>
    </Sheet>
  )
}
