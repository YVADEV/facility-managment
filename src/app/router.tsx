import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AppProviders } from '@/app/repository.tsx'
import { LoadingSkeleton } from '@/components/shared.tsx'
import { AppShell } from '@/components/shell.tsx'
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from '@/features/auth/AuthPages.tsx'
import { useSession } from '@/stores/session.ts'

const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage.tsx').then((module) => ({ default: module.DashboardPage })))
const PropertiesPage = lazy(() => import('@/features/properties/PropertiesPage.tsx').then((module) => ({ default: module.PropertiesPage })))
const PropertyFormPage = lazy(() => import('@/features/properties/PropertyFormPage.tsx').then((module) => ({ default: module.PropertyFormPage })))
const PropertyDetailPage = lazy(() => import('@/features/properties/PropertyDetailPage.tsx').then((module) => ({ default: module.PropertyDetailPage })))
const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage.tsx').then((module) => ({ default: module.CalendarPage })))
const FinancesPage = lazy(() => import('@/features/finances/FinancesPage.tsx').then((module) => ({ default: module.FinancesPage })))
const MaintenancePage = lazy(() => import('@/features/maintenance/MaintenancePage.tsx').then((module) => ({ default: module.MaintenancePage })))
const DocumentsPage = lazy(() => import('@/features/documents/DocumentsPage.tsx').then((module) => ({ default: module.DocumentsPage })))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage.tsx').then((module) => ({ default: module.SettingsPage })))

function Protected() {
  const session = useSession((state) => state.session)
  const ready = useSession((state) => state.ready)
  if (!ready) return <LoadingSkeleton />
  if (!session) return <Navigate to="/login" replace />
  return <AppShell />
}

function Guest({ children }: { children: ReactNode }) {
  const session = useSession((state) => state.session)
  const ready = useSession((state) => state.ready)
  if (!ready) return <LoadingSkeleton />
  if (session) return <Navigate to="/app" replace />
  return children
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppProviders>
        <Suspense fallback={<LoadingSkeleton />}>
          <Routes>
            <Route path="/login" element={<Guest><LoginPage /></Guest>} />
            <Route path="/register" element={<Guest><RegisterPage /></Guest>} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/app" element={<Protected />}>
              <Route index element={<DashboardPage />} />
              <Route path="properties" element={<PropertiesPage />} />
              <Route path="properties/new" element={<PropertyFormPage />} />
              <Route path="properties/:id" element={<PropertyDetailPage />} />
              <Route path="properties/:id/edit" element={<PropertyFormPage />} />
              <Route path="calendar" element={<CalendarPage />} />
              <Route path="finances" element={<FinancesPage />} />
              <Route path="maintenance" element={<MaintenancePage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/app" replace />} />
          </Routes>
        </Suspense>
      </AppProviders>
    </BrowserRouter>
  )
}
