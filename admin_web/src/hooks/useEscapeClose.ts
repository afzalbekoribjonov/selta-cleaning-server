import { useEffect, useRef } from 'react'

type Closer = { current: () => void }

// Ochiq oynalar navbati: eng oxirgi ochilgani — oxirida.
const stack: Closer[] = []

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return
  stack[stack.length - 1]?.current()
}

/** Hozir biror oyna ochiqmi — klaviatura yorliqlari uning ostida ish bajarmasin. */
export const hasOpenOverlay = () => stack.length > 0

/**
 * Modal/drawer'larni Escape bilan yopish. Bir-birining ustida ochilgan
 * oynalarda (ro'yxat → buyurtma → rasm) har bosishda faqat eng ustidagisi
 * yopiladi. `onClose` har renderda yangi funksiya bo'lsa ham navbatdagi
 * o'rni o'zgarmaydi.
 */
export function useEscapeClose(onClose: () => void, active = true) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    if (!active) return
    if (stack.length === 0) window.addEventListener('keydown', onKeyDown)
    stack.push(latest)
    return () => {
      const i = stack.lastIndexOf(latest)
      if (i >= 0) stack.splice(i, 1)
      if (stack.length === 0) window.removeEventListener('keydown', onKeyDown)
    }
  }, [active])
}
