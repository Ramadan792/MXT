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
