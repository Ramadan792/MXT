/**
 * POST /api/track   { order_number, phone }
 *
 * "Where is my cap?" without a WhatsApp message and without a login.
 *
 * The phone number on the order is the password: the order number alone is
 * printed on receipts and shared in screenshots, so it is never enough. The
 * answer is deliberately thin — status, items, total, tracking reference. No
 * email, no address.
 */
import { createClient } from '@supabase/supabase-js'
import { throttle } from '../lib/throttle'

declare const process: { env: Record<string, string | undefined> }

type OrderRow = {
  id: string
  order_number: string
  status: string
  customer_phone: string
  delivery_method: 'delivery' | 'pickup'
  delivery_state: string | null
  total_ngn: number
  created_at: string
  paid_at: string | null
  tracking_ref: string | null
  tracking_courier: string | null
}

type ItemRow = {
  quantity: number
  unit_price_ngn: number
  products: { name: string; images: string[] | null } | { name: string; images: string[] | null }[] | null
}

function digits(value: string): string {
  return value.replace(/\D/g, '')
}

function productOf(row: ItemRow): { name: string; images: string[] | null } | null {
  const product = Array.isArray(row.products) ? row.products[0] : row.products
  return product ?? null
}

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

  const orderNumber =
    typeof body.order_number === 'string' ? body.order_number.trim().toUpperCase() : ''
  const phone = typeof body.phone === 'string' ? digits(body.phone) : ''

  if (!/^MXT-\d{1,8}$/.test(orderNumber)) {
    return json({ error: 'Enter the order number from your receipt (MXT-1234).' }, 422)
  }
  if (phone.length < 7) {
    return json({ error: 'Enter the phone number on the order.' }, 422)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // The phone number is the only password on an order here, so the lookup is
  // budgeted: a sequential MXT-#### and a guessed suffix should not be free.
  const limited = await throttle(admin, request, {
    bucket: 'track',
    limit: 20,
    windowSeconds: 3600,
    scope: orderNumber,
  })
  if (limited) return limited

  const { data, error } = await admin
    .from('orders')
    .select(
      'id, order_number, status, customer_phone, delivery_method, delivery_state, total_ngn, created_at, paid_at, tracking_ref, tracking_courier',
    )
    .eq('order_number', orderNumber)
    .limit(1)

  if (error) {
    if (error.code === '42703') {
      return json(
        { error: 'Tracking is not set up yet — run the latest migration in Supabase.' },
        503,
      )
    }
    console.error('track failed:', error.message, error.code)
    return json({ error: 'Could not look that up.' }, 500)
  }

  const order = ((data ?? []) as OrderRow[])[0]

  // Compare the last nine digits, so 0803…, +234803… and 234803… all match.
  const matches = Boolean(order) && digits(order.customer_phone).slice(-9) === phone.slice(-9)
  if (!order || !matches) {
    return json({ error: 'No order with that number and phone.' }, 404)
  }

  const { data: itemRows } = await admin
    .from('order_items')
    .select('quantity, unit_price_ngn, products(name, images)')
    .eq('order_id', order.id)

  return json({
    order: {
      order_number: order.order_number,
      status: order.status,
      delivery_method: order.delivery_method,
      delivery_state: order.delivery_state,
      total_ngn: Number(order.total_ngn),
      created_at: order.created_at,
      paid_at: order.paid_at,
      tracking_ref: order.tracking_ref,
      tracking_courier: order.tracking_courier,
      items: ((itemRows ?? []) as ItemRow[]).map((row) => ({
        name: productOf(row)?.name ?? 'MXT cap',
        qty: Number(row.quantity),
        image: productOf(row)?.images?.[0] ?? null,
      })),
    },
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
