import { createContext, useContext } from 'react'
import type { Product } from '../types/database'

export type CartItem = {
  slug: string
  name: string
  price_ngn: number
  image: string | null
  stock: number
  qty: number
}

export type CartValue = {
  items: CartItem[]
  count: number
  subtotal: number
  open: boolean
  setOpen: (open: boolean) => void
  /**
   * The bag button. A signed-in customer gets the bag; a guest gets the
   * sign-in prompt, because there is no bag to show them yet.
   */
  openBag: () => void
  /** True when a guest tried to add a cap and has to make an account first. */
  signInPrompt: boolean
  closeSignInPrompt: () => void
  add: (product: Product, qty?: number) => void
  setQty: (slug: string, qty: number) => void
  remove: (slug: string) => void
  clear: () => void
}

export const CartContext = createContext<CartValue | null>(null)

export function useCart(): CartValue {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart must be used inside CartProvider')
  return context
}
