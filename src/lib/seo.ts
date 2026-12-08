/**
 * Per-route metadata for a single-page app.
 *
 * The whole store is one HTML file, so without this every link previews as
 * "MXT — First Edition" and every product looks like the homepage to a search
 * engine. This writes the tags on the client as the route mounts.
 *
 * The sold-out line is deliberately never part of a title or description: it is
 * an on-site joke, not something to show in a search result or a WhatsApp card.
 */
import { useEffect } from 'react'

/**
 * Where the canonical, og:url and image URLs point.
 *
 * Netlify's own `URL` variable is only available at build time and inside
 * functions, never in the browser bundle, so the production address is handed
 * to the client as VITE_SITE_URL. Moving the site — a new Netlify account, a
 * domain, a different host — is that one variable, not a code change.
 */
const SITE_ORIGIN = (import.meta.env.VITE_SITE_URL || 'https://mxt-cap-store.netlify.app').replace(
  /\/+$/,
  '',
)
const DEFAULT_IMAGE = `${SITE_ORIGIN}/hero.jpg`
const DEFAULT_TITLE = 'MXT — Caps from Lagos'

export type PageMeta = {
  title: string
  description?: string
  path?: string
  image?: string
  type?: 'website' | 'article' | 'product'
  noindex?: boolean
  jsonLd?: Record<string, unknown> | null
}

function upsertMeta(key: 'name' | 'property', name: string, content: string): void {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${key}="${name}"]`)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(key, name)
    document.head.appendChild(element)
  }
  element.setAttribute('content', content)
}

function upsertLink(rel: string, href: string): void {
  let element = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (!element) {
    element = document.createElement('link')
    element.setAttribute('rel', rel)
    document.head.appendChild(element)
  }
  element.setAttribute('href', href)
}

export function usePageMeta(meta: PageMeta): void {
  const { title, description, path, image, type = 'website', noindex, jsonLd } = meta

  useEffect(() => {
    const url = `${SITE_ORIGIN}${path ?? ''}`
    const picture = image ?? DEFAULT_IMAGE
    const summary = description ?? ''

    document.title = title
    if (summary) upsertMeta('name', 'description', summary)

    upsertMeta('property', 'og:title', title)
    upsertMeta('property', 'og:type', type)
    upsertMeta('property', 'og:url', url)
    upsertMeta('property', 'og:image', picture)
    if (summary) upsertMeta('property', 'og:description', summary)
    upsertMeta('property', 'og:site_name', 'MXT')

    upsertMeta('name', 'twitter:card', 'summary_large_image')
    upsertMeta('name', 'twitter:title', title)
    if (summary) upsertMeta('name', 'twitter:description', summary)
    upsertMeta('name', 'twitter:image', picture)

    upsertMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow')
    upsertLink('canonical', url)

    const scriptId = 'page-jsonld'
    const existing = document.getElementById(scriptId)
    if (existing) existing.remove()

    if (jsonLd) {
      const script = document.createElement('script')
      script.type = 'application/ld+json'
      script.id = scriptId
      script.textContent = JSON.stringify(jsonLd)
      document.head.appendChild(script)
    }
  }, [title, description, path, image, type, noindex, jsonLd])
}

/** Back to the shop's own defaults when a page unmounts into the home page. */
export function resetPageMeta(): void {
  document.title = DEFAULT_TITLE
}

export { SITE_ORIGIN }
