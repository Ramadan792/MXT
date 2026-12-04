/**
 * The customer's own orders, read back from the server.
 *
 * The access token goes in the Authorization header; the function looks the
 * orders up by `user_id`, so the account is what proves ownership — an order
 * number on its own reveals nothing.
 */
import { supabase } from './supabase'
import type { PlacedOrder } from './checkout'

export type MyOrder = {
  order_number: string
  status: string
  total_ngn: number
  created_at: string
  delivery_method: 'delivery' | 'pickup'
  items: { name: string; qty: number }[]
}

export async function authHeaders(): Promise<Record<string, string>> {
  const client = supabase
  if (!client) return {}

  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  return token ? { authorization: `Bearer ${token}` } : {}
}

export async function fetchMyOrders(): Promise<MyOrder[]> {
  try {
    const response = await fetch('/api/orders', {
      headers: await authHeaders(),
      cache: 'no-store',
    })
    if (!response.ok) return []
    const data = (await response.json().catch(() => null)) as { orders?: MyOrder[] } | null
    return data?.orders ?? []
  } catch {
    return []
  }
}

export async function fetchMyOrder(orderNumber: string): Promise<PlacedOrder | null> {
  try {
    const response = await fetch(`/api/orders?number=${encodeURIComponent(orderNumber)}`, {
      headers: await authHeaders(),
      cache: 'no-store',
    })
    if (!response.ok) return null
    const data = (await response.json().catch(() => null)) as { order?: PlacedOrder } | null
    return data?.order ?? null
  } catch {
    return null
  }
}
