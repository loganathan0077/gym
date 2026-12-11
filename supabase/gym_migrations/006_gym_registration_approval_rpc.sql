-- ============================================================================
-- GymFlow Pro: 006_gym_registration_approval_rpc.sql
-- Atomic Server-Side Approval & Rejection RPCs for Public QR Registrations
-- ============================================================================

CREATE OR REPLACE FUNCTION gym_approve_public_registration(p_registration_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg gym_public_registrations%ROWTYPE;
  v_member_id UUID;
  v_member_code TEXT;
  v_membership_id UUID;
  v_norm_mobile TEXT;
  v_seq INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_reg
  FROM gym_public_registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration application not found';
  END IF;

  IF NOT gym_has_branch_access(v_reg.organization_id, v_reg.branch_id) THEN
    RAISE EXCEPTION 'Unauthorized: no access to this organization or branch';
  END IF;

  IF v_reg.status <> 'pending' THEN
    RAISE EXCEPTION 'Application has already been %', v_reg.status;
  END IF;

  v_norm_mobile := regexp_replace(v_reg.mobile, '\D', '', 'g');

  -- Reuse existing member if same normalized mobile exists in this organization
  SELECT id, member_code INTO v_member_id, v_member_code
  FROM gym_members
  WHERE organization_id = v_reg.organization_id
    AND regexp_replace(mobile, '\D', '', 'g') = v_norm_mobile
  LIMIT 1;

  IF v_member_id IS NULL THEN
    SELECT COUNT(*) + 1001 INTO v_seq
    FROM gym_members
    WHERE organization_id = v_reg.organization_id;

    v_member_code := 'GYM-' || v_seq::text;
    WHILE EXISTS (
      SELECT 1 FROM gym_members
      WHERE organization_id = v_reg.organization_id AND member_code = v_member_code
    ) LOOP
      v_seq := v_seq + 1;
      v_member_code := 'GYM-' || v_seq::text;
    END LOOP;

    INSERT INTO gym_members (
      organization_id, branch_id, member_code,
      full_name, mobile, dob, gender, email, emergency_contact, address, pin_code, aadhaar_last4,
      blood_group, current_weight, height, target_weight, fitness_goals, medical_conditions,
      medical_notes, allergies, notes, health_consent, status
    ) VALUES (
      v_reg.organization_id, v_reg.branch_id, v_member_code,
      v_reg.full_name, v_reg.mobile, v_reg.dob, v_reg.gender, v_reg.email, v_reg.emergency_contact,
      v_reg.address, v_reg.pin_code, v_reg.aadhaar_last4,
      v_reg.blood_group, v_reg.current_weight, v_reg.height, v_reg.target_weight,
      v_reg.fitness_goals, v_reg.medical_conditions,
      v_reg.medical_notes, v_reg.allergies, v_reg.notes, v_reg.health_consent, 'active'
    )
    RETURNING id INTO v_member_id;
  END IF;

  -- Create membership with pending payment status (never auto-mark paid)
  INSERT INTO gym_memberships (
    organization_id, branch_id, member_id, package_id, offer_id,
    start_date, expiry_date,
    original_amount, discount_amount, final_amount, paid_amount, outstanding_balance,
    payment_status, status
  ) VALUES (
    v_reg.organization_id, v_reg.branch_id, v_member_id, v_reg.package_id, v_reg.offer_id,
    v_reg.start_date, v_reg.expiry_date,
    v_reg.original_price, v_reg.discount_amount, v_reg.final_price, 0, v_reg.final_price,
    'pending', 'pending'
  )
  RETURNING id INTO v_membership_id;

  UPDATE gym_public_registrations
  SET status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      member_id = v_member_id
  WHERE id = v_reg.id;

  INSERT INTO gym_audit_logs (organization_id, branch_id, actor_id, module, action, entity_id, details)
  VALUES (
    v_reg.organization_id, v_reg.branch_id, auth.uid(),
    'public_registrations', 'APPROVE', v_reg.id::text,
    jsonb_build_object('member_id', v_member_id, 'member_code', v_member_code, 'membership_id', v_membership_id)
  );

  RETURN jsonb_build_object(
    'registration_id', v_reg.id,
    'member_id', v_member_id,
    'member_code', v_member_code,
    'membership_id', v_membership_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION gym_reject_public_registration(
  p_registration_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg gym_public_registrations%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_reg
  FROM gym_public_registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration application not found';
  END IF;

  IF NOT gym_has_branch_access(v_reg.organization_id, v_reg.branch_id) THEN
    RAISE EXCEPTION 'Unauthorized: no access to this organization or branch';
  END IF;

  IF v_reg.status <> 'pending' THEN
    RAISE EXCEPTION 'Application has already been %', v_reg.status;
  END IF;

  UPDATE gym_public_registrations
  SET status = 'rejected',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      notes = COALESCE(NULLIF(trim(p_reason), ''), notes)
  WHERE id = v_reg.id;

  INSERT INTO gym_audit_logs (organization_id, branch_id, actor_id, module, action, entity_id, details)
  VALUES (
    v_reg.organization_id, v_reg.branch_id, auth.uid(),
    'public_registrations', 'REJECT', v_reg.id::text,
    jsonb_build_object('reason', p_reason)
  );

  RETURN jsonb_build_object('registration_id', v_reg.id, 'status', 'rejected');
END;
$$;

GRANT EXECUTE ON FUNCTION gym_approve_public_registration(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION gym_reject_public_registration(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
