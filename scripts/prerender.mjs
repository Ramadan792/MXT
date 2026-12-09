#!/usr/bin/env node
/**
 * Build-time SEO prerender.
 *
 * The store is a React SPA: one index.html, everything else painted by JS.
 * Googlebot runs JS, but GPTBot, ClaudeBot, PerplexityBot, Bing's crawler and
 * every link-preview bot do not — they saw "MXT — Limited caps from Lagos" and
 * nothing else, for every URL.
 *
 * This runs after `vite build` and writes a real HTML file per public route
 * into dist/. Netlify serves dist/shop/index.html for /shop, so crawlers get a
 * full head (title, description, canonical, OG, JSON-LD) and a <noscript>
 * summary, while the same bundle still boots React for humans.
 *
 * Nothing here can fail the deploy: a Supabase hiccup just means product pages
 * fall back to the client-rendered version, as before.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const DIST = 'dist'
const FALLBACK_ORIGIN = 'https://mxt-cap-store.netlify.app'
// `URL` is the site's primary production address; DEPLOY_PRIME_URL is a preview
// deploy and must never end up in a canonical tag.
const ORIGIN = (process.env.URL || FALLBACK_ORIGIN).replace(/\/+$/, '')

/** Policy slugs must match src/lib/policies.ts. */
const POLICIES = [
  {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    updated: '2026-12-02',
    description:
      'How MXT handles the name, phone number, address and email you give us when you order a cap, join the drop list or message us on WhatsApp.',
  },
  {
    slug: 'shipping-policy',
    title: 'Shipping Policy',
    updated: '2026-12-02',
    description:
      'How MXT ships: packed and handed to the courier in 1-2 business days, Lagos in 1-3 days, nationwide in 2-5, with pickup in Lagos by arrangement.',
  },
  {
    slug: 'refund-policy',
    title: 'Refund Policy',
    updated: '2026-12-02',
    description:
      'MXT refund and return rules: all sales final, damaged or wrong caps replaced or refunded in full when reported within 48 hours of delivery.',
  },
]

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function naira(amount) {
  return `₦${Number(amount).toLocaleString('en-NG')}`
}

/** Schema.org needs absolute image URLs; the catalogue stores site paths. */
function absoluteImages(images) {
  if (!Array.isArray(images)) return undefined
  return images.map((src) => (/^https?:/i.test(src) ? src : `${ORIGIN}${src.startsWith('/') ? '' : '/'}${src}`))
}

/** Read VITE_* values from .env for local builds; Netlify passes them in env. */
async function loadEnv() {
  if (process.env.VITE_SUPABASE_URL) return
  try {
    const raw = await readFile('.env', 'utf8')
    for (const line of raw.split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
      if (!match) continue
      const value = match[2].replace(/^["']|["']$/g, '')
      if (match[1].startsWith('VITE_') && !process.env[match[1]]) {
        process.env[match[1]] = value
      }
    }
  } catch {
    // No .env: fine, the product list is skipped.
  }
}

async function fetchJson(path, anonKey) {
  const base = (process.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
  if (!base || !anonKey) return null
  try {
    const response = await fetch(`${base}/rest/v1/${path}`, {
      headers: { apikey: anonKey, authorization: `Bearer ${anonKey}` },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    console.warn(`[prerender] skipped ${path}: Supabase not reachable`)
    return null
  }
}

function head({ title, description, path, image, type = 'website', noindex = false, jsonLd }) {
  const url = `${ORIGIN}${path}`
  const picture = image ?? `${ORIGIN}/hero.jpg`
  // Read at call time: the template (and with it the Search Console token) is
  // loaded in main(), after this module body has run.
  const verification = verificationToken()

  const tags = [
    `<title>${esc(title)}</title>`,
    description ? `<meta name="description" content="${esc(description)}">` : '',
    `<meta name="robots" content="${noindex ? 'noindex, nofollow' : 'index, follow'}">`,
    verification ? `<meta name="google-site-verification" content="${esc(verification)}">` : '',
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:site_name" content="MXT">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    description ? `<meta property="og:description" content="${esc(description)}">` : '',
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(picture)}">`,
    `<meta property="og:locale" content="en_NG">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    description ? `<meta name="twitter:description" content="${esc(description)}">` : '',
    `<meta name="twitter:image" content="${esc(picture)}">`,
    jsonLd
      ? `<script type="application/ld+json" id="page-jsonld">${JSON.stringify(jsonLd).replace(
          /</g,
          '\\u003c',
        )}</script>`
      : '',
  ]

  return tags.filter(Boolean).join('\n    ')
}

/** What a crawler that never runs JS still reads. */
function noscript({ title, description, extra = '' }) {
  return `<noscript>
      <div style="max-width:680px;margin:0 auto;padding:40px 20px;color:#F2F2F0;font-family:Helvetica,Arial,sans-serif;">
        <h1 style="font-size:28px;text-transform:uppercase;">${esc(title)}</h1>
        ${description ? `<p style="line-height:1.6;color:rgba(242,242,240,0.75);">${esc(description)}</p>` : ''}
        ${extra}
        <p style="line-height:1.6;color:rgba(242,242,240,0.55);font-size:14px;">
          MXT is a headwear label in Lagos, Nigeria, making small runs of foam-front trucker caps.
          Caps are delivered nationwide or collected in Lagos. Orders are paid by bank transfer.
          Message the shop on WhatsApp from the contact page for anything else.
        </p>
        <p style="font-size:14px;">
          <a style="color:#D6141E;" href="/shop">Shop the caps</a> ·
          <a style="color:#D6141E;" href="/catalog">Every drop</a> ·
          <a style="color:#D6141E;" href="/contact">Contact</a> ·
          <a style="color:#D6141E;" href="/sitemap.xml">Sitemap</a>
        </p>
      </div>
    </noscript>`
}

function render(template, page) {
  const html = template
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\b[^>]*?name="(?:description|robots|google-site-verification|twitter:[^"]+)"[^>]*>/gi, '')
    .replace(/<meta\b[^>]*?property="og:[^"]+"[^>]*>/gi, '')
    .replace(/<link\b[^>]*?rel="canonical"[^>]*>/gi, '')

  return html
    .replace(/<\/head>/i, `    ${head(page)}\n  </head>`)
    .replace(/<div id="root"><\/div>/i, `<div id="root"></div>\n    ${noscript(page)}`)
    .replace(/\n{3,}/g, '\n\n')
}

async function emit(template, page) {
  const markup = render(template, page)
  // Flat `shop.html`, not `shop/index.html`: Netlify's pretty URLs 301
  // /shop -> /shop/ for a directory index, which would leave every canonical
  // tag pointing at a redirect. A flat file serves /shop directly with a 200.
  const target =
    page.path === '/'
      ? join(DIST, 'index.html')
      : join(DIST, `${page.path.replace(/^\//, '')}.html`)

  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, markup, 'utf8')
}

/**
 * The Google Search Console token. Netlify env wins, then the token already in
 * index.html — the render() step strips that tag from the page body, so without
 * this second source the tag would silently vanish from every built page and
 * Search Console would say the site is not verified.
 */
function verificationToken() {
  const fromEnv = (process.env.GOOGLE_SITE_VERIFICATION ?? '').trim()
  if (fromEnv) return fromEnv
  const fromHtml = /<meta\s+name="google-site-verification"\s+content="([^"]+)"/i.exec(templateHtml)
  return fromHtml ? fromHtml[1].trim() : ''
}

let templateHtml = ''

function storeSchema() {
  return {
    '@type': 'Store',
    '@id': `${ORIGIN}/#store`,
    name: 'MXT',
    url: ORIGIN,
    logo: `${ORIGIN}/logo.webp`,
    image: `${ORIGIN}/hero.jpg`,
    description:
      'MXT is a Nigerian headwear label in Lagos making small runs of foam-front trucker caps.',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Lagos',
      addressRegion: 'Lagos',
      addressCountry: 'NG',
    },
    areaServed: { '@type': 'Country', name: 'Nigeria' },
    currenciesAccepted: 'NGN',
    paymentAccepted: 'Bank transfer',
    sameAs: ['https://www.instagram.com/mxtofficialpage'],
  }
}

function breadcrumbs(trail) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${ORIGIN}${item.path}`,
    })),
  }
}

async function main() {
  const template = await readFile(join(DIST, 'index.html'), 'utf8')
  templateHtml = template
  await loadEnv()

  const anonKey = process.env.VITE_SUPABASE_ANON_KEY
  const [productRows, dropRows] = await Promise.all([
    fetchJson(
      'products?select=slug,name,price_ngn,stock,images,drop_name,updated_at&is_active=eq.true&order=sort_order.asc',
      anonKey,
    ),
    fetchJson('drops?select=name,opens_at', anonKey),
  ])

  const closedDrops = new Set(
    (dropRows ?? [])
      .filter((drop) => drop.opens_at && new Date(drop.opens_at) > new Date())
      .map((drop) => drop.name),
  )
  const products = (productRows ?? []).filter((product) => !closedDrops.has(product.drop_name))

  const itemList = {
    '@type': 'ItemList',
    numberOfItems: products.length,
    itemListElement: products.slice(0, 20).map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: product.name,
      url: `${ORIGIN}/product/${product.slug}`,
    })),
  }

  const pages = [
    {
      path: '/',
      title: 'MXT — Limited streetwear caps from Lagos',
      description:
        'MXT drops small runs of foam-front trucker caps in Lagos, Nigeria. Shop the current drop, pay by bank transfer, and get nationwide delivery or pickup in Lagos.',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          storeSchema(),
          {
            '@type': 'WebSite',
            '@id': `${ORIGIN}/#website`,
            url: ORIGIN,
            name: 'MXT',
            inLanguage: 'en-NG',
            publisher: { '@id': `${ORIGIN}/#store` },
          },
        ],
      },
    },
    {
      path: '/shop',
      title: 'Shop MXT caps — every cap in stock',
      description:
        'Every MXT cap on the shelf right now: limited trucker caps with foam fronts, prices in naira, delivered nationwide or collected in Lagos.',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: 'Shop MXT caps',
            url: `${ORIGIN}/shop`,
            isPartOf: { '@id': `${ORIGIN}/#website` },
            mainEntity: itemList,
          },
          breadcrumbs([
            { name: 'Home', path: '/' },
            { name: 'Shop', path: '/shop' },
          ]),
        ],
      },
    },
    {
      path: '/catalog',
      title: 'Catalog — every MXT drop so far',
      description:
        'The full MXT archive: every drop, what was in it, and which caps are still on sale. Limited runs from a Lagos streetwear label.',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'MXT catalog',
        url: `${ORIGIN}/catalog`,
        isPartOf: { '@id': `${ORIGIN}/#website` },
        mainEntity: itemList,
      },
    },
    {
      path: '/contact',
      title: 'Contact MXT — Lagos, Nigeria',
      description:
        'Message MXT about an order, a size, a delivery or a drop. The shop answers on WhatsApp, and pickup in Lagos is arranged the same way.',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ContactPage',
        name: 'Contact MXT',
        url: `${ORIGIN}/contact`,
        isPartOf: { '@id': `${ORIGIN}/#website` },
        about: { '@id': `${ORIGIN}/#store` },
      },
    },
    {
      path: '/track',
      title: 'Track your MXT order',
      description:
        'Check where your MXT cap is with your order number and the phone number you ordered with. No account needed.',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'Track your MXT order',
        url: `${ORIGIN}/track`,
        isPartOf: { '@id': `${ORIGIN}/#website` },
      },
    },
    {
      // Emitted as dist/404.html, which netlify.toml serves with a real 404
      // status for any address that is not a page.
      path: '/404',
      title: 'Nothing on this wall \u2014 MXT',
      description: 'That address is not a page on the MXT store.',
      noindex: true,
      jsonLd: null,
    },
    ...POLICIES.map((policy) => ({
      path: `/policies/${policy.slug}`,
      title: `${policy.title} — MXT`,
      description: policy.description,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: policy.title,
        url: `${ORIGIN}/policies/${policy.slug}`,
        description: policy.description,
        dateModified: policy.updated,
        isPartOf: { '@id': `${ORIGIN}/#website` },
        publisher: { '@id': `${ORIGIN}/#store` },
      },
    })),
    ...products.map((product) => ({
      path: `/product/${product.slug}`,
      // The cap is a cap: every product title carries the category next to the
      // brand so "MXT" alone is never the only thing in the result.
      title: `${product.name} cap — MXT Lagos`,
      description: `${product.name} is a foam-front trucker cap from the ${product.drop_name} drop. ${naira(
        product.price_ngn,
      )}. Delivered nationwide in Nigeria or collected in Lagos.`,
      image: absoluteImages(product.images)?.[0],
      type: 'product',
      extra: `<p style="line-height:1.6;color:rgba(242,242,240,0.75);">${esc(
        naira(product.price_ngn),
      )} · ${product.stock > 0 ? 'In stock' : 'Currently sold out'}</p>`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        image: absoluteImages(product.images),
        description: `${product.name} is a foam-front trucker cap from the ${product.drop_name} drop, made in small numbers in Lagos, Nigeria.`,
        brand: { '@type': 'Brand', name: 'MXT' },
        offers: {
          '@type': 'Offer',
          url: `${ORIGIN}/product/${product.slug}`,
          priceCurrency: 'NGN',
          price: product.price_ngn,
          availability:
            product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          seller: { '@id': `${ORIGIN}/#store` },
        },
      },
    })),
  ]

  for (const page of pages) {
    await emit(template, page)
  }

  // The admin desk is the one screen that is not a page for crawlers, so it gets
  // a bare shell instead of a prerendered body. It needs its own file because
  // netlify.toml attaches the eval-enabled CSP to a path, and Netlify matches
  // header rules against the file it finally serves (/index.html), not the
  // address that was asked for (/admin) — a rule on /admin alone never applies.
  await writeFile(
    join(DIST, 'admin.html'),
    template
      .replace(/<title>[\s\S]*?<\/title>/i, '<title>Admin \u2014 MXT</title>')
      .replace(/<meta\b[^>]*?name="robots"[^>]*>/gi, '')
      .replace(/<\/head>/i, '    <meta name="robots" content="noindex, nofollow">\n  </head>'),
    'utf8',
  )

  console.log(
    `[prerender] ${pages.length} pages written (${products.length} products, origin ${ORIGIN})`,
  )
}

await main()
