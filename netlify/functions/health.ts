/**
 * GET /api/health
 *
 * A tiny endpoint that proves the Netlify Functions folder is wired up.
 * Later stages will add the real server logic here (orders, stock, payments).
 *
 * Netlify "v2" function style: export default a handler that takes a Request
 * and returns a Response (both are built into Node 18+).
 */
declare const process: { env: Record<string, string | undefined> }

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') {
    return json({ error: 'Method not allowed' }, 405)
  }

  return json({
    ok: true,
    service: 'mxt-api',
    stage: 1,
    time: new Date().toISOString(),
    // Presence only, never the values: which server secrets this deployment
    // can actually see. A paid order with no email is almost always one of
    // these being absent from the site's environment variables.
    configured: {
      paystack: Boolean(process.env.PAYSTACK_SECRET_KEY?.trim()),
      brevo: Boolean(process.env.BREVO_API_KEY?.trim()),
      orders_from: Boolean(process.env.ORDERS_FROM_EMAIL?.trim()),
    },
  })
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // Never cache dynamic server answers.
      'cache-control': 'no-store',
    },
  })
}
