import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { Settings } from 'lucide-react'

export function SettingsPage() {
  const { isDemoMode } = useAuth()
  const [auditLogs, setAuditLogs] = useState<any[]>([])

  useEffect(() => {
    if (isDemoMode) {
      setAuditLogs([
        { id: 'al1', action: 'CREATE', module: 'members', created_at: new Date().toISOString() },
        { id: 'al2', action: 'ACTIVATE', module: 'memberships', created_at: new Date().toISOString() },
      ])
      return
    }
    supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(50).then(({ data }) => {
      setAuditLogs(data || [])
    })
  }, [isDemoMode])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings & Audit Logs</h1>
        <p className="text-sm text-muted-foreground">Organization configuration and security audit trail</p>
      </div>

      <div className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4 flex items-center gap-2 font-semibold">
          <Settings className="h-4 w-4 text-primary" />
          Recent Audit Logs
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2">Module</th>
                <th className="px-4 py-2">Action</th>
                <th className="px-4 py-2">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2 font-medium capitalize">{log.module}</td>
                  <td className="px-4 py-2 font-mono text-xs">{log.action}</td>
                  <td className="px-4 py-2 text-muted-foreground">{new Date(log.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
