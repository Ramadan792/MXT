/**
 * Scheduled, hourly: the order that was never paid.
 *
 * A transfer checkout ends with an account number on the screen. Some people
 * close the tab there and mean to come back. Fifteen minutes later this sends
 * one short mail with the order number, the total and a link back to the order
 * page — once per order, never twice.
 *
 * It skips anything whose hold has already run out (that cap is back on the
 * shelf) and anything without an email (payments are transfer-only, but old
 * rows exist).
 */
import { createClient } from '@supabase/supabase-js'
import { sendMail, wrapHtml } from '../lib/brevo'

declare const process: { env: Record<string, string | undefined> }

export const config = { schedule: '@hourly' }

type OrderRow = {
  id: string
  order_number: string
  customer_name: string
  customer_email: string
  total_ngn: number
  reservation_expires_at: string
  created_at: string
}

function money(amount: number): string {
  return `₦${Number(amount).toLocaleString('en-NG')}`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export default async function handler(): Promise<Response> {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceKey) {
    return json({ ok: false, reason: 'not_configured' }, 503)
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const now = Date.now()
  const earliest = new Date(now - 3 * 60 * 60 * 1000).toISOString()
  const latest = new Date(now - 15 * 60 * 1000).toISOString()

  const { data, error } = await admin
    .from('orders')
    .select('id, order_number, customer_name, customer_email, total_ngn, reservation_expires_at, created_at')
    .eq('status', 'awaiting_payment')
    .is('reminder_sent_at', null)
    .gte('created_at', earliest)
    .lte('created_at', latest)
    .gt('reservation_expires_at', new Date(now).toISOString())
    .not('customer_email', 'is', null)
    .order('created_at', { ascending: true })
    .limit(50)

  if (error) {
    // 42703: migration not run yet. Not a failure worth alerting on.
    console.error('recover-orders read failed:', error.message, error.code)
    return json({ ok: false, reason: 'read_failed' }, 200)
  }

  const orders = (data ?? []) as OrderRow[]
  const site = (process.env.URL ?? 'https://venerable-brioche-912ca4.netlify.app').replace(/\/+$/, '')
  const mail = { apiKey: process.env.BREVO_API_KEY, from: process.env.ORDERS_FROM_EMAIL }

  let sent = 0

  for (const order of orders) {
    const heldUntil = new Date(order.reservation_expires_at).toLocaleTimeString('en-NG', {
      hour: '2-digit',
      minute: '2-digit',
    })

    const link = `${site}/order/${encodeURIComponent(order.order_number)}`
    const total = money(order.total_ngn)

    const ok = await sendMail(
      {
        to: order.customer_email,
        subject: `Your ${order.order_number} is still waiting — MXT`,
        text: [
          `MXT — ${order.order_number} is not paid yet.`,
          '',
          `Hi ${order.customer_name}, we are holding your caps until ${heldUntil}.`,
          `Transfer ${total} and the order confirms itself the moment the money lands.`,
          '',
          `Open the order: ${link}`,
          '',
          'If you have changed your mind, ignore this and the caps go back on the wall.',
          '',
          'MXT',
        ].join('\n'),
        html: wrapHtml(
          'Still holding your caps',
          `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:rgba(242,242,240,0.75);">
            Hi ${escapeHtml(order.customer_name)}, ${escapeHtml(order.order_number)} has not been paid yet.
            We are holding your caps until <strong>${escapeHtml(heldUntil)}</strong>.
          </p>
          <p style="margin:0 0 20px;font-size:26px;">${escapeHtml(total)}</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:rgba(242,242,240,0.75);">
            The account number is on your order page. It confirms itself the moment the money lands.
          </p>
          <a href="${escapeHtml(link)}" style="display:inline-block;background:#D6141E;color:#F2F2F0;padding:14px 22px;text-decoration:none;font-size:12px;letter-spacing:2px;text-transform:uppercase;">Open the order</a>
          <p style="margin:24px 0 0;font-size:12px;color:rgba(242,242,240,0.45);">
            Changed your mind? Ignore this and the caps go back on the wall.
          </p>`,
        ),
      },
      mail,
    )

    if (ok) {
      await admin
        .from('orders')
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq('id', order.id)
      sent += 1
    }
  }

  return json({ ok: true, candidates: orders.length, sent })
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}
