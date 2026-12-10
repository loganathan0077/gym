import React, { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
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
  Lock,
  QrCode,
  ClipboardList,
} from 'lucide-react'

interface NavItem {
  label: string
  to: string
  icon: React.ElementType
  module?: string
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, module: 'dashboard' },
  { label: 'Organizations', to: '/organizations', icon: Building2, module: 'organizations' },
  { label: 'Members', to: '/members', icon: Users, module: 'members' },
  { label: 'Public Registrations', to: '/public-registrations', icon: ClipboardList, module: 'members' },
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
  { label: 'Organization Settings', to: '/settings', icon: Settings, module: 'settings' },
  { label: 'Branch Management', to: '/settings?tab=branches', icon: Building2, module: 'branches' },
  { label: 'QR Code Management', to: '/settings?tab=qr', icon: QrCode, module: 'branches' },
  { label: 'Packages', to: '/packages', icon: Package, module: 'packages' },
  { label: 'Offers', to: '/offers', icon: Tag, module: 'offers' },
  { label: 'Staff Management', to: '/staff', icon: UserCog, module: 'staff' },
  { label: 'User Accounts & RBAC', to: '/users', icon: ShieldCheck, module: 'user_accounts' },
  { label: 'Audit Logs', to: '/settings?tab=audit', icon: FileText, module: 'settings' },
]

export function AppLayout() {
  const {
    profile,
    organization,
    branches,
    selectedBranchId,
    setSelectedBranchId,
    canSwitchAllBranches,
    hasPermission,
    signOut,
    isDemoMode,
    switchDemoRole,
    switchDemoUser,
  } = useAuth()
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

  const orgName = organization?.name || 'Gym Management'
  const demoUsers = isDemoMode ? demoStore.getAllUsers() : []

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
          <div className="flex min-w-0 items-center gap-2.5 font-bold text-base text-primary">
            {organization?.logo_url ? (
              <img
                src={organization.logo_url}
                alt={orgName}
                className="h-8 w-8 shrink-0 rounded-md border border-border bg-white object-contain p-0.5"
              />
            ) : (
              <Dumbbell className="h-6 w-6 shrink-0" />
            )}
            <span className="truncate">{orgName}</span>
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
                    const isBranchTab = item.to.includes('tab=branches')
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setSidebarOpen(false)}
                        className={({ isActive }) => {
                          const active = isAuditItem
                            ? location.pathname === '/settings' && location.search.includes('tab=audit')
                            : isBranchTab
                            ? location.pathname === '/settings' && location.search.includes('tab=branches')
                            : item.to === '/settings'
                            ? location.pathname === '/settings' &&
                              !location.search.includes('tab=audit') &&
                              !location.search.includes('tab=branches')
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
        <header className="flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2 lg:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-2 hover:bg-accent lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Branch Context Indicator / Selector */}
            {canSwitchAllBranches ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs">
                <Building2 className="h-3.5 w-3.5 text-primary" />
                <select
                  aria-label="Active branch filter"
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="bg-transparent font-medium outline-none"
                >
                  <option value="all">All Branches ({branches.length})</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground">
                <Lock className="h-3.5 w-3.5 text-primary" />
                {branches.length > 1 ? (
                  <select
                    aria-label="Assigned branch filter"
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="bg-transparent font-medium text-foreground outline-none"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="font-medium text-foreground">
                    {branches[0] ? `${branches[0].name} (${branches[0].code})` : 'Assigned Branch'}
                  </span>
                )}
              </div>
            )}

            {isDemoMode && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-700 dark:text-amber-400">
                <span className="font-semibold">Preview Role:</span>
                <select
                  aria-label="Preview role switcher"
                  value={profile?.role?.slug || 'organization_owner'}
                  onChange={(e) => switchDemoRole(e.target.value as RoleSlug)}
                  className="bg-transparent font-medium outline-none"
                >
                  <option value="platform_super_admin">Platform Super Admin</option>
                  <option value="organization_owner">Organization Owner</option>
                  <option value="organization_admin">Organization Admin</option>
                  <option value="branch_manager">Branch Manager</option>
                  <option value="receptionist">Receptionist</option>
                  <option value="trainer">Trainer</option>
                  <option value="accountant">Accountant</option>
                </select>
                {demoUsers.length > 0 && (
                  <select
                    aria-label="Preview staff account switcher"
                    value={demoUsers.some((u) => u.id === profile?.id) ? profile?.id : ''}
                    onChange={(e) => {
                      if (e.target.value) switchDemoUser(e.target.value)
                    }}
                    className="border-l border-amber-500/30 bg-transparent pl-2 font-medium outline-none"
                  >
                    <option value="">Switch Account...</option>
                    {demoUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} ({u.role?.name})
                      </option>
                    ))}
                  </select>
                )}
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

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
