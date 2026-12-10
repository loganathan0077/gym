-- ============================================================================
-- GymFlow Pro: 003_gym_rpc.sql
-- Server-side RPC functions for Public QR Registration & Atomic Payments
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Public Registration Context (no login required, returns only public info)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION gym_get_public_registration_context(
  p_org_slug TEXT,
  p_branch_slug TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org gym_organizations%ROWTYPE;
  v_settings gym_organization_settings%ROWTYPE;
  v_branch gym_branches%ROWTYPE;
  v_plans JSONB;
  v_offers JSONB;
BEGIN
  SELECT * INTO v_org
  FROM gym_organizations
  WHERE lower(slug) = lower(trim(p_org_slug))
    AND status = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization not found';
  END IF;

  SELECT * INTO v_branch
  FROM gym_branches
  WHERE organization_id = v_org.id
    AND status = 'active'
    AND (
      lower(slug) = lower(trim(p_branch_slug))
      OR lower(code) = lower(trim(p_branch_slug))
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Branch not found or inactive';
  END IF;

  SELECT * INTO v_settings
  FROM gym_organization_settings
  WHERE organization_id = v_org.id
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(to_jsonb(p)), '[]'::jsonb) INTO v_plans
  FROM gym_packages p
  WHERE p.organization_id = v_org.id
    AND p.status = 'active'
    AND (p.branch_id IS NULL OR p.branch_id = v_branch.id);

  SELECT COALESCE(jsonb_agg(to_jsonb(o)), '[]'::jsonb) INTO v_offers
  FROM gym_offers o
  WHERE o.organization_id = v_org.id
    AND o.status = 'active'
    AND o.is_approved = true
    AND CURRENT_DATE BETWEEN o.start_date AND o.end_date
    AND (
      COALESCE(array_length(o.applicable_branch_ids, 1), 0) = 0
      OR v_branch.id = ANY(o.applicable_branch_ids)
    );

  RETURN jsonb_build_object(
    'organization', jsonb_build_object(
      'id', v_org.id,
      'name', v_org.name,
      'slug', v_org.slug,
      'logo_url', v_org.logo_url,
      'phone', v_org.phone,
      'email', v_org.email,
      'address', v_org.address,
      'branding_primary_color', COALESCE(v_settings.branding_primary_color, '#2563eb'),
      'terms_and_conditions', v_settings.terms_and_conditions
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
    'plans', v_plans,
    'offers', v_offers
  );
END;
$$;

GRANT EXECUTE ON FUNCTION gym_get_public_registration_context(TEXT, TEXT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Public Registration Submission (server-side price & offer validation)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION gym_submit_public_registration(
  p_org_slug TEXT,
  p_branch_slug TEXT,
  p_full_name TEXT,
  p_mobile TEXT,
  p_dob DATE,
  p_gender gym_gender_type,
  p_plan_id UUID,
  p_offer_id UUID DEFAULT NULL,
  p_start_date DATE DEFAULT CURRENT_DATE,
  p_email TEXT DEFAULT NULL,
  p_emergency_contact TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_pin_code TEXT DEFAULT NULL,
  p_aadhaar_last4 TEXT DEFAULT NULL,
  p_blood_group TEXT DEFAULT NULL,
  p_current_weight NUMERIC DEFAULT NULL,
  p_height NUMERIC DEFAULT NULL,
  p_target_weight NUMERIC DEFAULT NULL,
  p_fitness_goals TEXT[] DEFAULT '{}',
  p_medical_conditions TEXT[] DEFAULT '{}',
  p_medical_notes TEXT DEFAULT NULL,
  p_allergies TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_health_consent BOOLEAN DEFAULT false,
  p_terms_accepted BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org gym_organizations%ROWTYPE;
  v_branch gym_branches%ROWTYPE;
  v_plan gym_packages%ROWTYPE;
  v_offer gym_offers%ROWTYPE;
  v_discount NUMERIC(12, 2) := 0;
  v_final_price NUMERIC(12, 2);
  v_expiry_date DATE;
  v_app_code TEXT;
  v_reg_id UUID;
BEGIN
  IF NOT p_terms_accepted THEN
    RAISE EXCEPTION 'Terms and conditions must be accepted';
  END IF;

  SELECT * INTO v_org
  FROM gym_organizations
  WHERE lower(slug) = lower(trim(p_org_slug)) AND status = 'active'
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organization not found'; END IF;

  SELECT * INTO v_branch
  FROM gym_branches
  WHERE organization_id = v_org.id AND status = 'active'
    AND (lower(slug) = lower(trim(p_branch_slug)) OR lower(code) = lower(trim(p_branch_slug)))
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Branch not found or inactive'; END IF;
  IF NOT v_branch.public_registration_enabled THEN
    RAISE EXCEPTION 'Public registration is disabled for this branch';
  END IF;

  IF EXISTS (
    SELECT 1 FROM gym_public_registrations
    WHERE organization_id = v_org.id
      AND regexp_replace(mobile, '\D', '', 'g') = regexp_replace(p_mobile, '\D', '', 'g')
      AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'A pending registration with this mobile number already exists';
  END IF;

  SELECT * INTO v_plan
  FROM gym_packages
  WHERE id = p_plan_id AND organization_id = v_org.id AND status = 'active'
    AND (branch_id IS NULL OR branch_id = v_branch.id)
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Selected package is not available'; END IF;

  -- Base expiry calculation
  IF v_plan.duration_unit = 'days' THEN
    v_expiry_date := p_start_date + v_plan.duration_value;
  ELSIF v_plan.duration_unit = 'months' THEN
    v_expiry_date := (p_start_date + (v_plan.duration_value || ' months')::interval)::date;
  ELSE
    v_expiry_date := (p_start_date + (v_plan.duration_value || ' years')::interval)::date;
  END IF;

  v_final_price := v_plan.selling_price;

  -- Server-side offer validation & calculation
  IF p_offer_id IS NOT NULL THEN
    SELECT * INTO v_offer
    FROM gym_offers
    WHERE id = p_offer_id
      AND organization_id = v_org.id
      AND status = 'active'
      AND is_approved = true
      AND CURRENT_DATE BETWEEN start_date AND end_date
      AND (COALESCE(array_length(applicable_plan_ids, 1), 0) = 0 OR v_plan.id = ANY(applicable_plan_ids))
      AND (COALESCE(array_length(applicable_branch_ids, 1), 0) = 0 OR v_branch.id = ANY(applicable_branch_ids))
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected offer is not eligible or has expired';
    END IF;

    IF v_offer.offer_type = 'percentage_discount' THEN
      v_discount := ROUND((v_plan.selling_price * COALESCE(v_offer.discount_percentage, 0)) / 100.0, 2);
      IF v_offer.max_discount_amount IS NOT NULL AND v_discount > v_offer.max_discount_amount THEN
        v_discount := v_offer.max_discount_amount;
      END IF;
    ELSIF v_offer.offer_type = 'fixed_discount' THEN
      v_discount := COALESCE(v_offer.discount_amount, 0);
    ELSIF v_offer.offer_type = 'bonus_duration' THEN
      v_expiry_date := (v_expiry_date + (COALESCE(v_offer.bonus_months, 0) || ' months')::interval)::date
                       + COALESCE(v_offer.bonus_days, 0);
    END IF;

    IF v_discount > v_plan.selling_price THEN
      v_discount := v_plan.selling_price;
    END IF;
    v_final_price := GREATEST(0, v_plan.selling_price - v_discount);
  END IF;

  v_app_code := 'APP-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO gym_public_registrations (
    organization_id, branch_id, application_code,
    full_name, mobile, dob, gender, email, emergency_contact, address, pin_code, aadhaar_last4,
    blood_group, current_weight, height, target_weight, fitness_goals, medical_conditions,
    medical_notes, allergies, notes, health_consent, terms_accepted,
    package_id, offer_id, start_date, expiry_date,
    original_price, discount_amount, final_price, status
  ) VALUES (
    v_org.id, v_branch.id, v_app_code,
    trim(p_full_name), trim(p_mobile), p_dob, p_gender, p_email, p_emergency_contact, p_address, p_pin_code, p_aadhaar_last4,
    p_blood_group, p_current_weight, p_height, p_target_weight, p_fitness_goals, p_medical_conditions,
    CASE WHEN p_health_consent THEN p_medical_notes ELSE NULL END,
    CASE WHEN p_health_consent THEN p_allergies ELSE NULL END,
    p_notes, p_health_consent, p_terms_accepted,
    v_plan.id, v_offer.id, p_start_date, v_expiry_date,
    v_plan.original_price,
    GREATEST(0, v_plan.original_price - v_plan.selling_price) + v_discount,
    v_final_price,
    'pending'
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

GRANT EXECUTE ON FUNCTION gym_submit_public_registration(
  TEXT, TEXT, TEXT, TEXT, DATE, gym_gender_type, UUID, UUID, DATE,
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC,
  TEXT[], TEXT[], TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN
) TO anon, authenticated;
