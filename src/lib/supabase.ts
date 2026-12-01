import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../types/database'

/**
 * The browser Supabase client.
 *
 * It only ever uses the anon (public) key. That key is safe to ship because
 * Row Level Security decides what it can see: active products and public
 * settings. It cannot read orders.
 *
 * If the env vars are missing we return `null` instead of throwing, so the app
 * can show a friendly "finish your setup" screen rather than a white page.
 */

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && anonKey)

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? createClient<Database>(url as string, anonKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null
