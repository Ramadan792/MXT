/**
 * The owner's order desk.
 *
 *   GET  /api/admin-orders            → recent orders, newest first
 *   GET  /api/admin-orders?status=paid
 *   POST /api/admin-orders            → { order_number, action, status? }
 *
 * Actions: mark_paid · set_status · cancel · refund · resend_receipt
 *
 * Until now the only way to move an order through its nine statuses was the
 * Supabase table editor — on a phone, mid-drop. Everything here is owner-only
 * (public.owners), same-origin for writes, and it is the one place that gives
 * stock back: cancelling a paid order used to lose those caps for good.
 */
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isOwner, sameOrigin, userFromRequest } from '../lib/requestAuth'
import { confirmPaidOrder } from '../lib/confirm'
import { loadEmailOrder } from '../lib/orderMail'
import { sendOrderConfirmation, sendStatusUpdate, type StatusEmail } from '../lib/email'

declare const process: { env: Record<string, string | undefined> }

const LIST_COLUMNS =
  'id, order_number, status, customer_name, customer_phone, customer_email, delivery_method, delivery_state, delivery_address, total_ngn, created_at, paid_at, stock_shortfall_at, confirmation_email_sent_at, payment_channel, user_id, reservation_expires_at'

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
  total_ngn: number
  created_at: string
  paid_at: string | null
  stock_shortfall_at: string | null
  confirmation_email_sent_at: string | null
  payment_channel: string | null
  user_id: string | null
  reservation_expires_at: string | null
}

type ItemRow = {
  order_id: string
  product_id: string
  quantity: number
  products: { name: string } | { name: string }[] | null
}

/** Statuses at which the caps have already been taken off the shelf. */
const STOCK_TAKEN = new Set(['paid', 'packed', 'out_for_delivery', 'ready_for_pickup', 'delivered'])

/** Statuses that get a mail when they are set. */
const EMAILABLE = new Set<string>([
  'packed',
  'out_for_delivery',
  'ready_for_pickup',
  'delivered',
  'cancelled',
  'refunded',
])

/** How far along an order is, so the desk cannot walk one backwards by accident. */
const RANK: Record<string, number> = {
  awaiting_payment: 0,
  paid: 1,
  packed: 2,
  out_for_delivery: 3,
  ready_for_pickup: 3,
  delivered: 4,
  cancelled: 9,
  refunded: 9,
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceKey) {
    return json({ error: 'The shop is not connected yet.' }, 503)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const user = await userFromRequest(admin, request)
  if (!user) {
    return json({ error: 'Sign in first.' }, 401)
  }

  if (!(await isOwner(admin, user.id))) {
    return json({ error: 'This page is for the shop owner.' }, 403)
  }

  const mail = {
    apiKey: process.env.BREVO_API_KEY,
    from: process.env.ORDERS_FROM_EMAIL,
  }

  if (request.method === 'GET') {
    return listOrders(admin, new URL(request.url).searchParams.get('status'))
  }

  if (!sameOrigin(request)) {
    return json({ error: 'That request did not come from the shop.' }, 403)
  }

  let body: Record<string, unknown>
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad body')
    body = parsed as Record<string, unknown>
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }

  const orderNumber = typeof body.order_number === 'string' ? body.order_number.trim() : ''
  const action = typeof body.action === 'string' ? body.action : ''
  const wanted = typeof body.status === 'string' ? body.status : ''

  if (!/^MXT-\d{1,8}$/.test(orderNumber)) {
    return json({ error: 'Unknown order.' }, 400)
  }

  const { data, error } = await admin
    .from('orders')
    .select(LIST_COLUMNS)
    .eq('order_number', orderNumber)
    .limit(1)

  if (error) return json({ error: 'Could not read that order.' }, 500)

  const order = ((data ?? []) as OrderRow[])[0]
  if (!order) return json({ error: 'Unknown order.' }, 404)

  // ---- money ---------------------------------------------------------------
  if (action === 'mark_paid') {
    const result = await confirmPaidOrder(admin, { orderNumber }, mail)
    if (!result.ok) return json({ error: 'Could not mark it paid.' }, 500)
    return json({
      ok: true,
      status: result.alreadyPaid ? order.status : 'paid',
      emailed: result.emailed,
      stock_shortfall: result.stockShortfall,
    })
  }

  // ---- moving it along -----------------------------------------------------
  if (action === 'set_status') {
    if (!EMAILABLE.has(wanted)) {
      return json({ error: 'That is not a status this can be moved to.' }, 422)
    }

    const current = RANK[order.status] ?? 0
    const next = RANK[wanted] ?? 0

    if (wanted === order.status) {
      return json({ ok: true, status: order.status, emailed: false, unchanged: true })
    }

    if (next <= current) {
      return json({ error: `An order that is ${order.status} cannot go back to ${wanted}.` }, 409)
    }

    if (!STOCK_TAKEN.has(order.status)) {
      return json({ error: 'Only a paid order can be packed or delivered.' }, 409)
    }

    const { error: updateError } = await admin
      .from('orders')
      .update({ status: wanted })
      .eq('id', order.id)

    if (updateError) return json({ error: 'Could not update the order.' }, 500)

    const emailed = await mailStatus(admin, order.id, wanted, mail)

    return json({ ok: true, status: wanted, emailed })
  }

  // ---- ending it -----------------------------------------------------------
  if (action === 'cancel' || action === 'refund') {
    if (order.status === 'cancelled' || order.status === 'refunded') {
      return json({ ok: true, status: order.status, unchanged: true, restocked: 0 })
    }

    const restocked = await returnStock(admin, order)

    const target = action === 'refund' ? 'refunded' : 'cancelled'
    const { error: updateError } = await admin
      .from('orders')
      .update({ status: target })
      .eq('id', order.id)

    if (updateError) return json({ error: 'Could not update the order.' }, 500)

    const emailed = await mailStatus(admin, order.id, target, mail)

    return json({ ok: true, status: target, emailed, restocked })
  }

  // ---- the receipt, again --------------------------------------------------
  if (action === 'resend_receipt') {
    const payload = await loadEmailOrder(admin, order.id)
    if (!payload) return json({ error: 'Could not build the receipt.' }, 500)

    const sent = await sendOrderConfirmation(payload, mail)

    if (sent) {
      await admin
        .from('orders')
        .update({ confirmation_email_sent_at: new Date().toISOString() })
        .eq('id', order.id)
    }

    return json({ ok: true, emailed: sent })
  }

  return json({ error: 'Unknown action.' }, 400)
}

async function mailStatus(
  admin: SupabaseClient,
  orderId: string,
  status: string,
  mail: { apiKey: string | undefined; from: string | undefined },
): Promise<boolean> {
  if (!EMAILABLE.has(status)) return false
  const payload = await loadEmailOrder(admin, orderId)
  if (!payload) return false
  return sendStatusUpdate(payload, status as StatusEmail, mail)
}

/**
 * Giving the caps back when an order ends.
 *
 * Nothing is returned if `stock_shortfall_at` is set: in that case the shelf
 * was already short when the payment landed, and adding these quantities back
 * would invent stock that was never there.
 */
async function returnStock(admin: SupabaseClient, order: OrderRow): Promise<number> {
  if (!STOCK_TAKEN.has(order.status) || order.stock_shortfall_at) return 0

  const { data } = await admin
    .from('order_items')
    .select('order_id, product_id, quantity, products(name)')
    .eq('order_id', order.id)

  let restocked = 0

  for (const line of (data ?? []) as ItemRow[]) {
    const qty = Number(line.quantity)
    if (!Number.isFinite(qty) || qty <= 0) continue

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { data: product, error } = await admin
        .from('products')
        .select('stock')
        .eq('id', line.product_id)
        .single()

      if (error || !product) break

      const before = Number((product as { stock: number }).stock)
      if (!Number.isFinite(before)) break

      const { data: updated, error: writeError } = await admin
        .from('products')
        .update({ stock: before + qty })
        .eq('id', line.product_id)
        .eq('stock', before)
        .select('id')

      if (writeError) break

      if (Array.isArray(updated) && updated.length > 0) {
        restocked += qty
        break
      }
    }
  }

  return restocked
}

async function listOrders(admin: SupabaseClient, status: string | null): Promise<Response> {
  let query = admin
    .from('orders')
    .select(LIST_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(100)

  if (status && RANK[status] !== undefined) {
    query = query.eq('status', status)
  }

  const { data, error } = await query

  if (error) return json({ error: 'Could not read the orders.' }, 500)

  const orders = (data ?? []) as OrderRow[]
  const ids = orders.map((order) => order.id)
  const itemsByOrder = new Map<string, { name: string; qty: number }[]>()

  if (ids.length > 0) {
    const { data: itemRows } = await admin
      .from('order_items')
      .select('order_id, product_id, quantity, products(name)')
      .in('order_id', ids)

    for (const row of (itemRows ?? []) as ItemRow[]) {
      const product = Array.isArray(row.products) ? row.products[0] : row.products
      const list = itemsByOrder.get(row.order_id) ?? []
      list.push({ name: product?.name ?? 'MXT cap', qty: Number(row.quantity) })
      itemsByOrder.set(row.order_id, list)
    }
  }

  return json({
    orders: orders.map((order) => ({
      order_number: order.order_number,
      status: order.status,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      customer_email: order.customer_email,
      delivery_method: order.delivery_method,
      delivery_state: order.delivery_state,
      delivery_address: order.delivery_address,
      total_ngn: Number(order.total_ngn),
      created_at: order.created_at,
      paid_at: order.paid_at,
      stock_shortfall_at: order.stock_shortfall_at,
      receipt_sent: Boolean(order.confirmation_email_sent_at),
      payment_channel: order.payment_channel,
      has_account: Boolean(order.user_id),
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
