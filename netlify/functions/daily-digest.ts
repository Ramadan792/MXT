/**
 * Scheduled, 06:00 UTC: the shop's own morning report.
 *
 * A paid order whose receipt bounced, a transfer that never landed, a cap
 * sitting at one left — all of it is silent on a storefront nobody is watching.
 * This mails the owner the handful of numbers that would otherwise be missed.
 */
import { createClient } from '@supabase/supabase-js'
import { ownerEmail, sendMail, wrapHtml } from '../lib/brevo'

declare const process: { env: Record<string, string | undefined> }

export const config = { schedule: '0 6 * * *' }

const PAID = ['paid', 'packed', 'out_for_delivery', 'ready_for_pickup', 'delivered']

function money(amount: number): string {
  return `₦${Number(amount).toLocaleString('en-NG')}`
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

  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)
  const since = startOfDay.toISOString()
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const [{ data: paidRows }, { data: waitingRows }, { data: lowStock }, { data: waitlist }, { data: reviewQueue }] =
    await Promise.all([
      admin.from('orders').select('total_ngn, confirmation_email_sent_at').in('status', PAID).gte('paid_at', since),
      admin
        .from('orders')
        .select('order_number, total_ngn, reservation_expires_at')
        .eq('status', 'awaiting_payment')
        .gt('reservation_expires_at', new Date().toISOString()),
      admin.from('products').select('name, stock').eq('is_active', true).lte('stock', 1),
      admin.from('notify_requests').select('id').gte('created_at', weekAgo),
      admin.from('reviews').select('id').eq('is_approved', false),
    ])

  // Housekeeping: spent rate-limit windows are dead weight after two days.
  await admin
    .from('rate_limits')
    .delete()
    .lt('window_start', new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString())

  const paid = (paidRows ?? []) as { total_ngn: number; confirmation_email_sent_at: string | null }[]
  const revenue = paid.reduce((sum, row) => sum + Number(row.total_ngn), 0)
  const missingReceipt = paid.filter((row) => !row.confirmation_email_sent_at).length
  const waiting = (waitingRows ?? []) as { order_number: string; total_ngn: number }[]
  const shelf = (lowStock ?? []) as { name: string; stock: number }[]

  const lines = [
    `Paid today: ${paid.length} · ${money(revenue)}`,
    `Waiting for transfer: ${waiting.length}`,
    `Paid with no receipt sent: ${missingReceipt}`,
    `Caps at one or fewer: ${shelf.map((row) => `${row.name} (${row.stock})`).join(', ') || 'none'}`,
    `Waitlist joins this week: ${(waitlist ?? []).length}`,
    `Reviews waiting to approve: ${(reviewQueue ?? []).length}`,
  ]

  const config = {
    brevo: Boolean(process.env.BREVO_API_KEY?.trim()),
    orders_from: Boolean(process.env.ORDERS_FROM_EMAIL?.trim()),
    paystack: Boolean(process.env.PAYSTACK_SECRET_KEY?.trim()),
    paystack_live: Boolean(process.env.PAYSTACK_SECRET_KEY?.trim().startsWith('sk_live_')),
  }

  const ok = await sendMail(
    {
      to: ownerEmail(),
      subject: `MXT — ${paid.length} paid today, ${money(revenue)}`,
      text: [...lines, '', `Mail configured: ${JSON.stringify(config)}`, '', 'MXT'].join('\n'),
      html: wrapHtml(
        'Morning numbers',
        `<ul style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.9;color:rgba(242,242,240,0.8);">
          ${lines.map((line) => `<li>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</li>`).join('')}
        </ul>
        <p style="margin:0;font-size:12px;line-height:1.7;color:rgba(242,242,240,0.45);">
          Mail configured: ${JSON.stringify(config)}
        </p>`,
      ),
    },
    { apiKey: process.env.BREVO_API_KEY, from: process.env.ORDERS_FROM_EMAIL },
  )

  return json({ ok, lines })
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}
