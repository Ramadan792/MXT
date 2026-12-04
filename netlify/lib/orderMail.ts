/**
 * Turning an order row into the shape the emails need.
 *
 * Shared by the receipt (lib/confirm.ts) and the status updates
 * (functions/admin-orders.ts) so an order reads the same in every mail. The
 * pickup address is read here only for a paid order, which is the one place it
 * is allowed to be sent.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { EmailOrder } from './email'

export const ORDER_MAIL_COLUMNS =
  'id, order_number, customer_name, customer_email, delivery_method, delivery_state, delivery_address, subtotal_ngn, delivery_fee_ngn, total_ngn, status'

type OrderRow = {
  id: string
  order_number: string
  customer_name: string
  customer_email: string | null
  delivery_method: 'delivery' | 'pickup'
  delivery_state: string | null
  delivery_address: string | null
  subtotal_ngn: number
  delivery_fee_ngn: number
  total_ngn: number
  status: string
}

type ItemRow = {
  quantity: number
  unit_price_ngn: number
  products: { name: string } | { name: string }[] | null
}

export async function loadEmailOrder(
  admin: SupabaseClient,
  orderId: string,
): Promise<EmailOrder | null> {
  const { data, error } = await admin
    .from('orders')
    .select(ORDER_MAIL_COLUMNS)
    .eq('id', orderId)
    .limit(1)

  if (error) {
    console.error('mail order read failed:', error.message)
    return null
  }

  const order = ((data ?? []) as OrderRow[])[0]
  if (!order) return null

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

  return {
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
}
