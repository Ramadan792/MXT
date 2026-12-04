import { createContext, useContext } from 'react'
import type { User } from '@supabase/supabase-js'

export type SignUpResult = { error: string | null; needsConfirmation: boolean }

export type AuthValue = {
  user: User | null
  loading: boolean
  configured: boolean
  signInWithGoogle: () => Promise<string | null>
  signInWithPassword: (email: string, password: string) => Promise<string | null>
  signUpWithPassword: (name: string, email: string, password: string) => Promise<SignUpResult>
  signOut: () => Promise<void>
  updateName: (name: string) => Promise<string | null>
}

/** Supabase speaks in its own words; say it the way the shop would. */
export function readableAuthError(message: string): string {
  const text = message.toLowerCase()
  if (text.includes('invalid login credentials')) return 'That email and password do not match.'
  if (text.includes('already registered')) return 'That email already has an account. Sign in instead.'
  if (text.includes('password should be at least')) return 'Use at least 8 characters for the password.'
  if (text.includes('provider is not enabled'))
    return 'Google sign-in is not switched on yet. Use email and password for now.'
  if (text.includes('unable to validate email')) return 'Check the email address and try again.'
  if (text.includes('email not confirmed')) return 'Confirm your email first — the link is in your inbox.'
  // Supabase's own mailer throttles hard (a few mails an hour per project), and
  // its wording is not something a customer can act on.
  if (text.includes('rate limit') || text.includes('429'))
    return 'Too many sign-up emails have gone out in the last hour. Wait a few minutes and try again — or sign in with Google.'
  return message
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}

/** The customer-facing name: what they chose, else what Google gave us. */
export function displayNameOf(user: User | null): string {
  if (!user) return ''
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  const name = meta.display_name ?? meta.full_name ?? meta.name
  if (typeof name === 'string' && name.trim()) return name.trim()
  return user.email?.split('@')[0] ?? 'MXT customer'
}
