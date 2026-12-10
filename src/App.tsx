import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/pages/LoginPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { SuperAdminDashboardPage } from '@/pages/SuperAdminDashboardPage'
import { OrganizationsPage } from '@/pages/OrganizationsPage'
import { MembersPage } from '@/pages/MembersPage'
import { MembershipsPage } from '@/pages/MembershipsPage'
import { BranchesPage } from '@/pages/BranchesPage'
import { PackagesPage } from '@/pages/PackagesPage'
import { OffersPage } from '@/pages/OffersPage'
import { PaymentsPage } from '@/pages/PaymentsPage'
import { AttendancePage } from '@/pages/AttendancePage'
import { EnquiriesPage } from '@/pages/EnquiriesPage'
import { ExpensesPage } from '@/pages/ExpensesPage'
import { RenewalsPage } from '@/pages/RenewalsPage'
import { TrainersPage } from '@/pages/TrainersPage'
import { StaffPage } from '@/pages/StaffPage'
import { UsersPage } from '@/pages/UsersPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { PublicRegistrationPage } from '@/pages/PublicRegistrationPage'
import { PublicRegistrationsPage } from '@/pages/PublicRegistrationsPage'

function HomeRoute() {
  const { profile } = useAuth()
  if (profile?.role?.slug === 'platform_super_admin') {
    return <SuperAdminDashboardPage />
  }
  return <DashboardPage />
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/join" element={<PublicRegistrationPage />} />
          <Route path="/join/:organizationSlug/:branchSlug" element={<PublicRegistrationPage />} />
          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<HomeRoute />} />
            <Route path="/organizations" element={<OrganizationsPage />} />
            <Route
              path="/branches"
              element={
                <ProtectedRoute module="branches">
                  <BranchesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/members"
              element={
                <ProtectedRoute module="members">
                  <MembersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/public-registrations"
              element={
                <ProtectedRoute module="members">
                  <PublicRegistrationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/memberships"
              element={
                <ProtectedRoute module="memberships">
                  <MembershipsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/packages"
              element={
                <ProtectedRoute module="packages">
                  <PackagesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/offers"
              element={
                <ProtectedRoute module="offers">
                  <OffersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/attendance"
              element={
                <ProtectedRoute module="attendance">
                  <AttendancePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/payments"
              element={
                <ProtectedRoute module="payments">
                  <PaymentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/renewals"
              element={
                <ProtectedRoute module="memberships">
                  <RenewalsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/enquiries"
              element={
                <ProtectedRoute module="enquiries">
                  <EnquiriesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/trainers"
              element={
                <ProtectedRoute module="members">
                  <TrainersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/staff"
              element={
                <ProtectedRoute module="staff">
                  <StaffPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/users"
              element={
                <ProtectedRoute module="user_accounts">
                  <UsersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/expenses"
              element={
                <ProtectedRoute module="expenses">
                  <ExpensesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute module="revenue_reports">
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/notifications"
              element={<NotificationsPage />}
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute module="settings">
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
