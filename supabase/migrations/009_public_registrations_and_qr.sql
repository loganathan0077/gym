-- 009_public_registrations_and_qr.sql
-- Public QR-based Member Registration & Branch QR Management

-- 1. Add slug and public_registration_enabled to branches
ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS public_registration_enabled BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.branches
SET slug = TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE(COALESCE(name, code, 'branch'), '[^a-zA-Z0-9]+', '-', 'g')))
WHERE slug IS NULL OR TRIM(slug) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_branches_org_slug
  ON public.branches(organization_id, slug);

-- 2. Public Registrations table
CREATE TABLE IF NOT EXISTS public.public_registrations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  application_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  dob DATE NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female', 'other')),
  email TEXT,
  emergency_contact TEXT,
  address TEXT,
  pin_code TEXT,
  aadhaar_number TEXT,
  blood_group TEXT,
  current_weight NUMERIC(5, 2),
  height NUMERIC(5, 2),
  target_weight NUMERIC(5, 2),
  fitness_goals TEXT[] NOT NULL DEFAULT '{}',
  medical_conditions TEXT[] NOT NULL DEFAULT '{}',
  medical_notes TEXT,
  allergies TEXT,
  notes TEXT,
  health_consent BOOLEAN NOT NULL DEFAULT FALSE,
  plan_id UUID REFERENCES public.membership_plans(id) ON DELETE SET NULL,
  plan_name TEXT,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE,
  original_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  final_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(organization_id, application_code)
);

CREATE INDEX IF NOT EXISTS idx_public_reg_org_branch_status
  ON public.public_registrations(organization_id, branch_id, status, created_at DESC);

ALTER TABLE public.public_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_reg_select" ON public.public_registrations;
DROP POLICY IF EXISTS "public_reg_update" ON public.public_registrations;
CREATE POLICY "public_reg_select" ON public.public_registrations FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('members', 'view')
);
CREATE POLICY "public_reg_update" ON public.public_registrations FOR UPDATE USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('members', 'edit')
) WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
);

-- 3. Public RPC: Fetch published gym branding, branch info, and active packages (no private member data)
CREATE OR REPLACE FUNCTION public.get_public_registration_context(
  p_org_slug TEXT,
  p_branch_slug TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org RECORD;
  v_branch RECORD;
  v_settings RECORD;
  v_plans JSONB;
BEGIN
  SELECT id, name, slug, logo_url, phone, email, address, city, state
  INTO v_org
  FROM public.organizations
  WHERE LOWER(slug) = LOWER(TRIM(p_org_slug)) AND status = 'active'
  LIMIT 1;

  IF v_org.id IS NULL THEN
    RAISE EXCEPTION 'Organization not found';
  END IF;

  SELECT id, name, slug, code, address, city, state, contact_number, email, status, public_registration_enabled
  INTO v_branch
  FROM public.branches
  WHERE organization_id = v_org.id
    AND (LOWER(slug) = LOWER(TRIM(p_branch_slug)) OR LOWER(code) = LOWER(TRIM(p_branch_slug)))
    AND status = 'active'
  LIMIT 1;

  IF v_branch.id IS NULL THEN
    RAISE EXCEPTION 'Branch not found or inactive';
  END IF;

  SELECT branding_primary_color INTO v_settings
  FROM public.organization_settings
  WHERE organization_id = v_org.id
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', mp.id,
    'name', mp.name,
    'duration_value', mp.duration_value,
    'duration_unit', mp.duration_unit,
    'original_price', mp.original_price,
    'selling_price', mp.selling_price,
    'description', mp.description
  ) ORDER BY mp.selling_price ASC), '[]'::jsonb)
  INTO v_plans
  FROM public.membership_plans mp
  WHERE mp.organization_id = v_org.id
    AND mp.status = 'active'
    AND (mp.branch_id IS NULL OR mp.branch_id = v_branch.id);

  RETURN jsonb_build_object(
    'organization', jsonb_build_object(
      'id', v_org.id,
      'name', v_org.name,
      'slug', v_org.slug,
      'logo_url', v_org.logo_url,
      'phone', v_org.phone,
      'email', v_org.email,
      'address', v_org.address,
      'branding_primary_color', v_settings.branding_primary_color
    ),
    'branch', jsonb_build_object(
      'id', v_branch.id,
      'name', v_branch.name,
      'slug', v_branch.slug,
      'code', v_branch.code,
      'address', v_branch.address,
      'contact_number', v_branch.contact_number,
      'public_registration_enabled', v_branch.public_registration_enabled
    ),
    'plans', v_plans
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_registration_context(TEXT, TEXT) TO anon, authenticated;

-- 4. Public RPC: Submit registration application (rate-limited, server-calculated pricing)
CREATE OR REPLACE FUNCTION public.submit_public_registration(
  p_org_slug TEXT,
  p_branch_slug TEXT,
  p_full_name TEXT,
  p_mobile TEXT,
  p_dob DATE,
  p_gender TEXT,
  p_plan_id UUID,
  p_start_date DATE DEFAULT CURRENT_DATE,
  p_email TEXT DEFAULT NULL,
  p_emergency_contact TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_pin_code TEXT DEFAULT NULL,
  p_aadhaar_number TEXT DEFAULT NULL,
  p_blood_group TEXT DEFAULT NULL,
  p_current_weight NUMERIC DEFAULT NULL,
  p_height NUMERIC DEFAULT NULL,
  p_target_weight NUMERIC DEFAULT NULL,
  p_fitness_goals TEXT[] DEFAULT '{}',
  p_medical_conditions TEXT[] DEFAULT '{}',
  p_medical_notes TEXT DEFAULT NULL,
  p_allergies TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_health_consent BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org RECORD;
  v_branch RECORD;
  v_plan RECORD;
  v_expiry DATE;
  v_app_code TEXT;
  v_reg_id UUID;
  v_norm_mobile TEXT;
BEGIN
  SELECT id, name, phone INTO v_org
  FROM public.organizations
  WHERE LOWER(slug) = LOWER(TRIM(p_org_slug)) AND status = 'active'
  LIMIT 1;

  IF v_org.id IS NULL THEN
    RAISE EXCEPTION 'Organization not found';
  END IF;

  SELECT id, name, contact_number, public_registration_enabled INTO v_branch
  FROM public.branches
  WHERE organization_id = v_org.id
    AND (LOWER(slug) = LOWER(TRIM(p_branch_slug)) OR LOWER(code) = LOWER(TRIM(p_branch_slug)))
    AND status = 'active'
  LIMIT 1;

  IF v_branch.id IS NULL OR NOT v_branch.public_registration_enabled THEN
    RAISE EXCEPTION 'Public registration is currently disabled for this branch';
  END IF;

  IF COALESCE(TRIM(p_full_name), '') = '' OR COALESCE(TRIM(p_mobile), '') = '' OR p_dob IS NULL THEN
    RAISE EXCEPTION 'Full name, mobile number, and date of birth are required';
  END IF;

  v_norm_mobile := REGEXP_REPLACE(p_mobile, '\D', '', 'g');
  IF LENGTH(v_norm_mobile) < 10 THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit mobile number';
  END IF;

  -- Prevent accidental duplicate pending submissions within 10 minutes
  IF EXISTS (
    SELECT 1 FROM public.public_registrations
    WHERE organization_id = v_org.id
      AND REGEXP_REPLACE(mobile, '\D', '', 'g') = v_norm_mobile
      AND status = 'pending'
      AND created_at > NOW() - INTERVAL '10 minutes'
  ) THEN
    RAISE EXCEPTION 'A registration with this mobile number was already submitted recently';
  END IF;

  SELECT * INTO v_plan
  FROM public.membership_plans
  WHERE id = p_plan_id AND organization_id = v_org.id AND status = 'active'
  LIMIT 1;

  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'Selected membership package is not available';
  END IF;

  IF v_plan.duration_unit = 'days' THEN
    v_expiry := p_start_date + (v_plan.duration_value || ' days')::INTERVAL;
  ELSIF v_plan.duration_unit = 'years' THEN
    v_expiry := p_start_date + (v_plan.duration_value || ' years')::INTERVAL;
  ELSE
    v_expiry := p_start_date + (v_plan.duration_value || ' months')::INTERVAL;
  END IF;

  v_app_code := 'APP-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' ||
    UPPER(SUBSTRING(REPLACE(uuid_generate_v4()::TEXT, '-', ''), 1, 6));

  INSERT INTO public.public_registrations (
    organization_id, branch_id, application_code,
    full_name, mobile, dob, gender, email, emergency_contact, address, pin_code, aadhaar_number,
    blood_group, current_weight, height, target_weight, fitness_goals, medical_conditions,
    medical_notes, allergies, notes, health_consent,
    plan_id, plan_name, start_date, expiry_date,
    original_price, discount_amount, final_price, status
  ) VALUES (
    v_org.id, v_branch.id, v_app_code,
    TRIM(p_full_name), TRIM(p_mobile), p_dob, p_gender, NULLIF(TRIM(p_email), ''),
    NULLIF(TRIM(p_emergency_contact), ''), NULLIF(TRIM(p_address), ''), NULLIF(TRIM(p_pin_code), ''),
    NULLIF(TRIM(p_aadhaar_number), ''), NULLIF(TRIM(p_blood_group), ''),
    p_current_weight, p_height, p_target_weight, COALESCE(p_fitness_goals, '{}'), COALESCE(p_medical_conditions, '{}'),
    CASE WHEN p_health_consent THEN NULLIF(TRIM(p_medical_notes), '') ELSE NULL END,
    CASE WHEN p_health_consent THEN NULLIF(TRIM(p_allergies), '') ELSE NULL END,
    NULLIF(TRIM(p_notes), ''), COALESCE(p_health_consent, FALSE),
    v_plan.id, v_plan.name, p_start_date, v_expiry,
    v_plan.original_price, GREATEST(0, v_plan.original_price - v_plan.selling_price), v_plan.selling_price, 'pending'
  )
  RETURNING id INTO v_reg_id;

  RETURN jsonb_build_object(
    'registration_id', v_reg_id,
    'application_code', v_app_code,
    'organization_name', v_org.name,
    'branch_name', v_branch.name,
    'contact_number', COALESCE(v_branch.contact_number, v_org.phone)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_public_registration(
  TEXT, TEXT, TEXT, TEXT, DATE, TEXT, UUID, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT[], TEXT[], TEXT, TEXT, TEXT, BOOLEAN
) TO anon, authenticated;

-- 5. Admin RPC: Approve Public Registration -> creates/links Member & generates Member ID
CREATE OR REPLACE FUNCTION public.approve_public_registration(p_registration_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
  v_member_id UUID;
  v_member_code TEXT;
  v_count INTEGER;
BEGIN
  IF NOT public.has_permission('members', 'create') THEN
    RAISE EXCEPTION 'Permission denied: cannot approve member registrations';
  END IF;

  SELECT * INTO v_reg
  FROM public.public_registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF v_reg.id IS NULL THEN
    RAISE EXCEPTION 'Registration application not found';
  END IF;

  IF NOT (public.has_org_access(v_reg.organization_id) AND public.has_branch_access(v_reg.branch_id)) THEN
    RAISE EXCEPTION 'Permission denied: no access to this branch';
  END IF;

  -- Reuse existing member by normalized mobile to prevent duplicates
  SELECT id, member_code INTO v_member_id, v_member_code
  FROM public.members
  WHERE organization_id = v_reg.organization_id
    AND REGEXP_REPLACE(mobile, '\D', '', 'g') = REGEXP_REPLACE(v_reg.mobile, '\D', '', 'g')
  LIMIT 1;

  IF v_member_id IS NULL THEN
    SELECT COUNT(*) + 1001 INTO v_count FROM public.members WHERE organization_id = v_reg.organization_id;
    v_member_code := 'GYM-' || v_count::TEXT;

    INSERT INTO public.members (
      organization_id, branch_id, member_code, full_name, gender, dob, mobile, email,
      address, emergency_contact, blood_group, aadhaar_number,
      current_weight, height, target_weight, medical_conditions, medical_notes, allergies,
      health_consent, fitness_goals, notes, joining_date, status, created_by
    ) VALUES (
      v_reg.organization_id, v_reg.branch_id, v_member_code, v_reg.full_name, v_reg.gender,
      v_reg.dob, v_reg.mobile, v_reg.email, v_reg.address, v_reg.emergency_contact,
      v_reg.blood_group, v_reg.aadhaar_number, v_reg.current_weight, v_reg.height,
      v_reg.target_weight, v_reg.medical_conditions, v_reg.medical_notes, v_reg.allergies,
      v_reg.health_consent, v_reg.fitness_goals, v_reg.notes, CURRENT_DATE, 'active', auth.uid()
    )
    RETURNING id INTO v_member_id;
  END IF;

  UPDATE public.public_registrations
  SET
    status = 'approved',
    member_id = v_member_id,
    reviewed_by = auth.uid(),
    reviewed_at = NOW(),
    updated_at = NOW()
  WHERE id = v_reg.id;

  INSERT INTO public.audit_logs (
    organization_id, branch_id, user_id, action, module, record_id, new_values
  ) VALUES (
    v_reg.organization_id, v_reg.branch_id, auth.uid(),
    'PUBLIC_REGISTRATION_APPROVE', 'members', v_member_id,
    jsonb_build_object('application_code', v_reg.application_code, 'member_code', v_member_code)
  );

  RETURN jsonb_build_object('member_id', v_member_id, 'member_code', v_member_code);
END;
$$;
