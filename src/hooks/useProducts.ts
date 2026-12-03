import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Product } from '../types/database'

type LoadState = 'loading' | 'ready' | 'error'

/**
 * Loads the active products once for a page.
 *
 * RLS makes the anon key read active rows only, but we ask for active rows
 * explicitly so the intent is obvious. Order comes from `sort_order`, which
 * the owner sets in the Supabase table editor.
 */
export function useProducts() {
  const [products, setProducts] = useState<Product[]>([])
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    const client = supabase

    if (!client) {
      setLoadState('error')
      setErrorMessage(
        'Supabase is not configured. Copy .env.example to .env and fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
      )
      return
    }

    let cancelled = false

    async function loadProducts() {
      const { data, error } = await client!
        .from('products')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true })

      if (cancelled) return

      if (error) {
        setErrorMessage(error.message)
        setLoadState('error')
        return
      }

      setProducts(data ?? [])
      setLoadState('ready')
    }

    void loadProducts()

    return () => {
      cancelled = true
    }
  }, [])

  return { products, loadState, errorMessage }
}
