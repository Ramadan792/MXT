/**
 * Marking an order paid — one place, called by both the webhook and the
 * "check my payment" button on the confirmation page.
 *
 * It is written to be safe to call twice: the status update is conditional on
 * the order still being `awaiting_payment`, so a repeated webhook or two
 * browser tabs checking at once cannot mark it twice, email twice, or take the
 * stock twice.
 *
 * This is also the only place `products.stock` goes down: checkout does not
 * hold stock while an order waits to be paid.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendOrderConfirmation, type EmailOrder } from './email'

export type ConfirmOutcome =
  | {
      ok: true
      orderNumber: string
      alreadyPaid: boolean
      emailed: boolean
      /** The cap sold out before this payment landed; the owner has to sort it. */
      stockShortfall: boolean
    }
  | { ok: false; reason: 'not_found' | 'error' }

type OrderRow = {
  id: string
  order_number: string
  status: string
  customer_name: string
  customer_email: string | null
  delivery_method: 'delivery' | 'pickup'
  delivery_state: string | null
  delivery_address: string | null
  subtotal_ngn: number
  delivery_fee_ngn: number
  total_ngn: number
  confirmation_email_sent_at: string | null
}

type ItemRow = {
  quantity: number
  unit_price_ngn: number
  products: { name: string } | { name: string }[] | null
}

export type MailConfig = {
  apiKey: string | undefined
  from: string | undefined
}

export async function confirmPaidOrder(
  admin: SupabaseClient,
  lookup: { orderNumber?: string; reference?: string },
  mail: MailConfig,
): Promise<ConfirmOutcome> {
  if (!lookup.orderNumber && !lookup.reference) {
    return { ok: false, reason: 'not_found' }
  }

  let query = admin
    .from('orders')
    .select(
      'id, order_number, status, customer_name, customer_email, delivery_method, delivery_state, delivery_address, subtotal_ngn, delivery_fee_ngn, total_ngn, confirmation_email_sent_at',
    )
    .limit(1)

  query = lookup.reference
    ? query.eq('payment_reference', lookup.reference)
    : query.eq('order_number', lookup.orderNumber as string)

  const { data, error } = await query

  if (error) return { ok: false, reason: 'error' }

  const order = (data ?? [])[0] as OrderRow | undefined
  if (!order) return { ok: false, reason: 'not_found' }

  if (order.status !== 'awaiting_payment') {
    const paid = order.status !== 'expired' && order.status !== 'cancelled'

    // A paid order whose receipt never went out — the mail key was missing, or
    // Brevo was down at the time — gets another try whenever it is looked up
    // again. The stamp means a receipt still cannot go out twice.
    const emailed =
      paid && !order.confirmation_email_sent_at
        ? await emailDeliveryDetails(admin, order, mail)
        : false

    return {
      ok: true,
      orderNumber: order.order_number,
      alreadyPaid: paid,
      emailed,
      stockShortfall: false,
    }
  }

  const paidAt = new Date().toISOString()
  const { data: updated, error: updateError } = await admin
    .from('orders')
    .update({ status: 'paid', paid_at: paidAt })
    .eq('id', order.id)
    .eq('status', 'awaiting_payment')
    .select('id')

  if (updateError) return { ok: false, reason: 'error' }

  if (!Array.isArray(updated) || updated.length === 0) {
    // Someone else confirmed it in the moment between our read and our write.
    return {
      ok: true,
      orderNumber: order.order_number,
      alreadyPaid: true,
      emailed: false,
      stockShortfall: false,
    }
  }

  const stockShortfall = await takeStock(admin, order.id)
  const emailed = await emailDeliveryDetails(admin, order, mail)

  return { ok: true, orderNumber: order.order_number, alreadyPaid: false, emailed, stockShortfall }
}

type StockLine = { product_id: string; quantity: number }

/**
 * Takes a paid order's caps off the shelf.
 *
 * Stock is not held while an order waits to be paid, so a cap can sell out in
 * another order in the meantime. Every line is a conditional update on the
 * exact stock number we just read (retried a few times), so two payments
 * landing at the same moment cannot push the count below zero.
 *
 * If a cap is gone by the time the money lands the order still stays paid —
 * the customer's money is real — and `stock_shortfall_at` is stamped so it is
 * not packed short without anyone noticing.
 */
async function takeStock(admin: SupabaseClient, orderId: string): Promise<boolean> {
  const { data, error } = await admin
    .from('order_items')
    .select('product_id, quantity')
    .eq('order_id', orderId)

  if (error) return false

  let shortfall = false

  for (const line of (data ?? []) as StockLine[]) {
    const qty = Number(line.quantity)
    const productId = String(line.product_id)
    let taken = false

    for (let attempt = 0; attempt < 5 && !taken; attempt += 1) {
      const { data: product, error: readError } = await admin
        .from('products')
        .select('stock')
        .eq('id', productId)
        .single()

      if (readError || !product) break

      const before = Number((product as { stock: number }).stock)
      if (!Number.isFinite(before) || before < qty) break

      const { data: updated, error: writeError } = await admin
        .from('products')
        .update({ stock: before - qty })
        .eq('id', productId)
        .eq('stock', before)
        .select('id')

      if (writeError) break
      if (Array.isArray(updated) && updated.length > 0) taken = true
    }

    if (!taken) shortfall = true
  }

  if (shortfall) {
    // A missing column (42703 / PGRST204) just means migration 8 has not been
    // run yet; the payment and the stock that did come off still stand.
    await admin
      .from('orders')
      .update({ stock_shortfall_at: new Date().toISOString() })
      .eq('id', orderId)
  }

  return shortfall
}

async function emailDeliveryDetails(
  admin: SupabaseClient,
  order: OrderRow,
  mail: MailConfig,
): Promise<boolean> {
  if (!mail.apiKey || !order.customer_email) return false

  const { data: itemRows } = await admin
    .from('order_items')
    .select('quantity, unit_price_ngn, products(name)')
    .eq('order_id', order.id)

  const items = ((itemRows ?? []) as ItemRow[]).map((row) => {
    const product = Array.isArray(row.products) ? row.products[0] : row.products
    return {
      name: product?.name ?? 'MXT cap',
      qty: Number(row.quantity),
      unitPriceNgn: Number(row.unit_price_ngn),
    }
  })

  const { data: settingRows } = await admin
    .from('settings')
    .select('key, value')
    .in('key', ['pickup_address', 'whatsapp'])

  const settings = new Map<string, string>()
  for (const row of (settingRows ?? []) as { key: string; value: string }[]) {
    settings.set(row.key, row.value)
  }

  const payload: EmailOrder = {
    orderNumber: order.order_number,
    customerName: order.customer_name,
    customerEmail: order.customer_email,
    deliveryMethod: order.delivery_method,
    deliveryState: order.delivery_state,
    deliveryAddress: order.delivery_address,
    subtotalNgn: Number(order.subtotal_ngn),
    deliveryFeeNgn: Number(order.delivery_fee_ngn),
    totalNgn: Number(order.total_ngn),
    items,
    pickupAddress: settings.get('pickup_address') ?? null,
    whatsapp: settings.get('whatsapp') ?? null,
  }

  const sent = await sendOrderConfirmation(payload, mail)

  if (sent) {
    await admin
      .from('orders')
      .update({ confirmation_email_sent_at: new Date().toISOString() })
      .eq('id', order.id)
  }

  return sent
}
