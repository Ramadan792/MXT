/**
 * Rate limiting for the endpoints anyone can call.
 *
 * The waitlist, reviews, tracking lookup, early-access code check, drop-list
 * form and funnel ping are all unauthenticated by design, which also means
 * anyone can loop them. Each one gets a fixed-window budget per caller.
 *
 * The counter lives in Postgres (`consume_rate_limit`), so it survives cold
 * starts and is shared by every function instance — an in-memory counter would
 * reset on every deploy and count each instance separately.
 *
 * Everything here **fails open**: if the migration has not been run, Supabase
 * is unreachable, or the RPC errors, the request is allowed. A bug in the
 * limiter must never take the shop down.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type ThrottleOptions = {
  /** What is being counted, e.g. "notify-me". One bucket per endpoint. */
  bucket: string
  /** How many requests are allowed in one window. */
  limit: number
  /** Window length in seconds. */
  windowSeconds: number
  /**
   * Optional extra dimension folded into the key. Use it when the budget
   * should be per-target rather than per-caller (e.g. one order number).
   */
  scope?: string
}

/** The caller's address as Netlify reports it. Never stored raw, only hashed. */
function callerAddress(request: Request): string {
  const direct = request.headers.get('x-nf-client-connection-ip')
  if (direct) return direct.trim()

  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]
    if (first?.trim()) return first.trim()
  }

  return request.headers.get('cf-connecting-ip')?.trim() || 'unknown'
}

async function hash(input: string): Promise<string> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
    let hex = ''
    for (const byte of new Uint8Array(digest)) hex += byte.toString(16).padStart(2, '0')
    return hex.slice(0, 32)
  } catch {
    // No WebCrypto (should not happen on Node 22): still better than nothing.
    return input.replace(/[^\w.:-]/g, '').slice(0, 32) || 'unknown'
  }
}

/**
 * Spends one unit of the budget. Returns `true` when the caller is still
 * inside it, `false` when they should be told to slow down.
 */
export async function consume(
  admin: SupabaseClient | null,
  bucket: string,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  if (!admin) return true

  const { data, error } = await admin.rpc('consume_rate_limit', {
    p_bucket: bucket,
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  })

  if (error) {
    // 42883/PGRST202: function missing (migration not run). 42P01: table
    // missing. Both mean "no limiter yet", not "block the customer".
    if (error.code !== '42883' && error.code !== 'PGRST202' && error.code !== '42P01') {
      console.error('rate limit check failed:', error.message, error.code)
    }
    return true
  }

  return data !== false
}

/**
 * Convenience wrapper for a handler: returns a ready 429 response when the
 * caller is over budget, or `null` when the request may continue.
 *
 *   const limited = await throttle(admin, request, { bucket: 'notify-me', limit: 5, windowSeconds: 3600 })
 *   if (limited) return limited
 */
export async function throttle(
  admin: SupabaseClient | null,
  request: Request,
  options: ThrottleOptions,
): Promise<Response | null> {
  const parts = [options.bucket, await hash(callerAddress(request))]
  if (options.scope) parts.push(options.scope)

  const allowed = await consume(
    admin,
    options.bucket,
    await hash(parts.join('|')),
    options.limit,
    options.windowSeconds,
  )

  if (allowed) return null

  return new Response(
    JSON.stringify({ error: 'Too many requests. Give it a few minutes and try again.' }),
    {
      status: 429,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'retry-after': String(options.windowSeconds),
      },
    },
  )
}
