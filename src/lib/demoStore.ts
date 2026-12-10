import {
  calculateMembershipBalances,
  calculateRemainingBalanceAfterPayment,
  generateReceiptNumber,
  isMembershipEligibleWithoutOverride,
  roundCurrency,
  sanitizeAuditPayload,
  validateMixedAllocations,
} from '@/lib/payment-utils'
import { generateBranchCode } from '@/services/branchService'
import { calculateMembershipDetails, isOfferEligibleForPlanAndBranch } from '@/lib/membership-utils'
import type {
  AllocationMethod,
  AuditLog,
  Branch,
  Enquiry,
  Expense,
  Member,
  Membership,
  MembershipPlan,
  Offer,
  Organization,
  OrganizationSettings,
  Payment,
  PaymentAllocation,
  PaymentMethod,
  PaymentRefund,
  PublicRegistration,
  Role,
  RoleSlug,
  UserProfile,
} from '@/types/database'

export interface RecordPaymentInput {
  memberId: string
  membershipId: string
  amount: number
  paymentMethod: PaymentMethod
  paymentDate: string
  referenceId?: string
  cashReceived?: number
  notes?: string
  allocations?: Array<{
    method: AllocationMethod
    amount: number
    reference_id?: string
    cash_received?: number
  }>
  idempotencyKey?: string
  collectedBy: string
  collectedByName: string
  canCreatePayment: boolean
  canAuthorizeOverride: boolean
  allowExpiredOverride?: boolean
  allowOverpayment?: boolean
  overrideReason?: string
}

export interface RecordPaymentResult {
  payment: Payment
  membership: Membership
}

export interface DemoUserRecord extends UserProfile {
  password?: string
}

export interface DemoStaffRecord {
  id: string
  organization_id: string
  branch_id: string
  profile_id?: string | null
  staff_code: string
  full_name: string
  mobile: string
  email?: string
  designation: string
  joining_date: string
  employment_status: 'active' | 'inactive' | 'terminated'
}

export interface DemoTrainerRecord {
  id: string
  organization_id: string
  branch_id: string
  profile_id?: string | null
  full_name: string
  mobile: string
  email?: string
  specialization?: string
  status: 'active' | 'inactive'
}

export interface DemoAttendanceRecord {
  id: string
  organization_id: string
  branch_id: string
  member_id: string
  check_in_time: string
  check_out_time?: string | null
  check_in_method: 'manual' | 'qr' | 'search'
  recorded_by?: string | null
  member?: Member
}

export const SYSTEM_ROLES: Role[] = [
  {
    id: '00000000-0000-0000-0000-000000000008',
    organization_id: null,
    name: 'Platform Super Admin',
    slug: 'platform_super_admin',
    description: 'Platform-wide access across authorized organizations',
    is_system: true,
  },
  {
    id: '00000000-0000-0000-0000-000000000009',
    organization_id: null,
    name: 'Organization Owner',
    slug: 'organization_owner',
    description: 'Full owner access across all branches in their organization',
    is_system: true,
  },
  {
    id: '00000000-0000-0000-0000-000000000010',
    organization_id: null,
    name: 'Organization Admin',
    slug: 'organization_admin',
    description: 'Administrative access across organization branches',
    is_system: true,
  },
  {
    id: '00000000-0000-0000-0000-000000000003',
    organization_id: null,
    name: 'Branch Manager',
    slug: 'branch_manager',
    description: 'Access only to assigned branches',
    is_system: true,
  },
  {
    id: '00000000-0000-0000-0000-000000000004',
    organization_id: null,
    name: 'Receptionist',
    slug: 'receptionist',
    description: 'Front-desk member & payment operations for assigned branches',
    is_system: true,
  },
  {
    id: '00000000-0000-0000-0000-000000000006',
    organization_id: null,
    name: 'Trainer',
    slug: 'trainer',
    description: 'Assigned members and training records',
    is_system: true,
  },
  {
    id: '00000000-0000-0000-0000-000000000007',
    organization_id: null,
    name: 'Accountant',
    slug: 'accountant',
    description: 'Permitted financial records, expenses, and reports',
    is_system: true,
  },
]

interface DemoState {
  activeOrganizationId: string
  organizations: Organization[]
  organizationSettings: OrganizationSettings[]
  branches: Branch[]
  users: DemoUserRecord[]
  plans: MembershipPlan[]
  offers: Offer[]
  staff: DemoStaffRecord[]
  trainers: DemoTrainerRecord[]
  members: Member[]
  memberships: Membership[]
  payments: Payment[]
  attendance: DemoAttendanceRecord[]
  expenses: Expense[]
  enquiries: Enquiry[]
  publicRegistrations: PublicRegistration[]
  refunds: PaymentRefund[]
  auditLogs: AuditLog[]
  usedIdempotencyKeys: Set<string>
}

function findRole(slug: RoleSlug): Role {
  return (
    SYSTEM_ROLES.find((r) => r.slug === slug) || {
      id: `demo-role-${slug}`,
      organization_id: null,
      name: String(slug),
      slug,
      is_system: true,
    }
  )
}

function createInitialState(): DemoState {
  const organizations: Organization[] = [
    {
      id: 'demo-org-id',
      name: 'GymFlow Pro',
      slug: 'gymflow-pro',
      logo_url: null,
      phone: '+91 80 4123 9900',
      email: 'hello@gymflow.local',
      address: '123 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      pin_code: '560001',
      website: 'https://gymflow.local',
      gst_number: '29AABCG1234F1Z5',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      status: 'active',
    },
  ]

  const organizationSettings: OrganizationSettings[] = [
    {
      id: 'org-set-1',
      organization_id: 'demo-org-id',
      allow_cross_branch_checkin: false,
      auto_generate_branch_code: true,
      receipt_footer: 'Thank you for training with us!',
      updated_at: '2026-12-01T08:00:00Z',
    },
  ]

  const branches: Branch[] = [
    {
      id: 'demo-branch-1',
      organization_id: 'demo-org-id',
      name: 'Main Downtown Branch',
      code: 'MAIN-01',
      slug: 'main-downtown-branch',
      public_registration_enabled: true,
      address: '123 MG Road, Bengaluru, Karnataka 560001',
      city: 'Bengaluru',
      state: 'Karnataka',
      pin_code: '560001',
      contact_number: '9876543210',
      email: 'main@gymflow.local',
      manager_id: 'demo-user-id',
      opening_date: '2024-01-15',
      status: 'active',
    },
  ]

  const users: DemoUserRecord[] = [
    {
      id: 'demo-user-id',
      organization_id: 'demo-org-id',
      role_id: findRole('organization_owner').id,
      role: findRole('organization_owner'),
      default_branch_id: 'demo-branch-1',
      assigned_branch_ids: ['demo-branch-1'],
      full_name: 'Owner Admin',
      email: 'owner@gymflow.local',
      mobile: '9876543210',
      status: 'active',
    },
    {
      id: 'u-rec-1',
      organization_id: 'demo-org-id',
      role_id: findRole('receptionist').id,
      role: findRole('receptionist'),
      default_branch_id: 'demo-branch-1',
      assigned_branch_ids: ['demo-branch-1'],
      full_name: 'Neha Kapoor',
      email: 'neha@gymflow.local',
      mobile: '9811223344',
      status: 'active',
    },
  ]

  const plans: MembershipPlan[] = [
    {
      id: 'p1',
      organization_id: 'demo-org-id',
      branch_id: null,
      name: '1 Month Basic',
      duration_value: 1,
      duration_unit: 'months',
      original_price: 2000,
      selling_price: 1800,
      status: 'active',
    },
    {
      id: 'p2',
      organization_id: 'demo-org-id',
      branch_id: null,
      name: '3 Months Pro',
      duration_value: 3,
      duration_unit: 'months',
      original_price: 5500,
      selling_price: 4800,
      status: 'active',
    },
    {
      id: 'p3',
      organization_id: 'demo-org-id',
      branch_id: null,
      name: '12 Months Annual',
      duration_value: 12,
      duration_unit: 'months',
      original_price: 18000,
      selling_price: 15000,
      status: 'active',
    },
    {
      id: 'p4',
      organization_id: 'demo-org-id',
      branch_id: null,
      name: 'Personal Training Add-on',
      duration_value: 1,
      duration_unit: 'months',
      original_price: 6000,
      selling_price: 5000,
      status: 'active',
    },
  ]

  const offers: Offer[] = [
    {
      id: 'o1',
      organization_id: 'demo-org-id',
      branch_id: null,
      name: 'New Year 20% Off',
      offer_type: 'percentage_discount',
      discount_percentage: 20,
      discount_amount: 0,
      bonus_days: 0,
      bonus_months: 0,
      start_date: '2026-01-01',
      end_date: '2027-01-31',
      usage_count: 12,
      is_approved: true,
      status: 'active',
    },
    {
      id: 'o2',
      organization_id: 'demo-org-id',
      branch_id: null,
      name: '+15 Bonus Days',
      offer_type: 'bonus_duration',
      discount_percentage: 0,
      discount_amount: 0,
      bonus_days: 15,
      bonus_months: 0,
      start_date: '2026-01-01',
      end_date: '2027-01-31',
      usage_count: 8,
      is_approved: true,
      status: 'active',
    },
  ]

  const trainers: DemoTrainerRecord[] = [
    {
      id: 't1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      full_name: 'Vikram Singh',
      mobile: '9876511122',
      email: 'vikram@gymflow.local',
      specialization: 'Strength & Conditioning',
      status: 'active',
    },
    {
      id: 't2',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      full_name: 'Ananya Rao',
      mobile: '9876533344',
      email: 'ananya@gymflow.local',
      specialization: 'Yoga & Mobility',
      status: 'active',
    },
  ]

  const staff: DemoStaffRecord[] = [
    {
      id: 's1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      profile_id: 'u-rec-1',
      staff_code: 'EMP-01',
      full_name: 'Neha Kapoor',
      mobile: '9811223344',
      designation: 'Front Desk Receptionist',
      joining_date: '2026-01-15',
      employment_status: 'active',
    },
  ]

  const members: Member[] = [
    {
      id: '1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_code: 'GYM-1001',
      full_name: 'Aarav Sharma',
      gender: 'male',
      dob: '1995-04-12',
      mobile: '9876543210',
      email: 'aarav@example.com',
      aadhaar_number: '412345678901',
      emergency_contact: '9876543219',
      blood_group: 'O+',
      joining_date: '2026-10-01',
      assigned_trainer_id: 't1',
      status: 'active',
      created_at: '2026-10-01T08:00:00Z',
    },
    {
      id: '2',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_code: 'GYM-1002',
      full_name: 'Priya Nair',
      gender: 'female',
      dob: '1998-08-22',
      mobile: '9876501234',
      email: 'priya@example.com',
      aadhaar_number: '523456789012',
      emergency_contact: '9876509999',
      blood_group: 'A+',
      joining_date: '2026-11-15',
      assigned_trainer_id: 't2',
      status: 'active',
      created_at: '2026-11-15T09:00:00Z',
    },
    {
      id: '3',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_code: 'GYM-1003',
      full_name: 'Rohan Verma',
      gender: 'male',
      dob: '1992-01-30',
      mobile: '9811122233',
      aadhaar_number: '634567890123',
      emergency_contact: '9811122200',
      blood_group: 'B+',
      joining_date: '2026-06-01',
      assigned_trainer_id: 't1',
      status: 'expired',
      created_at: '2026-06-01T10:00:00Z',
    },
    {
      id: '4',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_code: 'GYM-1004',
      full_name: 'Sneha Kulkarni',
      gender: 'female',
      dob: '1997-11-05',
      mobile: '9822334455',
      aadhaar_number: '745678901234',
      emergency_contact: '9822334400',
      blood_group: 'AB+',
      joining_date: '2026-12-01',
      status: 'active',
      created_at: '2026-12-01T10:00:00Z',
    },
  ]

  const memberships: Membership[] = [
    {
      id: 'ms1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_id: '1',
      plan_id: 'p2',
      start_date: '2026-12-01',
      expiry_date: '2027-03-01',
      original_price: 5500,
      discount_amount: 700,
      final_price: 4800,
      paid_amount: 4800,
      outstanding_balance: 0,
      payment_status: 'paid',
      status: 'active',
      member: members[0],
      plan: plans[1],
      branch: branches[0],
    },
    {
      id: 'ms2',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_id: '2',
      plan_id: 'p3',
      start_date: '2026-11-15',
      expiry_date: '2027-11-15',
      original_price: 18000,
      discount_amount: 3000,
      final_price: 15000,
      paid_amount: 5000,
      outstanding_balance: 10000,
      payment_status: 'partially_paid',
      status: 'active',
      member: members[1],
      plan: plans[2],
      branch: branches[0],
    },
    {
      id: 'ms3',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_id: '2',
      plan_id: 'p4',
      start_date: '2026-12-01',
      expiry_date: '2027-01-01',
      original_price: 6000,
      discount_amount: 1000,
      final_price: 5000,
      paid_amount: 0,
      outstanding_balance: 5000,
      payment_status: 'pending',
      status: 'active',
      member: members[1],
      plan: plans[3],
      branch: branches[0],
    },
    {
      id: 'ms4',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_id: '3',
      plan_id: 'p1',
      start_date: '2026-06-01',
      expiry_date: '2026-07-01',
      original_price: 2000,
      discount_amount: 200,
      final_price: 1800,
      paid_amount: 1000,
      outstanding_balance: 800,
      payment_status: 'partially_paid',
      status: 'expired',
      member: members[2],
      plan: plans[0],
      branch: branches[0],
    },
    {
      id: 'ms5',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_id: '4',
      plan_id: 'p2',
      start_date: '2026-12-01',
      expiry_date: '2027-03-01',
      original_price: 5500,
      discount_amount: 700,
      final_price: 4800,
      paid_amount: 0,
      outstanding_balance: 4800,
      payment_status: 'pending',
      status: 'active',
      member: members[3],
      plan: plans[1],
      branch: branches[0],
    },
  ]

  const payments: Payment[] = [
    {
      id: 'pay1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_id: '1',
      membership_id: 'ms1',
      transaction_code: 'RCP-20261201-A1B2C3',
      amount: 4800,
      payment_method: 'upi',
      payment_type: 'full',
      payment_date: '2026-12-01T10:30:00Z',
      reference_id: 'UTR4321987654',
      previous_paid_amount: 0,
      remaining_balance: 0,
      collected_by: 'demo-user-id',
      collected_by_name: 'Demo Super Admin / Owner',
      status: 'completed',
      member: members[0],
      membership: memberships[0],
      branch: branches[0],
      allocations: [],
    },
    {
      id: 'pay2',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_id: '2',
      membership_id: 'ms2',
      transaction_code: 'RCP-20261115-D4E5F6',
      amount: 5000,
      payment_method: 'mixed',
      payment_type: 'partial',
      payment_date: '2026-11-15T11:15:00Z',
      notes: '1st installment at joining',
      previous_paid_amount: 0,
      remaining_balance: 10000,
      collected_by: 'u-rec-1',
      collected_by_name: 'Neha Kapoor',
      status: 'completed',
      member: members[1],
      membership: memberships[1],
      branch: branches[0],
      allocations: [
        {
          id: 'alloc-1',
          organization_id: 'demo-org-id',
          payment_id: 'pay2',
          method: 'upi',
          amount: 3000,
          reference_id: 'UTR99887766',
        },
        {
          id: 'alloc-2',
          organization_id: 'demo-org-id',
          payment_id: 'pay2',
          method: 'cash',
          amount: 2000,
          cash_received: 2000,
        },
      ],
    },
  ]

  const attendance: DemoAttendanceRecord[] = [
    {
      id: 'a1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      member_id: '1',
      check_in_time: new Date().toISOString(),
      check_in_method: 'manual',
      member: members[0],
    },
  ]

  const expenses: Expense[] = [
    {
      id: 'ex1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      category_name: 'Rent',
      description: 'Monthly branch rent',
      amount: 45000,
      expense_date: '2026-12-01',
      payment_method: 'bank_transfer',
    },
    {
      id: 'ex2',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      category_name: 'Electricity',
      description: 'Power bill',
      amount: 12500,
      expense_date: '2026-12-03',
      payment_method: 'upi',
    },
  ]

  const enquiries: Enquiry[] = [
    {
      id: 'e1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      full_name: 'Karan Mehta',
      phone: '9822334455',
      enquiry_date: '2026-12-05',
      follow_up_date: '2026-12-08',
      status: 'interested',
      notes: 'Interested in 6-month plan',
    },
  ]

  const auditLogs: AuditLog[] = [
    {
      id: 'al1',
      organization_id: 'demo-org-id',
      branch_id: 'demo-branch-1',
      user_id: 'demo-user-id',
      action: 'PAYMENT_CREATE',
      module: 'payments',
      record_id: 'pay1',
      new_values: { transaction_code: 'RCP-20261201-A1B2C3', amount: 4800, payment_method: 'upi' },
      created_at: '2026-12-01T10:30:00Z',
    },
  ]

  return {
    activeOrganizationId: 'demo-org-id',
    organizations,
    organizationSettings,
    branches,
    users,
    plans,
    offers,
    staff,
    trainers,
    members,
    memberships,
    payments,
    attendance,
    expenses,
    enquiries,
    publicRegistrations: [],
    refunds: [],
    auditLogs,
    usedIdempotencyKeys: new Set<string>(),
  }
}

let state: DemoState = createInitialState()
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((fn) => fn())
}

function makeId(prefix: string): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function matchesScope(
  recordOrgId: string,
  recordBranchId: string | null | undefined,
  orgId?: string,
  allowedBranchIds?: string[] | null
): boolean {
  const targetOrg = orgId || state.activeOrganizationId
  if (recordOrgId !== targetOrg) return false
  if (allowedBranchIds && allowedBranchIds.length > 0) {
    if (!recordBranchId) return true
    return allowedBranchIds.includes(recordBranchId)
  }
  if (allowedBranchIds && allowedBranchIds.length === 0) {
    return false
  }
  return true
}

export const demoStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },

  reset() {
    state = createInitialState()
    emit()
  },

  // Organizations
  getOrganizations(): Organization[] {
    return [...state.organizations]
  },

  getActiveOrganizationId(): string {
    return state.activeOrganizationId
  },

  setActiveOrganization(orgId: string) {
    if (!state.organizations.some((o) => o.id === orgId)) {
      throw new Error('Organization not found or unauthorized')
    }
    state.activeOrganizationId = orgId
    emit()
  },

  getOrganization(orgId?: string): Organization {
    const id = orgId || state.activeOrganizationId
    return state.organizations.find((o) => o.id === id) || state.organizations[0]
  },

  getOrganizationSettings(orgId?: string): OrganizationSettings {
    const id = orgId || state.activeOrganizationId
    return (
      state.organizationSettings.find((s) => s.organization_id === id) || {
        id: 'default-set',
        organization_id: id,
        allow_cross_branch_checkin: false,
        auto_generate_branch_code: true,
      }
    )
  },

  updateOrganization(orgId: string, patch: Partial<Organization>, actorId = 'demo-user-id'): Organization {
    let updated: Organization | null = null
    state.organizations = state.organizations.map((o) => {
      if (o.id !== orgId) return o
      updated = { ...o, ...patch }
      return updated
    })
    if (!updated) throw new Error('Organization not found')
    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: orgId,
        user_id: actorId,
        action: 'ORGANIZATION_UPDATE',
        module: 'organizations',
        record_id: orgId,
        new_values: sanitizeAuditPayload({ name: (updated as Organization).name }),
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return updated
  },

  updateOrganizationSettings(orgId: string, patch: Partial<OrganizationSettings>): OrganizationSettings {
    const existing = state.organizationSettings.find((s) => s.organization_id === orgId)
    if (existing) {
      const next = { ...existing, ...patch, updated_at: new Date().toISOString() }
      state.organizationSettings = state.organizationSettings.map((s) =>
        s.organization_id === orgId ? next : s
      )
      emit()
      return next
    }
    const created: OrganizationSettings = {
      id: makeId('orgset'),
      organization_id: orgId,
      allow_cross_branch_checkin: false,
      auto_generate_branch_code: true,
      ...patch,
      updated_at: new Date().toISOString(),
    }
    state.organizationSettings = [...state.organizationSettings, created]
    emit()
    return created
  },

  createOrganization(params: {
    name: string
    phone?: string
    email?: string
    address?: string
    city?: string
    state?: string
    country?: string
    pin_code?: string
    website?: string
    gst_number?: string
    logo_url?: string | null
    initialBranchName?: string
    actorId?: string
  }): { organization: Organization; branch: Branch } {
    if (!params.name.trim()) throw new Error('Organization name is required')
    const orgId = makeId('org')
    const slug = `${params.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${orgId.slice(0, 4)}`
    const org: Organization = {
      id: orgId,
      name: params.name.trim(),
      slug,
      logo_url: params.logo_url || null,
      phone: params.phone || null,
      email: params.email || null,
      address: params.address || null,
      city: params.city || null,
      state: params.state || null,
      country: params.country || 'India',
      pin_code: params.pin_code || null,
      website: params.website || null,
      gst_number: params.gst_number || null,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      status: 'active',
    }
    const branchName = params.initialBranchName?.trim() || 'Main Branch'
    const branch: Branch = {
      id: makeId('br'),
      organization_id: orgId,
      name: branchName,
      code: generateBranchCode(branchName, []),
      slug: branchName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
      public_registration_enabled: true,
      address: params.address,
      city: params.city,
      state: params.state,
      pin_code: params.pin_code,
      contact_number: params.phone,
      email: params.email,
      opening_date: new Date().toISOString().split('T')[0],
      status: 'active',
    }

    state.organizations = [...state.organizations, org]
    state.organizationSettings = [
      ...state.organizationSettings,
      {
        id: makeId('orgset'),
        organization_id: orgId,
        allow_cross_branch_checkin: false,
        auto_generate_branch_code: true,
        updated_at: new Date().toISOString(),
      },
    ]
    state.branches = [...state.branches, branch]

    // Seed starter plans for the new organization
    state.plans = [
      ...state.plans,
      {
        id: makeId('plan'),
        organization_id: orgId,
        branch_id: null,
        name: '1 Month Standard',
        duration_value: 1,
        duration_unit: 'months',
        original_price: 2000,
        selling_price: 1800,
        status: 'active',
      },
      {
        id: makeId('plan'),
        organization_id: orgId,
        branch_id: null,
        name: '3 Months Pro',
        duration_value: 3,
        duration_unit: 'months',
        original_price: 5500,
        selling_price: 4800,
        status: 'active',
      },
    ]

    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: orgId,
        branch_id: branch.id,
        user_id: params.actorId || 'demo-user-id',
        action: 'ORGANIZATION_CREATE',
        module: 'organizations',
        record_id: orgId,
        new_values: { name: org.name, initial_branch: branch.name },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return { organization: org, branch }
  },

  // Branches
  getBranches(orgId?: string, allowedBranchIds?: string[] | null): Branch[] {
    const targetOrg = orgId || state.activeOrganizationId
    return state.branches
      .filter((b) => {
        if (b.organization_id !== targetOrg) return false
        if (allowedBranchIds && allowedBranchIds.length > 0) {
          return allowedBranchIds.includes(b.id)
        }
        if (allowedBranchIds && allowedBranchIds.length === 0) return false
        return true
      })
      .map((b) => ({
        ...b,
        manager: b.manager_id
          ? (() => {
              const u = state.users.find((usr) => usr.id === b.manager_id)
              return u ? { id: u.id, full_name: u.full_name } : null
            })()
          : null,
      }))
  },

  addBranch(
    payload: Omit<Branch, 'id' | 'code'> & { code?: string },
    actorId = 'demo-user-id'
  ): Branch {
    const orgBranches = state.branches.filter((b) => b.organization_id === payload.organization_id)
    const code = payload.code?.trim()
      ? payload.code.trim().toUpperCase()
      : generateBranchCode(
          payload.name,
          orgBranches.map((b) => b.code)
        )
    if (orgBranches.some((b) => b.code.toUpperCase() === code)) {
      throw new Error(`Branch code ${code} already exists in this organization`)
    }
    const created: Branch = {
      ...payload,
      id: makeId('br'),
      code,
      slug:
        payload.slug ||
        payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
      public_registration_enabled: payload.public_registration_enabled ?? true,
    }
    state.branches = [created, ...state.branches]
    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: payload.organization_id,
        branch_id: created.id,
        user_id: actorId,
        action: 'BRANCH_CREATE',
        module: 'branches',
        record_id: created.id,
        new_values: { name: created.name, code: created.code },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return created
  },

  updateBranch(id: string, patch: Partial<Branch>, actorId = 'demo-user-id'): Branch {
    const existing = state.branches.find((b) => b.id === id)
    if (!existing) throw new Error('Branch not found')
    if (patch.organization_id && patch.organization_id !== existing.organization_id) {
      throw new Error('Security violation: organization_id cannot be changed')
    }
    const nextCode = patch.code ? patch.code.trim().toUpperCase() : existing.code
    if (
      nextCode !== existing.code &&
      state.branches.some(
        (b) => b.organization_id === existing.organization_id && b.id !== id && b.code === nextCode
      )
    ) {
      throw new Error(`Branch code ${nextCode} already exists`)
    }
    const updated: Branch = { ...existing, ...patch, code: nextCode }
    state.branches = state.branches.map((b) => (b.id === id ? updated : b))
    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: existing.organization_id,
        branch_id: id,
        user_id: actorId,
        action: 'BRANCH_UPDATE',
        module: 'branches',
        record_id: id,
        new_values: { name: updated.name, status: updated.status },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return updated
  },

  // Users & Branch Assignments
  getUsers(orgId?: string): DemoUserRecord[] {
    const targetOrg = orgId || state.activeOrganizationId
    return state.users.filter((u) => u.organization_id === targetOrg)
  },

  getAllUsers(): DemoUserRecord[] {
    return [...state.users]
  },

  createUserAccount(params: {
    organizationId: string
    fullName: string
    email: string
    mobile?: string
    password?: string
    roleSlug: RoleSlug
    branchIds: string[]
    defaultBranchId?: string | null
    actorId?: string
  }): DemoUserRecord {
    const emailLower = params.email.trim().toLowerCase()
    if (state.users.some((u) => u.email.toLowerCase() === emailLower)) {
      throw new Error('A user with this email already exists')
    }
    const orgBranches = state.branches.filter((b) => b.organization_id === params.organizationId)
    for (const bid of params.branchIds) {
      if (!orgBranches.some((b) => b.id === bid)) {
        throw new Error('Security violation: cannot assign user to a branch outside this organization')
      }
    }
    const role = findRole(params.roleSlug)
    const defaultBranch = params.defaultBranchId || params.branchIds[0] || null
    const created: DemoUserRecord = {
      id: makeId('usr'),
      organization_id: params.organizationId,
      role_id: role.id,
      role,
      default_branch_id: defaultBranch,
      assigned_branch_ids: [...params.branchIds],
      full_name: params.fullName.trim(),
      email: emailLower,
      mobile: params.mobile?.trim() || undefined,
      password: params.password || 'Pass@123',
      status: 'active',
    }
    state.users = [created, ...state.users]
    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: params.organizationId,
        branch_id: defaultBranch,
        user_id: params.actorId || 'demo-user-id',
        action: 'STAFF_ACCOUNT_CREATE',
        module: 'user_accounts',
        record_id: created.id,
        new_values: { email: created.email, role: role.slug, branch_ids: params.branchIds },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return created
  },

  updateUserAssignments(params: {
    userId: string
    organizationId: string
    roleSlug: RoleSlug
    branchIds: string[]
    defaultBranchId?: string | null
    status?: 'active' | 'inactive' | 'suspended'
    actorId?: string
  }): DemoUserRecord {
    const user = state.users.find((u) => u.id === params.userId)
    if (!user) throw new Error('User not found')
    if (user.organization_id !== params.organizationId) {
      throw new Error('Security violation: user belongs to a different organization')
    }
    const orgBranches = state.branches.filter((b) => b.organization_id === params.organizationId)
    for (const bid of params.branchIds) {
      if (!orgBranches.some((b) => b.id === bid)) {
        throw new Error('Security violation: invalid branch assignment for organization')
      }
    }
    const role = findRole(params.roleSlug)
    const updated: DemoUserRecord = {
      ...user,
      role_id: role.id,
      role,
      assigned_branch_ids: [...params.branchIds],
      default_branch_id: params.defaultBranchId || params.branchIds[0] || null,
      status: params.status || user.status,
    }
    state.users = state.users.map((u) => (u.id === params.userId ? updated : u))
    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: params.organizationId,
        user_id: params.actorId || 'demo-user-id',
        action: 'USER_BRANCH_ASSIGNMENT',
        module: 'user_accounts',
        record_id: params.userId,
        new_values: { role: role.slug, branch_ids: params.branchIds, status: updated.status },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return updated
  },

  // Plans & Offers
  getPlans(orgId?: string, allowedBranchIds?: string[] | null): MembershipPlan[] {
    return state.plans.filter((p) =>
      matchesScope(p.organization_id, p.branch_id, orgId, allowedBranchIds)
    )
  },

  addPlan(plan: Omit<MembershipPlan, 'id'>): MembershipPlan {
    const created: MembershipPlan = { ...plan, id: makeId('plan') }
    state.plans = [created, ...state.plans]
    emit()
    return created
  },

  updatePlan(id: string, patch: Partial<MembershipPlan>) {
    state.plans = state.plans.map((p) => (p.id === id ? { ...p, ...patch } : p))
    emit()
  },

  deletePlan(id: string) {
    state.plans = state.plans.filter((p) => p.id !== id)
    emit()
  },

  getOffers(orgId?: string, allowedBranchIds?: string[] | null): Offer[] {
    return state.offers.filter((o) =>
      matchesScope(o.organization_id, o.branch_id, orgId, allowedBranchIds)
    )
  },

  addOffer(offer: Omit<Offer, 'id'>): Offer {
    const created: Offer = { ...offer, id: makeId('offer') }
    state.offers = [created, ...state.offers]
    emit()
    return created
  },

  updateOffer(id: string, patch: Partial<Offer>): Offer {
    let updated: Offer | undefined
    state.offers = state.offers.map((o) => {
      if (o.id !== id) return o
      updated = { ...o, ...patch }
      return updated
    })
    if (!updated) throw new Error('Offer not found')
    emit()
    return updated
  },

  // Staff & Trainers
  getStaff(orgId?: string, allowedBranchIds?: string[] | null): DemoStaffRecord[] {
    return state.staff.filter((s) =>
      matchesScope(s.organization_id, s.branch_id, orgId, allowedBranchIds)
    )
  },

  addStaff(record: Omit<DemoStaffRecord, 'id'>): DemoStaffRecord {
    const created: DemoStaffRecord = { ...record, id: makeId('stf') }
    state.staff = [created, ...state.staff]
    emit()
    return created
  },

  getTrainers(orgId?: string, allowedBranchIds?: string[] | null): DemoTrainerRecord[] {
    return state.trainers.filter((t) =>
      matchesScope(t.organization_id, t.branch_id, orgId, allowedBranchIds)
    )
  },

  addTrainer(record: Omit<DemoTrainerRecord, 'id'>): DemoTrainerRecord {
    const created: DemoTrainerRecord = { ...record, id: makeId('trn') }
    state.trainers = [created, ...state.trainers]
    emit()
    return created
  },

  // Members, Memberships, Payments
  getMembers(orgId?: string, allowedBranchIds?: string[] | null, trainerProfileId?: string | null): Member[] {
    return state.members.filter((m) => {
      if (!matchesScope(m.organization_id, m.branch_id, orgId, allowedBranchIds)) return false
      if (trainerProfileId) {
        const trainer = state.trainers.find((t) => t.profile_id === trainerProfileId)
        return Boolean(trainer && m.assigned_trainer_id === trainer.id)
      }
      return true
    })
  },

  getMemberships(orgId?: string, allowedBranchIds?: string[] | null): Membership[] {
    return state.memberships
      .filter((ms) => matchesScope(ms.organization_id, ms.branch_id, orgId, allowedBranchIds))
      .map((ms) => ({
        ...ms,
        member: state.members.find((m) => m.id === ms.member_id) || ms.member,
        plan: state.plans.find((p) => p.id === ms.plan_id) || ms.plan,
        branch: state.branches.find((b) => b.id === ms.branch_id) || ms.branch,
      }))
  },

  getPayments(orgId?: string, allowedBranchIds?: string[] | null): Payment[] {
    return state.payments
      .filter((p) => matchesScope(p.organization_id, p.branch_id, orgId, allowedBranchIds))
      .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime())
      .map((p) => ({
        ...p,
        member: state.members.find((m) => m.id === p.member_id) || p.member,
        membership: p.membership_id
          ? state.memberships
              .filter((m) => m.id === p.membership_id)
              .map((ms) => ({
                ...ms,
                plan: state.plans.find((pl) => pl.id === ms.plan_id) || ms.plan,
                branch: state.branches.find((b) => b.id === ms.branch_id) || ms.branch,
              }))[0] || p.membership
          : undefined,
        branch: state.branches.find((b) => b.id === p.branch_id) || p.branch,
      }))
  },

  getAttendance(orgId?: string, allowedBranchIds?: string[] | null): DemoAttendanceRecord[] {
    return state.attendance
      .filter((a) => matchesScope(a.organization_id, a.branch_id, orgId, allowedBranchIds))
      .map((a) => ({
        ...a,
        member: state.members.find((m) => m.id === a.member_id) || a.member,
      }))
  },

  checkIn(payload: Omit<DemoAttendanceRecord, 'id' | 'check_in_time'>): DemoAttendanceRecord {
    const created: DemoAttendanceRecord = {
      ...payload,
      id: makeId('att'),
      check_in_time: new Date().toISOString(),
    }
    state.attendance = [created, ...state.attendance]
    emit()
    return created
  },

  checkOut(id: string) {
    state.attendance = state.attendance.map((a) =>
      a.id === id ? { ...a, check_out_time: new Date().toISOString() } : a
    )
    emit()
  },

  getExpenses(orgId?: string, allowedBranchIds?: string[] | null): Expense[] {
    return state.expenses.filter((e) =>
      matchesScope(e.organization_id, e.branch_id, orgId, allowedBranchIds)
    )
  },

  addExpense(expense: Omit<Expense, 'id'>): Expense {
    const created: Expense = { ...expense, id: makeId('exp') }
    state.expenses = [created, ...state.expenses]
    emit()
    return created
  },

  getEnquiries(orgId?: string, allowedBranchIds?: string[] | null): Enquiry[] {
    return state.enquiries.filter((e) =>
      matchesScope(e.organization_id, e.branch_id, orgId, allowedBranchIds)
    )
  },

  addEnquiry(enquiry: Omit<Enquiry, 'id'>): Enquiry {
    const created: Enquiry = { ...enquiry, id: makeId('enq') }
    state.enquiries = [created, ...state.enquiries]
    emit()
    return created
  },

  getAuditLogs(orgId?: string, allowedBranchIds?: string[] | null): AuditLog[] {
    return state.auditLogs
      .filter((l) => matchesScope(l.organization_id, l.branch_id, orgId, allowedBranchIds))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  },

  addMember(member: Member) {
    const orgMembers = state.members.filter((m) => m.organization_id === member.organization_id)
    const code = member.member_code || `GYM-${1001 + orgMembers.length}`
    const created = { ...member, member_code: code }
    state.members = [created, ...state.members]
    emit()
    return created
  },

  updateMember(id: string, patch: Partial<Member>) {
    const existing = state.members.find((m) => m.id === id)
    if (!existing) throw new Error('Member not found')
    if (patch.organization_id && patch.organization_id !== existing.organization_id) {
      throw new Error('Security violation: organization_id cannot be changed')
    }
    state.members = state.members.map((m) => (m.id === id ? { ...m, ...patch } : m))
    emit()
  },

  addMembership(
    membership: Membership,
    initialPayment?: Payment,
    options?: { isRenewal?: boolean; previousMembershipId?: string; actorId?: string }
  ) {
    const balances = calculateMembershipBalances(membership)
    const enriched: Membership = {
      ...membership,
      outstanding_balance: balances.outstandingBalance,
      payment_status: balances.paymentStatus,
    }
    state.memberships = [enriched, ...state.memberships]
    // Activate member without overwriting previous membership history
    state.members = state.members.map((m) =>
      m.id === membership.member_id
        ? { ...m, status: 'active', updated_at: new Date().toISOString() }
        : m
    )
    if (initialPayment) {
      state.payments = [initialPayment, ...state.payments]
    }
    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: membership.organization_id,
        branch_id: membership.branch_id,
        user_id: options?.actorId || 'demo-user-id',
        action: options?.isRenewal ? 'MEMBERSHIP_RENEW' : 'MEMBERSHIP_ACTIVATE',
        module: 'memberships',
        record_id: membership.id,
        old_values: options?.previousMembershipId
          ? { previous_membership_id: options.previousMembershipId }
          : null,
        new_values: {
          member_id: membership.member_id,
          plan_id: membership.plan_id,
          expiry_date: membership.expiry_date,
          final_price: membership.final_price,
          paid_amount: membership.paid_amount,
        },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return enriched
  },

  recordPayment(input: RecordPaymentInput): RecordPaymentResult {
    if (!input.canCreatePayment) {
      throw new Error('Permission denied: you do not have permission to record payments.')
    }

    const amount = roundCurrency(Number(input.amount))
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Payment amount must be greater than ₹0.')
    }

    if (input.idempotencyKey && state.usedIdempotencyKeys.has(input.idempotencyKey)) {
      throw new Error('Duplicate payment submission prevented.')
    }

    const msIdx = state.memberships.findIndex((ms) => ms.id === input.membershipId)
    if (msIdx === -1) {
      throw new Error('Selected membership does not exist.')
    }

    const membership = state.memberships[msIdx]
    if (membership.member_id !== input.memberId) {
      throw new Error('Selected membership does not belong to the chosen member.')
    }

    const member = state.members.find((m) => m.id === input.memberId)
    if (!member) {
      throw new Error('Selected member not found.')
    }

    if (!isMembershipEligibleWithoutOverride(membership)) {
      if (!(input.allowExpiredOverride && input.canAuthorizeOverride)) {
        throw new Error(
          `Cannot record payment against ${membership.status} membership without authorized override.`
        )
      }
      if (!input.overrideReason?.trim()) {
        throw new Error('Authorization reason is required to pay an expired/inactive membership.')
      }
    }

    if (input.paymentMethod === 'upi' && !input.referenceId?.trim()) {
      throw new Error('Transaction/Reference ID is required for UPI payments.')
    }

    if (input.paymentMethod === 'cash' && input.cashReceived !== undefined && input.cashReceived < amount) {
      throw new Error('Cash received cannot be less than the payment amount.')
    }

    let allocations: PaymentAllocation[] = []
    const paymentId = makeId('pay')

    if (input.paymentMethod === 'mixed') {
      const check = validateMixedAllocations(input.allocations || [], amount)
      if (!check.valid) {
        throw new Error(check.error || 'Invalid mixed payment breakdown.')
      }
      allocations = (input.allocations || []).map((row) => ({
        id: makeId('alloc'),
        organization_id: membership.organization_id,
        payment_id: paymentId,
        method: row.method,
        amount: roundCurrency(row.amount),
        reference_id: row.reference_id?.trim() || null,
        cash_received: row.cash_received ?? null,
        created_at: new Date().toISOString(),
      }))
    }

    const recordedSum = state.payments
      .filter((p) => p.membership_id === membership.id && (p.status || 'completed') === 'completed')
      .reduce((s, p) => s + Number(p.amount || 0), 0)
    const previousPaid = roundCurrency(Math.max(recordedSum, Number(membership.paid_amount || 0)))

    const calc = calculateRemainingBalanceAfterPayment(membership.final_price, previousPaid, amount)

    if (calc.isOverpayment) {
      if (!(input.allowOverpayment && input.canAuthorizeOverride)) {
        throw new Error(
          `Payment amount exceeds remaining balance of ₹${Math.max(0, roundCurrency(membership.final_price - previousPaid))}.`
        )
      }
      if (!input.overrideReason?.trim()) {
        throw new Error('Authorization reason is required for overpayment.')
      }
    }

    let receiptNo = generateReceiptNumber(new Date(input.paymentDate))
    while (state.payments.some((p) => p.transaction_code === receiptNo)) {
      receiptNo = generateReceiptNumber(new Date(input.paymentDate))
    }

    const paymentType: Payment['payment_type'] = amount >= membership.final_price ? 'full' : 'partial'
    const paymentDateIso = input.paymentDate.includes('T')
      ? input.paymentDate
      : `${input.paymentDate}T${new Date().toTimeString().slice(0, 8)}`

    const branchObj = state.branches.find((b) => b.id === membership.branch_id)
    const newPayment: Payment = {
      id: paymentId,
      organization_id: membership.organization_id,
      branch_id: membership.branch_id,
      member_id: member.id,
      membership_id: membership.id,
      transaction_code: receiptNo,
      amount,
      payment_method: input.paymentMethod,
      payment_type: paymentType,
      payment_date: paymentDateIso,
      notes: input.notes?.trim() || null,
      reference_id: input.referenceId?.trim() || null,
      cash_received: input.paymentMethod === 'cash' ? roundCurrency(input.cashReceived ?? amount) : null,
      previous_paid_amount: previousPaid,
      remaining_balance: calc.remainingBalance,
      collected_by: input.collectedBy,
      collected_by_name: input.collectedByName,
      status: 'completed',
      idempotency_key: input.idempotencyKey || null,
      created_at: new Date().toISOString(),
      allocations,
      member,
      branch: branchObj,
    }

    const updatedMembership: Membership = {
      ...membership,
      paid_amount: calc.totalPaidAfter,
      outstanding_balance: calc.remainingBalance,
      payment_status: calc.resultingPaymentStatus,
      updated_at: new Date().toISOString(),
    }

    if (input.idempotencyKey) {
      state.usedIdempotencyKeys.add(input.idempotencyKey)
    }

    state.memberships = state.memberships.map((ms) => (ms.id === membership.id ? updatedMembership : ms))
    state.payments = [{ ...newPayment, membership: updatedMembership }, ...state.payments]
    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: membership.organization_id,
        branch_id: membership.branch_id,
        user_id: input.collectedBy,
        action: 'PAYMENT_CREATE',
        module: 'payments',
        record_id: newPayment.id,
        old_values: sanitizeAuditPayload({
          membership_id: membership.id,
          previous_paid_amount: previousPaid,
        }),
        new_values: sanitizeAuditPayload({
          transaction_code: receiptNo,
          amount,
          payment_method: input.paymentMethod,
          payment_type: paymentType,
          remaining_balance: calc.remainingBalance,
          payment_status: calc.resultingPaymentStatus,
          expired_override: Boolean(input.allowExpiredOverride),
          overpayment_override: Boolean(input.allowOverpayment),
          override_reason: input.overrideReason?.trim() || null,
        }),
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]

    emit()
    return {
      payment: {
        ...newPayment,
        membership: {
          ...updatedMembership,
          plan: state.plans.find((p) => p.id === updatedMembership.plan_id) || updatedMembership.plan,
        },
      },
      membership: updatedMembership,
    }
  },

  refundPayment(params: {
    paymentId: string
    amount: number
    reason: string
    actorId: string
    canApprove: boolean
  }) {
    if (!params.canApprove) {
      throw new Error('Permission denied: only authorized roles can process refunds.')
    }
    const payment = state.payments.find((p) => p.id === params.paymentId)
    if (!payment) throw new Error('Payment not found.')
    if ((payment.status || 'completed') !== 'completed') {
      throw new Error('Only completed payments can be refunded.')
    }
    const refundAmt = roundCurrency(params.amount)
    if (refundAmt <= 0 || refundAmt > payment.amount) {
      throw new Error('Refund amount must be between ₹1 and the original payment amount.')
    }
    if (!params.reason.trim()) {
      throw new Error('Refund reason is required.')
    }

    const refund: PaymentRefund = {
      id: makeId('ref'),
      organization_id: payment.organization_id,
      branch_id: payment.branch_id,
      payment_id: payment.id,
      member_id: payment.member_id,
      amount: refundAmt,
      reason: params.reason.trim(),
      status: 'approved',
      requested_by: params.actorId,
      approved_by: params.actorId,
      refunded_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    }

    state.refunds = [refund, ...state.refunds]

    if (payment.membership_id) {
      state.memberships = state.memberships.map((ms) => {
        if (ms.id !== payment.membership_id) return ms
        const nextPaid = Math.max(0, roundCurrency(ms.paid_amount - refundAmt))
        const balances = calculateMembershipBalances({ final_price: ms.final_price, paid_amount: nextPaid })
        return {
          ...ms,
          paid_amount: nextPaid,
          outstanding_balance: balances.outstandingBalance,
          payment_status: balances.paymentStatus,
          updated_at: new Date().toISOString(),
        }
      })
    }

    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: payment.organization_id,
        branch_id: payment.branch_id,
        user_id: params.actorId,
        action: 'PAYMENT_REFUND',
        module: 'payments',
        record_id: payment.id,
        old_values: { transaction_code: payment.transaction_code, amount: payment.amount },
        new_values: { refund_id: refund.id, refund_amount: refundAmt, reason: params.reason.trim() },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return refund
  },

  logCorrection(params: {
    paymentId: string
    note: string
    actorId: string
    canApprove: boolean
  }) {
    if (!params.canApprove) {
      throw new Error('Permission denied: only authorized roles can log corrections.')
    }
    const payment = state.payments.find((p) => p.id === params.paymentId)
    if (!payment) throw new Error('Payment not found.')
    if (!params.note.trim()) throw new Error('Correction note is required.')

    const log: AuditLog = {
      id: makeId('al'),
      organization_id: payment.organization_id,
      branch_id: payment.branch_id,
      user_id: params.actorId,
      action: 'PAYMENT_CORRECTION',
      module: 'payments',
      record_id: payment.id,
      old_values: { transaction_code: payment.transaction_code, amount: payment.amount },
      new_values: { correction_note: params.note.trim() },
      created_at: new Date().toISOString(),
    }
    state.auditLogs = [log, ...state.auditLogs]
    emit()
    return log
  },

  // Public QR Registrations
  getPublicDirectory() {
    return state.organizations
      .filter((o) => o.status === 'active')
      .map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        logo_url: o.logo_url,
        branches: state.branches
          .filter(
            (b) =>
              b.organization_id === o.id &&
              b.status === 'active' &&
              (b.public_registration_enabled ?? true)
          )
          .map((b) => ({
            id: b.id,
            name: b.name,
            slug: b.slug || b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            code: b.code,
            address: b.address,
            contact_number: b.contact_number,
          })),
      }))
      .filter((o) => o.branches.length > 0)
  },

  getPublicRegistrationContext(orgSlug: string, branchSlug: string) {
    const org = state.organizations.find(
      (o) => o.slug.toLowerCase() === orgSlug.trim().toLowerCase() && o.status === 'active'
    )
    if (!org) throw new Error('Organization not found')
    const branch = state.branches.find(
      (b) =>
        b.organization_id === org.id &&
        b.status === 'active' &&
        ((b.slug || '').toLowerCase() === branchSlug.trim().toLowerCase() ||
          b.code.toLowerCase() === branchSlug.trim().toLowerCase() ||
          b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') === branchSlug.trim().toLowerCase())
    )
    if (!branch) throw new Error('Branch not found or inactive')
    const settings = this.getOrganizationSettings(org.id)
    const plans = state.plans.filter(
      (p) => p.organization_id === org.id && p.status === 'active' && (!p.branch_id || p.branch_id === branch.id)
    )
    const todayStr = new Date().toISOString().slice(0, 10)
    const offers = state.offers.filter(
      (o) =>
        o.organization_id === org.id &&
        o.status === 'active' &&
        o.start_date <= todayStr &&
        o.end_date >= todayStr &&
        (!o.applicable_branch_ids ||
          o.applicable_branch_ids.length === 0 ||
          o.applicable_branch_ids.includes(branch.id))
    )
    return {
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logo_url: org.logo_url,
        phone: org.phone,
        email: org.email,
        address: org.address,
        branding_primary_color: settings.branding_primary_color,
        terms_and_conditions: settings.terms_and_conditions,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        slug: branch.slug || branch.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        code: branch.code,
        address: branch.address,
        contact_number: branch.contact_number,
        public_registration_enabled: branch.public_registration_enabled ?? true,
      },
      plans,
      offers,
    }
  },

  submitPublicRegistration(input: {
    orgSlug: string
    branchSlug: string
    full_name: string
    mobile: string
    dob: string
    gender: 'male' | 'female' | 'other'
    plan_id: string
    offer_id?: string
    start_date: string
    email?: string
    emergency_contact?: string
    address?: string
    pin_code?: string
    aadhaar_number?: string
    blood_group?: string
    current_weight?: number | null
    height?: number | null
    target_weight?: number | null
    fitness_goals: string[]
    medical_conditions: string[]
    medical_notes?: string
    allergies?: string
    notes?: string
    health_consent: boolean
  }) {
    const ctx = this.getPublicRegistrationContext(input.orgSlug, input.branchSlug)
    if (!ctx.branch.public_registration_enabled) {
      throw new Error('Public registration is currently disabled for this branch')
    }
    const normMobile = input.mobile.replace(/\D/g, '')
    if (normMobile.length < 10) throw new Error('Valid 10-digit mobile number is required')
    if (
      state.publicRegistrations.some(
        (r) =>
          r.organization_id === ctx.organization.id &&
          r.mobile.replace(/\D/g, '') === normMobile &&
          r.status === 'pending'
      )
    ) {
      throw new Error('A pending registration with this mobile number already exists')
    }
    const plan = ctx.plans.find((p) => p.id === input.plan_id)
    if (!plan) throw new Error('Selected package is not available')

    let selectedOffer: Offer | undefined
    if (input.offer_id) {
      selectedOffer = ctx.offers.find((o) => o.id === input.offer_id)
      if (!selectedOffer) throw new Error('Selected offer is not available or expired')
      const eligibility = isOfferEligibleForPlanAndBranch(selectedOffer, plan, ctx.branch.id)
      if (!eligibility.eligible) {
        throw new Error(eligibility.reason || 'Selected offer is not eligible for this package')
      }
    }

    const calc = calculateMembershipDetails(input.start_date, plan, selectedOffer)
    const appCode = `APP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${makeId('app').slice(0, 6).toUpperCase()}`
    const created: PublicRegistration = {
      id: makeId('preg'),
      organization_id: ctx.organization.id,
      branch_id: ctx.branch.id,
      application_code: appCode,
      full_name: input.full_name.trim(),
      mobile: input.mobile.trim(),
      dob: input.dob,
      gender: input.gender,
      email: input.email?.trim() || null,
      emergency_contact: input.emergency_contact?.trim() || null,
      address: input.address?.trim() || null,
      pin_code: input.pin_code?.trim() || null,
      aadhaar_number: input.aadhaar_number?.trim() || null,
      blood_group: input.blood_group || null,
      current_weight: input.current_weight ?? null,
      height: input.height ?? null,
      target_weight: input.target_weight ?? null,
      fitness_goals: input.fitness_goals,
      medical_conditions: input.medical_conditions,
      medical_notes: input.health_consent ? input.medical_notes?.trim() || null : null,
      allergies: input.health_consent ? input.allergies?.trim() || null : null,
      notes: input.notes?.trim() || null,
      health_consent: input.health_consent,
      plan_id: plan.id,
      plan_name: plan.name,
      offer_id: selectedOffer?.id || null,
      offer_name: selectedOffer?.name || null,
      start_date: calc.startDate,
      expiry_date: calc.expiryDate,
      original_price: plan.original_price,
      discount_amount: roundCurrency(Math.max(0, plan.original_price - plan.selling_price) + calc.discountAmount),
      final_price: calc.finalPrice,
      status: 'pending',
      created_at: new Date().toISOString(),
      plan,
    }
    state.publicRegistrations = [created, ...state.publicRegistrations]
    emit()
    return {
      registration_id: created.id,
      application_code: appCode,
      organization_name: ctx.organization.name,
      branch_name: ctx.branch.name,
      contact_number: ctx.branch.contact_number || ctx.organization.phone || undefined,
    }
  },

  getPublicRegistrations(orgId?: string, allowedBranchIds?: string[] | null): PublicRegistration[] {
    return state.publicRegistrations
      .filter((r) => matchesScope(r.organization_id, r.branch_id, orgId, allowedBranchIds))
      .map((r) => ({
        ...r,
        branch: state.branches.find((b) => b.id === r.branch_id),
        plan: state.plans.find((p) => p.id === r.plan_id) || r.plan,
      }))
  },

  approvePublicRegistration(id: string, actorId = 'demo-user-id') {
    const reg = state.publicRegistrations.find((r) => r.id === id)
    if (!reg) throw new Error('Registration not found')

    const normMobile = reg.mobile.replace(/\D/g, '')
    let member = state.members.find(
      (m) => m.organization_id === reg.organization_id && m.mobile.replace(/\D/g, '') === normMobile
    )

    if (!member) {
      const orgMembers = state.members.filter((m) => m.organization_id === reg.organization_id)
      const memberCode = `GYM-${1001 + orgMembers.length}`
      member = {
        id: makeId('mem'),
        organization_id: reg.organization_id,
        branch_id: reg.branch_id,
        member_code: memberCode,
        full_name: reg.full_name,
        gender: reg.gender,
        dob: reg.dob,
        mobile: reg.mobile,
        email: reg.email || undefined,
        aadhaar_number: reg.aadhaar_number || null,
        address: reg.address || undefined,
        emergency_contact: reg.emergency_contact || undefined,
        blood_group: reg.blood_group || undefined,
        joining_date: new Date().toISOString().split('T')[0],
        notes: reg.notes || undefined,
        status: 'active',
        created_at: new Date().toISOString(),
      }
      state.members = [member, ...state.members]
    }

    state.publicRegistrations = state.publicRegistrations.map((r) =>
      r.id === id
        ? {
            ...r,
            status: 'approved',
            member_id: member!.id,
            reviewed_by: actorId,
            reviewed_at: new Date().toISOString(),
          }
        : r
    )

    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: reg.organization_id,
        branch_id: reg.branch_id,
        user_id: actorId,
        action: 'PUBLIC_REGISTRATION_APPROVE',
        module: 'members',
        record_id: member.id,
        new_values: { application_code: reg.application_code, member_code: member.member_code },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
    return { member_id: member.id, member_code: member.member_code }
  },

  rejectPublicRegistration(id: string, reason: string, actorId = 'demo-user-id') {
    const reg = state.publicRegistrations.find((r) => r.id === id)
    if (!reg) throw new Error('Registration not found')
    state.publicRegistrations = state.publicRegistrations.map((r) =>
      r.id === id
        ? {
            ...r,
            status: 'rejected',
            rejection_reason: reason,
            reviewed_by: actorId,
            reviewed_at: new Date().toISOString(),
          }
        : r
    )
    state.auditLogs = [
      {
        id: makeId('al'),
        organization_id: reg.organization_id,
        branch_id: reg.branch_id,
        user_id: actorId,
        action: 'PUBLIC_REGISTRATION_REJECT',
        module: 'members',
        record_id: id,
        new_values: { application_code: reg.application_code, reason },
        created_at: new Date().toISOString(),
      },
      ...state.auditLogs,
    ]
    emit()
  },

  updatePublicRegistration(id: string, patch: Partial<PublicRegistration>) {
    state.publicRegistrations = state.publicRegistrations.map((r) =>
      r.id === id ? { ...r, ...patch } : r
    )
    emit()
  },
}
