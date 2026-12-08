import { Dumbbell, Download, Printer, X } from 'lucide-react'
import {
  formatCurrency,
  formatPaymentMethodLabel,
  roundCurrency,
} from '@/lib/payment-utils'
import type { Organization, OrganizationSettings, Payment } from '@/types/database'

interface PrintablePaymentReceiptProps {
  payment: Payment
  organization?: Organization | null
  organizationSettings?: OrganizationSettings | null
  onClose: () => void
}

export function PrintablePaymentReceipt({
  payment,
  organization,
  organizationSettings,
  onClose,
}: PrintablePaymentReceiptProps) {
  const gymName = organization?.name || 'Gym Organization'
  const branch = payment.branch || payment.membership?.branch
  const member = payment.member
  const membership = payment.membership
  const planName = membership?.plan?.name || 'Membership Package'

  const finalPrice = roundCurrency(Number(membership?.final_price ?? payment.amount))
  const previousPaid = roundCurrency(
    payment.previous_paid_amount !== undefined
      ? Number(payment.previous_paid_amount)
      : Math.max(0, Number(membership?.paid_amount ?? payment.amount) - Number(payment.amount))
  )
  const remainingBalance = roundCurrency(
    payment.remaining_balance !== undefined
      ? Number(payment.remaining_balance)
      : Math.max(0, finalPrice - (previousPaid + Number(payment.amount)))
  )

  const formattedDate = (() => {
    try {
      return new Date(payment.payment_date).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    } catch {
      return payment.payment_date
    }
  })()

  const handlePrint = () => {
    window.print()
  }

  const handleSaveAsPdf = () => {
    const prevTitle = document.title
    document.title = payment.transaction_code
    window.print()
    setTimeout(() => {
      document.title = prevTitle
    }, 500)
  }

  const isPaidInFull = remainingBalance <= 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl border border-border bg-white text-black shadow-2xl max-h-[92vh] overflow-y-auto">
        {/* Action Bar (hidden when printing) */}
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-5 py-3">
          <div>
            <span className="text-sm font-semibold text-gray-800">
              Receipt Preview — {payment.transaction_code}
            </span>
            <p className="text-[11px] text-gray-500">
              Use Print or Save as PDF (choose &ldquo;Save as PDF&rdquo; in print destination)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-800 hover:bg-gray-100"
            >
              <Printer className="h-4 w-4" />
              Print
            </button>
            <button
              type="button"
              onClick={handleSaveAsPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Download className="h-4 w-4" />
              Save as PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="rounded-lg border border-gray-300 p-2 text-gray-600 hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Content */}
        <div className="print-receipt p-8 space-y-6 text-sm leading-relaxed">
          {/* Gym & Branch Header */}
          <div className="flex items-start justify-between border-b-2 border-gray-900 pb-4">
            <div className="flex items-center gap-3">
              {organization?.logo_url ? (
                <img
                  src={organization.logo_url}
                  alt={gymName}
                  className="h-12 w-12 rounded-lg border border-gray-300 object-contain p-1"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-lg border-2 border-gray-900 bg-gray-900 text-white">
                  <Dumbbell className="h-6 w-6" />
                </div>
              )}
              <div>
                <h1 className="text-xl font-bold uppercase tracking-wide text-gray-900">
                  {gymName}
                </h1>
                <p className="text-xs font-semibold text-gray-700">
                  {branch?.name || 'Main Branch'} {branch?.code ? `(${branch.code})` : ''}
                </p>
                {branch?.address && (
                  <p className="text-xs text-gray-600">{branch.address}</p>
                )}
                {branch?.contact_number && (
                  <p className="text-xs text-gray-600">Tel: {branch.contact_number}</p>
                )}
                {organization?.gst_number && (
                  <p className="text-[11px] font-mono text-gray-600">GSTIN: {organization.gst_number}</p>
                )}
                {organization?.website && (
                  <p className="text-[11px] text-gray-500">{organization.website}</p>
                )}
              </div>
            </div>

            <div className="text-right">
              <span className="inline-block rounded border border-gray-900 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                Payment Receipt
              </span>
              <p className="mt-2 font-mono text-xs font-bold text-gray-900">
                {payment.transaction_code}
              </p>
              <p className="text-xs text-gray-600">{formattedDate}</p>
              <span
                className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  isPaidInFull
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {isPaidInFull ? 'Paid in Full' : 'Partially Paid'}
              </span>
            </div>
          </div>

          {/* Member & Membership Info */}
          <div className="grid grid-cols-1 gap-4 rounded-lg border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2">
            <div className="space-y-1 text-xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                Member Details
              </p>
              <p className="text-sm font-bold text-gray-900">
                {member?.full_name || 'Member'}
              </p>
              <p>
                <span className="text-gray-600">Member ID:</span>{' '}
                <span className="font-mono font-semibold">{member?.member_code || '—'}</span>
              </p>
              {member?.mobile && (
                <p>
                  <span className="text-gray-600">Mobile:</span> {member.mobile}
                </p>
              )}
            </div>

            <div className="space-y-1 text-xs sm:text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                Membership Package
              </p>
              <p className="text-sm font-bold text-gray-900">{planName}</p>
              {membership && (
                <>
                  <p className="text-gray-600">
                    Validity: {membership.start_date} to {membership.expiry_date}
                  </p>
                  <p className="text-gray-600">
                    Package Total: <span className="font-semibold text-gray-900">{formatCurrency(finalPrice)}</span>
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Payment Breakdown by Method */}
          <div>
            <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-600">
              Payment Breakdown by Method
            </h2>
            <div className="overflow-hidden rounded-lg border border-gray-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-gray-200 bg-gray-100 text-[11px] uppercase text-gray-600">
                  <tr>
                    <th className="px-3 py-2">Payment Method</th>
                    <th className="px-3 py-2">Reference / Details</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {payment.payment_method === 'mixed' && payment.allocations && payment.allocations.length > 0 ? (
                    payment.allocations.map((alloc) => (
                      <tr key={alloc.id}>
                        <td className="px-3 py-2 font-medium">
                          {formatPaymentMethodLabel(alloc.method)}
                        </td>
                        <td className="px-3 py-2 font-mono text-gray-600">
                          {alloc.reference_id || (alloc.method === 'cash' ? 'Cash counter' : '—')}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {formatCurrency(alloc.amount)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="px-3 py-2 font-medium">
                        {formatPaymentMethodLabel(payment.payment_method)}
                      </td>
                      <td className="px-3 py-2 font-mono text-gray-600">
                        {payment.reference_id ||
                          (payment.payment_method === 'cash' && payment.cash_received
                            ? `Cash Tendered: ${formatCurrency(payment.cash_received)}${
                                payment.cash_received > payment.amount
                                  ? ` (Change: ${formatCurrency(payment.cash_received - payment.amount)})`
                                  : ''
                              }`
                            : '—')}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {formatCurrency(payment.amount)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financial Summary */}
          <div className="rounded-lg border border-gray-200 p-4 space-y-2 text-xs">
            <div className="flex justify-between text-gray-600">
              <span>Final Membership Payable</span>
              <span className="font-medium text-gray-900">{formatCurrency(finalPrice)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Previously Paid Amount</span>
              <span className="font-medium text-gray-900">{formatCurrency(previousPaid)}</span>
            </div>
            <div className="flex justify-between border-t border-gray-200 pt-2 text-sm font-bold text-gray-900">
              <span>Total Received (This Receipt)</span>
              <span>{formatCurrency(payment.amount)}</span>
            </div>
            <div className="flex justify-between border-t border-dashed border-gray-300 pt-2 text-xs font-semibold">
              <span className="text-gray-700">Remaining Balance</span>
              <span className={remainingBalance > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                {formatCurrency(remainingBalance)}
              </span>
            </div>
          </div>

          {payment.notes && (
            <div className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-700">
              <span className="font-semibold">Notes:</span> {payment.notes}
            </div>
          )}

          {/* Footer & Received By */}
          <div className="flex items-end justify-between border-t border-gray-200 pt-4 text-xs text-gray-600">
            <div>
              <p>
                <span className="font-semibold text-gray-800">Received By:</span>{' '}
                {payment.collected_by_name || 'Authorized Staff'}
              </p>
              <p className="mt-1 text-[11px] text-gray-500">
                {organizationSettings?.receipt_footer ||
                  'This is a computer-generated receipt and does not require a physical signature.'}
              </p>
            </div>
            <div className="text-right">
              <div className="mt-6 border-t border-gray-400 pt-1 px-4 font-semibold text-gray-800">
                Authorized Signatory
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
