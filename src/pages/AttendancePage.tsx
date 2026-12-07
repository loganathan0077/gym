import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { attendanceService } from '@/services/attendanceService'
import { memberService } from '@/services/memberService'
import type { Member } from '@/types/database'
import { CalendarCheck, LogIn, LogOut, Search } from 'lucide-react'

export function AttendancePage() {
  const { profile, isDemoMode } = useAuth()
  const [records, setRecords] = useState<any[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      if (isDemoMode) {
        setMembers([
          { id: '1', organization_id: 'demo', branch_id: 'demo-branch-1', member_code: 'GYM-1001', full_name: 'Aarav Sharma', mobile: '9876543210', joining_date: '2026-10-01', status: 'active', created_at: '' },
          { id: '2', organization_id: 'demo', branch_id: 'demo-branch-1', member_code: 'GYM-1002', full_name: 'Priya Nair', mobile: '9876501234', joining_date: '2026-11-15', status: 'active', created_at: '' },
        ])
        setRecords([
          { id: 'a1', member_id: '1', check_in_time: new Date().toISOString(), check_in_method: 'manual', member: { member_code: 'GYM-1001', full_name: 'Aarav Sharma', status: 'active' } },
        ])
        return
      }
      try {
        const [att, mems] = await Promise.all([attendanceService.listToday(), memberService.list()])
        setRecords(att)
        setMembers(mems)
      } catch (err: any) {
        setError(err.message)
      }
    }
    load()
  }, [isDemoMode])

  const handleCheckIn = async (member: Member) => {
    setError(null)
    if (member.status !== 'active') {
      setError(`Cannot check in ${member.full_name}: membership is ${member.status}`)
      return
    }
    if (records.some((r) => r.member_id === member.id && !r.check_out_time)) {
      setError(`${member.full_name} is already checked in today.`)
      return
    }
    if (isDemoMode) {
      setRecords((prev) => [
        { id: crypto.randomUUID(), member_id: member.id, check_in_time: new Date().toISOString(), check_in_method: 'search', member },
        ...prev,
      ])
      return
    }
    try {
      const rec = await attendanceService.checkIn({
        organization_id: profile!.organization_id,
        branch_id: member.branch_id,
        member_id: member.id,
        check_in_method: 'search',
        recorded_by: profile?.id,
      })
      setRecords((prev) => [rec, ...prev])
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleCheckOut = async (id: string) => {
    if (isDemoMode) {
      setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, check_out_time: new Date().toISOString() } : r)))
      return
    }
    await attendanceService.checkOut(id)
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, check_out_time: new Date().toISOString() } : r)))
  }

  const matchingMembers = search.trim()
    ? members.filter(
        (m) =>
          m.full_name.toLowerCase().includes(search.toLowerCase()) ||
          m.member_code.toLowerCase().includes(search.toLowerCase()) ||
          m.mobile.includes(search)
      )
    : []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Attendance Management</h1>
        <p className="text-sm text-muted-foreground">Check-in members by ID, name, or mobile number</p>
      </div>

      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search member ID, name, or mobile to check in..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        {matchingMembers.length > 0 && (
          <div className="divide-y divide-border rounded-lg border border-border">
            {matchingMembers.slice(0, 5).map((m) => (
              <div key={m.id} className="flex items-center justify-between p-3 text-sm">
                <div>
                  <span className="font-mono font-medium mr-2">{m.member_code}</span>
                  <span className="font-medium">{m.full_name}</span>
                  <span className="ml-2 text-xs text-muted-foreground">({m.mobile})</span>
                </div>
                <button
                  onClick={() => handleCheckIn(m)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <LogIn className="h-3.5 w-3.5" /> Check In
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3 flex items-center gap-2 font-semibold text-sm">
          <CalendarCheck className="h-4 w-4 text-primary" />
          Today's Check-ins ({records.length})
        </div>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Member ID</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Check-in Time</th>
              <th className="px-4 py-3">Check-out Time</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {records.map((r) => (
              <tr key={r.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-mono">{r.member?.member_code}</td>
                <td className="px-4 py-3 font-medium">{r.member?.full_name}</td>
                <td className="px-4 py-3">{new Date(r.check_in_time).toLocaleTimeString()}</td>
                <td className="px-4 py-3">{r.check_out_time ? new Date(r.check_out_time).toLocaleTimeString() : 'Active'}</td>
                <td className="px-4 py-3 text-right">
                  {!r.check_out_time && (
                    <button
                      onClick={() => handleCheckOut(r.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Check Out
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
