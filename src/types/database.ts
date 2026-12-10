export type RoleSlug =
  | 'platform_super_admin'
  | 'super_admin'
  | 'organization_owner'
  | 'organization_admin'
  | 'admin'
  | 'branch_manager'
  | 'receptionist'
  | 'gym_staff'
  | 'trainer'
  | 'accountant'
  | string

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export' | 'manage'

export interface Permission {
  id: string
  module: string
  action: PermissionAction
  description?: string
}

export interface Role {
  id: string
  organization_id: string | null
  name: string
  slug: RoleSlug
  description?: string
  is_system: boolean
}

export interface UserBranchAssignment {
  id: string
  organization_id: string
  user_id: string
  branch_id: string
  is_default: boolean
  branch?: Branch
  created_at?: string
}

export interface OrganizationMember {
  id: string
  organization_id: string
  user_id: string
  role_id: string
  is_owner: boolean
  status: 'active' | 'inactive' | 'suspended'
  role?: Role
}

export interface UserProfile {
  id: string
  organization_id: string
  role_id: string
  role?: Role
  default_branch_id: string | null
  full_name: string
  username?: string
  email: string
  mobile?: string
  avatar_url?: string
  date_of_joining?: string
  status: 'active' | 'inactive' | 'suspended'
  last_login_at?: string
  assigned_branch_ids?: string[]
  branch_assignments?: UserBranchAssignment[]
}

export interface Branch {
  id: string
  organization_id: string
  name: string
  code: string
  slug?: string
  public_registration_enabled?: boolean
  address?: string
  city?: string
  state?: string
  pin_code?: string
  contact_number?: string
  email?: string
  manager_id?: string | null
  manager?: { id: string; full_name: string } | null
  opening_date?: string
  status: 'active' | 'inactive'
}

export interface PublicRegistration {
  id: string
  organization_id: string
  branch_id: string
  application_code: string
  full_name: string
  mobile: string
  dob: string
  gender: 'male' | 'female' | 'other'
  email?: string | null
  emergency_contact?: string | null
  address?: string | null
  pin_code?: string | null
  aadhaar_number?: string | null
  blood_group?: string | null
  current_weight?: number | null
  height?: number | null
  target_weight?: number | null
  fitness_goals: string[]
  medical_conditions: string[]
  medical_notes?: string | null
  allergies?: string | null
  notes?: string | null
  health_consent: boolean
  plan_id?: string | null
  plan_name?: string | null
  offer_id?: string | null
  offer_name?: string | null
  start_date: string
  expiry_date?: string | null
  original_price: number
  discount_amount: number
  final_price: number
  status: 'pending' | 'approved' | 'rejected'
  member_id?: string | null
  reviewed_by?: string | null
  reviewed_at?: string | null
  rejection_reason?: string | null
  created_at: string
  branch?: Branch
  plan?: MembershipPlan
}

export interface Member {
  id: string
  organization_id: string
  branch_id: string
  member_code: string
  full_name: string
  photo_url?: string
  gender?: 'male' | 'female' | 'other'
  dob?: string
  mobile: string
  whatsapp_number?: string
  email?: string
  aadhaar_number?: string | null
  address?: string
  emergency_contact?: string
  blood_group?: string
  joining_date: string
  assigned_trainer_id?: string | null
  notes?: string
  status: 'active' | 'inactive' | 'expired' | 'frozen' | 'cancelled'
  created_at: string
  updated_at?: string
}

export interface MembershipPlan {
  id: string
  organization_id: string
  branch_id: string | null
  name: string
  duration_value: number
  duration_unit: 'days' | 'months' | 'years'
  original_price: number
  selling_price: number
  description?: string
  status: 'active' | 'inactive'
}

export type OfferType =
  | 'percentage_discount'
  | 'fixed_discount'
  | 'buy_one_get_one'
  | 'bonus_duration'
  | 'custom'

export interface Offer {
  id: string
  organization_id: string
  branch_id: string | null
  name: string
  code?: string | null
  description?: string | null
  offer_type: OfferType
  applicable_plan_ids?: string[] | null
  applicable_branch_ids?: string[] | null
  discount_percentage: number
  discount_amount: number
  bonus_days: number
  bonus_months: number
  min_duration_days?: number
  max_discount_amount?: number | null
  start_date: string
  end_date: string
  usage_limit?: number | null
  usage_count: number
  is_approved: boolean
  status: 'active' | 'inactive' | 'expired'
}

export interface Organization {
  id: string
  name: string
  slug: string
  logo_url?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  pin_code?: string | null
  website?: string | null
  gst_number?: string | null
  currency: string
  timezone: string
  status: 'active' | 'inactive' | 'suspended'
}

export interface OrganizationSettings {
  id: string
  organization_id: string
  branding_primary_color?: string | null
  receipt_footer?: string | null
  terms_and_conditions?: string | null
  allow_cross_branch_checkin: boolean
  auto_generate_branch_code: boolean
  updated_by?: string | null
  updated_at?: string
}

export type MembershipPaymentStatus = 'pending' | 'partially_paid' | 'paid'

export interface Membership {
  id: string
  organization_id: string
  branch_id: string
  member_id: string
  plan_id: string
  offer_id?: string | null
  start_date: string
  expiry_date: string
  original_price: number
  discount_amount: number
  final_price: number
  paid_amount: number
  outstanding_balance?: number
  payment_status?: MembershipPaymentStatus
  status: 'active' | 'upcoming' | 'expiring_soon' | 'expired' | 'frozen' | 'cancelled'
  member?: Member
  plan?: MembershipPlan
  branch?: Branch
  created_at?: string
  updated_at?: string
}

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'mixed' | 'bank_transfer' | 'other'
export type AllocationMethod = 'cash' | 'upi' | 'card' | 'bank_transfer'

export interface PaymentAllocation {
  id: string
  organization_id: string
  payment_id: string
  method: AllocationMethod
  amount: number
  reference_id?: string | null
  cash_received?: number | null
  created_at?: string
}

export interface Payment {
  id: string
  organization_id: string
  branch_id: string
  member_id: string
  membership_id?: string | null
  transaction_code: string
  amount: number
  payment_method: PaymentMethod
  payment_type: 'full' | 'partial' | 'advance'
  payment_date: string
  notes?: string | null
  reference_id?: string | null
  cash_received?: number | null
  previous_paid_amount?: number
  remaining_balance?: number
  collected_by?: string | null
  collected_by_name?: string | null
  status?: 'completed' | 'pending' | 'failed' | 'refunded' | 'reversed'
  idempotency_key?: string | null
  created_at?: string
  member?: Member
  membership?: Membership
  branch?: Branch
  allocations?: PaymentAllocation[]
}

export interface PaymentRefund {
  id: string
  organization_id: string
  branch_id: string
  payment_id: string
  member_id: string
  amount: number
  reason: string
  status: 'pending' | 'approved' | 'rejected'
  requested_by?: string | null
  approved_by?: string | null
  refunded_at?: string | null
  created_at?: string
}

export interface AuditLog {
  id: string
  organization_id: string
  branch_id?: string | null
  user_id?: string | null
  action: string
  module: string
  record_id?: string | null
  old_values?: Record<string, any> | null
  new_values?: Record<string, any> | null
  created_at: string
}

export interface Expense {
  id: string
  organization_id: string
  branch_id: string
  category_name: string
  description?: string
  amount: number
  expense_date: string
  payment_method: 'cash' | 'upi' | 'bank_transfer' | 'card' | 'other'
  bill_attachment_url?: string
}

export interface Enquiry {
  id: string
  organization_id: string
  branch_id: string
  full_name: string
  phone: string
  email?: string
  interested_plan_id?: string | null
  enquiry_date: string
  follow_up_date?: string
  assigned_staff_id?: string | null
  status: 'new' | 'contacted' | 'interested' | 'follow_up' | 'converted' | 'not_interested'
  notes?: string
}
