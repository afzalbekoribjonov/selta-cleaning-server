import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowUp, Languages, SquarePen, X } from 'lucide-react'
import { ask, type AgentAnswer } from '@/lib/agent/engine'
import { createAgentSource } from '@/lib/agent/source'
import { cyrillicToLatin, hasCyrillic } from '@/lib/agent/text'
import { onOpenAgent } from '@/lib/agent/bus'
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock'
import { hasOpenOverlay, useEscapeClose } from '@/hooks/useEscapeClose'
import { OrderDrawerById } from '@/components/overview/bits'
import { cn } from '@/lib/utils'
import { AgentMark, AnswerView } from './AnswerView'

type Message =
  | { id: string; role: 'user'; text: string; latin?: string; at: number }
  | { id: string; role: 'agent'; answer: AgentAnswer; at: number }

const HISTORY_KEY = 'selta-agent:history:v1'
const WIDTH_KEY = 'selta-agent:width'
const MAX_HISTORY = 60
const MIN_W = 360
const DEFAULT_W = 440
const WIDE_W = 680

const STARTERS = [
  'Bugungi umumiy hisobot',
  "Dastavchiklar qo'lida qancha pul bor?",
  'Bugun chiqimlarni kim qildi?',
  'Bu oy sof foyda qancha?',
  "Kim ko'p yuvdi?",
  'Bugun kim kechikdi?',
]

function loadHistory(): Message[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    const parsed = raw ? (JSON.parse(raw) as Message[]) : []
    return Array.isArray(parsed) ? parsed.filter((m) => m && (m.role === 'user' || m.role === 'agent')) : []
  } catch {
    return []
  }
}

function saveHistory(messages: Message[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-MAX_HISTORY)))
  } catch {
    // Xotira to'lgan yoki yopiq rejim — tarix saqlanmasa ham chat ishlayveradi.
  }
}

const maxWidth = () => Math.max(MIN_W, Math.min(860, window.innerWidth - 96))
const clampWidth = (w: number) => Math.round(Math.min(maxWidth(), Math.max(MIN_W, w)))

function loadWidth(): number {
  const n = Number(localStorage.getItem(WIDTH_KEY))
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_W
}

const hhmm = (at: number) => new Date(at).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tashkent' })

function useIsPhone() {
  const query = '(max-width: 639px)'
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setPhone(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return phone
}

/**
 * Selta Agent: o'ng tomonda kengligi sudrab o'zgartiriladigan panel
 * (kompyuter/planshet), telefonda esa to'liq ekran. Sahifalar orasida
 * yurganda yopilmaydi — AppShell ichida bir marta turadi.
 */
export function AgentDock() {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>(() => loadHistory())
  const [pending, setPending] = useState(false)
  const [draft, setDraft] = useState('')
  const [width, setWidth] = useState(() => clampWidth(loadWidth()))
  const [orderId, setOrderId] = useState<string | null>(null)
  const phone = useIsPhone()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const source = useMemo(() => createAgentSource(qc), [qc])
  const session = useRef(0)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastUserRef = useRef<HTMLDivElement>(null)
  const launcherRef = useRef<HTMLButtonElement>(null)

  useBodyScrollLock(open && phone)

  // Suzuvchi tugma faqat telefon/planshetda (kompyuterda yon menyuda o'z
  // tugmasi bor). Pastga aylantirilganda chetga yashirinadi — ro'yxatdagi
  // raqam va tugmalarni yopmasin; yuqoriga qaytilganda yana chiqadi.
  const [tucked, setTucked] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const atBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 96
      if (y < 96 || atBottom) setTucked(false)
      else if (y > last + 8) setTucked(true)
      else if (y < last - 8) setTucked(false)
      last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => saveHistory(messages), [messages])

  // Oyna kichrayganda panel ekrandan chiqib ketmasin.
  useEffect(() => {
    const onResize = () => setWidth((w) => clampWidth(w))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const focusInput = useCallback(() => {
    // Telefonda klaviaturani o'zimiz ochmaymiz — foydalanuvchi o'zi bosadi.
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus()
  }, [])
  useEffect(() => {
    if (open) focusInput()
  }, [open, focusInput])

  const close = useCallback(() => {
    setOpen(false)
    requestAnimationFrame(() => launcherRef.current?.focus())
  }, [])
  useEscapeClose(close, open)

  const send = useCallback(
    async (text: string) => {
      const q = text.trim()
      if (!q || pending) return
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
      const userMsg: Message = { id: `u${id}`, role: 'user', text: q, latin: hasCyrillic(q) ? cyrillicToLatin(q) : undefined, at: Date.now() }
      setMessages((m) => [...m, userMsg])
      setDraft('')
      setPending(true)
      const mySession = session.current
      let answer: AgentAnswer
      try {
        answer = await ask(q, source)
      } catch {
        answer = {
          title: "Ma'lumotni olib bo'lmadi",
          blocks: [{ kind: 'text', text: "Server bilan bog'lanishda xato bo'ldi. Internet aloqasini tekshirib, qaytadan so'rang." }],
          suggestions: [q],
          links: [],
        }
      }
      if (session.current !== mySession) return
      setMessages((m) => [...m, { id: `a${id}`, role: 'agent', answer, at: Date.now() }])
      setPending(false)
    },
    [pending, source],
  )

  // Tashqaridan ochish (yon menyu, tez havolalar), ixtiyoriy savol bilan.
  useEffect(
    () =>
      onOpenAgent((question) => {
        setOpen(true)
        if (question) void send(question)
      }),
    [send],
  )

  // Ctrl/Cmd + K — agentni ochish/yopish.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        // Boshqa oyna ochiq bo'lsa agent uning ostida qolib ketardi.
        if (open || !hasOpenOverlay()) setOpen(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Yangi savolda — savolning o'zi yuqoriga chiqsin (javob boshidan o'qiladi).
  const lastId = messages[messages.length - 1]?.id
  useEffect(() => {
    if (!open || (messages.length === 0 && !pending)) return
    const box = scrollRef.current
    const q = lastUserRef.current
    if (!box) return
    requestAnimationFrame(() => {
      if (q && messages[messages.length - 1]?.role === 'agent') {
        box.scrollTo({ top: Math.max(0, q.offsetTop - 12), behavior: 'smooth' })
      } else {
        box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' })
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, pending, open])

  const reset = () => {
    session.current += 1
    setMessages([])
    setPending(false)
    setDraft('')
    focusInput()
  }

  const onLink = (to: string) => {
    if (to.startsWith('order:')) {
      setOrderId(to.slice(6))
      return
    }
    navigate(to)
    if (phone) setOpen(false)
  }

  // ---- Kenglikni sudrab o'zgartirish
  const drag = useRef<{ startX: number; startW: number } | null>(null)
  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startX: e.clientX, startW: width }
    document.body.style.userSelect = 'none'
  }
  const onHandleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    setWidth(clampWidth(drag.current.startW + (drag.current.startX - e.clientX)))
  }
  const onHandleUp = () => {
    if (!drag.current) return
    drag.current = null
    document.body.style.userSelect = ''
    setWidth((w) => {
      localStorage.setItem(WIDTH_KEY, String(w))
      return w
    })
  }
  const setAndSave = (w: number) => {
    const c = clampWidth(w)
    setWidth(c)
    localStorage.setItem(WIDTH_KEY, String(c))
  }
  const onHandleKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') setAndSave(width + 32)
    else if (e.key === 'ArrowRight') setAndSave(width - 32)
    else return
    e.preventDefault()
  }

  const onInputKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send(draft)
    }
  }

  // Matn maydoni yozilganicha o'sadi (5 qatorgacha).
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [draft, open])

  const lastAgent = [...messages].reverse().find((m) => m.role === 'agent')
  const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user')

  return (
    <>
      {!open && (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            'fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-[44] flex items-center gap-2.5 rounded-full bg-brand-deep p-2 text-white shadow-float transition-[transform,opacity] duration-200 hover:-translate-y-0.5 active:translate-y-0 motion-reduce:transition-none print:hidden sm:right-6 sm:pr-4 lg:hidden',
            tucked && 'pointer-events-none translate-y-24 opacity-0',
          )}
          aria-label="Selta Agentni ochish"
          title={`Selta Agent (${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'}+K)`}
        >
          <AgentMark size={40} className="ring-0" />
          <span className="hidden font-heading text-[15px] font-semibold sm:inline">Selta Agent</span>
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-modal={phone}
          aria-label="Selta Agent"
          className={cn(
            'fixed z-[45] flex flex-col bg-surface print:hidden',
            phone
              ? 'inset-0 h-[100dvh] animate-[sheet-up_220ms_cubic-bezier(.2,.8,.2,1)]'
              : 'inset-y-0 right-0 animate-[slide-in-right_200ms_cubic-bezier(.2,.8,.2,1)] border-l border-border shadow-float',
          )}
          style={phone ? undefined : { width }}
        >
          {!phone && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Panel kengligi"
              aria-valuemin={MIN_W}
              aria-valuemax={maxWidth()}
              aria-valuenow={width}
              tabIndex={0}
              onPointerDown={onHandleDown}
              onPointerMove={onHandleMove}
              onPointerUp={onHandleUp}
              onPointerCancel={onHandleUp}
              onDoubleClick={() => setAndSave(width < (DEFAULT_W + WIDE_W) / 2 ? WIDE_W : DEFAULT_W)}
              onKeyDown={onHandleKey}
              title="Sudrab kengligini o'zgartiring (ikki marta bosish — keng/tor)"
              className="group absolute inset-y-0 -left-2 z-10 flex w-4 cursor-col-resize touch-none items-center justify-center outline-none"
            >
              <span className="h-12 w-1.5 rounded-full bg-border transition-colors group-hover:bg-brand-secondary group-focus-visible:bg-brand-primary group-active:bg-brand-primary" />
            </div>
          )}

          <header className="flex items-center gap-3 border-b border-border px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-5">
            <AgentMark size={38} />
            <div className="min-w-0 flex-1">
              <h2 className="font-heading text-[17px] font-bold leading-tight text-ink">Selta Agent</h2>
              <p className="truncate text-[12.5px] text-gray-dark">Biznes yordamchingiz</p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={reset}
                className="flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-semibold text-gray-dark hover:bg-bg hover:text-ink"
                title="Yangi suhbat"
                aria-label="Yangi suhbat"
              >
                <SquarePen size={17} aria-hidden />
                <span className="hidden min-[400px]:inline">Yangi suhbat</span>
              </button>
            )}
            <button type="button" onClick={close} className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-dark hover:bg-bg hover:text-ink" aria-label="Yopish">
              <X size={20} />
            </button>
          </header>

          <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5" aria-live="polite">
            {messages.length === 0 && !pending ? (
              <Welcome onPick={(q) => void send(q)} />
            ) : (
              <div className="mx-auto max-w-[640px] space-y-6">
                {messages.map((m, i) =>
                  m.role === 'user' ? (
                    <div key={m.id} ref={i === lastUserIndex ? lastUserRef : undefined} className="flex flex-col items-end">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-primary px-4 py-2.5 text-[15px] leading-snug text-white [overflow-wrap:anywhere]">
                        {m.text}
                      </div>
                      {m.latin && (
                        <div className="mt-1.5 flex max-w-[85%] items-start gap-1.5 text-[12.5px] leading-snug text-gray-dark">
                          <Languages size={14} className="mt-px shrink-0 text-gray" aria-hidden />
                          <span>
                            Lotinda: <span className="text-ink/80">{m.latin}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div key={m.id} className="flex gap-3">
                      <AgentMark size={30} className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <AnswerView answer={m.answer} time={hhmm(m.at)} onLink={onLink} />
                        {m === lastAgent && !pending && m.answer.suggestions.length > 0 && (
                          <div className="mt-3.5 flex flex-wrap gap-2">
                            {m.answer.suggestions.map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => void send(s)}
                                className="rounded-full border border-brand-primary/20 bg-brand-primary/[0.05] px-3.5 py-2 text-left text-[13.5px] font-medium leading-tight text-brand-primary transition-colors hover:border-brand-primary/40 hover:bg-brand-primary/10"
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ),
                )}
                {pending && (
                  <div className="flex items-center gap-3" aria-label="Javob tayyorlanmoqda">
                    <AgentMark size={30} />
                    <div className="flex items-center gap-1.5 rounded-2xl bg-bg px-4 py-3">
                      {[0, 1, 2].map((d) => (
                        <span key={d} className="h-2 w-2 rounded-full bg-brand-secondary" style={{ animation: `dot-pulse 1.2s ${d * 0.16}s infinite ease-in-out` }} />
                      ))}
                      <span className="ml-1.5 text-[13px] text-gray-dark">Tekshiryapman…</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send(draft)
            }}
            className="border-t border-border bg-surface px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-4"
          >
            <div className="mx-auto flex max-w-[640px] items-end gap-2 rounded-2xl border border-border bg-bg py-1.5 pl-3.5 pr-1.5 transition-colors focus-within:border-brand-primary/50 focus-within:bg-surface">
              <textarea
                ref={inputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onInputKey}
                rows={1}
                maxLength={400}
                placeholder="Savolingizni yozing…"
                aria-label="Savol"
                className="min-h-10 flex-1 resize-none bg-transparent py-2 text-base focus-visible:outline-none leading-6 text-ink outline-none placeholder:text-gray sm:text-[15px]"
              />
              <button
                type="submit"
                disabled={!draft.trim() || pending}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-primary text-white transition-colors hover:bg-brand-primary-dark disabled:bg-border disabled:text-gray"
                aria-label="Yuborish"
              >
                <ArrowUp size={20} strokeWidth={2.4} />
              </button>
            </div>
            <p className="mx-auto mt-2 hidden max-w-[640px] px-1 text-[12px] text-gray sm:block">Enter — yuborish, Shift + Enter — yangi qator. Raqamlar tizimdagi yozuvlardan olinadi.</p>
          </form>
        </section>
      )}

      {orderId && <OrderDrawerById orderId={orderId} onClose={() => setOrderId(null)} />}
    </>
  )
}

function Welcome({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="mx-auto flex min-h-full max-w-[640px] flex-col">
      <div className="pt-2">
        <AgentMark size={52} />
        <h3 className="mt-4 font-heading text-[22px] font-bold leading-tight text-ink">Assalomu alaykum!</h3>
        <p className="mt-2 max-w-[36ch] text-[15px] leading-relaxed text-ink/80">
          Savdo, kassa, xodimlar ishi, davomat va maosh haqida so'rang — tizimdagi haqiqiy raqamlar bilan javob beraman.
        </p>
      </div>
      <div className="mt-6 grid gap-2">
        {STARTERS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onPick(q)}
            className="flex min-h-11 items-center rounded-2xl border border-border bg-surface px-4 py-2.5 text-left text-[14.5px] font-medium text-ink transition-colors hover:border-brand-primary/35 hover:bg-brand-primary/[0.03]"
          >
            {q}
          </button>
        ))}
      </div>
      <p className="mt-auto pt-8 text-[12.5px] leading-relaxed text-gray">
        Selta Agent — uzafo.uz mahsuloti. Rivojlanayotgan yordamchi: imkoniyatlari muntazam kengayib boradi.
      </p>
    </div>
  )
}
