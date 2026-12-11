-- ============================================================================
-- GymFlow Pro: 007_gym_approve_with_payment_rpc.sql
-- Atomic Public Registration Approval with Package Selection & Payment Collection
-- ============================================================================

DROP FUNCTION IF EXISTS gym_approve_public_registration(UUID);

CREATE OR REPLACE FUNCTION gym_approve_public_registration(
  p_registration_id UUID,
  p_package_id UUID DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'credit',
  p_amount_paid NUMERIC DEFAULT 0,
  p_transaction_ref TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_allocations JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg gym_public_registrations%ROWTYPE;
  v_pkg gym_packages%ROWTYPE;
  v_offer gym_offers%ROWTYPE;
  v_pkg_id UUID;
  v_expiry_date DATE;
  v_discount NUMERIC(12, 2) := 0;
  v_final_amount NUMERIC(12, 2);
  v_paid NUMERIC(12, 2);
  v_outstanding NUMERIC(12, 2);
  v_payment_status gym_payment_status;
  v_membership_status gym_membership_status;
  v_member_id UUID;
  v_member_code TEXT;
  v_membership_id UUID;
  v_payment_id UUID;
  v_receipt_no TEXT;
  v_norm_mobile TEXT;
  v_seq INTEGER;
  v_alloc JSONB;
  v_alloc_sum NUMERIC(12, 2) := 0;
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

  v_pkg_id := COALESCE(p_package_id, v_reg.package_id);

  SELECT * INTO v_pkg
  FROM gym_packages
  WHERE id = v_pkg_id
    AND organization_id = v_reg.organization_id
    AND status = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected package is not active or not found';
  END IF;

  -- Base expiry calculation
  IF v_pkg.duration_unit = 'days' THEN
    v_expiry_date := v_reg.start_date + v_pkg.duration_value;
  ELSIF v_pkg.duration_unit = 'months' THEN
    v_expiry_date := (v_reg.start_date + (v_pkg.duration_value || ' months')::interval)::date;
  ELSE
    v_expiry_date := (v_reg.start_date + (v_pkg.duration_value || ' years')::interval)::date;
  END IF;

  v_final_amount := v_pkg.selling_price;

  -- Apply offer if present and eligible for the selected package
  IF v_reg.offer_id IS NOT NULL THEN
    SELECT * INTO v_offer
    FROM gym_offers
    WHERE id = v_reg.offer_id
      AND organization_id = v_reg.organization_id
      AND status = 'active'
      AND is_approved = true
      AND (COALESCE(array_length(applicable_plan_ids, 1), 0) = 0 OR v_pkg.id = ANY(applicable_plan_ids))
    LIMIT 1;

    IF FOUND THEN
      IF v_offer.offer_type = 'percentage_discount' THEN
        v_discount := ROUND((v_pkg.selling_price * COALESCE(v_offer.discount_percentage, 0)) / 100.0, 2);
        IF v_offer.max_discount_amount IS NOT NULL AND v_discount > v_offer.max_discount_amount THEN
          v_discount := v_offer.max_discount_amount;
        END IF;
      ELSIF v_offer.offer_type = 'fixed_discount' THEN
        v_discount := COALESCE(v_offer.discount_amount, 0);
      ELSIF v_offer.offer_type = 'bonus_duration' THEN
        v_expiry_date := (v_expiry_date + (COALESCE(v_offer.bonus_months, 0) || ' months')::interval)::date
                         + COALESCE(v_offer.bonus_days, 0);
      END IF;
      IF v_discount > v_pkg.selling_price THEN
        v_discount := v_pkg.selling_price;
      END IF;
      v_final_amount := GREATEST(0, v_pkg.selling_price - v_discount);
    END IF;
  END IF;

  v_paid := COALESCE(p_amount_paid, 0);
  IF v_paid < 0 OR v_paid > v_final_amount THEN
    RAISE EXCEPTION 'Invalid payment amount: must be between 0 and %', v_final_amount;
  END IF;

  IF p_payment_method = 'mixed' AND v_paid > 0 THEN
    FOR v_alloc IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
      v_alloc_sum := v_alloc_sum + COALESCE((v_alloc->>'amount')::NUMERIC, 0);
    END LOOP;
    IF ABS(v_alloc_sum - v_paid) > 0.01 THEN
      RAISE EXCEPTION 'Mixed payment allocations (%) must equal amount paid (%)', v_alloc_sum, v_paid;
    END IF;
  END IF;

  v_outstanding := GREATEST(0, v_final_amount - v_paid);
  IF v_outstanding = 0 THEN
    v_payment_status := 'paid';
  ELSIF v_paid > 0 THEN
    v_payment_status := 'partially_paid';
  ELSE
    v_payment_status := 'pending';
  END IF;

  v_membership_status := CASE WHEN v_paid > 0 THEN 'active'::gym_membership_status ELSE 'pending'::gym_membership_status END;

  v_norm_mobile := regexp_replace(v_reg.mobile, '\D', '', 'g');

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

  INSERT INTO gym_memberships (
    organization_id, branch_id, member_id, package_id, offer_id,
    start_date, expiry_date,
    original_amount, discount_amount, final_amount, paid_amount, outstanding_balance,
    payment_status, status
  ) VALUES (
    v_reg.organization_id, v_reg.branch_id, v_member_id, v_pkg.id, v_offer.id,
    v_reg.start_date, v_expiry_date,
    v_pkg.original_price,
    GREATEST(0, v_pkg.original_price - v_pkg.selling_price) + v_discount,
    v_final_amount, v_paid, v_outstanding,
    v_payment_status, v_membership_status
  )
  RETURNING id INTO v_membership_id;

  -- Only record payment transaction when actual money is collected
  IF v_paid > 0 AND p_payment_method IN ('cash', 'upi', 'card', 'mixed') THEN
    v_receipt_no := 'REC-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    INSERT INTO gym_payments (
      organization_id, branch_id, member_id, membership_id,
      receipt_number, amount, payment_method, payment_date,
      transaction_ref, notes, received_by, status
    ) VALUES (
      v_reg.organization_id, v_reg.branch_id, v_member_id, v_membership_id,
      v_receipt_no, v_paid, p_payment_method::gym_payment_method, CURRENT_DATE,
      p_transaction_ref, p_notes, auth.uid(), v_payment_status
    )
    RETURNING id INTO v_payment_id;

    IF p_payment_method = 'mixed' THEN
      FOR v_alloc IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
        IF COALESCE((v_alloc->>'amount')::NUMERIC, 0) > 0 THEN
          INSERT INTO gym_payment_allocations (
            organization_id, branch_id, payment_id, method, amount, reference_id
          ) VALUES (
            v_reg.organization_id, v_reg.branch_id, v_payment_id,
            v_alloc->>'method', (v_alloc->>'amount')::NUMERIC, v_alloc->>'reference_id'
          );
        END IF;
      END LOOP;
    END IF;
  END IF;

  -- Preserve original customer-selected package_id on gym_public_registrations for audit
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
    jsonb_build_object(
      'member_id', v_member_id,
      'member_code', v_member_code,
      'membership_id', v_membership_id,
      'package_id', v_pkg.id,
      'payment_method', p_payment_method,
      'amount_paid', v_paid,
      'outstanding_balance', v_outstanding,
      'receipt_number', v_receipt_no
    )
  );

  RETURN jsonb_build_object(
    'registration_id', v_reg.id,
    'member_id', v_member_id,
    'member_code', v_member_code,
    'membership_id', v_membership_id,
    'payment_id', v_payment_id,
    'receipt_number', v_receipt_no,
    'payment_status', v_payment_status,
    'outstanding_balance', v_outstanding
  );
END;
$$;

GRANT EXECUTE ON FUNCTION gym_approve_public_registration(UUID, UUID, TEXT, NUMERIC, TEXT, TEXT, JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';
