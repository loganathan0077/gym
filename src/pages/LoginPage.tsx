import React, { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { getCachedBranding } from '@/services/organizationService'
import { Dumbbell, Eye, EyeOff, Lock, Mail } from 'lucide-react'

const REMEMBER_EMAIL_KEY = 'gymflow_remember_email'

export function LoginPage() {
  const { signIn, organization } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/'

  const savedEmail = typeof window !== 'undefined' ? localStorage.getItem(REMEMBER_EMAIL_KEY) || '' : ''
  const [email, setEmail] = useState(savedEmail)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(Boolean(savedEmail))
  const [resetMode, setResetMode] = useState(false)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const cached = getCachedBranding()
  const brandName = organization?.name || cached?.name || 'GymFlow Pro'
  const brandLogo = organization?.logo_url || cached?.logo_url || null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfoMessage(null)
    setLoading(true)

    if (resetMode) {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      })
      setLoading(false)
      if (resetErr) {
        setError(resetErr.message)
      } else {
        setInfoMessage('Password recovery email sent. Please check your inbox.')
        setResetMode(false)
      }
      return
    }

    if (rememberMe) {
      localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim())
    } else {
      localStorage.removeItem(REMEMBER_EMAIL_KEY)
    }

    const { error: signInErr } = await signIn(email.trim(), password)
    setLoading(false)
    if (signInErr) {
      setError(signInErr.message)
    } else {
      navigate(fromPath, { replace: true })
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 sm:p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          {brandLogo ? (
            <img
              src={brandLogo}
              alt={brandName}
              className="mb-3 h-14 w-14 rounded-xl border border-border bg-white object-contain p-1.5"
            />
          ) : (
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Dumbbell className="h-6 w-6" />
            </div>
          )}
          <h1 className="text-2xl font-bold">{brandName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {resetMode ? 'Reset your GymFlow Pro password' : 'Sign in to your gym management account'}
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-700">
            {infoMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@organization.com"
                className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          {!resetMode && (
            <div>
              <label className="mb-1.5 block text-sm font-medium">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-10 text-sm outline-none focus:ring-2 focus:ring-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {!resetMode && (
            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer text-muted-foreground">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-input text-primary"
                />
                <span>Remember me</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setResetMode(true)
                  setError(null)
                  setInfoMessage(null)
                }}
                className="font-medium text-primary hover:underline"
              >
                Forgot password?
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {loading
              ? resetMode
                ? 'Sending reset link...'
                : 'Signing in...'
              : resetMode
                ? 'Send Reset Link'
                : 'Sign In'}
          </button>

          {resetMode && (
            <button
              type="button"
              onClick={() => {
                setResetMode(false)
                setError(null)
              }}
              className="w-full text-center text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Back to Sign In
            </button>
          )}
        </form>
      </div>
    </div>
  )
}
