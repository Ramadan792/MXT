import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { CartContext } from './cartContext'
import type { CartItem, CartValue } from './cartContext'

const STORAGE_KEY = 'mxt.cart.v1'

function readStoredCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (entry): entry is CartItem =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as CartItem).slug === 'string' &&
        typeof (entry as CartItem).price_ngn === 'number' &&
        typeof (entry as CartItem).qty === 'number',
    )
  } catch {
    return []
  }
}

/**
 * The bag.
 *
 * Items live in React state and in localStorage, so a reload keeps the bag.
 * The prices kept here are only for display: checkout sends slugs and
 * quantities, and the server prices the order from the products table.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(readStoredCart)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Private mode or a full quota: the bag just will not survive a reload.
    }
  }, [items])

  const value = useMemo<CartValue>(() => {
    const count = items.reduce((total, item) => total + item.qty, 0)
    const subtotal = items.reduce((total, item) => total + item.qty * item.price_ngn, 0)

    return {
      items,
      count,
      subtotal,
      open,
      setOpen,
      add(product, qty = 1) {
        const max = Math.min(Math.max(1, product.stock), 10)
        setItems((current) => {
          const existing = current.find((item) => item.slug === product.slug)
          if (existing) {
            return current.map((item) =>
              item.slug === product.slug
                ? { ...item, qty: Math.min(item.qty + qty, max) }
                : item,
            )
          }
          return [
            ...current,
            {
              slug: product.slug,
              name: product.name,
              price_ngn: product.price_ngn,
              image: product.images[0] ?? null,
              stock: product.stock,
              qty: Math.min(qty, max),
            },
          ]
        })
        setOpen(true)
      },
      setQty(slug, qty) {
        setItems((current) =>
          current.map((item) =>
            item.slug === slug
              ? {
                  ...item,
                  qty: Math.max(1, Math.min(qty, Math.min(Math.max(1, item.stock), 10))),
                }
              : item,
          ),
        )
      },
      remove(slug) {
        setItems((current) => current.filter((item) => item.slug !== slug))
      },
      clear() {
        setItems([])
      },
    }
  }, [items, open])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
