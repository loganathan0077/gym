import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import type { PermissionAction } from '@/types/database'
import { ShieldAlert } from 'lucide-react'

interface ProtectedRouteProps {
  children: React.ReactNode
  module?: string
  action?: PermissionAction
}

export function ProtectedRoute({ children, module, action = 'view' }: ProtectedRouteProps) {
  const { profile, loading, hasPermission, isDemoMode } = useAuth()

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    )
  }

  if (!profile && !isDemoMode) {
    return <Navigate to="/login" replace />
  }

  if (module && !hasPermission(module, action)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <div className="mb-4 rounded-full bg-destructive/10 p-4 text-destructive">
          <ShieldAlert className="h-10 w-10" />
        </div>
        <h2 className="text-xl font-semibold">Access Denied</h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          You do not have permission to access this module. All restricted data is also protected at the database level.
        </p>
      </div>
    )
  }

  return <>{children}</>
}
