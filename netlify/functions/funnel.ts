/**
 * POST /api/funnel   { name, path?, slug?, drop?, session? }
 *
 * First-party funnel counts, so "did the wall sell caps or did Instagram?"
 * has an answer without handing the store to a third-party script.
 *
 * No cookies, no IP, no account: a random id kept in sessionStorage groups the
 * events of one visit. Anything not on the allowlist is dropped.
 */
import { createClient } from '@supabase/supabase-js'
import { throttle } from '../lib/throttle'

declare const process: { env: Record<string, string | undefined> }

const EVENTS = new Set(['view_shop', 'view_product', 'add_to_cart', 'checkout_start', 'order_placed'])

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405 })
  }

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return new Response(null, { status: 204 })

  let body: Record<string, unknown>
  try {
    // sendBeacon may post a text/plain body, so read the text and parse it.
    const raw = await request.text()
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad')
    body = parsed as Record<string, unknown>
  } catch {
    return new Response(null, { status: 204 })
  }

  const name = typeof body.name === 'string' ? body.name : ''
  if (!EVENTS.has(name)) return new Response(null, { status: 204 })

  const clip = (value: unknown, max: number): string | null =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // A page view is cheap, a loop of them is not.
  const limited = await throttle(admin, request, {
    bucket: 'funnel',
    limit: 240,
    windowSeconds: 3600,
  })
  if (limited) return limited

  // Analytics must never break the shop: a missing table is not an error here.
  await admin.from('funnel_events').insert({
    name,
    path: clip(body.path, 120),
    product_slug: clip(body.slug, 120),
    drop_name: clip(body.drop, 120),
    session_id: clip(body.session, 64),
  })

  return new Response(null, { status: 204 })
}
