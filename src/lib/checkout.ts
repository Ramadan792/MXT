/**
 * What the checkout function answers with, plus the little store that carries
 * it to the confirmation page.
 *
 * The placed order is kept in sessionStorage rather than the URL: it holds a
 * phone number and a delivery address, and URLs get shared, screenshotted and
 * left in browser history.
 */

export type PlacedOrderItem = {
  name: string
  qty: number
  unit_price_ngn: number
  image: string | null
}

export type PlacedOrderPayment = {
  method: 'transfer'
  /** `manual` — the owner confirms the transfer at /admin. */
  channel: 'manual' | string
  reference: string
}

export type PlacedOrder = {
  order_number: string
  status: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  delivery_method: 'delivery' | 'pickup'
  delivery_state: string | null
  delivery_address: string | null
  subtotal_ngn: number
  delivery_fee_ngn: number
  total_ngn: number
  reservation_expires_at: string
  items: PlacedOrderItem[]
  /** Missing on orders placed before card/transfer payments existed. */
  payment?: PlacedOrderPayment
  bank: {
    bank_name: string
    account_number: string
    account_name: string
  }
  whatsapp: string | null
  /**
   * Where to collect. Only ever sent once the order is paid, so it is absent on
   * an order that is still waiting for its transfer.
   */
  pickup_address?: string | null
}

const orderKey = (orderNumber: string) => `mxt.order.${orderNumber}`

export function saveOrder(order: PlacedOrder): void {
  try {
    window.sessionStorage.setItem(orderKey(order.order_number), JSON.stringify(order))
  } catch {
    // Private mode: the confirmation page falls back to its generic message.
  }
}

export function readOrder(orderNumber: string): PlacedOrder | null {
  try {
    const raw = window.sessionStorage.getItem(orderKey(orderNumber))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed as PlacedOrder
  } catch {
    return null
  }
}
