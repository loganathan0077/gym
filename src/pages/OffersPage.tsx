import React from 'react'
import { OffersManagementPanel } from '@/components/OffersManagementPanel'

export const OffersPage: React.FC = () => {
  return (
    <div className="p-4 sm:p-6">
      <OffersManagementPanel
        title="Offers & Discounts"
        subtitle="Create and manage promotional offers across your packages and branches"
      />
    </div>
  )
}
