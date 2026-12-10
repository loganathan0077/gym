-- 010_public_registration_terms.sql
-- Add configurable Terms & Conditions to organization_settings,
-- record terms acceptance on public_registrations,
-- and provide public /join organization+branch directory RPC.

ALTER TABLE public.organization_settings
  ADD COLUMN IF NOT EXISTS terms_and_conditions TEXT;

ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;

-- Public RPC: List active organizations and their enabled branches for /join entry page
CREATE OR REPLACE FUNCTION public.get_public_organizations_and_branches()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT COALESCE(jsonb_agg(org_row ORDER BY org_row->>'name' ASC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'id', o.id,
      'name', o.name,
      'slug', o.slug,
      'logo_url', o.logo_url,
      'branches', (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', b.id,
          'name', b.name,
          'slug', b.slug,
          'code', b.code,
          'address', b.address,
          'contact_number', b.contact_number
        ) ORDER BY b.name ASC), '[]'::jsonb)
        FROM public.branches b
        WHERE b.organization_id = o.id
          AND b.status = 'active'
          AND b.public_registration_enabled = TRUE
      )
    ) AS org_row
    FROM public.organizations o
    WHERE o.status = 'active'
      AND EXISTS (
        SELECT 1 FROM public.branches b2
        WHERE b2.organization_id = o.id
          AND b2.status = 'active'
          AND b2.public_registration_enabled = TRUE
      )
  ) sub;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_organizations_and_branches() TO anon, authenticated;

-- Update get_public_registration_context to include terms_and_conditions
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
    'plans', v_plans
  );
END;
$$;
