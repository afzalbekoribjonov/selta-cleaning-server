import { useEffect } from 'react'

let locks = 0
let saved = ''

/**
 * Oyna (modal, varaq, chat) ochiq turganda orqadagi sahifa aylanmasin.
 * Hisoblagich bilan: bir-birining ustida ochilgan oynalar to'g'ri ishlaydi —
 * eng oxirgisi yopilgandagina aylantirish qaytadi.
 */
export function useBodyScrollLock(active = true) {
  useEffect(() => {
    if (!active) return
    if (locks === 0) {
      saved = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    locks += 1
    return () => {
      locks -= 1
      if (locks === 0) document.body.style.overflow = saved
    }
  }, [active])
}
