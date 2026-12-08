/**
 * The owner's product desk.
 *
 *   GET  /api/admin-products                 → every product, including inactive ones
 *   POST /api/admin-products                 → { action, ... }
 *
 * Actions:
 *   create        { product }                 → insert a new cap
 *   update        { id, product }             → edit name, price, stock, etc.
 *   upload_image  { filename, contentType, data } → upload a product image,
 *                                                returns its public URL
 *
 * Nothing here is reachable without an owner session, and writes are
 * same-origin only. The browser never holds the service key.
 */
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isOwner, sameOrigin, userFromRequest } from '../lib/requestAuth'
import { sendMail, wrapHtml } from '../lib/brevo'

declare const process: { env: Record<string, string | undefined> }

const BUCKET = 'product-images'
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

type ProductInput = {
  slug?: string
  name?: string
  price_ngn?: number
  compare_at_price_ngn?: number | null
  stock?: number
  drop_name?: string
  drop_type?: 'limited' | 'restockable'
  is_active?: boolean
  images?: string[]
  sort_order?: number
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

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function cleanSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function validateProduct(input: ProductInput, partial: boolean): string | null {
  if (!partial) {
    if (typeof input.slug !== 'string' || !input.slug.trim()) return 'Slug is required.'
    if (typeof input.name !== 'string' || !input.name.trim()) return 'Name is required.'
    if (!isWholeNumber(input.price_ngn)) return 'Price must be a whole number of naira.'
    if (!isWholeNumber(input.stock)) return 'Stock must be a whole number.'
  }

  if (input.slug !== undefined) {
    if (typeof input.slug !== 'string' || !input.slug.trim()) return 'Slug cannot be empty.'
  }
  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || !input.name.trim()) return 'Name cannot be empty.'
  }
  if (input.price_ngn !== undefined && !isWholeNumber(input.price_ngn)) {
    return 'Price must be a whole number of naira.'
  }
  if (input.compare_at_price_ngn != null && !isWholeNumber(input.compare_at_price_ngn)) {
    return 'Compare-at price must be a whole number of naira.'
  }
  if (input.compare_at_price_ngn != null && input.price_ngn !== undefined && input.compare_at_price_ngn <= input.price_ngn) {
    return 'Compare-at price must be higher than the sale price.'
  }
  if (input.stock !== undefined && !isWholeNumber(input.stock)) {
    return 'Stock must be a whole number.'
  }
  if (input.drop_type !== undefined && input.drop_type !== 'limited' && input.drop_type !== 'restockable') {
    return 'Drop type must be limited or restockable.'
  }
  if (input.drop_name !== undefined) {
    if (typeof input.drop_name !== 'string' || !input.drop_name.trim()) {
      return 'Drop name cannot be empty.'
    }
  }
  if (input.is_active !== undefined && typeof input.is_active !== 'boolean') {
    return 'Active flag must be true or false.'
  }
  if (input.images !== undefined) {
    if (!Array.isArray(input.images) || input.images.some((image) => typeof image !== 'string')) {
      return 'Images must be a list of URLs.'
    }
  }
  if (input.sort_order !== undefined && !isWholeNumber(input.sort_order)) {
    return 'Sort order must be a whole number.'
  }

  return null
}

function toRow(input: ProductInput): Record<string, unknown> {
  const row: Record<string, unknown> = {}
  if (input.slug !== undefined) row.slug = cleanSlug(input.slug)
  if (input.name !== undefined) row.name = input.name.trim()
  if (input.price_ngn !== undefined) row.price_ngn = input.price_ngn
  if (input.compare_at_price_ngn !== undefined) row.compare_at_price_ngn = input.compare_at_price_ngn
  if (input.stock !== undefined) row.stock = input.stock
  if (input.drop_type !== undefined) row.drop_type = input.drop_type
  if (input.drop_name !== undefined) row.drop_name = input.drop_name.trim()
  if (input.is_active !== undefined) row.is_active = input.is_active
  if (input.images !== undefined) row.images = input.images
  if (input.sort_order !== undefined) row.sort_order = input.sort_order
  return row
}

/**
 * A cap may only be filed under a drop that already exists.
 *
 * Naming a drop that is not in the drops table used to invent one on the fly,
 * which then showed up nowhere the owner could manage it.
 */
async function dropExists(admin: SupabaseClient, name: string): Promise<boolean> {
  const { data } = await admin.from('drops').select('id').eq('name', name).limit(1)
  return ((data ?? []) as { id: string }[]).length > 0
}

/**
 * "It is back." — the other half of the sold-out waitlist.
 *
 * When stock goes from zero to something, everyone who asked is mailed once and
 * their row is cleared, so a later restock does not mail them again. Capped at
 * 100 per restock to stay inside Brevo's rate limit.
 */
async function notifyRestocked(
  admin: SupabaseClient,
  product: { id: string; name: string; slug: string },
): Promise<number> {
  const { data, error } = await admin
    .from('notify_requests')
    .select('email')
    .eq('product_id', product.id)
    .limit(100)

  if (error) return 0

  const emails = ((data ?? []) as { email: string }[]).map((row) => row.email)
  if (emails.length === 0) return 0

  const site = (process.env.URL ?? 'https://mxt-cap-store.netlify.app').replace(/\/+$/, '')
  const link = `${site}/product/${encodeURIComponent(product.slug)}`
  const mail = { apiKey: process.env.BREVO_API_KEY, from: process.env.ORDERS_FROM_EMAIL }

  const sentTo: string[] = []

  for (const email of emails) {
    const sent = await sendMail(
      {
        to: email,
        subject: `${product.name} is back — MXT`,
        text: [
          `${product.name} is back on the wall.`,
          '',
          'Small run, first come. It will go again.',
          '',
          link,
          '',
          'MXT',
        ].join('\n'),
        html: wrapHtml(
          'It is back',
          `<p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:rgba(242,242,240,0.75);">
            ${product.name.replace(/&/g, '&amp;').replace(/</g, '&lt;')} is back on the wall. Small run, first come.
          </p>
          <a href="${link}" style="display:inline-block;background:#D6141E;color:#F2F2F0;padding:14px 22px;text-decoration:none;font-size:12px;letter-spacing:2px;text-transform:uppercase;">Take a look</a>`, 
        ),
      },
      mail,
    )

    if (sent) sentTo.push(email)
  }

  if (sentTo.length > 0) {
    await admin.from('notify_requests').delete().eq('product_id', product.id).in('email', sentTo)
  }

  return sentTo.length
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
  if (!user) return json({ error: 'Sign in first.' }, 401)
  if (!(await isOwner(admin, user.id))) {
    return json({ error: 'This page is for the shop owner.' }, 403)
  }

  if (request.method === 'GET') {
    const { data, error } = await admin
      .from('products')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })

    if (error) return json({ error: 'Could not read the catalogue.' }, 500)
    return json({ products: data ?? [] })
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

  const action = typeof body.action === 'string' ? body.action : ''

  // ---- image upload ---------------------------------------------------------
  if (action === 'upload_image') {
    const filename = typeof body.filename === 'string' ? body.filename.trim() : ''
    const contentType = typeof body.contentType === 'string' ? body.contentType.trim() : ''
    const data = typeof body.data === 'string' ? body.data : ''

    if (!filename) return json({ error: 'Choose an image first.' }, 400)
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      return json({ error: 'Images must be JPEG, PNG, WebP or GIF.' }, 415)
    }
    if (!data) return json({ error: 'The image data is missing.' }, 400)

    let buffer: Uint8Array
    try {
      const binary = atob(data)
      buffer = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i += 1) {
        buffer[i] = binary.charCodeAt(i)
      }
    } catch {
      return json({ error: 'The image data could not be read.' }, 400)
    }
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      return json({ error: 'Images must be between 1 byte and 5 MB.' }, 413)
    }

    const safeName = filename
      .toLowerCase()
      .replace(/[^a-z0-9.]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(-80) || 'image'
    const path = `products/${crypto.randomUUID()}-${safeName}`

    const { error: uploadError } = await admin.storage
      .from(BUCKET)
      .upload(path, buffer, {
        contentType,
        upsert: false,
      })

    if (uploadError) {
      return json({ error: `Could not upload the image: ${uploadError.message}` }, 500)
    }

    const { data: publicData } = admin.storage.from(BUCKET).getPublicUrl(path)
    return json({ url: publicData.publicUrl })
  }

  // ---- drops: list ---------------------------------------------------------
  if (action === 'list_drops') {
    const { data, error } = await admin
      .from('drops')
      .select('*')
      .order('name', { ascending: true })
    if (error) {
      if (error.code === '42P01') return json({ error: 'The drops table is missing — run migration 20261204160000_drops.sql in Supabase SQL Editor.' }, 500)
      return json({ error: `Could not read drops: ${error.message} (${error.code})` }, 500)
    }

    // Which drops already have an early-access code. The codes themselves are
    // never sent to the browser, only whether one exists.
    const { data: codeRows } = await admin.from('drop_codes').select('drop_name')
    const withCode = new Set(
      ((codeRows ?? []) as { drop_name: string }[]).map((row) => row.drop_name),
    )

    return json({
      drops: ((data ?? []) as { id: string; name: string; opens_at?: string | null }[]).map(
        (drop) => ({ ...drop, has_code: withCode.has(drop.name) }),
      ),
    })
  }

  // ---- drops: opening time + early-access code ------------------------------
  if (action === 'schedule_drop') {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) return json({ error: 'Drop name is required.' }, 422)

    const opensAtRaw = typeof body.opens_at === 'string' ? body.opens_at.trim() : ''
    const opensAt = opensAtRaw ? new Date(opensAtRaw) : null
    if (opensAt && Number.isNaN(opensAt.getTime())) {
      return json({ error: 'That opening time cannot be read.' }, 422)
    }

    const { error: dropError } = await admin
      .from('drops')
      .update({ opens_at: opensAt ? opensAt.toISOString() : null })
      .eq('name', name)

    if (dropError) {
      if (dropError.code === '42703') {
        return json({ error: 'Run the latest migration — drops has no opening time yet.' }, 500)
      }
      return json({ error: `Could not save the opening time: ${dropError.message}` }, 500)
    }

    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''

    if (code) {
      if (code.length < 3 || code.length > 40) {
        return json({ error: 'A code must be 3 to 40 characters.' }, 422)
      }
      const { error: codeError } = await admin
        .from('drop_codes')
        .upsert({ drop_name: name, code }, { onConflict: 'drop_name' })
      if (codeError) {
        if (codeError.code === '23505') return json({ error: 'That code is already used by another drop.' }, 409)
        return json({ error: `Could not save the code: ${codeError.message}` }, 500)
      }
    } else if (body.clear_code === true) {
      await admin.from('drop_codes').delete().eq('drop_name', name)
    }

    return json({ ok: true })
  }

  // ---- waitlist ------------------------------------------------------------
  if (action === 'list_waitlist') {
    const { data, error } = await admin
      .from('notify_requests')
      .select('email, created_at, products (name)')
      .order('created_at', { ascending: false })
      .limit(300)

    if (error) {
      if (error.code === '42P01') {
        return json({ error: 'The waitlist is not set up yet — run the latest migration.' }, 500)
      }
      return json({ error: `Could not read the waitlist: ${error.message}` }, 500)
    }

    const rows = ((data ?? []) as {
      email: string
      created_at: string
      products: { name: string } | { name: string }[] | null
    }[]).map((row) => {
      const product = Array.isArray(row.products) ? row.products[0] : row.products
      return { email: row.email, created_at: row.created_at, product: product?.name ?? '—' }
    })

    return json({ waitlist: rows })
  }

  // ---- reviews -------------------------------------------------------------
  if (action === 'list_reviews') {
    const { data, error } = await admin
      .from('reviews')
      .select('id, customer_name, rating, body, is_approved, created_at, products (name)')
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      if (error.code === '42P01') {
        return json({ error: 'Reviews are not set up yet — run the latest migration.' }, 500)
      }
      return json({ error: `Could not read reviews: ${error.message}` }, 500)
    }

    const rows = ((data ?? []) as {
      id: string
      customer_name: string
      rating: number
      body: string
      is_approved: boolean
      created_at: string
      products: { name: string } | { name: string }[] | null
    }[]).map((row) => {
      const product = Array.isArray(row.products) ? row.products[0] : row.products
      return {
        id: row.id,
        name: row.customer_name,
        rating: Number(row.rating),
        body: row.body,
        approved: row.is_approved,
        created_at: row.created_at,
        product: product?.name ?? '—',
      }
    })

    return json({ reviews: rows })
  }

  if (action === 'approve_review') {
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    const approved = body.approved === true
    if (!id) return json({ error: 'Review id is required.' }, 400)

    const { error } = await admin.from('reviews').update({ is_approved: approved }).eq('id', id)
    if (error) return json({ error: `Could not update the review: ${error.message}` }, 500)
    return json({ ok: true })
  }

  if (action === 'delete_review') {
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id) return json({ error: 'Review id is required.' }, 400)

    const { error } = await admin.from('reviews').delete().eq('id', id)
    if (error) return json({ error: `Could not delete the review: ${error.message}` }, 500)
    return json({ ok: true })
  }

  // ---- drops: create -------------------------------------------------------
  if (action === 'create_drop') {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) return json({ error: 'Drop name is required.' }, 422)
    const { data, error } = await admin
      .from('drops')
      .insert({ name })
      .select('*')
      .single()
    if (error) {
      if (error.code === '23505') return json({ error: 'That drop already exists.' }, 409)
      if (error.code === '42P01') return json({ error: 'The drops table is missing — run migration 20261204160000_drops.sql in Supabase SQL Editor.' }, 500)
      return json({ error: `Could not create the drop: ${error.message} (${error.code})` }, 500)
    }
    return json({ drop: data })
  }

  // ---- drops: delete -------------------------------------------------------
  if (action === 'delete_drop') {
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id) return json({ error: 'Drop id is required.' }, 400)

    const { data: rows } = await admin.from('drops').select('name').eq('id', id).limit(1)
    const drop = ((rows ?? []) as { name: string }[])[0]
    if (!drop) return json({ error: 'That drop is already gone.' }, 404)

    // Caps point at their drop by name, so deleting a drop that still holds
    // caps would orphan them. Move or delete them first.
    const { count } = await admin
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('drop_name', drop.name)

    if ((count ?? 0) > 0) {
      return json(
        { error: `${drop.name} still holds ${count} cap${count === 1 ? '' : 's'}. Move or delete them first, or take the drop off the shelf.` },
        409,
      )
    }

    await admin.from('drop_codes').delete().eq('drop_name', drop.name)
    const { error } = await admin.from('drops').delete().eq('id', id)
    if (error) return json({ error: `Could not delete the drop: ${error.message}` }, 500)
    return json({ ok: true })
  }

  // ---- a whole drop on or off the wall -------------------------------------
  if (action === 'set_drop_shelf') {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const active = body.active === true
    if (!name) return json({ error: 'Drop name is required.' }, 400)

    const { data, error } = await admin
      .from('products')
      .update({ is_active: active })
      .eq('drop_name', name)
      .select('id')

    if (error) return json({ error: `Could not move the drop: ${error.message}` }, 500)

    const moved = (data ?? []).length
    return json({
      ok: true,
      moved,
      message:
        moved === 0
          ? `${name} has no caps in it yet.`
          : `${name} ${active ? 'back on the wall' : 'off the wall'} — ${moved} cap${moved === 1 ? '' : 's'}.`,
    })
  }

  // ---- delete a cap ---------------------------------------------------------
  if (action === 'delete_product') {
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id) return json({ error: 'Product id is required.' }, 400)

    const { data: beforeRows } = await admin
      .from('products')
      .select('name')
      .eq('id', id)
      .limit(1)
    const before = ((beforeRows ?? []) as { name: string }[])[0]
    if (!before) return json({ error: 'That cap is already gone.' }, 404)

    await admin.from('notify_requests').delete().eq('product_id', id)
    const { error } = await admin.from('products').delete().eq('id', id)

    if (!error) {
      return json({ ok: true, deleted: true, message: `${before.name} deleted.` })
    }

    // Past orders point at the product row. A cap that has been sold cannot be
    // deleted without breaking those orders, so it comes off the shelf instead
    // and stays in the books.
    if (error.code === '23503') {
      const { error: hideError } = await admin
        .from('products')
        .update({ is_active: false })
        .eq('id', id)
      if (hideError) return json({ error: `Could not remove it: ${error.message}` }, 500)
      return json({
        ok: true,
        deleted: false,
        message: `${before.name} appears on past orders, so it stays in the books — it is off the shelf instead.`,
      })
    }

    return json({ error: `Could not delete the product: ${error.message} (${error.code})` }, 500)
  }

  // ---- create --------------------------------------------------------------
  if (action === 'create') {
    const input = (body.product ?? {}) as ProductInput
    const error = validateProduct(input, false)
    if (error) return json({ error }, 422)

    if (input.drop_name) {
      const dropName = input.drop_name.trim()
      if (!(await dropExists(admin, dropName))) {
        return json({ error: `There is no drop called “${dropName}”. Create it under Drops first.` }, 422)
      }
    }

    const row = toRow(input)
    const { data, error: insertError } = await admin
      .from('products')
      .insert(row)
      .select('*')
      .single()

    if (insertError) {
      if (insertError.code === '23505') return json({ error: 'That slug is already in use.' }, 409)
      if (insertError.code === '42703') return json({ error: 'A column is missing in the database — run migrations 10 and 11 in Supabase SQL Editor.' }, 500)
      return json({ error: `Could not add the product: ${insertError.message} (${insertError.code})` }, 500)
    }

    return json({ product: data })
  }

  // ---- update --------------------------------------------------------------
  if (action === 'update') {
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id) return json({ error: 'Product id is required.' }, 400)

    const input = (body.product ?? {}) as ProductInput
    const error = validateProduct(input, true)
    if (error) return json({ error }, 422)

    // A slash is only valid when the original price beats the sale price.
    // On a partial update the two values may come from different requests,
    // so check the final state against what is already stored.
    if (input.price_ngn !== undefined || input.compare_at_price_ngn !== undefined) {
      const { data: currentRows } = await admin
        .from('products')
        .select('price_ngn, compare_at_price_ngn')
        .eq('id', id)
        .limit(1)
      const current = (currentRows ?? [])[0] as { price_ngn: number; compare_at_price_ngn: number | null } | undefined
      const finalPrice = input.price_ngn !== undefined ? input.price_ngn : (current?.price_ngn ?? 0)
      const finalCompare =
        input.compare_at_price_ngn !== undefined ? input.compare_at_price_ngn : (current?.compare_at_price_ngn ?? null)
      if (finalCompare != null && finalCompare <= finalPrice) {
        return json({ error: 'Compare-at price must be higher than the sale price.' }, 422)
      }
    }

    if (input.drop_name) {
      const dropName = input.drop_name.trim()
      // A cap already filed under a drop that predates the drops table keeps
      // its place; any *new* name has to exist as a drop.
      const { data: currentRows } = await admin
        .from('products')
        .select('drop_name')
        .eq('id', id)
        .limit(1)
      const current = ((currentRows ?? []) as { drop_name: string }[])[0]?.drop_name

      if (dropName !== current && !(await dropExists(admin, dropName))) {
        return json({ error: `There is no drop called “${dropName}”. Create it under Drops first.` }, 422)
      }
    }

    const row = toRow(input)
    if (Object.keys(row).length === 0) {
      return json({ error: 'Nothing to update.' }, 400)
    }

    // Needed before the write to tell a restock (0 → something) from an edit.
    const { data: beforeRows } = await admin
      .from('products')
      .select('stock, name, slug')
      .eq('id', id)
      .limit(1)

    const before = ((beforeRows ?? []) as { stock: number; name: string; slug: string }[])[0]

    const { data, error: updateError } = await admin
      .from('products')
      .update(row)
      .eq('id', id)
      .select('*')
      .single()

    if (updateError) {
      if (updateError.code === '23505') return json({ error: 'That slug is already in use.' }, 409)
      if (updateError.code === '42703') return json({ error: 'A column is missing in the database — run migrations 10 and 11 in Supabase SQL Editor.' }, 500)
      return json({ error: `Could not update the product: ${updateError.message} (${updateError.code})` }, 500)
    }

    let restockEmails = 0
    if (before && Number(before.stock) <= 0 && typeof row.stock === 'number' && row.stock > 0) {
      restockEmails = await notifyRestocked(admin, {
        id,
        name: typeof row.name === 'string' ? row.name : before.name,
        slug: typeof row.slug === 'string' ? row.slug : before.slug,
      })
    }

    return json({ product: data, restock_emails: restockEmails })
  }

  return json({ error: 'Unknown action.' }, 400)
}
