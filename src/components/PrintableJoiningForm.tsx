import { differenceInYears, parseISO } from 'date-fns'
import type { Organization } from '@/types/database'
import { Dumbbell, Printer, X } from 'lucide-react'

interface PrintableJoiningFormProps {
  member: any
  organization?: Organization | null
  branch?: any
  membership?: any
  payment?: any
  canViewSensitive: boolean
  canViewPayments: boolean
  onClose: () => void
}

function maskAadhaar(val?: string) {
  if (!val || val.length < 4) return 'Not provided'
  return `XXXX-XXXX-${val.slice(-4)}`
}

function calcAge(dob?: string) {
  if (!dob) return 'Not provided'
  try {
    const age = differenceInYears(new Date(), parseISO(dob))
    return age >= 0 ? `${dob} (${age} yrs)` : dob
  } catch {
    return dob
  }
}

export function PrintableJoiningForm({
  member,
  organization,
  branch,
  membership,
  payment,
  canViewSensitive,
  canViewPayments,
  onClose,
}: PrintableJoiningFormProps) {
  const gymName = organization?.name || 'Gym Organization'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl border border-border bg-white text-black shadow-xl max-h-[92vh] overflow-y-auto">
        {/* Top Action Bar (hidden when printing) */}
        <div className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-gray-50 px-6 py-3">
          <span className="text-sm font-semibold text-gray-800">
            Joining Form Preview — {member.full_name} ({member.member_code})
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" />
              Print / Save as PDF
            </button>
            <button
              onClick={onClose}
              className="rounded-lg border border-gray-300 p-2 text-gray-600 hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Content */}
        <div className="print-joining-form p-8 space-y-5 text-xs leading-relaxed">
          {/* Header: Gym Information */}
          <div className="flex items-start justify-between border-b-2 border-black pb-4">
            <div className="flex items-center gap-3">
              {organization?.logo_url ? (
                <img
                  src={organization.logo_url}
                  alt={gymName}
                  className="h-11 w-11 rounded-lg border border-gray-400 object-contain p-0.5"
                />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-lg border-2 border-black">
                  <Dumbbell className="h-6 w-6 text-black" />
                </div>
              )}
              <div>
                <h1 className="text-xl font-bold uppercase tracking-wide">{gymName}</h1>
                <p className="text-xs text-gray-700">{branch?.name || 'Main Branch'}</p>
                <p className="text-[11px] text-gray-600">
                  {branch?.address || organization?.address || 'Branch Address'}{' '}
                  {branch?.contact_number ? `• ${branch.contact_number}` : organization?.phone ? `• ${organization.phone}` : ''}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm font-bold uppercase">Member Joining Form</p>
              <p className="mt-1 font-mono">Member ID: <strong>{member.member_code}</strong></p>
              <p>Reg. Date: <strong>{member.joining_date || 'Not provided'}</strong></p>
            </div>
          </div>

          {/* Personal Information */}
          <div>
            <h2 className="mb-2 border-b border-gray-400 pb-1 text-xs font-bold uppercase tracking-wider">
              1. Personal Information
            </h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
              <p><span className="font-semibold">Full Name:</span> {member.full_name || 'Not provided'}</p>
              <p><span className="font-semibold">Mobile Number:</span> {member.mobile || 'Not provided'}</p>
              <p><span className="font-semibold">DOB & Age:</span> {calcAge(member.dob)}</p>
              <p><span className="font-semibold">Gender:</span> <span className="capitalize">{member.gender || 'Not provided'}</span></p>
              <p><span className="font-semibold">Email:</span> {member.email || 'Not provided'}</p>
              <p><span className="font-semibold">Blood Group:</span> {member.blood_group || 'Not provided'}</p>
              <p><span className="font-semibold">Emergency Contact:</span> {member.emergency_contact || 'Not provided'}</p>
              <p>
                <span className="font-semibold">Aadhaar Number:</span>{' '}
                {canViewSensitive ? maskAadhaar(member.aadhaar_number) : 'Restricted'}
              </p>
              <p className="col-span-2"><span className="font-semibold">Address:</span> {member.address || 'Not provided'}</p>
            </div>
          </div>

          {/* Medical Information */}
          <div>
            <h2 className="mb-2 border-b border-gray-400 pb-1 text-xs font-bold uppercase tracking-wider">
              2. Medical Information
            </h2>
            {canViewSensitive ? (
              <div className="space-y-1.5">
                <p>
                  <span className="font-semibold">Existing Conditions:</span>{' '}
                  {member.medical_conditions?.length ? member.medical_conditions.join(', ') : 'None / Not provided'}
                </p>
                <p>
                  <span className="font-semibold">Medical Details / Medications / Injuries:</span>{' '}
                  {member.medical_notes || 'Not provided'}
                </p>
                <p>
                  <span className="font-semibold">Allergies / Physical Limitations:</span>{' '}
                  {member.allergies || 'Not provided'}
                </p>
              </div>
            ) : (
              <p className="italic text-gray-600">Confidential medical details are restricted to authorized roles.</p>
            )}
          </div>

          {/* Fitness Information */}
          <div>
            <h2 className="mb-2 border-b border-gray-400 pb-1 text-xs font-bold uppercase tracking-wider">
              3. Fitness Information
            </h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
              <p className="col-span-2">
                <span className="font-semibold">Reason for Joining / Goals:</span>{' '}
                {member.fitness_goals?.length ? member.fitness_goals.join(', ') : 'Not provided'}
              </p>
              <p><span className="font-semibold">Current Weight:</span> {member.current_weight ? `${member.current_weight} kg` : 'Not provided'}</p>
              <p><span className="font-semibold">Height:</span> {member.height ? `${member.height} cm` : 'Not provided'}</p>
              <p><span className="font-semibold">Target Weight:</span> {member.target_weight ? `${member.target_weight} kg` : 'Not provided'}</p>
              <p><span className="font-semibold">Experience:</span> <span className="capitalize">{member.fitness_experience || 'Not provided'}</span></p>
              <p className="col-span-2"><span className="font-semibold">Additional Fitness Notes:</span> {member.fitness_expectations || member.notes || 'Not provided'}</p>
            </div>
          </div>

          {/* Membership & Payment Details */}
          <div>
            <h2 className="mb-2 border-b border-gray-400 pb-1 text-xs font-bold uppercase tracking-wider">
              4. Membership & Payment Details
            </h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
              <p><span className="font-semibold">Package Name:</span> {membership?.plan?.name || 'Not assigned'}</p>
              <p><span className="font-semibold">Start Date:</span> {membership?.start_date || '—'}</p>
              <p><span className="font-semibold">Expiry Date:</span> {membership?.expiry_date || '—'}</p>
              {canViewPayments ? (
                <>
                  <p><span className="font-semibold">Total Package Price:</span> {membership ? `₹${membership.original_price}` : '—'}</p>
                  <p><span className="font-semibold">Discount:</span> {membership ? `₹${membership.discount_amount}` : '—'}</p>
                  <p><span className="font-semibold">Amount Paid:</span> {membership ? `₹${membership.paid_amount}` : '—'}</p>
                  <p><span className="font-semibold">Payment Method:</span> <span className="uppercase">{payment?.payment_method || '—'}</span></p>
                </>
              ) : (
                <p className="col-span-2 italic text-gray-600">Payment details restricted.</p>
              )}
            </div>
          </div>

          {/* Declaration & Signatures */}
          <div className="pt-2">
            <h2 className="mb-2 border-b border-gray-400 pb-1 text-xs font-bold uppercase tracking-wider">
              5. Member Declaration
            </h2>
            <p className="text-[11px] text-gray-800">
              I hereby declare that the personal, health, and fitness information provided above is true and accurate to the best of my knowledge. I have disclosed all relevant medical conditions and understand that I am responsible for consulting a physician before beginning any exercise program.
            </p>
            <div className="mt-10 grid grid-cols-3 gap-8 pt-4 text-center text-[11px]">
              <div className="border-t border-black pt-1.5 font-semibold">Member Signature</div>
              <div className="border-t border-black pt-1.5 font-semibold">Trainer Signature</div>
              <div className="border-t border-black pt-1.5 font-semibold">Authorized Representative</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
