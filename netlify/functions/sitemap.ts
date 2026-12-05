/**
 * GET /sitemap.xml
 *
 * The shop is a single-page app, so every path in robots.txt leads to the same
 * index.html. This builds the real list from the live catalogue instead of
 * leaving search engines to guess.
 */
import { createClient } from '@supabase/supabase-js'

declare const process: { env: Record<string, string | undefined> }

const FALLBACK_ORIGIN = 'https://venerable-brioche-912ca4.netlify.app'

type ProductRow = { slug: string; updated_at: string | null }
type DropRow = { name: string; opens_at: string | null }

/** Keep in step with src/lib/policies.ts. */
const POLICIES: { slug: string; updated: string }[] = [
  { slug: 'privacy-policy', updated: '2026-12-02' },
  { slug: 'shipping-policy', updated: '2026-12-02' },
  { slug: 'refund-policy', updated: '2026-12-02' },
]

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function entry(origin: string, path: string, lastmod?: string | null, priority = '0.6'): string {
  return [
    '  <url>',
    `    <loc>${escapeXml(`${origin}${path}`)}</loc>`,
    lastmod ? `    <lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : '',
    `    <priority>${priority}</priority>`,
    '  </url>',
  ]
    .filter(Boolean)
    .join('\n')
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405 })
  }

  const origin = (process.env.URL ?? FALLBACK_ORIGIN).replace(/\/+$/, '')
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  let products: ProductRow[] = []

  if (url && serviceKey) {
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const [{ data }, { data: drops }] = await Promise.all([
      admin
        .from('products')
        .select('slug, updated_at, drop_name')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      admin.from('drops').select('name, opens_at'),
    ])

    // A cap from a drop that has not opened yet is not a page anyone should
    // be sent to — the product page refuses to render it until it opens.
    const closed = new Set(
      ((drops ?? []) as DropRow[])
        .filter((drop) => drop.opens_at && new Date(drop.opens_at) > new Date())
        .map((drop) => drop.name),
    )

    products = ((data ?? []) as (ProductRow & { drop_name: string })[]).filter(
      (product) => !closed.has(product.drop_name),
    )
  }

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entry(origin, '/', null, '1.0'),
    entry(origin, '/shop', null, '0.9'),
    entry(origin, '/catalog', null, '0.8'),
    entry(origin, '/track', null, '0.4'),
    entry(origin, '/contact', null, '0.5'),
    ...POLICIES.map((policy) =>
      entry(origin, `/policies/${policy.slug}`, policy.updated, '0.4'),
    ),
    ...products.map((product) =>
      entry(origin, `/product/${encodeURIComponent(product.slug)}`, product.updated_at, '0.8'),
    ),
    '</urlset>',
  ].join('\n')

  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=600, s-maxage=1800',
    },
  })
}
