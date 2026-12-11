import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { supabase } from '@/lib/supabase'
import { memberService } from '@/services/memberService'
import { maskAadhaar } from '@/lib/payment-utils'
import type { Member, Membership, Payment } from '@/types/database'
import { Plus, Search, IdCard, X, Eye, CreditCard, Edit2, Printer } from 'lucide-react'
import { differenceInYears, parseISO } from 'date-fns'
import { PrintableJoiningForm } from '@/components/PrintableJoiningForm'
import { AddPaymentModal } from '@/components/AddPaymentModal'
import { PrintablePaymentReceipt } from '@/components/PrintablePaymentReceipt'

const MEDICAL_CONDITIONS = [
  'Diabetes',
  'Blood Pressure',
  'Asthma',
  'Heart-related conditions',
  'Thyroid conditions',
  'Bone fracture / injury',
  'Joint pain',
  'Other',
  'None',
]

const FITNESS_GOALS = [
  'Weight Gain',
  'Weight Loss',
  'General Fitness',
  'Muscle Building',
  'Strength Training',
  'Bodybuilding',
  'Endurance Improvement',
  'Rehabilitation / Recovery',
  'Sports Fitness',
  'Other',
]

const memberSchema = z.object({
  full_name: z.string().min(2, 'Full name is required'),
  mobile: z.string().min(10, 'Valid mobile number is required'),
  dob: z.string().min(1, 'Date of Birth is required'),
  gender: z.enum(['male', 'female', 'other']),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  aadhaar_number: z.string().optional(),
  address: z.string().optional(),
  emergency_contact: z.string().min(10, 'Emergency contact number is required'),
  blood_group: z.string().optional(),
  current_weight: z.string().optional(),
  height: z.string().optional(),
  target_weight: z.string().optional(),
  medical_conditions: z.array(z.string()).default([]),
  medical_notes: z.string().optional(),
  allergies: z.string().optional(),
  health_consent: z.boolean().default(false),
  fitness_goals: z.array(z.string()).min(1, 'Select at least one reason for joining'),
  fitness_experience: z.enum(['beginner', 'intermediate', 'advanced']).default('beginner'),
  preferred_workout_time: z.enum(['morning', 'afternoon', 'evening', 'flexible']).default('morning'),
  fitness_expectations: z.string().optional(),
  notes: z.string().optional(),
})

type MemberFormValues = z.infer<typeof memberSchema>

export function MembersPage() {
  const {
    profile,
    organization,
    branches,
    activeBranchFilterIds,
    activeBranchForCreate,
    hasPermission,
    hasRole,
    isDemoMode,
  } = useAuth()
  const navigate = useNavigate()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const [members, setMembers] = useState<any[]>([])
  const [allMemberships, setAllMemberships] = useState<any[]>([])
  const [allPayments, setAllPayments] = useState<any[]>([])
  const [selectedBranchForMember, setSelectedBranchForMember] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [memberTab, setMemberTab] = useState<'all' | 'active' | 'pending'>('all')
  const [showModal, setShowModal] = useState(false)
  const [editingMember, setEditingMember] = useState<any | null>(null)
  const [selectedIdCard, setSelectedIdCard] = useState<Member | null>(null)
  const [profileMember, setProfileMember] = useState<any | null>(null)
  const [memberHistory, setMemberHistory] = useState<Membership[]>([])
  const [printData, setPrintData] = useState<{ member: any; branch?: any; membership?: any; payment?: any } | null>(null)
  const [submitMode, setSubmitMode] = useState<'save' | 'save_and_membership'>('save')
  const [collectTarget, setCollectTarget] = useState<{ member: Member; membership: any } | null>(null)
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null)

  const canViewSensitive = hasRole([
    'platform_super_admin',
    'super_admin',
    'organization_owner',
    'organization_admin',
    'admin',
    'trainer',
  ])

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<MemberFormValues>({
    resolver: zodResolver(memberSchema) as any,
    defaultValues: {
      gender: 'male',
      medical_conditions: [],
      fitness_goals: [],
      fitness_experience: 'beginner',
      preferred_workout_time: 'morning',
      health_consent: false,
    },
  })

  const dobValue = watch('dob')
  const selectedMedConditions = watch('medical_conditions') || []
  const selectedFitnessGoals = watch('fitness_goals') || []

  const calculatedAge = useMemo(() => {
    if (!dobValue) return null
    try {
      const age = differenceInYears(new Date(), parseISO(dobValue))
      return age >= 0 ? age : null
    } catch {
      return null
    }
  }, [dobValue])

  const loadMembers = async () => {
    setLoading(true)
    setError(null)
    try {
      if (isDemoMode) {
        const trainerProfileId = profile?.role?.slug === 'trainer' ? profile.id : null
        setMembers(demoStore.getMembers(orgId, activeBranchFilterIds, trainerProfileId))
        setAllMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
        setAllPayments(demoStore.getPayments(orgId, activeBranchFilterIds))
      } else {
        const [memList, msRes, payRes] = await Promise.all([
          memberService.list(orgId, activeBranchFilterIds),
          supabase
            .from('gym_memberships')
            .select('*, plan:gym_packages(name)')
            .eq('organization_id', orgId)
            .order('created_at', { ascending: false }),
          supabase
            .from('gym_payments')
            .select('id, membership_id, amount, status')
            .eq('organization_id', orgId),
        ])
        setMembers(memList)
        setAllMemberships(msRes.data || [])
        setAllPayments(payRes.data || [])
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load members')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadMembers()
    if (!isDemoMode) return
    const trainerProfileId = profile?.role?.slug === 'trainer' ? profile.id : null
    return demoStore.subscribe(() => {
      setMembers(demoStore.getMembers(orgId, activeBranchFilterIds, trainerProfileId))
    })
  }, [isDemoMode, orgId, activeBranchFilterIds, profile?.id, profile?.role?.slug])

  const openCreate = () => {
    setEditingMember(null)
    setSelectedBranchForMember(activeBranchForCreate || branches[0]?.id || '')
    reset({
      full_name: '',
      mobile: '',
      dob: '',
      gender: 'male',
      email: '',
      aadhaar_number: '',
      address: '',
      emergency_contact: '',
      blood_group: 'Unknown',
      current_weight: '',
      height: '',
      target_weight: '',
      medical_conditions: [],
      medical_notes: '',
      allergies: '',
      health_consent: false,
      fitness_goals: [],
      fitness_experience: 'beginner',
      preferred_workout_time: 'morning',
      fitness_expectations: '',
      notes: '',
    })
    setShowModal(true)
  }

  const openEdit = (m: any) => {
    setEditingMember(m)
    reset({
      full_name: m.full_name,
      mobile: m.mobile,
      dob: m.dob || '',
      gender: m.gender || 'male',
      email: m.email || '',
      aadhaar_number: m.aadhaar_number || '',
      address: m.address || '',
      emergency_contact: m.emergency_contact || '',
      blood_group: m.blood_group || 'Unknown',
      current_weight: m.current_weight ? String(m.current_weight) : '',
      height: m.height ? String(m.height) : '',
      target_weight: m.target_weight ? String(m.target_weight) : '',
      medical_conditions: m.medical_conditions || [],
      medical_notes: m.medical_notes || '',
      allergies: m.allergies || '',
      health_consent: Boolean(m.health_consent),
      fitness_goals: m.fitness_goals || [],
      fitness_experience: m.fitness_experience || 'beginner',
      preferred_workout_time: m.preferred_workout_time || 'morning',
      fitness_expectations: m.fitness_expectations || '',
      notes: m.notes || '',
    })
    setShowModal(true)
  }

  const toggleArrayField = (field: 'medical_conditions' | 'fitness_goals', value: string, current: string[]) => {
    if (current.includes(value)) {
      setValue(field, current.filter((v) => v !== value), { shouldValidate: true })
    } else {
      setValue(field, [...current, value], { shouldValidate: true })
    }
  }

  const openPrintForm = async (member: any) => {
    if (isDemoMode) {
      const br = demoStore.getBranches(orgId).find((b) => b.id === member.branch_id)
      const ms = demoStore.getMemberships(orgId).find((m) => m.member_id === member.id)
      const pay = demoStore.getPayments(orgId).find((p) => p.member_id === member.id)
      setPrintData({ member, branch: br, membership: ms, payment: pay })
      return
    }
    const [{ data: freshMember }, { data: branch }, { data: mship }, { data: pay }] = await Promise.all([
      supabase.from('gym_members').select('*').eq('id', member.id).single(),
      supabase.from('gym_branches').select('*').eq('id', member.branch_id).maybeSingle(),
      supabase.from('gym_memberships').select('*, plan:gym_packages(name)').eq('member_id', member.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      hasPermission('payments', 'view')
        ? supabase.from('gym_payments').select('*').eq('member_id', member.id).order('payment_date', { ascending: false }).limit(1).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    setPrintData({
      member: freshMember || member,
      branch: branch || undefined,
      membership: mship || undefined,
      payment: pay || undefined,
    })
  }

  const openProfile = async (member: any) => {
    setProfileMember(member)
    if (isDemoMode) {
      setMemberHistory(demoStore.getMemberships().filter((mh) => mh.member_id === member.id))
      return
    }
    const { data } = await supabase
      .from('gym_memberships')
      .select('*, plan:gym_packages(name)')
      .eq('member_id', member.id)
      .order('created_at', { ascending: false })
    setMemberHistory((data || []) as Membership[])
  }

  const onSubmit = async (data: MemberFormValues) => {
    setError(null)
    const duplicate = members.find((m) => m.mobile === data.mobile && m.id !== editingMember?.id)
    if (duplicate) {
      setError('A member with this mobile number already exists.')
      return
    }

    const today = new Date().toISOString().split('T')[0]
    const payload = {
      full_name: data.full_name,
      mobile: data.mobile,
      dob: data.dob,
      gender: data.gender,
      email: data.email || null,
      aadhaar_last4: data.aadhaar_number
        ? data.aadhaar_number.replace(/\D/g, '').slice(-4) || null
        : null,
      address: data.address || null,
      emergency_contact: data.emergency_contact,
      blood_group: data.blood_group || null,
      current_weight: data.current_weight ? Number(data.current_weight) : null,
      height: data.height ? Number(data.height) : null,
      target_weight: data.target_weight ? Number(data.target_weight) : null,
      medical_conditions: data.medical_conditions,
      medical_notes: data.health_consent ? data.medical_notes || null : null,
      allergies: data.health_consent ? data.allergies || null : null,
      health_consent: data.health_consent,
      fitness_goals: data.fitness_goals,
      notes: [
        data.notes?.trim(),
        data.fitness_experience ? `Experience: ${data.fitness_experience}` : '',
        data.preferred_workout_time ? `Preferred Time: ${data.preferred_workout_time}` : '',
        data.fitness_expectations?.trim() ? `Expectations: ${data.fitness_expectations.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' | ') || null,
    }

    const targetBranchId = editingMember
      ? editingMember.branch_id
      : selectedBranchForMember || activeBranchForCreate || branches[0]?.id

    if (!targetBranchId) {
      setError('No active branch available for this member.')
      return
    }

    if (isDemoMode) {
      if (editingMember) {
        demoStore.updateMember(editingMember.id, payload as any)
        setShowModal(false)
        return
      }
      const nextCode = `GYM-${1001 + demoStore.getMembers(orgId).length}`
      const newMember = {
        id: crypto.randomUUID(),
        organization_id: orgId,
        branch_id: targetBranchId,
        member_code: nextCode,
        ...payload,
        joining_date: today,
        status: 'active',
        created_at: new Date().toISOString(),
      }
      demoStore.addMember(newMember as any)
      setShowModal(false)
      if (submitMode === 'save_and_membership') navigate(`/memberships?memberId=${newMember.id}`)
      return
    }

    try {
      if (editingMember) {
        const { error: updErr } = await supabase.from('gym_members').update(payload).eq('id', editingMember.id)
        if (updErr) throw updErr
        setShowModal(false)
        await loadMembers()
        return
      }

      const nextCode = `GYM-${1001 + members.length}`
      const { data: created, error: insertErr } = await supabase
        .from('gym_members')
        .insert({
          organization_id: orgId,
          branch_id: targetBranchId,
          member_code: nextCode,
          ...payload,
          status: 'active',
        })
        .select()
        .single()

      if (insertErr) throw insertErr
      setShowModal(false)
      await loadMembers()
      if (submitMode === 'save_and_membership' && created) {
        navigate(`/memberships?memberId=${created.id}`)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to save member')
    }
  }

  const todayStr = new Date().toISOString().split('T')[0]
  const hasActiveMembership = (memberId: string) =>
    allMemberships.some(
      (ms) =>
        ms.member_id === memberId &&
        ms.status === 'active' &&
        (!ms.expiry_date || ms.expiry_date >= todayStr)
    )

  const activeMembersCount = members.filter((m) => hasActiveMembership(m.id)).length
  const pendingMembersCount = members.length - activeMembersCount

  const filtered = members.filter((m) => {
    const matchesSearch =
      m.full_name.toLowerCase().includes(search.toLowerCase()) ||
      m.member_code.toLowerCase().includes(search.toLowerCase()) ||
      m.mobile.includes(search)
    const matchesStatus = statusFilter === 'all' || m.status === statusFilter
    const isActive = hasActiveMembership(m.id)
    const matchesTab =
      memberTab === 'all' ||
      (memberTab === 'active' && isActive) ||
      (memberTab === 'pending' && !isActive)
    return matchesSearch && matchesStatus && matchesTab
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Members</h1>
          <p className="text-sm text-muted-foreground">Manage gym members, health & fitness profiles, and ID cards</p>
        </div>
        {hasPermission('members', 'create') && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Register Member
          </button>
        )}
      </div>

      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all' as const, label: 'All Members', count: members.length },
          { key: 'active' as const, label: 'Active Members', count: activeMembersCount },
          { key: 'pending' as const, label: 'Pending Members', count: pendingMembersCount },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setMemberTab(tab.key)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              memberTab === tab.key
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-card text-foreground hover:bg-accent'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                memberTab === tab.key
                  ? 'bg-primary-foreground/20 text-primary-foreground'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by name, member ID, or mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="frozen">Frozen</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Member ID</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3">DOB</th>
              <th className="px-4 py-3">Current Package</th>
              <th className="px-4 py-3">Membership Status</th>
              <th className="px-4 py-3">Payment Status</th>
              <th className="px-4 py-3">Amount Paid</th>
              <th className="px-4 py-3">Balance Due</th>
              <th className="px-4 py-3">Joining Date</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">Loading members...</td></tr>
            ) : filtered.map((member) => {
              const latestMs = allMemberships.find((ms) => ms.member_id === member.id) || null
              const todayStr = new Date().toISOString().split('T')[0]
              const packageName = latestMs?.plan?.name || 'No Package'
              const msStatus = !latestMs
                ? 'No Membership'
                : latestMs.status === 'cancelled'
                  ? 'Cancelled'
                  : latestMs.expiry_date && latestMs.expiry_date < todayStr
                    ? 'Expired'
                    : latestMs.status === 'active'
                      ? 'Active'
                      : String(latestMs.status || 'Pending')
              const msPayments = latestMs
                ? allPayments.filter(
                    (p) => p.membership_id === latestMs.id && (p.status === 'paid' || p.status === 'partially_paid')
                  )
                : []
              const paidFromRecords = msPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
              const amountPaid = latestMs ? Math.max(paidFromRecords, Number(latestMs.paid_amount || 0)) : 0
              const finalPayable = latestMs ? Number(latestMs.final_amount ?? latestMs.final_price ?? 0) : 0
              const balanceDue = latestMs ? Math.max(0, finalPayable - amountPaid) : 0
              const payStatus = !latestMs
                ? 'N/A'
                : balanceDue === 0
                  ? 'Paid'
                  : amountPaid > 0
                    ? 'Partially Paid'
                    : 'Pending'

              return (
              <tr key={member.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-mono font-medium whitespace-nowrap">{member.member_code}</td>
                <td className="px-4 py-3 font-medium whitespace-nowrap">{member.full_name}</td>
                <td className="px-4 py-3 whitespace-nowrap">{member.mobile}</td>
                <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{member.dob || '—'}</td>
                <td className="px-4 py-3 whitespace-nowrap">{packageName}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${msStatus === 'Active' ? 'bg-emerald-500/10 text-emerald-600' : msStatus === 'Expired' || msStatus === 'Cancelled' ? 'bg-rose-500/10 text-rose-600' : 'bg-muted text-muted-foreground'}`}>
                    {msStatus}
                  </span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${payStatus === 'Paid' ? 'bg-emerald-500/10 text-emerald-600' : payStatus === 'Partially Paid' ? 'bg-amber-500/10 text-amber-600' : payStatus === 'Pending' ? 'bg-rose-500/10 text-rose-600' : 'bg-muted text-muted-foreground'}`}>
                    {payStatus}
                  </span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">₹{amountPaid}</td>
                <td className="px-4 py-3 whitespace-nowrap font-medium text-rose-600">₹{balanceDue}</td>
                <td className="px-4 py-3 whitespace-nowrap">{member.joining_date || (member as any).created_at?.slice(0, 10) || '—'}</td>
                <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                  <button onClick={() => openProfile(member)} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent">
                    <Eye className="h-3.5 w-3.5" /> Profile
                  </button>
                  {hasPermission('members', 'edit') && (
                    <button onClick={() => openEdit(member)} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent">
                      <Edit2 className="h-3.5 w-3.5" /> Edit
                    </button>
                  )}
                  <button onClick={() => navigate(`/memberships?memberId=${member.id}`)} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent">
                    <CreditCard className="h-3.5 w-3.5" /> Plan
                  </button>
                  {latestMs && balanceDue > 0 && (
                    <button
                      onClick={() => setCollectTarget({ member, membership: latestMs })}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      Collect Payment
                    </button>
                  )}
                  <button onClick={() => setSelectedIdCard(member)} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent">
                    <IdCard className="h-3.5 w-3.5" /> ID
                  </button>
                  <button onClick={() => openPrintForm(member)} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent">
                    <Printer className="h-3.5 w-3.5" /> Print Form
                  </button>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Register / Edit Member Modal (Full-screen on mobile, centered modal on desktop) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 sm:p-4">
          <div className="h-full w-full sm:h-auto sm:max-h-[90vh] sm:max-w-3xl sm:rounded-xl border border-border bg-card p-4 sm:p-6 shadow-lg overflow-y-auto">
            <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-4 flex items-center justify-between border-b border-border bg-card px-4 py-3 sm:static sm:mx-0 sm:mt-0 sm:px-0 sm:pt-0 sm:pb-3">
              <h2 className="text-base sm:text-lg font-semibold">{editingMember ? 'Edit Member Profile' : 'Register New Member'}</h2>
              <button onClick={() => setShowModal(false)} className="rounded-lg p-2 hover:bg-accent"><X className="h-5 w-5" /></button>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              {/* Section 1: Personal Information */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">1. Personal Information</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Full Name *</label>
                    <input {...register('full_name')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                    {errors.full_name && <p className="mt-1 text-xs text-destructive">{errors.full_name.message}</p>}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Mobile Number *</label>
                    <input {...register('mobile')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                    {errors.mobile && <p className="mt-1 text-xs text-destructive">{errors.mobile.message}</p>}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Date of Birth * {calculatedAge !== null && <span className="text-primary">(Age: {calculatedAge} yrs)</span>}</label>
                    <input type="date" {...register('dob')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                    {errors.dob && <p className="mt-1 text-xs text-destructive">{errors.dob.message}</p>}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Gender *</label>
                    <select {...register('gender')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Email (Optional)</label>
                    <input {...register('email')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Aadhaar Number (Optional, Masked)</label>
                    <input {...register('aadhaar_number')} maxLength={12} placeholder="12-digit Aadhaar" className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Emergency Contact Number *</label>
                    <input {...register('emergency_contact')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                    {errors.emergency_contact && <p className="mt-1 text-xs text-destructive">{errors.emergency_contact.message}</p>}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Residential Address</label>
                    <input {...register('address')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                </div>
              </div>

              {/* Section 2: Health Information */}
              <div className="space-y-3 border-t border-border pt-4">
                <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">2. Health Information</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Blood Group</label>
                    <select {...register('blood_group')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                      {['Unknown', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Current Weight (kg)</label>
                    <input type="number" step="0.1" {...register('current_weight')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Height (cm)</label>
                    <input type="number" step="0.1" {...register('height')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Target Weight (kg)</label>
                    <input type="number" step="0.1" {...register('target_weight')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">Existing Medical Conditions</label>
                  <div className="flex flex-wrap gap-2">
                    {MEDICAL_CONDITIONS.map((cond) => (
                      <label key={cond} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs cursor-pointer hover:bg-accent">
                        <input
                          type="checkbox"
                          checked={selectedMedConditions.includes(cond)}
                          onChange={() => toggleArrayField('medical_conditions', cond, selectedMedConditions)}
                        />
                        {cond}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Medical Details / Medications</label>
                    <textarea {...register('medical_notes')} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Allergies / Physical Limitations</label>
                    <textarea {...register('allergies')} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" {...register('health_consent')} />
                  Member consents to storing health information for fitness safety.
                </label>
              </div>

              {/* Section 3: Fitness Information */}
              <div className="space-y-3 border-t border-border pt-4">
                <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">3. Fitness Information</h3>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">Reason for Joining *</label>
                  <div className="flex flex-wrap gap-2">
                    {FITNESS_GOALS.map((goal) => (
                      <label key={goal} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs cursor-pointer hover:bg-accent">
                        <input
                          type="checkbox"
                          checked={selectedFitnessGoals.includes(goal)}
                          onChange={() => toggleArrayField('fitness_goals', goal, selectedFitnessGoals)}
                        />
                        {goal}
                      </label>
                    ))}
                  </div>
                  {errors.fitness_goals && <p className="mt-1 text-xs text-destructive">{errors.fitness_goals.message}</p>}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Previous Gym Experience</label>
                    <select {...register('fitness_experience')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                      <option value="beginner">Beginner</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Preferred Workout Time</label>
                    <select {...register('preferred_workout_time')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                      <option value="morning">Morning</option>
                      <option value="afternoon">Afternoon</option>
                      <option value="evening">Evening</option>
                      <option value="flexible">Flexible</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Fitness Goals / Expectations</label>
                    <textarea {...register('fitness_expectations')} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Additional Notes</label>
                    <textarea {...register('notes')} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                </div>
              </div>

              {/* Section 4: Registration Information */}
              <div className="space-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
                <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">4. Registration Information</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 rounded-lg bg-muted/40 p-3">
                  <div><span className="block font-medium text-foreground">Member ID</span>{editingMember ? editingMember.member_code : 'Auto-generated'}</div>
                  <div><span className="block font-medium text-foreground">Reg. Date</span>{editingMember ? editingMember.joining_date : new Date().toISOString().split('T')[0]}</div>
                  <div>
                    <span className="block font-medium text-foreground">Branch</span>
                    {!editingMember && branches.length > 1 ? (
                      <select
                        value={selectedBranchForMember}
                        onChange={(e) => setSelectedBranchForMember(e.target.value)}
                        className="mt-0.5 w-full rounded border border-input bg-background px-1.5 py-0.5 text-xs text-foreground"
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </select>
                    ) : (
                      branches.find((b) => b.id === (editingMember?.branch_id || selectedBranchForMember))?.name || 'Main Branch'
                    )}
                  </div>
                  <div><span className="block font-medium text-foreground">Registered By</span>{profile?.full_name}</div>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setShowModal(false)} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent">Cancel</button>
                <button type="submit" disabled={isSubmitting} onClick={() => setSubmitMode('save')} className="rounded-lg border border-primary px-4 py-2 text-sm font-medium text-primary hover:bg-primary/10">
                  {editingMember ? 'Update Member' : 'Save Member'}
                </button>
                {!editingMember && (
                  <button type="submit" disabled={isSubmitting} onClick={() => setSubmitMode('save_and_membership')} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                    Save & Add Membership
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Member Profile & History Modal */}
      {profileMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">{profileMember.full_name} ({profileMember.member_code})</h3>
              <button onClick={() => setProfileMember(null)} className="rounded p-1 hover:bg-accent"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-1.5 text-sm border-b border-border pb-4">
              <p><span className="text-muted-foreground">Mobile:</span> {profileMember.mobile}</p>
              <p><span className="text-muted-foreground">DOB:</span> {profileMember.dob || '—'}</p>
              <p><span className="text-muted-foreground">Blood Group:</span> {profileMember.blood_group || '—'}</p>
              {canViewSensitive && (
                <>
                  <p><span className="text-muted-foreground">Aadhaar:</span> {maskAadhaar(profileMember.aadhaar_number)}</p>
                  <p><span className="text-muted-foreground">Medical Notes:</span> {profileMember.medical_notes || '—'}</p>
                </>
              )}
            </div>
            <div className="mt-4">
              <h4 className="mb-2 text-sm font-semibold">Membership History</h4>
              {memberHistory.length === 0 ? (
                <p className="text-xs text-muted-foreground">No memberships recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {memberHistory.map((mh) => (
                    <div key={mh.id} className="rounded-lg border border-border p-2.5 text-xs flex justify-between">
                      <div>
                        <p className="font-semibold">{(mh as any).plan?.name || 'Package'}</p>
                        <p className="text-muted-foreground">{mh.start_date} to {mh.expiry_date}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold">₹{mh.final_price}</p>
                        <p className="capitalize text-muted-foreground">{mh.status}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable Joining Form Modal */}
      {printData && (
        <PrintableJoiningForm
          member={printData.member}
          organization={organization}
          branch={printData.branch}
          membership={printData.membership}
          payment={printData.payment}
          canViewSensitive={canViewSensitive}
          canViewPayments={hasPermission('payments', 'view')}
          onClose={() => setPrintData(null)}
        />
      )}

      {/* ID Card Modal */}
      {selectedIdCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold">Membership ID Card</h3>
              <button onClick={() => setSelectedIdCard(null)} className="rounded p-1 hover:bg-accent"><X className="h-5 w-5" /></button>
            </div>
            <div className="rounded-xl bg-gradient-to-br from-primary to-blue-700 p-5 text-white shadow-md">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs uppercase tracking-wider opacity-85">{organization?.name || 'Gym Organization'}</p>
                {organization?.logo_url && (
                  <img
                    src={organization.logo_url}
                    alt={organization.name}
                    className="h-7 w-7 rounded bg-white/95 object-contain p-0.5"
                  />
                )}
              </div>
              <p className="mt-3 text-xl font-bold">{selectedIdCard.full_name}</p>
              <p className="font-mono text-sm opacity-90">{selectedIdCard.member_code}</p>
              <div className="mt-4 flex justify-between border-t border-white/20 pt-3 text-xs">
                <span>Joined: {selectedIdCard.joining_date}</span>
                <span className="uppercase">{selectedIdCard.status}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {collectTarget && (
        <AddPaymentModal
          members={members}
          allMemberships={allMemberships}
          existingPayments={allPayments}
          initialMember={collectTarget.member}
          initialMembershipId={collectTarget.membership.id}
          onClose={() => setCollectTarget(null)}
          onPaymentSaved={(payment) => {
            setCollectTarget(null)
            setReceiptPayment(payment)
            void loadMembers()
          }}
        />
      )}

      {receiptPayment && (
        <PrintablePaymentReceipt
          payment={receiptPayment}
          organization={organization}
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </div>
  )
}
