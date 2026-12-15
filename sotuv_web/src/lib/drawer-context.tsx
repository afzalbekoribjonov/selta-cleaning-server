import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * Buyurtma kartasi istalgan joydan ochiladi (ro'yxat, kalendar, qidiruv,
 * jamoa sahifasi). Ochiq karta manzilda saqlanadi (`?b=<id>`): telefonda
 * "orqaga" tugmasi kartani yopadi, havolani nusxalab yuborish ham mumkin.
 */
interface DrawerApi {
  openId: string | null
  open: (orderId: string) => void
  close: () => void
}

const DrawerContext = createContext<DrawerApi | null>(null)

export function OrderDrawerProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useSearchParams()
  const openId = params.get('b')

  const open = useCallback(
    (orderId: string) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('b', orderId)
          return next
        },
        { replace: !!params.get('b') },
      )
    },
    [setParams, params],
  )

  const close = useCallback(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('b')
        return next
      },
      { replace: true },
    )
  }, [setParams])

  const value = useMemo(() => ({ openId, open, close }), [openId, open, close])
  return <DrawerContext.Provider value={value}>{children}</DrawerContext.Provider>
}

export function useOrderDrawer(): DrawerApi {
  const ctx = useContext(DrawerContext)
  if (!ctx) throw new Error('useOrderDrawer must be used within OrderDrawerProvider')
  return ctx
}
