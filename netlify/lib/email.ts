/**
 * The order confirmation email.
 *
 * Sends through Brevo's transactional API (no SDK, so nothing extra is bundled
 * into the function). Brevo is used because it lets a single sender address be
 * verified by email, such as the shop's Gmail inbox, so confirmations can go
 * out before there is a domain to send from. Once a domain is verified in
 * Brevo, only ORDERS_FROM_EMAIL has to change.
 *
 * It runs only from the server, only after a payment is confirmed, and it is
 * the one place the pickup address is allowed to appear outside the dashboard:
 * the customer has paid by then.
 *
 * Required Netlify environment variables:
 *   BREVO_API_KEY
 *   ORDERS_FROM_EMAIL   e.g. "MXT <mxtbrand@gmail.com>" — the address has to be
 *                       added and confirmed as a sender in Brevo
 */

export type EmailOrder = {
  orderNumber: string
  customerName: string
  customerEmail: string | null
  deliveryMethod: 'delivery' | 'pickup'
  deliveryState: string | null
  deliveryAddress: string | null
  subtotalNgn: number
  deliveryFeeNgn: number
  totalNgn: number
  items: { name: string; qty: number; unitPriceNgn: number }[]
  pickupAddress: string | null
  whatsapp: string | null
}

const DEFAULT_SENDER_EMAIL = 'mxtbrand@gmail.com'
const DEFAULT_SENDER_NAME = 'MXT'

type Sender = { name: string; email: string }

/** "MXT <orders@site.com>", "orders@site.com" and "" all become a sender. */
function parseSender(from: string | undefined): Sender {
  const raw = (from ?? '').trim()
  const bracketed = /^(.*?)\s*<\s*([^>]+)\s*>$/.exec(raw)

  if (bracketed) {
    const name = bracketed[1].replace(/^"|"$/g, '').trim() || DEFAULT_SENDER_NAME
    const email = bracketed[2].trim()
    if (email) return { name, email }
  }

  return { name: DEFAULT_SENDER_NAME, email: raw || DEFAULT_SENDER_EMAIL }
}

export async function sendOrderConfirmation(
  order: EmailOrder,
  options: { apiKey: string | undefined; from: string | undefined },
): Promise<boolean> {
  if (!options.apiKey) {
    // Surfaces in the Netlify function log: the usual cause is BREVO_API_KEY
    // only being set locally and not in the site's environment variables.
    console.error('order email not sent: BREVO_API_KEY is not set')
    return false
  }
  if (!order.customerEmail) return false

  const to = order.customerEmail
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
        // Brevo rewrites a freemail sender (gmail.com) to its own relay domain,
        // so without this a customer's reply would go nowhere.
        replyTo: sender,
        to: [{ email: to, name: order.customerName }],
        subject: `Order ${order.orderNumber} confirmed — MXT`,
        htmlContent: htmlBody(order),
        textContent: textBody(order),
      }),
    })
  } catch (error) {
    console.error('order email failed: could not reach Brevo', error)
    return false
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    console.error(`order email failed: ${response.status} ${detail.slice(0, 300)}`)
    return false
  }

  return true
}

function money(amount: number): string {
  return `₦${amount.toLocaleString('en-NG')}`
}

function escape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function itemLines(order: EmailOrder): string[] {
  return order.items.map(
    (item) => `${item.name} · ${item.qty} × ${money(item.unitPriceNgn)} = ${money(item.qty * item.unitPriceNgn)}`,
  )
}

function deliveryBlock(order: EmailOrder): string {
  if (order.deliveryMethod === 'pickup') {
    return `Pickup from: ${order.pickupAddress ?? 'we will confirm the address on WhatsApp'}`
  }
  return `Delivering to: ${[order.deliveryAddress, order.deliveryState].filter(Boolean).join(', ')}`
}

function textBody(order: EmailOrder): string {
  return [
    `MXT — order ${order.orderNumber} is paid and confirmed.`,
    '',
    `Thanks ${order.customerName}. We have your payment and your caps are set aside.`,
    '',
    ...itemLines(order),
    '',
    `Subtotal ${money(order.subtotalNgn)}`,
    `Delivery ${order.deliveryFeeNgn === 0 ? 'free' : money(order.deliveryFeeNgn)}`,
    `Total paid ${money(order.totalNgn)}`,
    '',
    deliveryBlock(order),
    '',
    order.deliveryMethod === 'pickup'
      ? 'Bring your order number when you come to collect.'
      : 'We will message you on the phone number on this order when the dispatch rider is on the way.',
    order.whatsapp ? `Questions: WhatsApp +234${order.whatsapp.replace(/^0+/, '')}` : '',
    '',
    'MXT',
  ]
    .filter((line) => line !== '')
    .join('\n')
}

function htmlBody(order: EmailOrder): string {
  const rows = order.items
    .map(
      (item) => `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #e5e5e3;font-size:14px;">${escape(item.name)}</td>
          <td style="padding:10px 0;border-bottom:1px solid #e5e5e3;font-size:14px;text-align:center;">${item.qty}</td>
          <td style="padding:10px 0;border-bottom:1px solid #e5e5e3;font-size:14px;text-align:right;">${money(
            item.unitPriceNgn * item.qty,
          )}</td>
        </tr>`,
    )
    .join('')

  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#0B0B0C;">
    <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#0B0B0C;color:#F2F2F0;font-family:Helvetica,Arial,sans-serif;">
      <p style="margin:0 0 8px;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#D6141E;">MXT</p>
      <h1 style="margin:0 0 8px;font-size:28px;letter-spacing:1px;text-transform:uppercase;">Order ${escape(
        order.orderNumber,
      )} confirmed</h1>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:rgba(242,242,240,0.7);">
        Thanks ${escape(order.customerName)}. Your payment is in and your caps are set aside.
      </p>

      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
        <thead>
          <tr>
            <th style="text-align:left;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:rgba(242,242,240,0.45);padding-bottom:8px;">Item</th>
            <th style="text-align:center;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:rgba(242,242,240,0.45);padding-bottom:8px;">Qty</th>
            <th style="text-align:right;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:rgba(242,242,240,0.45);padding-bottom:8px;">Price</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <table style="width:100%;border-collapse:collapse;font-size:14px;color:rgba(242,242,240,0.75);">
        <tr>
          <td style="padding:4px 0;">Subtotal</td>
          <td style="padding:4px 0;text-align:right;">${money(order.subtotalNgn)}</td>
        </tr>
        <tr>
          <td style="padding:4px 0;">${order.deliveryMethod === 'pickup' ? 'Pickup' : 'Delivery'}</td>
          <td style="padding:4px 0;text-align:right;">${
            order.deliveryFeeNgn === 0 ? 'Free' : money(order.deliveryFeeNgn)
          }</td>
        </tr>
        <tr>
          <td style="padding:10px 0 0;border-top:1px solid #2a2a2c;font-size:11px;letter-spacing:2px;text-transform:uppercase;">Total paid</td>
          <td style="padding:10px 0 0;border-top:1px solid #2a2a2c;text-align:right;font-size:20px;">${money(
            order.totalNgn,
          )}</td>
        </tr>
      </table>

      <div style="margin-top:28px;padding-top:20px;border-top:1px solid #2a2a2c;">
        <p style="margin:0 0 8px;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:rgba(242,242,240,0.45);">${
          order.deliveryMethod === 'pickup' ? 'Pickup from' : 'Delivering to'
        }</p>
        <p style="margin:0;font-size:14px;line-height:1.6;">${escape(deliveryBlock(order))}</p>
        <p style="margin:12px 0 0;font-size:13px;line-height:1.6;color:rgba(242,242,240,0.6);">${
          order.deliveryMethod === 'pickup'
            ? 'Bring your order number when you come to collect.'
            : 'We will call or message the phone number on this order when your caps go out for delivery.'
        }</p>
      </div>

      ${
        order.whatsapp
          ? `<p style="margin:24px 0 0;font-size:13px;color:rgba(242,242,240,0.6);">Questions? WhatsApp <a href="https://wa.me/234${order.whatsapp.replace(
              /^0+/,
              '',
            )}" style="color:#F2F2F0;">+234${order.whatsapp.replace(/^0+/, '')}</a></p>`
          : ''
      }
    </div>
  </body>
</html>`
}
