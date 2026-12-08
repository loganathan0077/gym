import { BranchManagementPanel } from '@/components/BranchManagementPanel'

export function BranchesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Branch Management</h1>
        <p className="text-sm text-muted-foreground">
          Manage your organization&apos;s branches, codes, managers, and operational status
        </p>
      </div>
      <BranchManagementPanel />
    </div>
  )
}
