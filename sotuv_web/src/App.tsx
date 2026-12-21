import { Suspense, lazy } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/lib/auth-context'
import { DataProvider } from '@/lib/data-context'
import { OrderDrawerProvider } from '@/lib/drawer-context'
import { ProfileProvider } from '@/lib/profile-context'
import { ProfilePrompt } from '@/components/ProfilePrompt'
import { AppShell } from '@/components/AppShell'
import { AttendanceGate } from '@/components/AttendanceGate'
import { FullPageSpinner, Spinner } from '@/components/Spinner'
import { ToastProvider } from '@/components/ui/Toast'

const LoginPage = lazy(() => import('@/pages/LoginPage'))
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const OrdersPage = lazy(() => import('@/pages/OrdersPage'))
const NewOrderPage = lazy(() => import('@/pages/NewOrderPage'))
const CalendarPage = lazy(() => import('@/pages/CalendarPage'))
const TeamPage = lazy(() => import('@/pages/TeamPage'))
const CustomersPage = lazy(() => import('@/pages/CustomersPage'))
const ProfilePage = lazy(() => import('@/pages/ProfilePage'))

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, claims, loading } = useAuth()

  if (loading) return <FullPageSpinner />
  if (!user || !claims) return <Navigate to="/login" replace />
  return <>{children}</>
}

/** Eski havola: /qidiruv?tel=… -> /mijozlar?tel=… */
function LegacySearch() {
  const { search } = useLocation()
  return <Navigate to={`/mijozlar${search}`} replace />
}

export default function App() {
  return (
    <ToastProvider>
      <Suspense fallback={<FullPageSpinner />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/*"
            element={
              <RequireAuth>
                <AttendanceGate>
                  <DataProvider>
                    <ProfileProvider>
                    <OrderDrawerProvider>
                      <AppShell>
                        <Suspense fallback={<Spinner className="py-24" />}>
                          <Routes>
                            <Route index element={<DashboardPage />} />
                            <Route path="buyurtmalar" element={<OrdersPage />} />
                            <Route path="yangi" element={<NewOrderPage />} />
                            <Route path="kalendar" element={<CalendarPage />} />
                            <Route path="jamoa" element={<TeamPage />} />
                            <Route path="mijozlar" element={<CustomersPage />} />
                            <Route path="profil" element={<ProfilePage />} />
                            <Route path="qidiruv" element={<LegacySearch />} />
                            <Route path="*" element={<Navigate to="/" replace />} />
                          </Routes>
                        </Suspense>
                      </AppShell>
                      <ProfilePrompt />
                    </OrderDrawerProvider>
                    </ProfileProvider>
                  </DataProvider>
                </AttendanceGate>
              </RequireAuth>
            }
          />
        </Routes>
      </Suspense>
    </ToastProvider>
  )
}
