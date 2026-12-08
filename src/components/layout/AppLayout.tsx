import React, { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import type { RoleSlug } from '@/types/database'
import {
  LayoutDashboard,
  Building2,
  Users,
  CreditCard,
  Package,
  Tag,
  CalendarCheck,
  Receipt,
  RefreshCw,
  MessageSquare,
  Dumbbell,
  UserCog,
  ShieldCheck,
  Wallet,
  BarChart3,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  ChevronDown,
  FileText,
} from 'lucide-react'

interface NavItem {
  label: string
  to: string
  icon: React.ElementType
  module?: string
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, module: 'dashboard' },
  { label: 'Members', to: '/members', icon: Users, module: 'members' },
  { label: 'Memberships', to: '/memberships', icon: CreditCard, module: 'memberships' },
  { label: 'Attendance', to: '/attendance', icon: CalendarCheck, module: 'attendance' },
  { label: 'Payments', to: '/payments', icon: Receipt, module: 'payments' },
  { label: 'Renewals', to: '/renewals', icon: RefreshCw, module: 'memberships' },
  { label: 'Enquiries', to: '/enquiries', icon: MessageSquare, module: 'enquiries' },
  { label: 'Trainers', to: '/trainers', icon: Dumbbell, module: 'members' },
  { label: 'Expenses', to: '/expenses', icon: Wallet, module: 'expenses' },
  { label: 'Reports & Analytics', to: '/reports', icon: BarChart3, module: 'revenue_reports' },
  { label: 'Notifications', to: '/notifications', icon: Bell },
]

const SETTINGS_SUBMENU: NavItem[] = [
  { label: 'Branches', to: '/branches', icon: Building2, module: 'branches' },
  { label: 'Packages', to: '/packages', icon: Package, module: 'packages' },
  { label: 'Offers', to: '/offers', icon: Tag, module: 'offers' },
  { label: 'Staff Management', to: '/staff', icon: UserCog, module: 'staff' },
  { label: 'User Accounts & RBAC', to: '/users', icon: ShieldCheck, module: 'user_accounts' },
  { label: 'Organization Settings', to: '/settings', icon: Settings, module: 'settings' },
  { label: 'Audit Logs', to: '/settings?tab=audit', icon: FileText, module: 'settings' },
]

export function AppLayout() {
  const { profile, hasPermission, signOut, isDemoMode, switchDemoRole } = useAuth()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(false)

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev
      document.documentElement.classList.toggle('dark', next)
      return next
    })
  }

  const visibleNav = NAV_ITEMS.filter((item) => !item.module || hasPermission(item.module, 'view'))
  const visibleSettings = SETTINGS_SUBMENU.filter((item) => !item.module || hasPermission(item.module, 'view'))
  const isSettingsRouteActive = visibleSettings.some((item) => location.pathname === item.to.split('?')[0])
  const [settingsOpen, setSettingsOpen] = useState(isSettingsRouteActive)

  useEffect(() => {
    if (isSettingsRouteActive) {
      setSettingsOpen(true)
    }
  }, [isSettingsRouteActive])

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-border bg-card transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2 font-bold text-lg text-primary">
            <Dumbbell className="h-6 w-6" />
            <span>GymFlow Pro</span>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 hover:bg-accent lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}

          {visibleSettings.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isSettingsRouteActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Settings className="h-4 w-4 shrink-0" />
                  <span>Settings</span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                    settingsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {settingsOpen && (
                <div className="mt-1 space-y-1 pl-4">
                  {visibleSettings.map((item) => {
                    const Icon = item.icon
                    const isAuditItem = item.to.includes('tab=audit')
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setSidebarOpen(false)}
                        className={({ isActive }) => {
                          const active = isAuditItem
                            ? location.pathname === '/settings' && location.search.includes('tab=audit')
                            : item.to === '/settings'
                            ? location.pathname === '/settings' && !location.search.includes('tab=audit')
                            : isActive
                          return `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                            active
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                          }`
                        }}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </NavLink>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </nav>

        <div className="border-t border-border p-3">
          <div className="mb-2 rounded-lg bg-muted/50 p-2.5">
            <p className="truncate text-sm font-medium">{profile?.full_name}</p>
            <p className="truncate text-xs text-muted-foreground">{profile?.role?.name}</p>
          </div>
          <button
            onClick={signOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 items-center justify-between border-b border-border bg-card px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-2 hover:bg-accent lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            {isDemoMode && (
              <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-600 dark:text-amber-400">
                <span className="font-semibold">Preview Mode:</span>
                <select
                  value={profile?.role?.slug || 'super_admin'}
                  onChange={(e) => switchDemoRole(e.target.value as RoleSlug)}
                  className="bg-transparent font-medium outline-none"
                >
                  <option value="super_admin">Super Admin / Owner</option>
                  <option value="admin">Admin</option>
                  <option value="branch_manager">Branch Manager</option>
                  <option value="receptionist">Receptionist</option>
                  <option value="gym_staff">Gym Staff</option>
                  <option value="trainer">Trainer</option>
                  <option value="accountant">Accountant</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Toggle theme"
            >
              {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <NavLink
              to="/notifications"
              className="relative rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Bell className="h-5 w-5" />
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />
            </NavLink>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
