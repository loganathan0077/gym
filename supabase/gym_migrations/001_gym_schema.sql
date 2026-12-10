-- ============================================================================
-- GymFlow Pro: 001_gym_schema.sql
-- Safe additive migration for shared Supabase project (APR Vehicle Management)
-- All objects are prefixed with gym_ to avoid any conflict with existing APR tables.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Enums (all gym_ prefixed)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE gym_role_type AS ENUM (
    'platform_super_admin',
    'organization_owner',
    'branch_manager',
    'receptionist',
    'trainer'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE gym_status_type AS ENUM ('active', 'inactive');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE gym_gender_type AS ENUM ('male', 'female', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE gym_duration_unit AS ENUM ('days', 'months', 'years');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE gym_offer_type AS ENUM (
    'percentage_discount',
    'fixed_discount',
    'buy_one_get_one',
    'bonus_duration',
    'custom'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE gym_membership_status AS ENUM ('active', 'expired', 'cancelled', 'pending');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE gym_payment_method AS ENUM ('upi', 'cash', 'card', 'mixed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE gym_payment_status AS ENUM ('paid', 'partially_paid', 'pending', 'refunded', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE gym_registration_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Organizations & Settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  country TEXT DEFAULT 'India',
  pin_code TEXT,
  website TEXT,
  gst_number TEXT,
  status gym_status_type NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_organization_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL UNIQUE REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branding_primary_color TEXT DEFAULT '#2563eb',
  timezone TEXT DEFAULT 'Asia/Kolkata',
  terms_and_conditions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. Branches
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  code TEXT NOT NULL,
  address TEXT,
  contact_number TEXT,
  manager_name TEXT,
  opening_date DATE,
  public_registration_enabled BOOLEAN NOT NULL DEFAULT true,
  status gym_status_type NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug),
  UNIQUE (organization_id, code)
);

-- ----------------------------------------------------------------------------
-- 4. Independent GymFlow User Access (reuses auth.users, separate from APR profiles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_user_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES gym_branches(id) ON DELETE CASCADE,
  role gym_role_type NOT NULL,
  full_name TEXT,
  email TEXT,
  status gym_status_type NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, organization_id, branch_id)
);

-- ----------------------------------------------------------------------------
-- 5. Staff & Trainers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES gym_branches(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT,
  role gym_role_type NOT NULL DEFAULT 'receptionist',
  specialization TEXT,
  salary NUMERIC(12, 2),
  joining_date DATE DEFAULT CURRENT_DATE,
  status gym_status_type NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 6. Members
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES gym_branches(id) ON DELETE CASCADE,
  member_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  dob DATE NOT NULL,
  gender gym_gender_type NOT NULL,
  email TEXT,
  emergency_contact TEXT,
  address TEXT,
  pin_code TEXT,
  aadhaar_last4 TEXT,
  blood_group TEXT,
  current_weight NUMERIC(6, 2),
  height NUMERIC(6, 2),
  target_weight NUMERIC(6, 2),
  fitness_goals TEXT[] DEFAULT '{}',
  medical_conditions TEXT[] DEFAULT '{}',
  medical_notes TEXT,
  allergies TEXT,
  notes TEXT,
  health_consent BOOLEAN NOT NULL DEFAULT false,
  assigned_trainer_id UUID REFERENCES gym_staff(id) ON DELETE SET NULL,
  status gym_status_type NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, member_code)
);

-- ----------------------------------------------------------------------------
-- 7. Packages & Offers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES gym_branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  duration_value INTEGER NOT NULL CHECK (duration_value > 0),
  duration_unit gym_duration_unit NOT NULL DEFAULT 'months',
  original_price NUMERIC(12, 2) NOT NULL CHECK (original_price >= 0),
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  description TEXT,
  benefits TEXT[] DEFAULT '{}',
  status gym_status_type NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES gym_branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT,
  description TEXT,
  offer_type gym_offer_type NOT NULL,
  discount_percentage NUMERIC(5, 2) DEFAULT 0,
  discount_amount NUMERIC(12, 2) DEFAULT 0,
  bonus_days INTEGER DEFAULT 0,
  bonus_months INTEGER DEFAULT 0,
  max_discount_amount NUMERIC(12, 2),
  min_duration_days INTEGER,
  applicable_plan_ids UUID[] DEFAULT '{}',
  applicable_branch_ids UUID[] DEFAULT '{}',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status gym_status_type NOT NULL DEFAULT 'active',
  is_approved BOOLEAN NOT NULL DEFAULT true,
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. Memberships
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES gym_branches(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES gym_members(id) ON DELETE CASCADE,
  package_id UUID NOT NULL REFERENCES gym_packages(id) ON DELETE RESTRICT,
  offer_id UUID REFERENCES gym_offers(id) ON DELETE SET NULL,
  start_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  original_amount NUMERIC(12, 2) NOT NULL,
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  final_amount NUMERIC(12, 2) NOT NULL,
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  outstanding_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_status gym_payment_status NOT NULL DEFAULT 'pending',
  status gym_membership_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 9. Payments & Mixed Payment Allocations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES gym_branches(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES gym_members(id) ON DELETE CASCADE,
  membership_id UUID NOT NULL REFERENCES gym_memberships(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL UNIQUE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_method gym_payment_method NOT NULL,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  transaction_ref TEXT,
  notes TEXT,
  received_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  status gym_payment_status NOT NULL DEFAULT 'paid',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES gym_branches(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES gym_payments(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('upi', 'cash', 'card')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 10. Attendance, Expenses, Enquiries
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES gym_branches(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES gym_members(id) ON DELETE CASCADE,
  check_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  check_out_at TIMESTAMPTZ,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES gym_branches(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description TEXT,
  recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES gym_branches(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT,
  source TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  follow_up_date DATE,
  notes TEXT,
  assigned_to UUID REFERENCES gym_staff(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 11. Public Registration Links & Applications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_registration_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL UNIQUE REFERENCES gym_branches(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  instructions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_public_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES gym_branches(id) ON DELETE CASCADE,
  application_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  dob DATE NOT NULL,
  gender gym_gender_type NOT NULL,
  email TEXT,
  emergency_contact TEXT,
  address TEXT,
  pin_code TEXT,
  aadhaar_last4 TEXT,
  blood_group TEXT,
  current_weight NUMERIC(6, 2),
  height NUMERIC(6, 2),
  target_weight NUMERIC(6, 2),
  fitness_goals TEXT[] DEFAULT '{}',
  medical_conditions TEXT[] DEFAULT '{}',
  medical_notes TEXT,
  allergies TEXT,
  notes TEXT,
  health_consent BOOLEAN NOT NULL DEFAULT false,
  terms_accepted BOOLEAN NOT NULL DEFAULT false,
  package_id UUID NOT NULL REFERENCES gym_packages(id) ON DELETE RESTRICT,
  offer_id UUID REFERENCES gym_offers(id) ON DELETE SET NULL,
  start_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  original_price NUMERIC(12, 2) NOT NULL,
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  final_price NUMERIC(12, 2) NOT NULL,
  status gym_registration_status NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  member_id UUID REFERENCES gym_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 12. Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gym_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES gym_organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES gym_branches(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_id TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 13. Performance Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_gym_user_access_user ON gym_user_access(user_id);
CREATE INDEX IF NOT EXISTS idx_gym_user_access_org ON gym_user_access(organization_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_gym_members_org_branch ON gym_members(organization_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_gym_memberships_member ON gym_memberships(member_id, status);
CREATE INDEX IF NOT EXISTS idx_gym_payments_org_branch_date ON gym_payments(organization_id, branch_id, payment_date);
CREATE INDEX IF NOT EXISTS idx_gym_attendance_org_branch_date ON gym_attendance(organization_id, branch_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_gym_expenses_org_branch_date ON gym_expenses(organization_id, branch_id, expense_date);
CREATE INDEX IF NOT EXISTS idx_gym_public_reg_org_branch ON gym_public_registrations(organization_id, branch_id, status);
