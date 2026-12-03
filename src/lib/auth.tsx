/**
 * Who is signed in, for the whole app.
 *
 * Supabase holds the session (it is the same client the shop already reads
 * products with), so this is only the React wrapper: one subscription to
 * `onAuthStateChange`, and the handful of calls the account page makes.
 *
 * Every function resolves to an error message to show the customer, or `null`
 * when it worked — the page stays free of Supabase error plumbing.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { AuthContext, type AuthValue } from './authContext'
import { isSupabaseConfigured, supabase } from './supabase'

/** Where OAuth and confirmation links land back on, with the right origin. */
function accountUrl(): string {
  return `${window.location.origin}/account`
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const client = supabase
    if (!client) {
      setLoading(false)
      return
    }

    let active = true

    void client.auth.getSession().then(({ data }) => {
      if (!active) return
      setUser(data.session?.user ?? null)
      setLoading(false)
    })

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      setUser(session?.user ?? null)
      setLoading(false)
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthValue>(() => {
    const client = supabase

    return {
      user,
      loading,
      configured: isSupabaseConfigured,

      async signInWithGoogle() {
        if (!client) return 'Accounts are not connected yet.'
        const { error } = await client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: accountUrl() },
        })
        return error ? error.message : null
      },

      async signInWithPassword(email, password) {
        if (!client) return 'Accounts are not connected yet.'
        const { error } = await client.auth.signInWithPassword({ email, password })
        return error ? error.message : null
      },

      async signUpWithPassword(name, email, password) {
        if (!client) return { error: 'Accounts are not connected yet.', needsConfirmation: false }
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name },
            emailRedirectTo: accountUrl(),
          },
        })
        if (error) return { error: error.message, needsConfirmation: false }
        // With "Confirm email" on in Supabase there is a user but no session:
        // they have to open the link in the mail before they can sign in.
        return { error: null, needsConfirmation: !data.session }
      },

      async signOut() {
        await client?.auth.signOut()
      },

      async updateName(name) {
        if (!client) return 'Accounts are not connected yet.'
        const { error } = await client.auth.updateUser({ data: { display_name: name } })
        return error ? error.message : null
      },
    }
  }, [user, loading])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
