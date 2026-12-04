/**
 * Who is calling — for the functions the shop does not expose to everyone.
 *
 * The browser sends the Supabase access token it already holds, the function
 * asks Supabase who that token belongs to (never trusting anything in the
 * body), and only then decides whether the caller is the shop owner.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type ShopUser = { id: string; email: string | null }

export async function userFromRequest(
  admin: SupabaseClient,
  request: Request,
): Promise<ShopUser | null> {
  const header = request.headers.get('authorization') ?? ''
  if (!header.toLowerCase().startsWith('bearer ')) return null

  const token = header.slice(7).trim()
  if (!token) return null

  const { data, error } = await admin.auth.getUser(token)
  if (error || !data?.user) return null

  return { id: data.user.id, email: data.user.email ?? null }
}

/**
 * The owner list lives in `public.owners` (migration 9), so adding a second
 * person to the shop is one row, not a deploy. If that migration has not been
 * run the check simply fails closed.
 */
export async function isOwner(
  admin: SupabaseClient,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId) return false

  const { data, error } = await admin
    .from('owners')
    .select('user_id')
    .eq('user_id', userId)
    .limit(1)

  if (error) {
    console.error('owner check failed:', error.message)
    return false
  }

  return Array.isArray(data) && data.length > 0
}

/** A browser request that changes something must come from the shop itself. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return true

  const host = request.headers.get('host')
  if (!host) return false

  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}
