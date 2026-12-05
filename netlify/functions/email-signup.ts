/**
 * POST /api/email-signup
 *
 * Adds an address to the drop list. The table is private (no anon INSERT
 * policy), so this runs on the server with the service role key, exactly as
 * the stage-1 schema intends. Duplicate addresses are treated as success.
 *
 * Required Netlify environment variables:
 *   SUPABASE_URL                 (or VITE_SUPABASE_URL)
 *   SUPABASE_SERVICE_ROLE_KEY    (server only — never expose to the browser)
 */
import { createClient } from '@supabase/supabase-js'
import { throttle } from '../lib/throttle'

// Netlify runs functions on Node, but this project does not pull in
// @types/node just for one file — declare the bit we use.
declare const process: { env: Record<string, string | undefined> }

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  let email = ''
  try {
    const body = (await request.json()) as { email?: unknown }
    email = String(body?.email ?? '').trim().toLowerCase()
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'Enter a valid email address.' }, 422)
  }

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceKey) {
    return json({ error: 'The drop list is not connected yet.' }, 503)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const limited = await throttle(admin, request, {
    bucket: 'email-signup',
    limit: 5,
    windowSeconds: 3600,
  })
  if (limited) return limited

  const { error } = await admin.from('email_signups').insert({ email })

  // 23505 = already signed up; that is a fine outcome.
  if (error && error.code !== '23505') {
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
