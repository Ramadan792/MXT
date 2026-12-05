/**
 * First-party funnel events.
 *
 * No third-party script, no cookie, no IP: one random id per browser tab groups
 * the events of a visit, and the server keeps a count. Fire-and-forget, so a
 * failed beacon never affects the shop.
 */

export type FunnelEvent =
  | 'view_shop'
  | 'view_product'
  | 'add_to_cart'
  | 'checkout_start'
  | 'order_placed'

const SESSION_KEY = 'mxt.funnel.session'

function sessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY)
    if (existing) return existing

    const created =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`

    window.sessionStorage.setItem(SESSION_KEY, created)
    return created
  } catch {
    return 'anonymous'
  }
}

export function trackEvent(
  name: FunnelEvent,
  detail: { slug?: string; drop?: string | null } = {},
): void {
  try {
    const payload = JSON.stringify({
      name,
      path: window.location.pathname,
      slug: detail.slug,
      drop: detail.drop ?? undefined,
      session: sessionId(),
    })

    if (navigator.sendBeacon) {
      // sendBeacon survives the navigation that a checkout click causes.
      navigator.sendBeacon('/api/funnel', new Blob([payload], { type: 'application/json' }))
      return
    }

    void fetch('/api/funnel', {
      method: 'POST',
      body: payload,
      keepalive: true,
      headers: { 'content-type': 'application/json' },
    })
  } catch {
    // Analytics is never worth a broken page.
  }
}
