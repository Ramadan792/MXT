/**
 * POST /api/notify-me   { slug, email }
 *
 * "Tell me when this is back." A sold-out run of five caps is the normal state
 * on this shop, so the sold-out page captures a name instead of ending.
 *
 * The email is stored against the product, never returned, and only the owner
 * can read the list (the service key, through the product desk).
 */
import { createClient } from '@supabase/supabase-js'
import { throttle } from '../lib/throttle'

declare const process: { env: Record<string, string | undefined> }

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    return json({ error: 'The shop is not connected yet.' }, 503)
  }

  let body: Record<string, unknown>
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad body')
    body = parsed as Record<string, unknown>
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }

  const slug = typeof body.slug === 'string' ? body.slug.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''

  if (!slug) return json({ error: 'Pick a cap first.' }, 422)
  if (email.length < 5 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'Enter a valid email address.' }, 422)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const limited = await throttle(admin, request, {
    bucket: 'notify-me',
    limit: 5,
    windowSeconds: 3600,
  })
  if (limited) return limited

  const { data: products, error: productError } = await admin
    .from('products')
    .select('id')
    .eq('slug', slug)
    .eq('is_active', true)
    .limit(1)

  if (productError) return json({ error: 'Could not find that cap.' }, 500)

  const product = ((products ?? []) as { id: string }[])[0]
  if (!product) return json({ error: 'That cap is not in the store.' }, 404)

  const { error } = await admin
    .from('notify_requests')
    .insert({ product_id: product.id, email })

  if (error) {
    // Already on the list for this cap: treat it as success, not an error.
    if (error.code === '23505') return json({ ok: true, already: true })
    if (error.code === '42P01') {
      return json(
        { error: 'The notify list is not set up yet — run the latest migration in Supabase.' },
        503,
      )
    }
    console.error('notify-me failed:', error.message, error.code)
    return json({ error: 'Could not save your email. Try again.' }, 500)
  }

  return json({ ok: true })
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}
