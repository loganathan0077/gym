import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { Bell, CheckCheck } from 'lucide-react'

export function NotificationsPage() {
  const { isDemoMode } = useAuth()
  const [items, setItems] = useState<any[]>([])

  useEffect(() => {
    if (isDemoMode) {
      setItems([
        { id: 'n1', title: 'Membership Expiring Soon', message: 'Aarav Sharma (GYM-1001) expires in 5 days.', is_read: false, created_at: new Date().toISOString() },
        { id: 'n2', title: 'Enquiry Follow-up', message: 'Follow up with Karan Mehta today.', is_read: true, created_at: new Date().toISOString() },
      ])
      return
    }
    supabase.from('notifications').select('*').order('created_at', { ascending: false }).then(({ data }) => {
      setItems(data || [])
    })
  }, [isDemoMode])

  const markRead = async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
    if (!isDemoMode) {
      await supabase.from('notifications').update({ is_read: true }).eq('id', id)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Notification Center</h1>
        <p className="text-sm text-muted-foreground">Role-filtered alerts for renewals, enquiries, and operations</p>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border bg-card">
        {items.map((n) => (
          <div key={n.id} className={`flex items-start justify-between p-4 ${n.is_read ? 'opacity-70' : 'bg-primary/5'}`}>
            <div className="flex gap-3">
              <Bell className="mt-0.5 h-4 w-4 text-primary shrink-0" />
              <div>
                <p className="text-sm font-semibold">{n.title}</p>
                <p className="text-sm text-muted-foreground">{n.message}</p>
              </div>
            </div>
            {!n.is_read && (
              <button onClick={() => markRead(n.id)} className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent">
                <CheckCheck className="h-3.5 w-3.5" /> Mark Read
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
