/**
 * POST /api/paystack-webhook
 *
 * The listener. Paystack calls this the moment money actually lands — a card
 * charge settling, or a transfer crediting the temporary account we issued for
 * one order. `charge.success` is the event for both.
 *
 * Order of business:
 *   1. verify the HMAC-SHA512 signature over the raw body (anyone can find
 *      this URL; the signature is what proves the call is Paystack's)
 *   2. find the order by the reference we generated at checkout
 *   3. mark it paid and email the delivery details
 *
 * Paystack retries non-2xx answers, so we answer 200 for anything we have
 * handled, including a reference we do not recognise (deleted test orders).
 *
 * Required Netlify environment variables:
 *   PAYSTACK_SECRET_KEY
 *   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
 *   BREVO_API_KEY (optional — without it the order is still confirmed)
 */
import { createClient } from '@supabase/supabase-js'
import { isValidWebhookSignature } from '../lib/paystack'
import { confirmPaidOrder } from '../lib/confirm'

declare const process: { env: Record<string, string | undefined> }

type PaystackEvent = {
  event?: string
  data?: { reference?: string; status?: string; amount?: number }
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim()
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!secretKey || !url || !serviceKey) {
    return json({ error: 'Webhook is not configured.' }, 503)
  }

  const rawBody = await request.text()

  if (!(await isValidWebhookSignature(rawBody, request.headers.get('x-paystack-signature'), secretKey))) {
    return json({ error: 'Bad signature.' }, 401)
  }

  let event: PaystackEvent
  try {
    event = JSON.parse(rawBody) as PaystackEvent
  } catch {
    return json({ error: 'Invalid payload.' }, 400)
  }

  // Only a settled charge reports the arrangement as complete.
  if (event.event !== 'charge.success') {
    return json({ ok: true, ignored: event.event ?? 'unknown' })
  }

  const reference = String(event.data?.reference ?? '').trim()
  if (!reference) {
    return json({ ok: true, ignored: 'no reference' })
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const outcome = await confirmPaidOrder(
    admin,
    { reference },
    { apiKey: process.env.BREVO_API_KEY, from: process.env.ORDERS_FROM_EMAIL },
  )

  if (!outcome.ok) {
    // 404 makes Paystack keep retrying; a missing order is likely a deleted
    // test order, so acknowledge it instead of causing retries forever.
    return json({ ok: true, reference, matched: false })
  }

  return json({
    ok: true,
    reference,
    order: outcome.orderNumber,
    already_paid: outcome.alreadyPaid,
    emailed: outcome.emailed,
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
