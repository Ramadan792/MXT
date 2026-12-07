import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { CartContext } from './cartContext'
import type { CartItem, CartValue } from './cartContext'
import { useAuth } from './authContext'
import SignInPrompt from '../components/SignInPrompt'
import type { Product } from '../types/database'

/** One key per account, so a bag never crosses between customers. */
const STORAGE_PREFIX = 'mxt.cart.v1'
/** The first version kept every bag in this one key, which leaked between accounts. */
const LEGACY_KEY = STORAGE_PREFIX

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}:${userId}`
}

function readStoredCart(userId: string | null): CartItem[] {
  if (!userId) return []

  try {
    const raw = window.localStorage.getItem(storageKey(userId))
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
 *
 * It is also stored per account, never once for the whole browser: signing out
 * empties the bag, and the next customer to sign in on the same phone starts
 * with their own.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const userId = user?.id ?? null
  /** Whose bag the items in memory belong to; null until auth has settled. */
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [items, setItems] = useState<CartItem[]>([])
  const [open, setOpen] = useState(false)
  const [signInPrompt, setSignInPrompt] = useState(false)
  const [pending, setPending] = useState<{ product: Product; qty: number } | null>(null)

  // Adopt the bag that belongs to whoever is signed in. Runs once auth settles
  // and again on every account change, so a sign-out empties the bag and a new
  // account never inherits what the last one left behind.
  useEffect(() => {
    if (loading) return

    setOwnerId(userId)
    setItems(readStoredCart(userId))
    setSignInPrompt(false)
    setOpen(false)

    try {
      window.localStorage.removeItem(LEGACY_KEY)
    } catch {
      // No storage: there is nothing left to clean up.
    }
  }, [loading, userId])

  // Write only the signed-in account's bag, and only once it has been loaded,
  // so the empty first render cannot wipe a stored bag.
  useEffect(() => {
    if (loading || !ownerId || ownerId !== userId) return

    try {
      window.localStorage.setItem(storageKey(ownerId), JSON.stringify(items))
    } catch {
      // Private mode or a full quota: the bag just will not survive a reload.
    }
  }, [items, loading, ownerId, userId])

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
      openBag() {
        if (!user) {
          setSignInPrompt(true)
          return
        }
        setOpen(true)
      },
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
      <SignInPrompt
        open={signInPrompt}
        // "Bag it" only when a cap is actually waiting to go in.
        reason={pending ? 'cap' : 'bag'}
        onClose={value.closeSignInPrompt}
      />
    </CartContext.Provider>
  )
}
