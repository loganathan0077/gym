import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { ShieldCheck } from 'lucide-react'

export function UsersPage() {
  const { isDemoMode } = useAuth()
  const [users, setUsers] = useState<any[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isDemoMode) {
      setUsers([
        { id: 'u1', full_name: 'Owner Admin', email: 'owner@gymflow.local', role: { name: 'Super Admin / Owner' }, status: 'active' },
        { id: 'u2', full_name: 'Neha Kapoor', email: 'neha@gymflow.local', role: { name: 'Receptionist' }, status: 'active' },
      ])
      return
    }
    supabase.from('profiles').select('*, role:roles(name)').order('created_at', { ascending: false }).then(({ data, error }) => {
      if (error) setError(error.message)
      else setUsers(data || [])
    })
  }, [isDemoMode])

  const toggleStatus = async (user: any) => {
    const next = user.status === 'active' ? 'inactive' : 'active'
    if (isDemoMode) {
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, status: next } : u)))
      return
    }
    const { error } = await supabase.from('profiles').update({ status: next }).eq('id', user.id)
    if (error) { setError(error.message); return }
    setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, status: next } : u)))
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">User Accounts & RBAC</h1>
        <p className="text-sm text-muted-foreground">Manage employee login accounts, roles, and account status</p>
      </div>
      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-medium flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" />{u.full_name}</td>
                <td className="px-4 py-3">{u.email}</td>
                <td className="px-4 py-3">{u.role?.name || '—'}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${u.status === 'active' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>{u.status}</span></td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => toggleStatus(u)} className="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent">
                    {u.status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
