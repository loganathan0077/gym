import React, { createContext, useContext, useEffect, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import type { PermissionAction, RoleSlug, UserProfile } from '@/types/database'

interface AuthContextType {
  session: Session | null
  user: User | null
  profile: UserProfile | null
  permissions: Set<string>
  loading: boolean
  isDemoMode: boolean
  hasPermission: (module: string, action?: PermissionAction) => boolean
  hasRole: (roles: RoleSlug | RoleSlug[]) => boolean
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>
  signOut: () => Promise<void>
  switchDemoRole: (roleSlug: RoleSlug) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

const DEMO_ROLE_PERMISSIONS: Record<RoleSlug, string[]> = {
  super_admin: ['*'],
  admin: [
    'dashboard:view',
    'branches:view',
    'members:view',
    'members:create',
    'members:edit',
    'memberships:view',
    'memberships:create',
    'memberships:edit',
    'packages:view',
    'packages:manage',
    'offers:view',
    'offers:manage',
    'payments:view',
    'payments:create',
    'attendance:view',
    'attendance:create',
    'enquiries:view',
    'enquiries:create',
    'enquiries:edit',
    'staff:view',
    'staff:manage',
    'user_accounts:view',
  ],
  branch_manager: [
    'dashboard:view',
    'members:view',
    'members:create',
    'members:edit',
    'memberships:view',
    'memberships:create',
    'memberships:edit',
    'packages:view',
    'offers:view',
    'payments:view',
    'payments:create',
    'attendance:view',
    'attendance:create',
    'enquiries:view',
    'enquiries:create',
    'enquiries:edit',
  ],
  receptionist: [
    'dashboard:view',
    'members:view',
    'members:create',
    'members:edit',
    'memberships:view',
    'memberships:create',
    'memberships:edit',
    'packages:view',
    'offers:view',
    'payments:view',
    'payments:create',
    'attendance:view',
    'attendance:create',
    'enquiries:view',
    'enquiries:create',
    'enquiries:edit',
  ],
  gym_staff: [
    'dashboard:view',
    'members:view',
    'members:create',
    'memberships:view',
    'memberships:create',
    'attendance:view',
    'attendance:create',
    'enquiries:view',
  ],
  trainer: [
    'dashboard:view',
    'members:view',
    'attendance:view',
  ],
  accountant: [
    'dashboard:view',
    'payments:view',
    'payments:approve',
    'expenses:view',
    'expenses:create',
    'expenses:edit',
    'revenue_reports:view',
    'revenue_reports:export',
    'profit_reports:view',
  ],
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [permissions, setPermissions] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const isDemoMode = !isSupabaseConfigured

  const loadUserProfile = async (userId: string) => {
    const { data: profileData, error } = await supabase
      .from('profiles')
      .select('*, role:roles(*)')
      .eq('id', userId)
      .single()

    if (error || !profileData) {
      setProfile(null)
      setPermissions(new Set())
      return
    }

    if (profileData.status !== 'active') {
      await supabase.auth.signOut()
      setProfile(null)
      setPermissions(new Set())
      return
    }

    setProfile(profileData as UserProfile)

    if (profileData.role?.slug === 'super_admin') {
      setPermissions(new Set(['*']))
      return
    }

    const { data: rolePerms } = await supabase
      .from('role_permissions')
      .select('permission:permissions(module, action)')
      .eq('role_id', profileData.role_id)

    const permSet = new Set<string>()
    rolePerms?.forEach((rp: any) => {
      if (rp.permission) {
        permSet.add(`${rp.permission.module}:${rp.permission.action}`)
      }
    })
    setPermissions(permSet)
  }

  const switchDemoRole = (roleSlug: RoleSlug) => {
    const roleNames: Record<string, string> = {
      super_admin: 'Super Admin / Owner',
      admin: 'Admin',
      branch_manager: 'Branch Manager',
      receptionist: 'Receptionist',
      gym_staff: 'Gym Staff',
      trainer: 'Trainer',
      accountant: 'Accountant',
    }
    setProfile({
      id: 'demo-user-id',
      organization_id: 'demo-org-id',
      role_id: `demo-role-${roleSlug}`,
      role: {
        id: `demo-role-${roleSlug}`,
        organization_id: null,
        name: roleNames[roleSlug] || roleSlug,
        slug: roleSlug,
        is_system: true,
      },
      default_branch_id: 'demo-branch-1',
      full_name: `Demo ${roleNames[roleSlug] || roleSlug}`,
      email: `${roleSlug}@gymflow.local`,
      status: 'active',
    })
    setPermissions(new Set(DEMO_ROLE_PERMISSIONS[roleSlug] || []))
  }

  useEffect(() => {
    if (isDemoMode) {
      switchDemoRole('super_admin')
      setLoading(false)
      return
    }

    supabase.auth.getSession().then(({ data: { session } }: { data: { session: Session | null } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        loadUserProfile(session.user.id).finally(() => setLoading(false))
      } else {
        setLoading(false)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: string, session: Session | null) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        loadUserProfile(session.user.id)
      } else {
        setProfile(null)
        setPermissions(new Set())
      }
    })

    return () => subscription.unsubscribe()
  }, [isDemoMode])

  const hasPermission = (module: string, action: PermissionAction = 'view') => {
    if (permissions.has('*')) return true
    return permissions.has(`${module}:${action}`) || permissions.has(`${module}:manage`)
  }

  const hasRole = (roles: RoleSlug | RoleSlug[]) => {
    const slug = profile?.role?.slug
    if (!slug) return false
    return Array.isArray(roles) ? roles.includes(slug) : roles === slug
  }

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return { error: error as Error | null }
  }

  const signOut = async () => {
    if (!isDemoMode) {
      await supabase.auth.signOut()
    }
    setProfile(null)
    setPermissions(new Set())
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        permissions,
        loading,
        isDemoMode,
        hasPermission,
        hasRole,
        signIn,
        signOut,
        switchDemoRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
