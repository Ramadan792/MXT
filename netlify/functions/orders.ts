/**
 * GET /api/orders            → the signed-in customer's orders
 * GET /api/orders?number=…   → one of them, in full
 *
 * Orders used to live only in the tab that placed them (sessionStorage), which
 * meant a customer who closed the tab lost the address and the payment screen
 * for good. Now an order is tied to the account that placed it, and this is how
 * that account reads it back.
 *
 * The token decides everything: the order is looked up by `user_id`, so an
 * order number on its own is still not enough to read someone else's order.
 */
import { createClient } from '@supabase/supabase-js'
import { userFromRequest } from '../lib/requestAuth'

declare const process: { env: Record<string, string | undefined> }

const ORDER_COLUMNS =
  'id, order_number, status, customer_name, customer_phone, customer_email, delivery_method, delivery_state, delivery_address, subtotal_ngn, delivery_fee_ngn, total_ngn, reservation_expires_at, created_at, paid_at, payment_channel, payment_reference'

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
}

type ItemRow = {
  order_id: string
  quantity: number
  unit_price_ngn: number
  products: { name: string; images: string[] | null } | { name: string; images: string[] | null }[] | null
}

function productOf(row: ItemRow): { name: string; images: string[] | null } | null {
  const product = Array.isArray(row.products) ? row.products[0] : row.products
  return product ?? null
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') {
    return json({ error: 'Method not allowed' }, 405)
  }

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceKey) {
    return json({ error: 'Accounts are not connected yet.' }, 503)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const user = await userFromRequest(admin, request)
  if (!user) {
    return json({ error: 'Sign in to see your orders.' }, 401)
  }

  const number = (new URL(request.url).searchParams.get('number') ?? '').trim()

  if (number) {
    if (!/^MXT-\d{1,8}$/.test(number)) {
      return json({ error: 'Unknown order.' }, 400)
    }

    const { data, error } = await admin
      .from('orders')
      .select(ORDER_COLUMNS)
      .eq('order_number', number)
      .eq('user_id', user.id)
      .limit(1)

    if (error) {
      return json({ error: 'Could not read that order.' }, 500)
    }

    const order = ((data ?? []) as OrderRow[])[0]
    if (!order) {
      return json({ error: 'Unknown order.' }, 404)
    }

    const { data: itemRows } = await admin
      .from('order_items')
      .select('order_id, quantity, unit_price_ngn, products(name, images)')
      .eq('order_id', order.id)

    const { data: settingRows } = await admin
      .from('settings')
      .select('key, value')
      .in('key', ['bank_name', 'bank_account_number', 'bank_account_name', 'whatsapp'])

    const settings = new Map<string, string>()
    for (const row of (settingRows ?? []) as { key: string; value: string }[]) {
      settings.set(row.key, row.value)
    }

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
          method: order.payment_reference?.startsWith('MXT-') ? 'card' : 'transfer',
          channel: order.payment_channel ?? 'manual',
          reference: order.payment_reference ?? '',
          authorization_url: null,
          account: null,
        },
        bank: {
          bank_name: settings.get('bank_name') ?? '',
          account_number: settings.get('bank_account_number') ?? '',
          account_name: settings.get('bank_account_name') ?? '',
        },
        whatsapp: settings.get('whatsapp') ?? null,
      },
    })
  }

  const { data, error } = await admin
    .from('orders')
    .select(ORDER_COLUMNS)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    return json({ error: 'Could not read your orders.' }, 500)
  }

  const orders = (data ?? []) as OrderRow[]
  const ids = orders.map((order) => order.id)

  const itemsByOrder = new Map<string, { name: string; qty: number }[]>()

  if (ids.length > 0) {
    const { data: itemRows } = await admin
      .from('order_items')
      .select('order_id, quantity, unit_price_ngn, products(name, images)')
      .in('order_id', ids)

    for (const row of (itemRows ?? []) as ItemRow[]) {
      const list = itemsByOrder.get(row.order_id) ?? []
      list.push({ name: productOf(row)?.name ?? 'MXT cap', qty: Number(row.quantity) })
      itemsByOrder.set(row.order_id, list)
    }
  }

  return json({
    orders: orders.map((order) => ({
      order_number: order.order_number,
      status: order.status,
      total_ngn: Number(order.total_ngn),
      created_at: order.created_at,
      delivery_method: order.delivery_method,
      items: itemsByOrder.get(order.id) ?? [],
    })),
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
