/**
 * POST /api/early-access   { code }
 *
 * A drop can be created with an `opens_at` in the future. Until then its caps
 * are hidden from the shop, and only a code from `public.drop_codes` reveals
 * which drop it unlocks.
 *
 * The code is checked here with the service key because `drop_codes` has no
 * browser grant at all — the response is the only thing the browser learns,
 * and a wrong code learns nothing.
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

  const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''
  if (code.length < 3 || code.length > 40) {
    return json({ error: 'That code does not look right.' }, 422)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Codes are short and guessable if the endpoint is free to loop.
  const limited = await throttle(admin, request, {
    bucket: 'early-access',
    limit: 30,
    windowSeconds: 3600,
  })
  if (limited) return limited

  const { data, error } = await admin
    .from('drop_codes')
    .select('drop_name')
    .eq('code', code)
    .limit(1)

  if (error) {
    if (error.code === '42P01') {
      return json({ error: 'Early access is not set up yet.' }, 503)
    }
    console.error('early-access failed:', error.message, error.code)
    return json({ error: 'Could not check that code.' }, 500)
  }

  const match = ((data ?? []) as { drop_name: string }[])[0]
  if (!match) {
    // Same answer for a wrong code and no such drop: guessing learns nothing.
    return json({ error: 'That code is not live.' }, 404)
  }

  const { data: drops } = await admin
    .from('drops')
    .select('name, opens_at')
    .eq('name', match.drop_name)
    .limit(1)

  const drop = ((drops ?? []) as { name: string; opens_at: string | null }[])[0]

  return json({
    drop_name: match.drop_name,
    opens_at: drop?.opens_at ?? null,
  })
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
