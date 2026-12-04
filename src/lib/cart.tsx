import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { CartContext } from './cartContext'
import type { CartItem, CartValue } from './cartContext'
import { useAuth } from './authContext'
import SignInPrompt from '../components/SignInPrompt'
import type { Product } from '../types/database'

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
 *
 * A bag belongs to an account. A guest who taps "add" does not get the item:
 * they get the sign-up prompt, and the cap they clicked is remembered here and
 * dropped in as soon as a session appears.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [items, setItems] = useState<CartItem[]>(readStoredCart)
  const [open, setOpen] = useState(false)
  const [signInPrompt, setSignInPrompt] = useState(false)
  const [pending, setPending] = useState<{ product: Product; qty: number } | null>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Private mode or a full quota: the bag just will not survive a reload.
    }
  }, [items])

  const insert = useCallback((product: Product, qty = 1) => {
    const max = Math.min(Math.max(1, product.stock), 10)
    setItems((current) => {
      const existing = current.find((item) => item.slug === product.slug)
      if (existing) {
        return current.map((item) =>
          item.slug === product.slug ? { ...item, qty: Math.min(item.qty + qty, max) } : item,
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
  }, [])

  // The moment they sign up or in, the cap they clicked joins the bag.
  useEffect(() => {
    if (!user || !pending) return
    insert(pending.product, pending.qty)
    setPending(null)
    setSignInPrompt(false)
  }, [user, pending, insert])

  const value = useMemo<CartValue>(() => {
    const count = items.reduce((total, item) => total + item.qty, 0)
    const subtotal = items.reduce((total, item) => total + item.qty * item.price_ngn, 0)

    return {
      items,
      count,
      subtotal,
      open,
      setOpen,
      signInPrompt,
      closeSignInPrompt() {
        setSignInPrompt(false)
        setPending(null)
      },
      add(product, qty = 1) {
        if (!user) {
          setPending({ product, qty })
          setSignInPrompt(true)
          return
        }
        insert(product, qty)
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
  }, [items, open, signInPrompt, user, insert])

  return (
    <CartContext.Provider value={value}>
      {children}
      <SignInPrompt open={signInPrompt} onClose={value.closeSignInPrompt} />
    </CartContext.Provider>
  )
}
