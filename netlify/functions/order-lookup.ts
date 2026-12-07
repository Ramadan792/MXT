/**
 * POST /api/order-lookup   { order_number, phone }
 *
 * "Open the order I placed as a guest."
 *
 * The confirmation page used to live only in the tab that placed the order:
 * the details sat in sessionStorage, and the recovery mail pointed at a page
 * that needed an account to open. A guest who closed the tab was done.
 *
 * This is the way back in, on the same terms as /api/track: the phone number on
 * the order is the password. The answer is the whole confirmation screen —
 * caps, total, where it is going, and the bank details to pay — because it is
 * the customer's own order. The one thing that does not travel before the money
 * does is `pickup_address`: it is added to the answer only once the order is
 * paid.
 *
 * Required Netlify environment variables:
 *   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
 */
import { createClient } from '@supabase/supabase-js'
import { throttle } from '../lib/throttle'

declare const process: { env: Record<string, string | undefined> }

const PAID_STATUSES = new Set([
  'paid',
  'packed',
  'out_for_delivery',
  'ready_for_pickup',
  'delivered',
])

const BASE_COLUMNS =
  'id, order_number, status, customer_name, customer_phone, customer_email, delivery_method, delivery_state, delivery_address, subtotal_ngn, delivery_fee_ngn, total_ngn, reservation_expires_at, created_at, paid_at, payment_channel, payment_reference'

/** The per-order transfer account, on a database that has migration 7. */
const WITH_ACCOUNT_COLUMNS = `${BASE_COLUMNS}, payment_bank_name, payment_account_number, payment_account_name, payment_expires_at`

type OrderRow = {
  id: string
  order_number: string
  status: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  delivery_method: 'delivery' | 'pickup'
  delivery_state: string | null
  delivery_address: string | null
  subtotal_ngn: number
  delivery_fee_ngn: number
  total_ngn: number
  reservation_expires_at: string | null
  created_at: string
  paid_at: string | null
  payment_channel: string | null
  payment_reference: string | null
  payment_bank_name?: string | null
  payment_account_number?: string | null
  payment_account_name?: string | null
  payment_expires_at?: string | null
}

type ItemRow = {
  quantity: number
  unit_price_ngn: number
  products:
    | { name: string; images: string[] | null }
    | { name: string; images: string[] | null }[]
    | null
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

  // Same budget as tracking: a sequential MXT-#### should not be a free guess.
  const limited = await throttle(admin, request, {
    bucket: 'order-lookup',
    limit: 20,
    windowSeconds: 3600,
    scope: orderNumber,
  })
  if (limited) return limited

  const runQuery = (columns: string) =>
    admin.from('orders').select(columns).eq('order_number', orderNumber).limit(1)

  let { data, error } = await runQuery(WITH_ACCOUNT_COLUMNS)

  // Migration 7 has not been run: fall back to the columns that have always
  // existed rather than refusing to open the order.
  if (error?.code === '42703' || error?.code === 'PGRST204') {
    ;({ data, error } = await runQuery(BASE_COLUMNS))
  }

  if (error) {
    console.error('order lookup failed:', error.message, error.code)
    return json({ error: 'Could not look that up.' }, 500)
  }

  const order = ((data ?? []) as unknown as OrderRow[])[0]

  // Compare the last nine digits, so 0803…, +234803… and 234803… all match.
  const matches = Boolean(order) && digits(order.customer_phone).slice(-9) === phone.slice(-9)
  if (!order || !matches) {
    return json({ error: 'No order with that number and phone.' }, 404)
  }

  const { data: itemRows } = await admin
    .from('order_items')
    .select('quantity, unit_price_ngn, products(name, images)')
    .eq('order_id', order.id)

  const { data: settingRows } = await admin
    .from('settings')
    .select('key, value')
    .in('key', [
      'bank_name',
      'bank_account_number',
      'bank_account_name',
      'whatsapp',
      'pickup_address',
    ])

  const settings = new Map<string, string>()
  for (const row of (settingRows ?? []) as { key: string; value: string }[]) {
    settings.set(row.key, row.value)
  }

  const paid = PAID_STATUSES.has(order.status)
  const channel = order.payment_channel ?? 'manual'
  const accountNumber = order.payment_account_number?.trim() ?? ''

  return json({
    order: {
      order_number: order.order_number,
      status: order.status,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      customer_email: order.customer_email,
      delivery_method: order.delivery_method,
      delivery_state: order.delivery_state,
      delivery_address: order.delivery_address,
      subtotal_ngn: Number(order.subtotal_ngn),
      delivery_fee_ngn: Number(order.delivery_fee_ngn),
      total_ngn: Number(order.total_ngn),
      reservation_expires_at: order.reservation_expires_at ?? order.created_at,
      items: ((itemRows ?? []) as ItemRow[]).map((row) => {
        const product = productOf(row)
        return {
          name: product?.name ?? 'MXT cap',
          qty: Number(row.quantity),
          unit_price_ngn: Number(row.unit_price_ngn),
          image: product?.images?.[0] ?? null,
        }
      }),
      payment: {
        method: channel === 'card' ? 'card' : 'transfer',
        channel,
        reference: order.payment_reference ?? '',
        authorization_url: null,
        account:
          channel === 'transfer' && accountNumber
            ? {
                bank_name: order.payment_bank_name ?? '',
                account_number: accountNumber,
                account_name: order.payment_account_name ?? '',
                expires_at:
                  order.payment_expires_at ??
                  order.reservation_expires_at ??
                  order.created_at,
              }
            : null,
      },
      bank: {
        bank_name: settings.get('bank_name') ?? '',
        account_number: settings.get('bank_account_number') ?? '',
        account_name: settings.get('bank_account_name') ?? '',
      },
      whatsapp: settings.get('whatsapp') ?? null,
      // Kept back until the money has landed: pickup is the one detail that
      // only a paid customer should be able to read.
      pickup_address: paid ? (settings.get('pickup_address') ?? null) : null,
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
