/**
 * One small Brevo sender for the mail the shop sends on its own schedule:
 * the "you have not paid yet" nudge and the owner's morning digest.
 *
 * The receipt and status mails keep their own banners in lib/email.ts; this is
 * only here so the scheduled functions do not copy the same fetch twice.
 */
declare const process: { env: Record<string, string | undefined> }

export type SimpleMail = {
  to: string
  subject: string
  html: string
  text: string
  /** Brevo takes base64 here, which is how the nightly backup travels. */
  attachments?: { name: string; content: string }[]
}

const DEFAULT_SENDER_EMAIL = 'mxtbrand@gmail.com'

type Sender = { name: string; email: string }

function parseSender(from: string | undefined): Sender {
  const raw = (from ?? '').trim()
  const bracketed = /^(.*?)\s*<\s*([^>]+)\s*>$/.exec(raw)

  if (bracketed) {
    const name = bracketed[1].replace(/^"|"$/g, '').trim() || 'MXT'
    const email = bracketed[2].trim()
    if (email) return { name, email }
  }

  return { name: 'MXT', email: raw || DEFAULT_SENDER_EMAIL }
}

/** The address the owner reads. Separate from the sender: it can be a Gmail. */
export function ownerEmail(): string {
  const configured = (process.env.OWNER_EMAIL ?? '').trim()
  if (configured) return configured
  return parseSender(process.env.ORDERS_FROM_EMAIL).email
}

export async function sendMail(
  mail: SimpleMail,
  options: { apiKey: string | undefined; from: string | undefined },
): Promise<boolean> {
  if (!options.apiKey) {
    console.error('mail not sent: BREVO_API_KEY is not set')
    return false
  }

  const sender = parseSender(options.from)

  let response: Response
  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': options.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender,
        replyTo: sender,
        to: [{ email: mail.to }],
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
        ...(mail.attachments && mail.attachments.length > 0
          ? { attachment: mail.attachments }
          : {}),
      }),
    })
  } catch (error) {
    console.error('mail failed: could not reach Brevo', error)
    return false
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    console.error(`mail failed: ${response.status} ${detail.slice(0, 300)}`)
    return false
  }

  return true
}

/** The shell every plain mail from the shop uses. */
export function wrapHtml(headline: string, bodyHtml: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#0B0B0C;">
    <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#0B0B0C;color:#F2F2F0;font-family:Helvetica,Arial,sans-serif;">
      <p style="margin:0 0 8px;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#D6141E;">MXT</p>
      <h1 style="margin:0 0 16px;font-size:26px;letter-spacing:1px;text-transform:uppercase;">${headline}</h1>
      ${bodyHtml}
      <p style="margin:28px 0 0;font-size:12px;color:rgba(242,242,240,0.45);">MXT</p>
    </div>
  </body>
</html>`
}
