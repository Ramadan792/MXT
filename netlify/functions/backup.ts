/**
 * Scheduled, 01:30 UTC: a copy of the shop that survives the database.
 *
 * Every table that matters — orders, the caps, the drops and their codes, the
 * waitlist — is read with the service key and mailed to the owner as one JSON
 * file. The Supabase free plan has no restore point, so this is the only way
 * back if a table is emptied by a mistake in the SQL editor.
 *
 * The attachment is the backup. Nothing is deleted, and a table the database
 * does not have yet is reported in the mail instead of failing the run.
 *
 * Brevo refuses a .json attachment ("Unsupported file format"), so the file is
 * named .txt while the content stays JSON — it opens in any text editor.
 *
 * Required Netlify environment variables:
 *   SUPABASE_URL                 (or VITE_SUPABASE_URL)
 *   SUPABASE_SERVICE_ROLE_KEY    (server only — never expose to the browser)
 *   BREVO_API_KEY                (sends the mail to the owner)
 *   OWNER_EMAIL                  (or the address in ORDERS_FROM_EMAIL)
 */
import { createClient } from '@supabase/supabase-js'
import { ownerEmail, sendMail, wrapHtml } from '../lib/brevo'

declare const process: { env: Record<string, string | undefined> }

export const config = { schedule: '30 1 * * *' }

/** Newest first where there is a timestamp; everything else as the table likes it. */
const TABLES: { name: string; order?: string }[] = [
  { name: 'orders', order: 'created_at' },
  { name: 'order_items' },
  { name: 'products', order: 'sort_order' },
  { name: 'drops' },
  { name: 'drop_codes' },
  { name: 'notify_requests', order: 'created_at' },
  { name: 'reviews', order: 'created_at' },
  { name: 'settings' },
  { name: 'email_signups', order: 'created_at' },
  { name: 'admin_events', order: 'created_at' },
]

/** Brevo rejects a very large attachment; this keeps one run small. */
const ROW_LIMIT = 5000

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const chunk = 8192
  let binary = ''

  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }

  return btoa(binary)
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

  const takenAt = new Date().toISOString()
  const tables: Record<string, unknown[]> = {}
  const missing: string[] = []
  const counts: Record<string, number> = {}

  for (const table of TABLES) {
    let query = admin.from(table.name).select('*').limit(ROW_LIMIT)
    if (table.order) query = query.order(table.order, { ascending: false })

    const { data, error } = await query

    if (error) {
      // 42P01: this database has not run that migration. Worth reporting, not
      // worth failing the whole backup over.
      missing.push(`${table.name} (${error.code ?? 'error'})`)
      console.error(`backup skipped ${table.name}:`, error.message, error.code)
      continue
    }

    tables[table.name] = (data ?? []) as unknown[]
    counts[table.name] = (data ?? []).length
  }

  const backup = { taken_at: takenAt, row_limit: ROW_LIMIT, counts, missing, tables }
  const text = JSON.stringify(backup)
  const size = new TextEncoder().encode(text).length
  const stamp = takenAt.slice(0, 10)

  const summary = Object.entries(counts)
    .map(([name, count]) => `${name}: ${count}`)
    .join(' · ')

  const ok = await sendMail(
    {
      to: ownerEmail(),
      subject: `MXT backup — ${stamp} (${(size / 1024).toFixed(0)} KB)`,
      text: [
        `Backup taken ${takenAt}.`,
        '',
        summary || 'Nothing to copy yet.',
        missing.length > 0 ? `Skipped: ${missing.join(', ')}` : '',
        '',
        'The backup is attached as a .txt file (it is JSON inside). Keep a few.',
        '',
        'MXT',
      ]
        .filter((line) => line !== '')
        .join('\n'),
      html: wrapHtml(
        'Nightly backup',
        `<p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:rgba(242,242,240,0.75);">
          Taken ${stamp}. The backup is attached as a .txt file — it is JSON inside, so any text editor opens it. Keep a few somewhere that is not the database.
        </p>
        <p style="margin:0 0 8px;font-size:13px;line-height:1.9;color:rgba(242,242,240,0.8);">
          ${summary.replace(/&/g, '&amp;').replace(/</g, '&lt;') || 'Nothing to copy yet.'}
        </p>
        ${
          missing.length > 0
            ? `<p style="margin:16px 0 0;font-size:12px;color:rgba(214,20,30,0.9);">Not in the database yet: ${missing
                .join(', ')
                .replace(/</g, '&lt;')}</p>`
            : ''
        }`,
      ),
      attachments: [
        {
          name: `mxt-backup-${stamp}.txt`,
          content: toBase64(text),
        },
      ],
    },
    { apiKey: process.env.BREVO_API_KEY, from: process.env.ORDERS_FROM_EMAIL },
  )

  return json({ ok, taken_at: takenAt, bytes: size, counts, missing })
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
