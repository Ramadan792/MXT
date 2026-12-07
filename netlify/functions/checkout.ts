/**
 * POST /api/checkout
 *
 * Places an order and starts its payment.
 *
 * The browser may say *what* it wants to buy and *how* it wants to pay, never
 * what it costs. This function re-reads every product row, prices the bag from
 * the database, reads the delivery fees and the payment window from `settings`,
 * checks the stock is still there, writes the order and its line items, then
 * asks Paystack for the way to pay:
 *
 *   card     → a hosted card checkout URL; the browser is sent there.
 *   transfer → a temporary account number for this exact order and amount.
 *              Paystack's `charge.success` webhook confirms it when the money
 *              lands (see paystack-webhook.ts).
 *
 * Nothing is taken off the shelf here. `products.stock` is only decremented
 * when the payment is confirmed (lib/confirm.ts), so an abandoned, expired or
 * never-paid order does not eat into what is for sale.
 *
 * If Paystack is not configured or refuses, the order falls back to the old
 * fixed bank details + WhatsApp proof, so the shop can still sell.
 *
 * Required Netlify environment variables:
 *   SUPABASE_URL                 (or VITE_SUPABASE_URL)
 *   SUPABASE_SERVICE_ROLE_KEY    (server only — never expose to the browser)
 *   PAYSTACK_SECRET_KEY          (optional; without it only manual transfer works)
 */
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ownerEmail, sendMail, wrapHtml } from '../lib/brevo'
import { createCardCheckout, createTransferAccount, type TransferAccount } from '../lib/paystack'

// Netlify runs functions on Node, but this project does not pull in
// @types/node just for one file — declare the bit we use.
declare const process: { env: Record<string, string | undefined> }

type BagLine = { slug: string; qty: number }

type PaymentChoice = 'card' | 'transfer'

type ProductRow = {
  id: string
  slug: string
  name: string
  price_ngn: number
  stock: number
  is_active: boolean
  images: string[] | null
  drop_name: string | null
}

const MAX_LINES = 10
const MAX_QTY = 10

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  let body: Record<string, unknown>
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Not an object')
    }
    body = parsed as Record<string, unknown>
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }

  // ---- the bag -----------------------------------------------------------
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return json({ error: 'Your bag is empty.' }, 422)
  }

  const lines: BagLine[] = []
  for (const entry of body.items) {
    if (!entry || typeof entry !== 'object') {
      return json({ error: 'Your bag has an item we cannot read. Refresh and try again.' }, 422)
    }

    const record = entry as Record<string, unknown>
    const slug = typeof record.slug === 'string' ? record.slug.trim() : ''
    const qty = Number(record.qty)

    if (!slug || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      return json({ error: 'Your bag has an item we cannot price. Refresh the page and try again.' }, 422)
    }

    if (lines.some((line) => line.slug === slug)) continue
    lines.push({ slug, qty })
  }

  if (lines.length > MAX_LINES) {
    return json({ error: 'That is too many different caps for one order.' }, 422)
  }

  // ---- who is ordering ---------------------------------------------------
  const name = text(body.name).slice(0, 80)
  const phone = digits(body.phone)
  const email = text(body.email).toLowerCase().slice(0, 254)
  const method = body.delivery_method === 'pickup' ? 'pickup' : 'delivery'
  const payment: PaymentChoice = body.payment_method === 'card' ? 'card' : 'transfer'

  if (name.length < 2) {
    return json({ error: 'Add the name the order is for.' }, 422)
  }

  if (phone.length < 7) {
    return json({ error: 'Add a phone number we can reach you on.' }, 422)
  }

  // Paystack needs an address for the receipt, and the confirmation email is
  // where the delivery details go, so it is required now.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'Add an email address for your confirmation and delivery details.' }, 422)
  }

  const state = method === 'delivery' ? text(body.delivery_state).slice(0, 60) : ''
  const address = method === 'delivery' ? text(body.delivery_address).slice(0, 400) : ''

  if (method === 'delivery' && state.length < 2) {
    return json({ error: 'Choose the state we are delivering to.' }, 422)
  }

  if (method === 'delivery' && address.length < 8) {
    return json({ error: 'Add the full delivery address.' }, 422)
  }

  // ---- server credentials ------------------------------------------------
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const paystackKey = process.env.PAYSTACK_SECRET_KEY?.trim()
  // Only a live key can move real money. In test mode (or with no key at all)
  // we never hand out a Paystack temporary account — the customer pays straight
  // to the shop's own Sterling account below, so the money actually lands there.
  const livePaystack = !!paystackKey && paystackKey.startsWith('sk_live_')

  if (!url || !serviceKey) {
    return json({ error: 'Checkout is not connected yet.' }, 503)
  }

  if (payment === 'card' && !paystackKey) {
    return json(
      { error: 'Card payment is not switched on yet. Pay by transfer instead.' },
      503,
    )
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // ---- shop settings: fees, hold window, where to pay --------------------
  const { data: settingRows, error: settingsError } = await admin
    .from('settings')
    .select('key, value')
    .in('key', [
      'delivery_fee_local',
      'delivery_fee_other',
      'local_states',
      'reservation_minutes',
      'bank_name',
      'bank_account_number',
      'bank_account_name',
      'whatsapp',
    ])

  if (settingsError) {
    return json({ error: 'Could not read the shop settings. Try again.' }, 500)
  }

  const settings: Record<string, string> = {}
  for (const row of settingRows ?? []) {
    settings[String(row.key)] = String(row.value)
  }

  const localStates = (settings.local_states ?? 'Lagos, Ogun')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)

  const localFee = whole(settings.delivery_fee_local, 3000)
  const otherFee = whole(settings.delivery_fee_other, 6000)
  const holdMinutes = Math.min(180, Math.max(15, whole(settings.reservation_minutes, 30)))

  const isLocal = localStates.includes(state.toLowerCase())
  const deliveryFee = method === 'pickup' ? 0 : isLocal ? localFee : otherFee

  // ---- price the bag from the database ----------------------------------
  // `drop_name` is read for the early-access check. A database that has not
  // had that migration yet simply has no locked drops, so the column is
  // dropped from the query instead of failing the whole checkout.
  let productRows: unknown[] | null = null
  let productsError: { code?: string; message: string } | null = null

  const withDrop = await admin
    .from('products')
    .select('id, slug, name, price_ngn, stock, is_active, images, drop_name')
    .in('slug', lines.map((line) => line.slug))

  if (withDrop.error?.code === '42703') {
    const withoutDrop = await admin
      .from('products')
      .select('id, slug, name, price_ngn, stock, is_active, images')
      .in('slug', lines.map((line) => line.slug))
    productRows = withoutDrop.data
    productsError = withoutDrop.error
  } else {
    productRows = withDrop.data
    productsError = withDrop.error
  }

  if (productsError) {
    return json({ error: 'Could not read the store. Try again.' }, 500)
  }

  const products = ((productRows ?? []) as ProductRow[]).map((row) => ({
    ...row,
    drop_name: row.drop_name ?? null,
  }))
  const priced: { product: ProductRow; qty: number }[] = []

  for (const line of lines) {
    const product = products.find((row) => row.slug === line.slug)

    if (!product || product.is_active !== true) {
      return json(
        { error: 'One of the caps in your bag is no longer in the store. Remove it and try again.' },
        409,
      )
    }

    const stock = Number(product.stock)

    if (stock < line.qty) {
      return json(
        {
          error:
            stock <= 0
              ? `${product.name} just sold out. Remove it from your bag.`
              : `Only ${stock} of ${product.name} left. Lower the quantity and try again.`,
        },
        409,
      )
    }

    priced.push({ product, qty: line.qty })
  }

  // ---- caps held by unpaid orders -----------------------------------------
  // A transfer order holds its caps for the payment window, so two people
  // cannot transfer for the last one and leave one of them waiting on a refund.
  // The hold lives on the order (`reservation_expires_at`), never inside
  // `products.stock`: an abandoned order releases its caps by itself, and the
  // shelf only goes down when money actually lands (lib/confirm.ts).
  const reserved = await reservedQuantities(admin, priced.map((line) => line.product.id))

  for (const line of priced) {
    const held = reserved.get(line.product.id) ?? 0
    if (held === 0) continue

    const available = Number(line.product.stock) - held

    if (available < line.qty) {
      return json(
        {
          error:
            available <= 0
              ? `${line.product.name} is being held for an order that is still paying. Try again in a little while.`
              : `Only ${available} of ${line.product.name} left — another order is holding the rest. Lower the quantity and try again.`,
        },
        409,
      )
    }
  }

  // ---- early access ------------------------------------------------------
  // A drop with a future `opens_at` is not on sale yet. A code from
  // `drop_codes` opens it, and it is checked here as well as in the shop so a
  // hidden drop cannot be bought by calling this endpoint directly. A database
  // without the early-access tables simply has no locked drops.
  const dropNames = Array.from(
    new Set(priced.map((line) => line.product.drop_name).filter((name): name is string => !!name)),
  )

  if (dropNames.length > 0) {
    const { data: dropRows } = await admin
      .from('drops')
      .select('name, opens_at')
      .in('name', dropNames)

    const locked = ((dropRows ?? []) as { name: string; opens_at: string | null }[]).filter(
      (drop) => drop.opens_at && new Date(drop.opens_at).getTime() > Date.now(),
    )

    if (locked.length > 0) {
      const earlyCode =
        typeof body.early_code === 'string' ? body.early_code.trim().toUpperCase() : ''
      let unlocked = new Set<string>()

      if (earlyCode) {
        const { data: codes } = await admin
          .from('drop_codes')
          .select('drop_name')
          .eq('code', earlyCode)
        unlocked = new Set(((codes ?? []) as { drop_name: string }[]).map((row) => row.drop_name))
      }

      const stillLocked = locked.filter((drop) => !unlocked.has(drop.name))
      if (stillLocked.length > 0) {
        return json(
          {
            error: `${stillLocked[0].name} is not open yet. Enter your early-access code or come back when it drops.`,
          },
          409,
        )
      }
    }
  }

  let subtotal = 0
  for (const line of priced) {
    subtotal += Math.round(Number(line.product.price_ngn)) * line.qty
  }

  const total = subtotal + deliveryFee

  // ---- write the order ---------------------------------------------------
  // The stock check above is the only gate: the cap is taken off the shelf
  // when the money lands, not now.
  const reference = `MXT-${crypto.randomUUID()}`
  const expiresAt = new Date(Date.now() + holdMinutes * 60_000).toISOString()

  const orderRow = {
    customer_name: name,
    customer_phone: phone,
    customer_email: email,
    delivery_method: method,
    delivery_state: method === 'delivery' ? state : null,
    delivery_address: method === 'delivery' ? address : null,
    delivery_fee_ngn: deliveryFee,
    subtotal_ngn: subtotal,
    total_ngn: total,
    payment_method: payment === 'card' ? 'paystack' : 'bank_transfer',
    reservation_expires_at: expiresAt,
  }

  const firstInsert = await admin
    .from('orders')
    .insert({ ...orderRow, payment_reference: reference, payment_channel: 'manual' })
    .select('id, order_number')
    .single()

  // 42703 (Postgres) / PGRST204 (PostgREST's schema cache) both mean "that
  // column does not exist": migration 7 has not been run yet. Transfer orders
  // still place the old way; card orders cannot be matched to a payment
  // without a reference, so they are refused with a message that points at
  // transfer instead of failing at the bank page.
  const missingPaymentColumns =
    firstInsert.error?.code === '42703' || firstInsert.error?.code === 'PGRST204'

  let inserted = firstInsert
  if (missingPaymentColumns) {
    if (payment === 'card') {
      return json(
        { error: 'Card payment is not switched on yet. Pay by transfer instead.' },
        503,
      )
    }

    inserted = await admin
      .from('orders')
      .insert(orderRow)
      .select('id, order_number')
      .single()
  }

  const { data: order, error: orderError } = inserted

  if (orderError || !order) {
    return json({ error: 'Could not place the order. Try again.' }, 500)
  }

  const orderId = String(order.id)
  const orderNumber = String(order.order_number)

  // Tie the order to the account that placed it, using the token the browser
  // already holds. A guest checkout keeps working — it just has no user_id, and
  // then only the order number in that tab can find it.
  const authHeader = request.headers.get('authorization') ?? ''
  const token = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''

  if (token) {
    const { data: authUser } = await admin.auth.getUser(token)
    if (authUser?.user) {
      // A separate update so a database without migration 9 still places the
      // order: an unknown column here is logged, never fatal.
      const { error: linkError } = await admin
        .from('orders')
        .update({ user_id: authUser.user.id })
        .eq('id', orderId)

      if (linkError) {
        console.error('order was not linked to its account:', linkError.message)
      }
    }
  }

  async function abandonOrder(): Promise<void> {
    await admin.from('orders').delete().eq('id', orderId)
  }

  const { error: itemsError } = await admin.from('order_items')    .insert(
      priced.map((line) => ({
        order_id: orderId,
      product_id: line.product.id,
      quantity: line.qty,
      unit_price_ngn: Math.round(Number(line.product.price_ngn)),
    })),
  )

  if (itemsError) {
    // Deleting the order cascades to its items, so the database is left as it
    // was. No stock to give back — none was taken.
    await abandonOrder()
    return json({ error: 'Could not place the order. Try again.' }, 500)
  }

  // ---- tell the owner -----------------------------------------------------
  // On a transfer-only store an order is invisible until someone opens the
  // desk, and its hold is already running down. This is the ping. It never
  // decides whether the order stands: a failed mail must not cost a sale.
  await alertOwner({
    orderNumber,
    customerName: name,
    customerPhone: phone,
    customerEmail: email,
    method,
    state: method === 'delivery' ? state : null,
    caps: priced.map((line) => ({
      name: line.product.name,
      qty: line.qty,
      lineTotal: Math.round(Number(line.product.price_ngn)) * line.qty,
    })),
    total,
    payment,
  })

  // ---- start the payment -------------------------------------------------
  let authorizationUrl: string | null = null
  let account: TransferAccount | null = null
  let channel: 'card' | 'transfer' | 'manual' = 'manual'

  if (paystackKey && payment === 'card') {
    const started = await createCardCheckout({
      secretKey: paystackKey,
      email,
      amountNgn: total,
      reference,
      callbackUrl: `${originOf(request)}/order/${orderNumber}`,
    })

    if (!started.ok) {
      await abandonOrder()
      return json(
        { error: 'Card payment could not start. Choose bank transfer instead.' },
        502,
      )
    }

    authorizationUrl = started.data.authorization_url
    channel = 'card'
  }

  if (livePaystack && payment === 'transfer') {
    const started = await createTransferAccount({
      secretKey: paystackKey,
      email,
      amountNgn: total,
      reference,
      expiresAt,
    })

    if (started.ok) {
      account = started.data
      channel = 'transfer'
    }
    // Otherwise (Pay with Transfer not enabled on the Paystack account, or
    // Paystack is down) we keep `manual` and show the fixed bank details.
  }

  await admin
    .from('orders')
    .update({
      payment_channel: channel,
      payment_bank_name: account?.bank_name ?? null,
      payment_account_number: account?.account_number ?? null,
      payment_account_name: account?.account_name ?? null,
      payment_expires_at: account?.expires_at ?? null,
    })
    .eq('id', orderId)

  // ---- tell the customer how to pay --------------------------------------
  // The bank details only ever lived in the tab that placed the order. Close
  // it and a transfer customer had nothing to send money against. This is the
  // same details in an email, with the link back to the order page.
  if (payment !== 'card') {
    await tellCustomer({
      orderNumber,
      customerEmail: email,
      method,
      caps: priced.map((line) => ({
        name: line.product.name,
        qty: line.qty,
        lineTotal: Math.round(Number(line.product.price_ngn)) * line.qty,
      })),
      total,
      holdsUntil: expiresAt,
      bank: {
        bank_name: account?.bank_name ?? settings.bank_name ?? '',
        account_number: account?.account_number ?? settings.bank_account_number ?? '',
        account_name: account?.account_name ?? settings.bank_account_name ?? '',
      },
      orderUrl: `${originOf(request)}/order/${orderNumber}`,
      whatsapp: settings.whatsapp ?? null,
    })
  }

  return json(
    {
      ok: true,
      order: {
        order_number: orderNumber,
        status: 'awaiting_payment',
        customer_name: name,
        customer_phone: phone,
        customer_email: email,
        delivery_method: method,
        delivery_state: method === 'delivery' ? state : null,
        delivery_address: method === 'delivery' ? address : null,
        subtotal_ngn: subtotal,
        delivery_fee_ngn: deliveryFee,
        total_ngn: total,
        reservation_expires_at: expiresAt,
        items: priced.map((line) => ({
          name: line.product.name,
          qty: line.qty,
          unit_price_ngn: Math.round(Number(line.product.price_ngn)),
          image: line.product.images?.[0] ?? null,
        })),
        payment: {
          method: payment,
          channel,
          reference,
          authorization_url: authorizationUrl,
          account,
          test_mode: !livePaystack,
        },
        bank: {
          bank_name: account?.bank_name ?? settings.bank_name ?? '',
          account_number: account?.account_number ?? settings.bank_account_number ?? '',
          account_name: account?.account_name ?? settings.bank_account_name ?? '',
        },
        whatsapp: settings.whatsapp ?? null,
      },
    },
    201,
  )
}

function text(value: unknown): string {
  return String(value ?? '').trim()
}

function digits(value: unknown): string {
  return String(value ?? '')
    .replace(/\D/g, '')
    .slice(0, 15)
}

/** Read a settings value as a whole non-negative number. */
function whole(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : fallback
}

/**
 * Where to send the customer back to after paying. The browser sends its own
 * origin, which is the right answer on the live domain and on localhost; the
 * environment is the fallback when a request arrives without one.
 */
function originOf(request: Request): string {
  const origin = request.headers.get('origin')
  if (origin && /^https?:\/\//.test(origin)) return origin.replace(/\/+$/, '')

  const referer = request.headers.get('referer')
  if (referer) {
    try {
      return new URL(referer).origin
    } catch {
      // fall through
    }
  }

  return (process.env.URL ?? 'https://mxt.store').replace(/\/+$/, '')
}

/**
 * Quantity of each cap already promised to an order that is still inside its
 * transfer window. Read-only: nothing here writes to `products.stock`.
 *
 * A database without the reservation columns returns an empty map, which is
 * exactly the old behaviour.
 */
async function reservedQuantities(
  admin: SupabaseClient,
  productIds: string[],
): Promise<Map<string, number>> {
  const held = new Map<string, number>()
  if (productIds.length === 0) return held

  const { data: waiting, error } = await admin
    .from('orders')
    .select('id')
    .eq('status', 'awaiting_payment')
    .gt('reservation_expires_at', new Date().toISOString())
    .limit(200)

  if (error || !waiting) return held

  const orderIds = (waiting as { id: string }[]).map((row) => row.id)
  if (orderIds.length === 0) return held

  const { data: items } = await admin
    .from('order_items')
    .select('product_id, quantity')
    .in('order_id', orderIds)
    .in('product_id', productIds)

  for (const item of (items ?? []) as { product_id: string | null; quantity: number }[]) {
    if (!item.product_id) continue
    held.set(item.product_id, (held.get(item.product_id) ?? 0) + Number(item.quantity))
  }

  return held
}

function money(amount: number): string {
  return `\u20a6${Math.round(Number(amount)).toLocaleString('en-NG')}`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** One short mail per new order, so a transfer is never discovered late. */
async function alertOwner(order: {
  orderNumber: string
  customerName: string
  customerPhone: string
  customerEmail: string
  method: 'delivery' | 'pickup'
  state: string | null
  caps: { name: string; qty: number; lineTotal: number }[]
  total: number
  payment: PaymentChoice
}): Promise<void> {
  const caps = order.caps
    .map((cap) => `${cap.qty} \u00d7 ${cap.name} \u2014 ${money(cap.lineTotal)}`)
    .join('\n')
  const where =
    order.method === 'pickup' ? 'Pickup in Lagos' : `Delivery to ${order.state ?? 'Nigeria'}`
  const how = order.payment === 'card' ? 'Card (Paystack)' : 'Bank transfer'

  const ok = await sendMail(
    {
      to: ownerEmail(),
      subject: `New order ${order.orderNumber} \u2014 ${money(order.total)} \u2014 ${how}`,
      text: [
        `${order.orderNumber} was just placed.`,
        '',
        caps,
        '',
        `Total: ${money(order.total)}`,
        `Paying by: ${how}`,
        where,
        '',
        `Name: ${order.customerName}`,
        `Phone: ${order.customerPhone}`,
        `Email: ${order.customerEmail}`,
        '',
        'Open the desk to see it: /admin',
        '',
        'MXT',
      ].join('\n'),
      html: wrapHtml(
        'New order',
        `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:rgba(242,242,240,0.75);">
          ${escapeHtml(order.orderNumber)} was just placed${order.payment === 'card' ? '' : ' and is waiting for its transfer'}.
        </p>
        <ul style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.8;color:rgba(242,242,240,0.8);">
          ${order.caps
            .map(
              (cap) =>
                `<li>${escapeHtml(String(cap.qty))} \u00d7 ${escapeHtml(cap.name)} \u2014 ${escapeHtml(money(cap.lineTotal))}</li>`,
            )
            .join('')}
        </ul>
        <p style="margin:0 0 20px;font-size:26px;">${escapeHtml(money(order.total))}</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:rgba(242,242,240,0.75);">
          ${escapeHtml(how)} \u00b7 ${escapeHtml(where)}<br />
          ${escapeHtml(order.customerName)} \u00b7 ${escapeHtml(order.customerPhone)}<br />
          ${escapeHtml(order.customerEmail)}
        </p>`,
      ),
    },
    { apiKey: process.env.BREVO_API_KEY, from: process.env.ORDERS_FROM_EMAIL },
  )

  if (!ok) console.error('owner was not told about', order.orderNumber)
}

/**
 * The buyer's own copy of "here is how to pay".
 *
 * Sent for bank transfer, which is every order this shop takes right now. A
 * card order is skipped: Paystack's page is the payment screen and it mails its
 * own receipt. A failed mail never costs the order — it is only a reminder.
 */
async function tellCustomer(order: {
  orderNumber: string
  customerEmail: string
  method: 'delivery' | 'pickup'
  caps: { name: string; qty: number; lineTotal: number }[]
  total: number
  holdsUntil: string
  bank: { bank_name: string; account_number: string; account_name: string }
  orderUrl: string
  whatsapp: string | null
}): Promise<void> {
  if (!order.customerEmail) return

  const caps = order.caps
    .map((cap) => `${cap.qty} \u00d7 ${cap.name} \u2014 ${money(cap.lineTotal)}`)
    .join('\n')

  const until = new Date(order.holdsUntil).toLocaleTimeString('en-NG', {
    timeZone: 'Africa/Lagos',
    hour: '2-digit',
    minute: '2-digit',
  })

  const hasAccount = order.bank.account_number.trim() !== ''
  const bankName = order.bank.bank_name || 'the shop account'
  const accountName = order.bank.account_name || 'MXT'

  const dial = (order.whatsapp ?? '').replace(/\D/g, '')
  const waUrl = dial
    ? `https://wa.me/${dial.startsWith('0') ? `234${dial.slice(1)}` : dial}`
    : null

  const bankText = hasAccount
    ? [`Bank: ${bankName}`, `Account: ${order.bank.account_number}`, `Name: ${accountName}`]
    : ['The account details are on the order page below.']

  const ok = await sendMail(
    {
      to: order.customerEmail,
      subject: `Pay for ${order.orderNumber} \u2014 ${money(order.total)}`,
      text: [
        `${order.orderNumber} is in. Your caps are held until ${until}.`,
        '',
        caps,
        '',
        `Total: ${money(order.total)}`,
        '',
        `Pay by bank transfer, using ${order.orderNumber} as the description:`,
        ...bankText,
        '',
        'Your order page has the same details and confirms itself the moment the money lands:',
        order.orderUrl,
        '',
        order.method === 'pickup'
          ? 'You chose pickup in Lagos \u2014 the address comes with the confirmation email.'
          : 'Delivery details come with the confirmation email.',
        waUrl ? `Anything wrong? WhatsApp ${waUrl}` : '',
        '',
        'MXT',
      ].join('\n'),
      html: wrapHtml(
        'Pay for your caps',
        `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:rgba(242,242,240,0.75);">
          ${escapeHtml(order.orderNumber)} is in. Your caps are held until ${escapeHtml(until)}.
        </p>
        <ul style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.8;color:rgba(242,242,240,0.8);">
          ${order.caps
            .map((cap) => `<li>${escapeHtml(String(cap.qty))} \u00d7 ${escapeHtml(cap.name)}</li>`)
            .join('')}
        </ul>
        <p style="margin:0 0 20px;font-size:26px;">${escapeHtml(money(order.total))}</p>
        <p style="margin:0 0 8px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:rgba(242,242,240,0.5);">
          Transfer to
        </p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.8;color:rgba(242,242,240,0.85);">
          ${bankText.map((line) => escapeHtml(line)).join('<br />')}<br />
          Description: ${escapeHtml(order.orderNumber)}
        </p>
        <p style="margin:0 0 20px;">
          <a href="${escapeHtml(order.orderUrl)}" style="display:inline-block;background:#D6141E;color:#F2F2F0;padding:12px 22px;text-decoration:none;font-size:14px;">
            Open your order
          </a>
        </p>
        <p style="margin:0;font-size:13px;line-height:1.7;color:rgba(242,242,240,0.6);">
          ${escapeHtml(
            order.method === 'pickup'
              ? 'You chose pickup in Lagos \u2014 the address comes with the confirmation email.'
              : 'Delivery details come with the confirmation email.',
          )}
          ${waUrl ? `<br />Anything wrong? <a href="${escapeHtml(waUrl)}" style="color:#F2F2F0;">Message us on WhatsApp</a>.` : ''}
        </p>`,
      ),
    },
    { apiKey: process.env.BREVO_API_KEY, from: process.env.ORDERS_FROM_EMAIL },
  )

  if (!ok) console.error('customer was not sent payment details for', order.orderNumber)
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
