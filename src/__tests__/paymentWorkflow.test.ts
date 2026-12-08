import { beforeEach, describe, expect, it } from 'vitest'
import { demoStore } from '@/lib/demoStore'
import {
  calculateMembershipBalances,
  calculateRemainingBalanceAfterPayment,
  maskAadhaar,
  sanitizeAuditPayload,
  searchMembers,
  validateMixedAllocations,
} from '@/lib/payment-utils'

describe('Add Payment Workflow — Business Logic & Store', () => {
  beforeEach(() => {
    demoStore.reset()
  })

  it('1. Full UPI payment: requires reference ID, settles balance, generates receipt & audit log', () => {
    // Missing reference ID should fail
    expect(() =>
      demoStore.recordPayment({
        memberId: '4',
        membershipId: 'ms5',
        amount: 4800,
        paymentMethod: 'upi',
        paymentDate: '2026-12-08',
        collectedBy: 'staff-1',
        collectedByName: 'Receptionist Priya',
        canCreatePayment: true,
        canAuthorizeOverride: false,
      })
    ).toThrow(/reference id/i)

    const result = demoStore.recordPayment({
      memberId: '4',
      membershipId: 'ms5',
      amount: 4800,
      paymentMethod: 'upi',
      paymentDate: '2026-12-08',
      referenceId: 'UTR7788990011',
      notes: 'Full payment via GPay',
      idempotencyKey: 'key-upi-full-1',
      collectedBy: 'staff-1',
      collectedByName: 'Receptionist Priya',
      canCreatePayment: true,
      canAuthorizeOverride: false,
    })

    expect(result.payment.transaction_code).toMatch(/^RCP-20261208-/)
    expect(result.payment.payment_method).toBe('upi')
    expect(result.payment.payment_type).toBe('full')
    expect(result.payment.reference_id).toBe('UTR7788990011')
    expect(result.payment.previous_paid_amount).toBe(0)
    expect(result.payment.remaining_balance).toBe(0)
    expect(result.membership.paid_amount).toBe(4800)
    expect(result.membership.outstanding_balance).toBe(0)
    expect(result.membership.payment_status).toBe('paid')

    const logs = demoStore.getAuditLogs()
    expect(logs[0].action).toBe('PAYMENT_CREATE')
    expect(logs[0].new_values?.transaction_code).toBe(result.payment.transaction_code)
  })

  it('2. Full cash payment: records cash received and updates membership to Paid', () => {
    const result = demoStore.recordPayment({
      memberId: '4',
      membershipId: 'ms5',
      amount: 4800,
      paymentMethod: 'cash',
      paymentDate: '2026-12-08',
      cashReceived: 5000,
      idempotencyKey: 'key-cash-full-1',
      collectedBy: 'staff-1',
      collectedByName: 'Cashier',
      canCreatePayment: true,
      canAuthorizeOverride: false,
    })

    expect(result.payment.payment_method).toBe('cash')
    expect(result.payment.cash_received).toBe(5000)
    expect(result.membership.paid_amount).toBe(4800)
    expect(result.membership.outstanding_balance).toBe(0)
    expect(result.membership.payment_status).toBe('paid')
  })

  it('3. Card payment: records card transaction and optional reference details', () => {
    const result = demoStore.recordPayment({
      memberId: '4',
      membershipId: 'ms5',
      amount: 4800,
      paymentMethod: 'card',
      paymentDate: '2026-12-08',
      referenceId: 'POS-AUTH-4491',
      idempotencyKey: 'key-card-1',
      collectedBy: 'staff-1',
      collectedByName: 'Desk Staff',
      canCreatePayment: true,
      canAuthorizeOverride: false,
    })

    expect(result.payment.payment_method).toBe('card')
    expect(result.payment.reference_id).toBe('POS-AUTH-4491')
    expect(result.membership.payment_status).toBe('paid')
  })

  it('4. Mixed payment: validates split total, stores linked allocations, and rejects mismatches', () => {
    const mismatch = validateMixedAllocations(
      [
        { method: 'upi', amount: 2000, reference_id: 'UTR123' },
        { method: 'cash', amount: 1500 },
      ],
      4800
    )
    expect(mismatch.valid).toBe(false)

    expect(() =>
      demoStore.recordPayment({
        memberId: '4',
        membershipId: 'ms5',
        amount: 4800,
        paymentMethod: 'mixed',
        paymentDate: '2026-12-08',
        allocations: [
          { method: 'upi', amount: 2000, reference_id: 'UTR123' },
          { method: 'cash', amount: 1000 },
        ],
        collectedBy: 'staff-1',
        collectedByName: 'Desk Staff',
        canCreatePayment: true,
        canAuthorizeOverride: false,
      })
    ).toThrow(/must equal/i)

    const result = demoStore.recordPayment({
      memberId: '4',
      membershipId: 'ms5',
      amount: 4800,
      paymentMethod: 'mixed',
      paymentDate: '2026-12-08',
      allocations: [
        { method: 'upi', amount: 2000, reference_id: 'UTR-MIX-1' },
        { method: 'cash', amount: 1800, cash_received: 1800 },
        { method: 'card', amount: 1000, reference_id: 'VISA-9821' },
      ],
      idempotencyKey: 'key-mixed-1',
      collectedBy: 'staff-1',
      collectedByName: 'Desk Staff',
      canCreatePayment: true,
      canAuthorizeOverride: false,
    })

    expect(result.payment.payment_method).toBe('mixed')
    expect(result.payment.allocations).toHaveLength(3)
    expect(result.payment.allocations?.every((a) => a.payment_id === result.payment.id)).toBe(true)
    expect(result.membership.payment_status).toBe('paid')
  })

  it('5. Partial payment & 6. Second installment: preserves previous transactions and settles balance', () => {
    // 1st installment on Sneha's ₹4,800 membership
    const first = demoStore.recordPayment({
      memberId: '4',
      membershipId: 'ms5',
      amount: 2000,
      paymentMethod: 'cash',
      paymentDate: '2026-12-08',
      notes: '1st installment',
      idempotencyKey: 'key-inst-1',
      collectedBy: 'staff-1',
      collectedByName: 'Desk Staff',
      canCreatePayment: true,
      canAuthorizeOverride: false,
    })

    expect(first.payment.payment_type).toBe('partial')
    expect(first.payment.previous_paid_amount).toBe(0)
    expect(first.payment.remaining_balance).toBe(2800)
    expect(first.membership.paid_amount).toBe(2000)
    expect(first.membership.outstanding_balance).toBe(2800)
    expect(first.membership.payment_status).toBe('partially_paid')

    // 2nd installment on the same membership
    const second = demoStore.recordPayment({
      memberId: '4',
      membershipId: 'ms5',
      amount: 2800,
      paymentMethod: 'upi',
      paymentDate: '2026-12-09',
      referenceId: 'UTR-INST-2',
      notes: '2nd installment - final',
      idempotencyKey: 'key-inst-2',
      collectedBy: 'staff-2',
      collectedByName: 'Manager Raj',
      canCreatePayment: true,
      canAuthorizeOverride: false,
    })

    expect(second.payment.previous_paid_amount).toBe(2000)
    expect(second.payment.remaining_balance).toBe(0)
    expect(second.membership.paid_amount).toBe(4800)
    expect(second.membership.outstanding_balance).toBe(0)
    expect(second.membership.payment_status).toBe('paid')

    // Both transactions must exist independently (never overwritten)
    const ms5Payments = demoStore.getPayments().filter((p) => p.membership_id === 'ms5')
    expect(ms5Payments).toHaveLength(2)
    expect(ms5Payments.map((p) => p.amount).sort((a, b) => a - b)).toEqual([2000, 2800])
  })

  it('7. Member with multiple memberships: pays only selected membership and blocks unrelated membership', () => {
    const priyaMemberships = demoStore.getMemberships().filter((ms) => ms.member_id === '2')
    expect(priyaMemberships.length).toBeGreaterThanOrEqual(2)

    // Unrelated membership (ms5 belongs to member 4, not member 2) must fail
    expect(() =>
      demoStore.recordPayment({
        memberId: '2',
        membershipId: 'ms5',
        amount: 1000,
        paymentMethod: 'cash',
        paymentDate: '2026-12-08',
        collectedBy: 'staff-1',
        collectedByName: 'Desk Staff',
        canCreatePayment: true,
        canAuthorizeOverride: false,
      })
    ).toThrow(/does not belong/i)

    // Pay Priya's Personal Training Add-on (ms3: ₹5,000 pending)
    const ptResult = demoStore.recordPayment({
      memberId: '2',
      membershipId: 'ms3',
      amount: 2500,
      paymentMethod: 'card',
      paymentDate: '2026-12-08',
      referenceId: 'CARD-PT-1',
      idempotencyKey: 'key-multi-ms3',
      collectedBy: 'staff-1',
      collectedByName: 'Desk Staff',
      canCreatePayment: true,
      canAuthorizeOverride: false,
    })

    expect(ptResult.membership.id).toBe('ms3')
    expect(ptResult.membership.paid_amount).toBe(2500)
    expect(ptResult.membership.outstanding_balance).toBe(2500)

    // Priya's other membership (ms2) remains untouched at ₹5,000 paid / ₹10,000 outstanding
    const ms2 = demoStore.getMemberships().find((m) => m.id === 'ms2')!
    expect(ms2.paid_amount).toBe(5000)
    expect(ms2.outstanding_balance).toBe(10000)
  })

  it('9. Balance calculation & refunds maintain accurate balances and audit logs', () => {
    const calc1 = calculateRemainingBalanceAfterPayment(15000, 5000, 4500)
    expect(calc1.totalPaidAfter).toBe(9500)
    expect(calc1.remainingBalance).toBe(5500)
    expect(calc1.isOverpayment).toBe(false)
    expect(calc1.resultingPaymentStatus).toBe('partially_paid')

    const calc2 = calculateRemainingBalanceAfterPayment(15000, 9500, 5500)
    expect(calc2.remainingBalance).toBe(0)
    expect(calc2.resultingPaymentStatus).toBe('paid')

    // Refund adjusts membership balance & adds audit log without deleting payment
    const pay = demoStore.recordPayment({
      memberId: '4',
      membershipId: 'ms5',
      amount: 4800,
      paymentMethod: 'cash',
      paymentDate: '2026-12-08',
      idempotencyKey: 'key-refund-test',
      collectedBy: 'staff-1',
      collectedByName: 'Admin',
      canCreatePayment: true,
      canAuthorizeOverride: true,
    })

    demoStore.refundPayment({
      paymentId: pay.payment.id,
      amount: 1800,
      reason: 'Duplicate cash collection partial refund',
      actorId: 'admin-1',
      canApprove: true,
    })

    const updatedMs5 = demoStore.getMemberships().find((m) => m.id === 'ms5')!
    const bal = calculateMembershipBalances(updatedMs5)
    expect(bal.paidAmount).toBe(3000)
    expect(bal.outstandingBalance).toBe(1800)
    expect(bal.paymentStatus).toBe('partially_paid')
    expect(demoStore.getAuditLogs()[0].action).toBe('PAYMENT_REFUND')
  })

  it('10. Duplicate payment prevention: idempotency key blocks repeat submission', () => {
    demoStore.recordPayment({
      memberId: '4',
      membershipId: 'ms5',
      amount: 1000,
      paymentMethod: 'cash',
      paymentDate: '2026-12-08',
      idempotencyKey: 'dup-key-123',
      collectedBy: 'staff-1',
      collectedByName: 'Desk Staff',
      canCreatePayment: true,
      canAuthorizeOverride: false,
    })

    expect(() =>
      demoStore.recordPayment({
        memberId: '4',
        membershipId: 'ms5',
        amount: 1000,
        paymentMethod: 'cash',
        paymentDate: '2026-12-08',
        idempotencyKey: 'dup-key-123',
        collectedBy: 'staff-1',
        collectedByName: 'Desk Staff',
        canCreatePayment: true,
        canAuthorizeOverride: false,
      })
    ).toThrow(/duplicate/i)

    expect(demoStore.getPayments().filter((p) => p.membership_id === 'ms5')).toHaveLength(1)
  })

  it('RBAC, Overpayment, Expired Membership & Aadhaar privacy guards', () => {
    // Non-permitted role blocked
    expect(() =>
      demoStore.recordPayment({
        memberId: '4',
        membershipId: 'ms5',
        amount: 1000,
        paymentMethod: 'cash',
        paymentDate: '2026-12-08',
        collectedBy: 'trainer-1',
        collectedByName: 'Trainer',
        canCreatePayment: false,
        canAuthorizeOverride: false,
      })
    ).toThrow(/permission denied/i)

    // Expired membership blocked for receptionist
    expect(() =>
      demoStore.recordPayment({
        memberId: '3',
        membershipId: 'ms4',
        amount: 800,
        paymentMethod: 'cash',
        paymentDate: '2026-12-08',
        collectedBy: 'rec-1',
        collectedByName: 'Receptionist',
        canCreatePayment: true,
        canAuthorizeOverride: false,
      })
    ).toThrow(/expired/i)

    // Authorized role can override expired membership with reason
    const overrideRes = demoStore.recordPayment({
      memberId: '3',
      membershipId: 'ms4',
      amount: 800,
      paymentMethod: 'cash',
      paymentDate: '2026-12-08',
      idempotencyKey: 'exp-override-1',
      collectedBy: 'admin-1',
      collectedByName: 'Admin',
      canCreatePayment: true,
      canAuthorizeOverride: true,
      allowExpiredOverride: true,
      overrideReason: 'Settling prior balance',
    })
    expect(overrideRes.membership.payment_status).toBe('paid')

    // Overpayment blocked without authorization
    expect(() =>
      demoStore.recordPayment({
        memberId: '4',
        membershipId: 'ms5',
        amount: 6000,
        paymentMethod: 'cash',
        paymentDate: '2026-12-08',
        collectedBy: 'rec-1',
        collectedByName: 'Receptionist',
        canCreatePayment: true,
        canAuthorizeOverride: false,
      })
    ).toThrow(/exceeds remaining balance/i)

    // Member search works across Name, ID, Mobile, DOB, Aadhaar & masks Aadhaar
    const members = demoStore.getMembers()
    expect(searchMembers(members, 'Sneha')).toHaveLength(1)
    expect(searchMembers(members, 'GYM-1002')).toHaveLength(1)
    expect(searchMembers(members, '9822334455')).toHaveLength(1)
    expect(searchMembers(members, '1997-11-05')).toHaveLength(1)
    expect(searchMembers(members, '745678901234')).toHaveLength(1)
    expect(searchMembers(members, '1234').map((m) => m.member_code)).toContain('GYM-1004')

    expect(maskAadhaar('745678901234')).toBe('XXXX-XXXX-1234')
    expect(sanitizeAuditPayload({ aadhaar_number: '745678901234', amount: 500 })).toEqual({
      amount: 500,
    })
  })
})
