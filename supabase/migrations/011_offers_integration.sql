-- 011_offers_integration.sql
-- Expand offers with description, applicable_branch_ids, min_duration_days, max_discount_amount
-- and integrate eligible offer selection into public_registrations.

ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS applicable_branch_ids UUID[],
  ADD COLUMN IF NOT EXISTS min_duration_days INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_discount_amount NUMERIC(12, 2);

ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS offer_id UUID REFERENCES public.offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS offer_name TEXT;

-- Update get_public_registration_context to include eligible active offers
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
  v_offers JSONB;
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

  SELECT branding_primary_color, terms_and_conditions INTO v_settings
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

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', o.id,
    'name', o.name,
    'code', o.code,
    'description', o.description,
    'offer_type', o.offer_type,
    'applicable_plan_ids', o.applicable_plan_ids,
    'applicable_branch_ids', o.applicable_branch_ids,
    'discount_percentage', o.discount_percentage,
    'discount_amount', o.discount_amount,
    'bonus_days', o.bonus_days,
    'bonus_months', o.bonus_months,
    'min_duration_days', o.min_duration_days,
    'max_discount_amount', o.max_discount_amount,
    'start_date', o.start_date,
    'end_date', o.end_date,
    'is_approved', o.is_approved,
    'status', o.status
  ) ORDER BY o.created_at DESC), '[]'::jsonb)
  INTO v_offers
  FROM public.offers o
  WHERE o.organization_id = v_org.id
    AND o.status = 'active'
    AND o.is_approved = TRUE
    AND CURRENT_DATE BETWEEN o.start_date AND o.end_date
    AND (
      o.applicable_branch_ids IS NULL
      OR array_length(o.applicable_branch_ids, 1) IS NULL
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
      'branding_primary_color', v_settings.branding_primary_color,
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
