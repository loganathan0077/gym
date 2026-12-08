import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { AuthProvider } from '@/contexts/AuthContext'
import { PaymentsPage } from '@/pages/PaymentsPage'
import { PrintablePaymentReceipt } from '@/components/PrintablePaymentReceipt'
import { demoStore } from '@/lib/demoStore'

describe('PaymentsPage & PrintablePaymentReceipt UI Integration', () => {
  beforeEach(() => {
    demoStore.reset()
  })

  it('8. PrintablePaymentReceipt displays all required details and triggers Print & Save as PDF', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})
    const payment = demoStore.getPayments().find((p) => p.id === 'pay2')!

    render(
      <PrintablePaymentReceipt
        payment={payment}
        organization={demoStore.getOrganization()}
        onClose={() => {}}
      />
    )

    expect(screen.getByText('GymFlow Pro')).toBeInTheDocument()
    expect(screen.getByText(/Main Downtown Branch/)).toBeInTheDocument()
    expect(screen.getByText(payment.transaction_code)).toBeInTheDocument()
    expect(screen.getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.getByText('GYM-1002')).toBeInTheDocument()
    expect(screen.getByText('12 Months Annual')).toBeInTheDocument()
    expect(screen.getByText('UTR99887766')).toBeInTheDocument()
    expect(screen.getByText(/Neha Kapoor/)).toBeInTheDocument()
    expect(screen.getByText('Partially Paid')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^Print$/i }))
    expect(printSpy).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /Save as PDF/i }))
    expect(printSpy).toHaveBeenCalledTimes(2)
  })

  it('Complete UI Add Payment flow: Aadhaar search (masked), membership selection, mixed payment, receipt preview & table filters', async () => {
    render(
      <AuthProvider>
        <PaymentsPage />
      </AuthProvider>
    )

    // Heading and "+ Add Payment" button
    expect(screen.getByText('Payments & Receipts')).toBeInTheDocument()
    const addBtn = await screen.findByRole('button', { name: /Add Payment/i })
    fireEvent.click(addBtn)

    // Search member by Aadhaar number
    const searchInput = screen.getByPlaceholderText(/Search by Name, Member ID/i)
    fireEvent.change(searchInput, { target: { value: '745678901234' } })

    // Matching member appears with masked Aadhaar (never full Aadhaar digits)
    const memberBtn = await screen.findByRole('button', { name: /Sneha Kulkarni/i })
    expect(within(memberBtn).getByText(/XXXX-XXXX-1234/)).toBeInTheDocument()
    expect(within(memberBtn).queryByText(/745678901234/)).not.toBeInTheDocument()
    fireEvent.click(memberBtn)

    // Select Mixed payment method and enter split breakdown
    await screen.findByText(/2\. Select Membership/i)
    fireEvent.click(screen.getByRole('button', { name: /Mixed/i }))

    const row1Ref = screen.getByLabelText('Split row 1 reference')
    fireEvent.change(row1Ref, { target: { value: 'UTR-UI-9911' } })

    // Submit payment
    const saveBtn = screen.getByRole('button', { name: /Save Payment & View Receipt/i })
    fireEvent.click(saveBtn)

    // Printable receipt opens automatically after saving
    expect(await screen.findByText(/Receipt Preview/i)).toBeInTheDocument()
    expect(screen.getByText('UTR-UI-9911')).toBeInTheDocument()

    // Close receipt and verify new transaction is reflected immediately in Payments table
    fireEvent.click(screen.getByLabelText('Close receipt'))
    expect(screen.getByText('Sneha Kulkarni')).toBeInTheDocument()

    // Filter by method = mixed
    const methodSelect = screen.getByLabelText('Filter by payment method')
    fireEvent.change(methodSelect, { target: { value: 'mixed' } })
    expect(screen.getByText('Sneha Kulkarni')).toBeInTheDocument()
    expect(screen.queryByText('Aarav Sharma')).not.toBeInTheDocument()
  })
})
