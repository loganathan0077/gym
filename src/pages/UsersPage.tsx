import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore, SYSTEM_ROLES } from '@/lib/demoStore'
import { userService } from '@/services/userService'
import { branchService } from '@/services/branchService'
import type { Branch, Role, RoleSlug, UserProfile } from '@/types/database'
import { Edit2, Plus, ShieldCheck, UserPlus, X } from 'lucide-react'

export function UsersPage() {
  const {
    profile,
    organization,
    branches: contextBranches,
    hasPermission,
    isPlatformSuperAdmin,
    isDemoMode,
  } = useAuth()

  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const canManage = hasPermission('user_accounts', 'manage')

  const [users, setUsers] = useState<UserProfile[]>([])
  const [roles, setRoles] = useState<Role[]>(SYSTEM_ROLES)
  const [branches, setBranches] = useState<Branch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Create Staff Modal
  const [createOpen, setCreateOpen] = useState(false)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [roleSlug, setRoleSlug] = useState<RoleSlug>('receptionist')
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([])
  const [defaultBranchId, setDefaultBranchId] = useState('')
  const [saving, setSaving] = useState(false)

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null)
  const [editRoleSlug, setEditRoleSlug] = useState<RoleSlug>('receptionist')
  const [editBranchIds, setEditBranchIds] = useState<string[]>([])
  const [editDefaultBranchId, setEditDefaultBranchId] = useState('')
  const [editStatus, setEditStatus] = useState<'active' | 'inactive' | 'suspended'>('active')

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (isDemoMode) {
        setUsers(demoStore.getUsers(orgId))
        setBranches(demoStore.getBranches(orgId))
        setRoles(SYSTEM_ROLES)
      } else {
        const [uList, rList, bList] = await Promise.all([
          userService.listUsers(orgId),
          userService.listRoles(),
          branchService.list(orgId),
        ])
        setUsers(uList)
        setRoles(rList)
        setBranches(bList)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load user accounts')
    } finally {
      setLoading(false)
    }
  }, [isDemoMode, orgId])

  useEffect(() => {
    loadData()
  }, [loadData, contextBranches.length])

  const assignableRoles = roles.filter((r) => {
    if (!isPlatformSuperAdmin && ['platform_super_admin', 'super_admin'].includes(r.slug)) {
      return false
    }
    return true
  })

  const openCreateModal = () => {
    setError(null)
    setFullName('')
    setEmail('')
    setMobile('')
    setPassword('')
    setRoleSlug('receptionist')
    const firstBranch = branches[0]?.id || ''
    setSelectedBranchIds(firstBranch ? [firstBranch] : [])
    setDefaultBranchId(firstBranch)
    setCreateOpen(true)
  }

  const openEditModal = (u: UserProfile) => {
    setError(null)
    setEditingUser(u)
    setEditRoleSlug(u.role?.slug || 'receptionist')
    const assigned =
      u.assigned_branch_ids && u.assigned_branch_ids.length > 0
        ? u.assigned_branch_ids
        : u.default_branch_id
        ? [u.default_branch_id]
        : []
    setEditBranchIds(assigned)
    setEditDefaultBranchId(u.default_branch_id || assigned[0] || '')
    setEditStatus(u.status)
  }

  const toggleBranchSelection = (
    branchId: string,
    current: string[],
    setList: (next: string[]) => void,
    currentDefault: string,
    setDefault: (id: string) => void
  ) => {
    if (current.includes(branchId)) {
      const next = current.filter((id) => id !== branchId)
      setList(next)
      if (currentDefault === branchId) {
        setDefault(next[0] || '')
      }
    } else {
      const next = [...current, branchId]
      setList(next)
      if (!currentDefault) setDefault(branchId)
    }
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const isOwnerOrAdminRole = ['organization_owner', 'organization_admin', 'admin', 'platform_super_admin'].includes(
      roleSlug
    )
    if (!isOwnerOrAdminRole && selectedBranchIds.length === 0) {
      setError('Assign at least one branch for branch-level staff accounts.')
      return
    }

    setSaving(true)
    try {
      if (isDemoMode) {
        demoStore.createUserAccount({
          organizationId: orgId,
          fullName,
          email,
          mobile,
          password: password || 'Pass@123',
          roleSlug,
          branchIds: selectedBranchIds,
          defaultBranchId: defaultBranchId || selectedBranchIds[0] || null,
          actorId: profile?.id,
        })
      } else {
        const roleObj = roles.find((r) => r.slug === roleSlug)
        if (!roleObj) throw new Error('Selected role not found')
        await userService.createStaffAccount({
          organizationId: orgId,
          fullName,
          email,
          password,
          mobile,
          roleId: roleObj.id,
          branchIds: selectedBranchIds,
          defaultBranchId: defaultBranchId || selectedBranchIds[0] || null,
        })
      }
      setCreateOpen(false)
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to create staff account')
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingUser) return
    setError(null)
    setSaving(true)
    try {
      if (isDemoMode) {
        demoStore.updateUserAssignments({
          userId: editingUser.id,
          organizationId: orgId,
          roleSlug: editRoleSlug,
          branchIds: editBranchIds,
          defaultBranchId: editDefaultBranchId || editBranchIds[0] || null,
          status: editStatus,
          actorId: profile?.id,
        })
      } else {
        const roleObj = roles.find((r) => r.slug === editRoleSlug)
        if (!roleObj) throw new Error('Selected role not found')
        await userService.assignRoleAndBranches({
          organizationId: orgId,
          userId: editingUser.id,
          roleId: roleObj.id,
          branchIds: editBranchIds,
          defaultBranchId: editDefaultBranchId || editBranchIds[0] || null,
          status: editStatus,
        })
      }
      setEditingUser(null)
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to update user assignments')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (user: UserProfile) => {
    const next = user.status === 'active' ? 'inactive' : 'active'
    setError(null)
    try {
      if (isDemoMode) {
        demoStore.updateUserAssignments({
          userId: user.id,
          organizationId: orgId,
          roleSlug: user.role?.slug || 'receptionist',
          branchIds:
            user.assigned_branch_ids ||
            (user.default_branch_id ? [user.default_branch_id] : []),
          defaultBranchId: user.default_branch_id,
          status: next,
          actorId: profile?.id,
        })
        await loadData()
        return
      }
      await userService.assignRoleAndBranches({
        organizationId: orgId,
        userId: user.id,
        roleId: user.role_id,
        branchIds:
          user.assigned_branch_ids ||
          (user.default_branch_id ? [user.default_branch_id] : []),
        defaultBranchId: user.default_branch_id,
        status: next,
      })
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to update account status')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">User Accounts & RBAC</h1>
          <p className="text-sm text-muted-foreground">
            Create staff login accounts, assign roles, and restrict access to authorized branches
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Create Staff Account
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Staff Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Assigned Branches</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  Loading users...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No staff accounts found in this organization.
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const isOrgWide = [
                  'platform_super_admin',
                  'super_admin',
                  'organization_owner',
                  'organization_admin',
                  'admin',
                ].includes(u.role?.slug || '')
                const branchIds =
                  u.assigned_branch_ids && u.assigned_branch_ids.length > 0
                    ? u.assigned_branch_ids
                    : u.default_branch_id
                    ? [u.default_branch_id]
                    : []
                return (
                  <tr key={u.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                        <span>{u.full_name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {u.role?.name || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {isOrgWide ? (
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
                          All Organization Branches
                        </span>
                      ) : branchIds.length === 0 ? (
                        <span className="text-xs text-muted-foreground">No branches assigned</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {branchIds.map((bid) => {
                            const b = branches.find((br) => br.id === bid)
                            return (
                              <span
                                key={bid}
                                className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px]"
                              >
                                {b ? `${b.name} (${b.code})` : bid}
                              </span>
                            )
                          })}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                          u.status === 'active'
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : 'bg-rose-500/10 text-rose-600'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Assign
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStatus(u)}
                            className="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                          >
                            {u.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create Staff Account Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold">Create Staff Login Account</h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 hover:bg-accent"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Full Name *</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Mobile</label>
                  <input
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Login Email *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@metrogym.in"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Initial Password *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Role *</label>
                  <select
                    value={roleSlug}
                    onChange={(e) => setRoleSlug(e.target.value as RoleSlug)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r.id} value={r.slug}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                <label className="block text-xs font-semibold">
                  Authorized Branches (Select 1 or more)
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {branches.map((b) => (
                    <label
                      key={b.id}
                      className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs cursor-pointer hover:bg-accent"
                    >
                      <input
                        type="checkbox"
                        checked={selectedBranchIds.includes(b.id)}
                        onChange={() =>
                          toggleBranchSelection(
                            b.id,
                            selectedBranchIds,
                            setSelectedBranchIds,
                            defaultBranchId,
                            setDefaultBranchId
                          )
                        }
                      />
                      <span className="truncate font-medium">{b.name}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        ({b.code})
                      </span>
                    </label>
                  ))}
                </div>
                {selectedBranchIds.length > 1 && (
                  <div className="pt-2">
                    <label className="mb-1 block text-xs font-medium">Default Branch</label>
                    <select
                      value={defaultBranchId}
                      onChange={(e) => setDefaultBranchId(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                    >
                      {selectedBranchIds.map((bid) => {
                        const b = branches.find((br) => br.id === bid)
                        return (
                          <option key={bid} value={bid}>
                            {b?.name || bid}
                          </option>
                        )
                      })}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? 'Creating...' : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Role & Branch Assignments Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Edit Role & Branches</h2>
                <p className="text-xs text-muted-foreground">
                  {editingUser.full_name} ({editingUser.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded p-1 hover:bg-accent"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateUser} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium">Role</label>
                <select
                  value={editRoleSlug}
                  onChange={(e) => setEditRoleSlug(e.target.value as RoleSlug)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  {assignableRoles.map((r) => (
                    <option key={r.id} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>

              <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                <label className="block text-xs font-semibold">Authorized Branches</label>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {branches.map((b) => (
                    <label
                      key={b.id}
                      className="flex items-center gap-2 rounded border border-border bg-card px-2.5 py-1.5 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={editBranchIds.includes(b.id)}
                        onChange={() =>
                          toggleBranchSelection(
                            b.id,
                            editBranchIds,
                            setEditBranchIds,
                            editDefaultBranchId,
                            setEditDefaultBranchId
                          )
                        }
                      />
                      <span className="font-medium">{b.name}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        ({b.code})
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? 'Updating...' : 'Save Assignments'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
