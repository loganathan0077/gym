import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { branchService } from '@/services/branchService'
import {
  getPublicRegistrationUrl,
  slugifyBranchName,
} from '@/services/publicRegistrationService'
import type { Branch } from '@/types/database'
import {
  Check,
  Copy,
  Download,
  Dumbbell,
  ExternalLink,
  Printer,
  QrCode,
  X,
} from 'lucide-react'

export function QrCodeManagementPanel() {
  const { organization, branches, isDemoMode, refreshTenantContext } = useAuth()
  const [qrMap, setQrMap] = useState<Record<string, string>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [posterBranch, setPosterBranch] = useState<Branch | null>(null)

  const orgSlug = organization?.slug || 'gym'

  useEffect(() => {
    let cancelled = false
    const generateAll = async () => {
      const next: Record<string, string> = {}
      for (const b of branches) {
        const branchSlug = b.slug || slugifyBranchName(b.name)
        const url = getPublicRegistrationUrl(orgSlug, branchSlug)
        try {
          next[b.id] = await QRCode.toDataURL(url, { width: 320, margin: 2 })
        } catch {
          // Ignore QR generation error
        }
      }
      if (!cancelled) setQrMap(next)
    }
    generateAll()
    return () => {
      cancelled = true
    }
  }, [branches, orgSlug])

  const copyLink = async (branch: Branch) => {
    const branchSlug = branch.slug || slugifyBranchName(branch.name)
    const url = getPublicRegistrationUrl(orgSlug, branchSlug)
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(branch.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      // Clipboard fallback
    }
  }

  const downloadPng = (branch: Branch) => {
    const dataUrl = qrMap[branch.id]
    if (!dataUrl) return
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = `${orgSlug}-${branch.slug || slugifyBranchName(branch.name)}-qr.png`
    a.click()
  }

  const togglePublicReg = async (branch: Branch) => {
    const next = !(branch.public_registration_enabled ?? true)
    if (isDemoMode) {
      demoStore.updateBranch(branch.id, { public_registration_enabled: next })
    } else {
      await branchService.update(branch.id, { public_registration_enabled: next })
    }
    await refreshTenantContext()
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">QR Code Management</h2>
        <p className="text-xs text-muted-foreground">
          Generate branch-specific QR codes and printable posters for instant customer registration
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {branches.map((branch) => {
          const branchSlug = branch.slug || slugifyBranchName(branch.name)
          const publicUrl = getPublicRegistrationUrl(orgSlug, branchSlug)
          const relativePath = `/join/${orgSlug}/${branchSlug}`
          const enabled = branch.public_registration_enabled ?? true

          return (
            <div
              key={branch.id}
              className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-sm">{branch.name}</h3>
                  <p className="font-mono text-[11px] text-muted-foreground">{branch.code}</p>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={() => togglePublicReg(branch)}
                  />
                  {enabled ? 'Enabled' : 'Disabled'}
                </label>
              </div>

              <div className="flex justify-center rounded-xl border border-border bg-white p-3">
                {qrMap[branch.id] ? (
                  <img
                    src={qrMap[branch.id]}
                    alt={`QR for ${branch.name}`}
                    className="h-40 w-40 object-contain"
                  />
                ) : (
                  <div className="flex h-40 w-40 items-center justify-center text-muted-foreground">
                    <QrCode className="h-10 w-10" />
                  </div>
                )}
              </div>

              <div className="rounded-lg bg-muted/40 px-2.5 py-1.5 text-[11px] font-mono break-all text-muted-foreground">
                {publicUrl}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => copyLink(branch)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-border px-2.5 py-2 text-xs font-medium hover:bg-accent"
                >
                  {copiedId === branch.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy Link
                    </>
                  )}
                </button>
                <a
                  href={relativePath}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-border px-2.5 py-2 text-xs font-medium hover:bg-accent"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Preview
                </a>
                <button
                  type="button"
                  onClick={() => downloadPng(branch)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-border px-2.5 py-2 text-xs font-medium hover:bg-accent"
                >
                  <Download className="h-3.5 w-3.5" /> QR PNG
                </button>
                <button
                  type="button"
                  onClick={() => setPosterBranch(branch)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-primary px-2.5 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <Printer className="h-3.5 w-3.5" /> Poster PDF
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Printable QR Poster Modal */}
      {posterBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl border border-border bg-white text-black shadow-2xl">
            <div className="no-print flex items-center justify-between border-b border-gray-200 bg-gray-50 px-5 py-3">
              <span className="text-sm font-semibold">QR Poster Preview</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Printer className="h-4 w-4" /> Print / Save as PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPosterBranch(null)}
                  className="rounded border border-gray-300 p-1.5 text-gray-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="print-qr-poster p-10 text-center space-y-6">
              <div className="flex flex-col items-center gap-2">
                {organization?.logo_url ? (
                  <img
                    src={organization.logo_url}
                    alt={organization.name}
                    className="h-16 w-16 rounded-xl border border-gray-300 object-contain p-1"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-gray-900 text-white">
                    <Dumbbell className="h-8 w-8" />
                  </div>
                )}
                <h1 className="text-2xl font-bold uppercase tracking-wide">
                  {organization?.name || 'Gym Organization'}
                </h1>
                <p className="text-sm font-semibold text-gray-700">
                  {posterBranch.name} ({posterBranch.code})
                </p>
              </div>

              <div className="mx-auto inline-block rounded-2xl border-2 border-gray-900 p-4">
                {qrMap[posterBranch.id] && (
                  <img
                    src={qrMap[posterBranch.id]}
                    alt="QR Poster"
                    className="h-60 w-60 object-contain"
                  />
                )}
              </div>

              <div className="space-y-1">
                <p className="text-lg font-bold uppercase">Scan to Register</p>
                <p className="text-xs text-gray-600">
                  Scan this QR code with your phone camera to fill out your membership registration form.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
