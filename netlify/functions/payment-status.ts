/**
 * GET /api/payment-status?order=MXT-1042
 *
 * The confirmation page asking "has my money landed yet?". It answers with a
 * status only — no names, no addresses, no totals — so the order number is the
 * only thing the request needs to know.
 *
 * A transfer is confirmed by the owner at /admin, which stamps the order paid
 * and sends the receipt. This endpoint only reports that stamp; it never
 * decides anything itself.
 *
 * Required Netlify environment variables:
 *   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
 */
import { createClient } from '@supabase/supabase-js'
import { confirmPaidOrder } from '../lib/confirm'

declare const process: { env: Record<string, string | undefined> }

const PAID_STATUSES = new Set([
  'paid',
  'packed',
  'out_for_delivery',
  'ready_for_pickup',
  'delivered',
])

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceKey) {
    return json({ error: 'Checkout is not connected yet.' }, 503)
  }

  const orderNumber = (new URL(request.url).searchParams.get('order') ?? '').trim()

  if (!/^MXT-\d{1,8}$/.test(orderNumber)) {
    return json({ error: 'Unknown order.' }, 400)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const read = async () => {
    const { data } = await admin
      .from('orders')
      .select('status, payment_channel, confirmation_email_sent_at')
      .eq('order_number', orderNumber)
      .limit(1)
    return (data ?? [])[0] as
      | {
          status: string
          payment_channel: string | null
          confirmation_email_sent_at: string | null
        }
      | undefined
  }

  const order = await read()
  if (!order) {
    return json({ error: 'Unknown order.' }, 404)
  }

  // A paid order with no receipt stamp: send it now. Safe to call repeatedly,
  // because confirmPaidOrder stamps the order after a successful send.
  const mail = { apiKey: process.env.BREVO_API_KEY, from: process.env.ORDERS_FROM_EMAIL }

  if (PAID_STATUSES.has(order.status) && !order.confirmation_email_sent_at) {
    await confirmPaidOrder(admin, { orderNumber }, mail)
  }

  return json({
    order_number: orderNumber,
    status: order.status,
    paid: PAID_STATUSES.has(order.status),
    payment_channel: order.payment_channel,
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
