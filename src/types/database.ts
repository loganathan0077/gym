export type RoleSlug =
  | 'super_admin'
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
}

export interface Branch {
  id: string
  organization_id: string
  name: string
  code: string
  address?: string
  contact_number?: string
  email?: string
  manager_id?: string | null
  opening_date?: string
  status: 'active' | 'inactive'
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
  address?: string
  emergency_contact?: string
  blood_group?: string
  joining_date: string
  assigned_trainer_id?: string | null
  notes?: string
  status: 'active' | 'inactive' | 'expired' | 'frozen' | 'cancelled'
  created_at: string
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
  offer_type: OfferType
  applicable_plan_ids?: string[] | null
  discount_percentage: number
  discount_amount: number
  bonus_days: number
  bonus_months: number
  start_date: string
  end_date: string
  usage_limit?: number | null
  usage_count: number
  is_approved: boolean
  status: 'active' | 'inactive' | 'expired'
}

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
  status: 'active' | 'upcoming' | 'expiring_soon' | 'expired' | 'frozen' | 'cancelled'
  member?: Member
  plan?: MembershipPlan
}

export interface Payment {
  id: string
  organization_id: string
  branch_id: string
  member_id: string
  membership_id?: string | null
  transaction_code: string
  amount: number
  payment_method: 'cash' | 'upi' | 'bank_transfer' | 'card' | 'other'
  payment_type: 'full' | 'partial' | 'advance'
  payment_date: string
  notes?: string
  member?: Member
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
