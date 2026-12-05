/**
 * GET  /api/reviews?slug=…          → approved reviews for one cap
 * POST /api/reviews                 → { order_number, email, rating, body }
 *
 * A review can only come from a paid order that contains the cap, which is why
 * the order number and the email on that order are both required. Nothing goes
 * public until the owner approves it in the product desk.
 */
import { createClient } from '@supabase/supabase-js'
import { throttle } from '../lib/throttle'

declare const process: { env: Record<string, string | undefined> }

const PAID = new Set(['paid', 'packed', 'out_for_delivery', 'ready_for_pickup', 'delivered'])

type ReviewRow = {
  customer_name: string
  rating: number
  body: string
  image_url: string | null
  created_at: string
}

export default async function handler(request: Request): Promise<Response> {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    return json({ error: 'The shop is not connected yet.' }, 503)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  if (request.method === 'GET') {
    const slug = (new URL(request.url).searchParams.get('slug') ?? '').trim()
    if (!slug) return json({ reviews: [] })

    const { data: products, error: productError } = await admin
      .from('products')
      .select('id')
      .eq('slug', slug)
      .limit(1)

    if (productError) return json({ error: 'Could not load reviews.' }, 500)

    const product = ((products ?? []) as { id: string }[])[0]
    if (!product) return json({ reviews: [] })

    const { data, error } = await admin
      .from('reviews')
      .select('customer_name, rating, body, image_url, created_at')
      .eq('product_id', product.id)
      .eq('is_approved', true)
      .order('created_at', { ascending: false })
      .limit(20)

    // A missing table (migration not run) simply means no reviews to show.
    if (error) return json({ reviews: [] })

    return json({
      reviews: ((data ?? []) as ReviewRow[]).map((row) => ({
        name: row.customer_name,
        rating: Number(row.rating),
        body: row.body,
        image: row.image_url,
        created_at: row.created_at,
      })),
    })
  }

  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  // Reading reviews stays open; writing them is budgeted, so a paid order
  // cannot be used to fill the approval queue.
  const limited = await throttle(admin, request, {
    bucket: 'reviews',
    limit: 5,
    windowSeconds: 3600,
  })
  if (limited) return limited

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
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const slug = typeof body.slug === 'string' ? body.slug.trim() : ''
  const text = typeof body.body === 'string' ? body.body.trim().slice(0, 600) : ''
  const rating = Number(body.rating)

  if (!/^MXT-\d{1,8}$/.test(orderNumber)) {
    return json({ error: 'Enter the order number from your receipt.' }, 422)
  }
  if (!email) return json({ error: 'Enter the email you ordered with.' }, 422)
  if (!slug) return json({ error: 'Pick the cap you are reviewing.' }, 422)
  if (text.length < 4) return json({ error: 'Say a little more than that.' }, 422)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return json({ error: 'Pick a rating from 1 to 5.' }, 422)
  }

  const { data: orders, error: orderError } = await admin
    .from('orders')
    .select('id, status, customer_name, customer_email')
    .eq('order_number', orderNumber)
    .limit(1)

  if (orderError) return json({ error: 'Could not check that order.' }, 500)

  const order = (
    (orders ?? []) as {
      id: string
      status: string
      customer_name: string
      customer_email: string | null
    }[]
  )[0]

  if (!order || (order.customer_email ?? '').toLowerCase() !== email) {
    return json({ error: 'No paid order matches that number and email.' }, 404)
  }
  if (!PAID.has(order.status)) {
    return json({ error: 'Reviews open once the order is paid.' }, 409)
  }

  const { data: products } = await admin
    .from('products')
    .select('id')
    .eq('slug', slug)
    .limit(1)

  const product = ((products ?? []) as { id: string }[])[0]
  if (!product) return json({ error: 'That cap is not in the store.' }, 404)

  const { data: lines } = await admin
    .from('order_items')
    .select('quantity')
    .eq('order_id', order.id)
    .eq('product_id', product.id)
    .limit(1)

  if (!lines || lines.length === 0) {
    return json({ error: 'That cap was not on this order.' }, 409)
  }

  const { error } = await admin.from('reviews').insert({
    product_id: product.id,
    order_id: order.id,
    customer_name: order.customer_name,
    rating,
    body: text,
    is_approved: false,
  })

  if (error) {
    if (error.code === '23505') return json({ error: 'You already reviewed this cap.' }, 409)
    if (error.code === '42P01') {
      return json({ error: 'Reviews are not set up yet — run the latest migration.' }, 503)
    }
    console.error('review failed:', error.message, error.code)
    return json({ error: 'Could not save the review.' }, 500)
  }

  return json({ ok: true, pending: true })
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
