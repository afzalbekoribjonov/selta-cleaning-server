/**
 * Selta Agentni istalgan joydan ochish (yon menyu, tez havolalar va h.k.).
 * Kontekst o'rniga oddiy oyna hodisasi: agent oynasi AppShell ichida bitta.
 */
const EVENT = 'selta-agent:open'

export function openAgent(question?: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { question } }))
}

export function onOpenAgent(cb: (question?: string) => void): () => void {
  const handler = (e: Event) => cb((e as CustomEvent<{ question?: string }>).detail?.question)
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}
