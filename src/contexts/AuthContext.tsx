import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { demoStore, SYSTEM_ROLES } from '@/lib/demoStore'
import {
  organizationService,
  setCachedBranding,
} from '@/services/organizationService'
import type {
  Branch,
  Organization,
  OrganizationSettings,
  PermissionAction,
  RoleSlug,
  UserProfile,
} from '@/types/database'

interface AuthContextType {
  session: Session | null
  user: User | null
  profile: UserProfile | null
  organization: Organization | null
  organizations: Organization[]
  organizationSettings: OrganizationSettings | null
  branches: Branch[]
  assignedBranchIds: string[]
  selectedBranchId: string
  activeBranchFilterIds: string[] | null
  activeBranchForCreate: string | null
  canSwitchAllBranches: boolean
  isPlatformSuperAdmin: boolean
  isOrgOwnerOrAdmin: boolean
  permissions: Set<string>
  loading: boolean
  isDemoMode: boolean
  hasPermission: (module: string, action?: PermissionAction) => boolean
  hasRole: (roles: RoleSlug | RoleSlug[]) => boolean
  setSelectedBranchId: (branchId: string) => void
  switchOrganization: (organizationId: string) => Promise<void>
  refreshTenantContext: () => Promise<void>
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>
  signOut: () => Promise<void>
  switchDemoRole: (roleSlug: RoleSlug) => void
  switchDemoUser: (userId: string) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

const FULL_ORG_PERMISSIONS = [
  'dashboard:view',
  'organizations:view',
  'organizations:manage',
  'branches:view',
  'branches:create',
  'branches:edit',
  'branches:manage',
  'members:view',
  'members:create',
  'members:edit',
  'members:delete',
  'memberships:view',
  'memberships:create',
  'memberships:edit',
  'packages:view',
  'packages:manage',
  'offers:view',
  'offers:manage',
  'payments:view',
  'payments:create',
  'payments:approve',
  'revenue_reports:view',
  'revenue_reports:export',
  'expenses:view',
  'expenses:create',
  'expenses:edit',
  'profit_reports:view',
  'attendance:view',
  'attendance:create',
  'enquiries:view',
  'enquiries:create',
  'enquiries:edit',
  'staff:view',
  'staff:manage',
  'user_accounts:view',
  'user_accounts:create',
  'user_accounts:edit',
  'user_accounts:manage',
  'settings:view',
  'settings:manage',
]

const DEMO_ROLE_PERMISSIONS: Record<RoleSlug, string[]> = {
  platform_super_admin: ['*'],
  super_admin: ['*'],
  organization_owner: ['*'],
  organization_admin: FULL_ORG_PERMISSIONS,
  admin: FULL_ORG_PERMISSIONS,
  branch_manager: [
    'dashboard:view',
    'branches:view',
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
    'revenue_reports:view',
    'expenses:view',
    'expenses:create',
    'attendance:view',
    'attendance:create',
    'enquiries:view',
    'enquiries:create',
    'enquiries:edit',
    'staff:view',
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
  trainer: ['dashboard:view', 'members:view', 'memberships:view', 'attendance:view'],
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

function isOwnerOrAdminSlug(slug?: string | null): boolean {
  return Boolean(
    slug &&
      ['platform_super_admin', 'super_admin', 'organization_owner', 'organization_admin', 'admin'].includes(
        slug
      )
  )
}

function isPlatformAdminSlug(slug?: string | null): boolean {
  return Boolean(slug && ['platform_super_admin', 'super_admin'].includes(slug))
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [organization, setOrganization] = useState<Organization | null>(null)
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [organizationSettings, setOrganizationSettings] = useState<OrganizationSettings | null>(null)
  const [branches, setBranches] = useState<Branch[]>([])
  const [assignedBranchIds, setAssignedBranchIds] = useState<string[]>([])
  const [selectedBranchId, setSelectedBranchIdState] = useState<string>('all')
  const [permissions, setPermissions] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const isDemoMode = !isSupabaseConfigured

  const roleSlug = profile?.role?.slug
  const isPlatformSuperAdmin = isPlatformAdminSlug(roleSlug)
  const isOrgOwnerOrAdmin = isOwnerOrAdminSlug(roleSlug)
  const canSwitchAllBranches = isOrgOwnerOrAdmin

  const syncBranding = useCallback((org: Organization | null) => {
    if (org) {
      setCachedBranding(org)
      if (typeof document !== 'undefined') {
        document.title = `${org.name} — Gym Management`
      }
    }
  }, [])

  const syncDemoTenantState = useCallback(
    (activeProfile: UserProfile | null) => {
      if (!activeProfile) return
      const orgId = activeProfile.organization_id
      const activeOrg = demoStore.getOrganization(orgId)
      const orgSettings = demoStore.getOrganizationSettings(orgId)
      const allAccessibleOrgs = isPlatformAdminSlug(activeProfile.role?.slug)
        ? demoStore.getOrganizations()
        : [activeOrg]

      const ownerOrAdmin = isOwnerOrAdminSlug(activeProfile.role?.slug)
      const userAssigned =
        activeProfile.assigned_branch_ids && activeProfile.assigned_branch_ids.length > 0
          ? activeProfile.assigned_branch_ids
          : activeProfile.default_branch_id
          ? [activeProfile.default_branch_id]
          : []

      const orgBranches = demoStore.getBranches(
        orgId,
        ownerOrAdmin ? null : userAssigned
      )

      setOrganization(activeOrg)
      setOrganizations(allAccessibleOrgs)
      setOrganizationSettings(orgSettings)
      setBranches(orgBranches)
      setAssignedBranchIds(ownerOrAdmin ? orgBranches.map((b) => b.id) : userAssigned)
      syncBranding(activeOrg)

      setSelectedBranchIdState((prev) => {
        if (ownerOrAdmin) {
          if (prev === 'all' || orgBranches.some((b) => b.id === prev)) return prev
          return 'all'
        }
        if (orgBranches.some((b) => b.id === prev)) return prev
        return orgBranches[0]?.id || userAssigned[0] || ''
      })
    },
    [syncBranding]
  )

  const loadSupabaseTenantContext = useCallback(
    async (userProfile: UserProfile, targetOrgId?: string) => {
      const orgList = await organizationService.listAuthorized().catch(() => [])
      const orgId = targetOrgId || userProfile.organization_id || orgList[0]?.id
      const ownerOrAdmin = isOwnerOrAdminSlug(userProfile.role?.slug)

      if (!orgId) {
        setOrganizations(orgList)
        setOrganization(null)
        setOrganizationSettings(null)
        setBranches([])
        setAssignedBranchIds([])
        setSelectedBranchId('')
        return
      }

      const [activeOrg, orgSettings, branchList, assignmentsRes] = await Promise.all([
        organizationService.getById(orgId).catch(() => null),
        organizationService.getSettings(orgId).catch(() => null),
        supabase
          .from('gym_branches')
          .select('*')
          .eq('organization_id', orgId)
          .order('created_at', { ascending: true }),
        supabase
          .from('gym_user_access')
          .select('branch_id')
          .eq('user_id', userProfile.id)
          .eq('organization_id', orgId)
          .eq('status', 'active'),
      ])

      const allOrgBranches = (branchList.data || []) as Branch[]
      const assignedIds = (assignmentsRes.data || [])
        .map((a: any) => a.branch_id)
        .filter(Boolean)
      const effectiveAssigned =
        assignedIds.length > 0
          ? assignedIds
          : userProfile.default_branch_id
          ? [userProfile.default_branch_id]
          : []

      const visibleBranches = ownerOrAdmin
        ? allOrgBranches
        : allOrgBranches.filter((b) => effectiveAssigned.includes(b.id))

      setOrganizations(orgList.length > 0 ? orgList : activeOrg ? [activeOrg] : [])
      setOrganization(activeOrg)
      setOrganizationSettings(orgSettings)
      setBranches(visibleBranches)
      setAssignedBranchIds(ownerOrAdmin ? visibleBranches.map((b) => b.id) : effectiveAssigned)
      syncBranding(activeOrg)

      setSelectedBranchIdState((prev) => {
        if (ownerOrAdmin) {
          if (prev === 'all' || visibleBranches.some((b) => b.id === prev)) return prev
          return 'all'
        }
        if (visibleBranches.some((b) => b.id === prev)) return prev
        return visibleBranches[0]?.id || effectiveAssigned[0] || ''
      })
    },
    [syncBranding]
  )

  const loadUserProfile = useCallback(
    async (userId: string) => {
      const { data: accessRows, error } = await supabase
        .from('gym_user_access')
        .select('*')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: true })

      if (error || !accessRows || accessRows.length === 0) {
        setProfile(null)
        setPermissions(new Set())
        return
      }

      const primary = accessRows[0] as any
      const roleSlug = primary.role as RoleSlug
      const typedProfile: UserProfile = {
        id: userId,
        full_name: primary.full_name || primary.email || 'GymFlow User',
        email: primary.email || '',
        role_id: primary.id,
        organization_id: primary.organization_id || undefined,
        default_branch_id: primary.branch_id || null,
        status: primary.status,
        role: {
          id: primary.id,
          organization_id: primary.organization_id || null,
          name: roleSlug.replace(/_/g, ' '),
          slug: roleSlug,
          description: '',
          is_system: true,
        },
      }
      setProfile(typedProfile)

      if (
        roleSlug === 'super_admin' ||
        roleSlug === 'platform_super_admin' ||
        roleSlug === 'organization_owner'
      ) {
        setPermissions(new Set(['*']))
      } else {
        setPermissions(new Set(DEMO_ROLE_PERMISSIONS[roleSlug] || []))
      }

      await loadSupabaseTenantContext(typedProfile)
    },
    [loadSupabaseTenantContext]
  )

  const switchDemoRole = useCallback(
    (roleSlugInput: RoleSlug) => {
      const roleObj =
        SYSTEM_ROLES.find((r) => r.slug === roleSlugInput) || {
          id: `demo-role-${roleSlugInput}`,
          organization_id: null,
          name:
            roleSlugInput === 'super_admin'
              ? 'Platform Super Admin'
              : roleSlugInput === 'admin'
              ? 'Organization Admin'
              : roleSlugInput,
          slug: roleSlugInput,
          is_system: true,
        }

      const activeOrgId = demoStore.getActiveOrganizationId()
      const orgBranches = demoStore.getBranches(activeOrgId)
      const firstBranchId = orgBranches[0]?.id || 'demo-branch-1'
      const ownerOrAdmin = isOwnerOrAdminSlug(roleSlugInput)

      const nextProfile: UserProfile = {
        id: roleSlugInput === 'trainer' ? 'demo-trainer-user' : 'demo-user-id',
        organization_id: activeOrgId,
        role_id: roleObj.id,
        role: roleObj,
        default_branch_id: firstBranchId,
        assigned_branch_ids: ownerOrAdmin ? orgBranches.map((b) => b.id) : [firstBranchId],
        full_name: `Demo ${roleObj.name}`,
        email: `${roleSlugInput}@gymflow.local`,
        status: 'active',
      }

      setProfile(nextProfile)
      setPermissions(new Set(DEMO_ROLE_PERMISSIONS[roleSlugInput] || []))
      syncDemoTenantState(nextProfile)
    },
    [syncDemoTenantState]
  )

  const switchDemoUser = useCallback(
    (userId: string) => {
      const target = demoStore.getAllUsers().find((u) => u.id === userId)
      if (!target || target.status !== 'active') return
      demoStore.setActiveOrganization(target.organization_id)
      const slug = target.role?.slug || 'receptionist'
      setProfile(target)
      setPermissions(new Set(DEMO_ROLE_PERMISSIONS[slug] || []))
      syncDemoTenantState(target)
    },
    [syncDemoTenantState]
  )

  useEffect(() => {
    if (isDemoMode) {
      switchDemoRole('organization_owner')
      setLoading(false)
      return
    }

    supabase.auth
      .getSession()
      .then(({ data: { session } }: { data: { session: Session | null } }) => {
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
        setOrganization(null)
        setBranches([])
        setPermissions(new Set())
      }
    })

    return () => subscription.unsubscribe()
  }, [isDemoMode, loadUserProfile, switchDemoRole])

  // Keep demo tenant state reactive to store mutations (e.g. new branch, org branding update)
  useEffect(() => {
    if (!isDemoMode || !profile) return
    return demoStore.subscribe(() => {
      syncDemoTenantState(profile)
    })
  }, [isDemoMode, profile, syncDemoTenantState])

  const setSelectedBranchId = useCallback(
    (branchId: string) => {
      if (branchId === 'all') {
        if (!canSwitchAllBranches) return
        setSelectedBranchIdState('all')
        return
      }
      if (branches.some((b) => b.id === branchId)) {
        setSelectedBranchIdState(branchId)
      }
    },
    [branches, canSwitchAllBranches]
  )

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      if (!isPlatformSuperAdmin && profile?.organization_id !== organizationId) {
        throw new Error('Unauthorized organization switch')
      }
      if (isDemoMode) {
        demoStore.setActiveOrganization(organizationId)
        if (profile) {
          const updatedProfile: UserProfile = {
            ...profile,
            organization_id: organizationId,
            default_branch_id: demoStore.getBranches(organizationId)[0]?.id || null,
          }
          setProfile(updatedProfile)
          syncDemoTenantState(updatedProfile)
          setSelectedBranchIdState('all')
        }
        return
      }
      if (profile) {
        await loadSupabaseTenantContext(profile, organizationId)
        setSelectedBranchIdState('all')
      }
    },
    [isDemoMode, isPlatformSuperAdmin, loadSupabaseTenantContext, profile, syncDemoTenantState]
  )

  const refreshTenantContext = useCallback(async () => {
    if (isDemoMode) {
      if (profile) syncDemoTenantState(profile)
      return
    }
    if (profile) {
      await loadSupabaseTenantContext(profile, organization?.id || profile.organization_id)
    }
  }, [isDemoMode, loadSupabaseTenantContext, organization?.id, profile, syncDemoTenantState])

  const activeBranchFilterIds = useMemo<string[] | null>(() => {
    if (canSwitchAllBranches) {
      return selectedBranchId === 'all' ? null : [selectedBranchId]
    }
    if (selectedBranchId && selectedBranchId !== 'all' && assignedBranchIds.includes(selectedBranchId)) {
      return [selectedBranchId]
    }
    return assignedBranchIds
  }, [assignedBranchIds, canSwitchAllBranches, selectedBranchId])

  const activeBranchForCreate = useMemo<string | null>(() => {
    if (selectedBranchId && selectedBranchId !== 'all') return selectedBranchId
    return branches[0]?.id || profile?.default_branch_id || null
  }, [branches, profile?.default_branch_id, selectedBranchId])

  const hasPermission = useCallback(
    (module: string, action: PermissionAction = 'view') => {
      if (permissions.has('*')) return true
      return permissions.has(`${module}:${action}`) || permissions.has(`${module}:manage`)
    },
    [permissions]
  )

  const hasRole = useCallback(
    (roles: RoleSlug | RoleSlug[]) => {
      const slug = profile?.role?.slug
      if (!slug) return false
      return Array.isArray(roles) ? roles.includes(slug) : roles === slug
    },
    [profile?.role?.slug]
  )

  const signIn = async (email: string, password: string) => {
    if (isDemoMode) {
      const found = demoStore
        .getAllUsers()
        .find((u) => u.email.toLowerCase() === email.trim().toLowerCase())
      if (!found) {
        return { error: new Error('Invalid email or password') }
      }
      if (found.password && found.password !== password) {
        return { error: new Error('Invalid email or password') }
      }
      if (found.status !== 'active') {
        return { error: new Error('Account is inactive or suspended') }
      }
      switchDemoUser(found.id)
      return { error: null }
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return { error: error as Error | null }
  }

  const signOut = async () => {
    if (!isDemoMode) {
      await supabase.auth.signOut()
    }
    setProfile(null)
    setOrganization(null)
    setOrganizations([])
    setBranches([])
    setAssignedBranchIds([])
    setPermissions(new Set())
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        organization,
        organizations,
        organizationSettings,
        branches,
        assignedBranchIds,
        selectedBranchId,
        activeBranchFilterIds,
        activeBranchForCreate,
        canSwitchAllBranches,
        isPlatformSuperAdmin,
        isOrgOwnerOrAdmin,
        permissions,
        loading,
        isDemoMode,
        hasPermission,
        hasRole,
        setSelectedBranchId,
        switchOrganization,
        refreshTenantContext,
        signIn,
        signOut,
        switchDemoRole,
        switchDemoUser,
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
