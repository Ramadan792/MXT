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
import { isOwner, sameOrigin, userFromRequest } from '../lib/requestAuth'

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
  if (input.stock !== undefined) row.stock = input.stock
  if (input.drop_type !== undefined) row.drop_type = input.drop_type
  if (input.drop_name !== undefined) row.drop_name = input.drop_name.trim()
  if (input.is_active !== undefined) row.is_active = input.is_active
  if (input.images !== undefined) row.images = input.images
  if (input.sort_order !== undefined) row.sort_order = input.sort_order
  return row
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
    return json({ drops: data ?? [] })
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
    const { error } = await admin.from('drops').delete().eq('id', id)
    if (error) return json({ error: 'Could not delete the drop.' }, 500)
    return json({ ok: true })
  }

  // ---- create --------------------------------------------------------------
  if (action === 'create') {
    const input = (body.product ?? {}) as ProductInput
    const error = validateProduct(input, false)
    if (error) return json({ error }, 422)

    if (input.drop_name) {
      await admin.from('drops').upsert({ name: input.drop_name.trim() }, { onConflict: 'name', ignoreDuplicates: true })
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

    if (input.drop_name) {
      await admin.from('drops').upsert({ name: input.drop_name.trim() }, { onConflict: 'name', ignoreDuplicates: true })
    }

    const row = toRow(input)
    if (Object.keys(row).length === 0) {
      return json({ error: 'Nothing to update.' }, 400)
    }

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

    return json({ product: data })
  }

  return json({ error: 'Unknown action.' }, 400)
}
