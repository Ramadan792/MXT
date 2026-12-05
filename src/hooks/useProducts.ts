import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { isDropVisible } from '../lib/earlyAccess'
import type { Product } from '../types/database'

type LoadState = 'loading' | 'ready' | 'error'

/**
 * Loads the active products once for a page.
 *
 * RLS makes the anon key read active rows only, but we ask for active rows
 * explicitly so the intent is obvious. Order comes from `sort_order`, which
 * the owner sets in the product desk.
 *
 * Drops with a future `opens_at` are dropped here, so a hidden drop cannot
 * appear in the shop or the catalog just because its products are active. A
 * database without the drops table simply has nothing to hide.
 */
export function useProducts() {
  const [products, setProducts] = useState<Product[]>([])
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  const reload = useCallback(() => setVersion((current) => current + 1), [])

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

      const { data: dropRows } = await client!.from('drops').select('name, opens_at')

      if (cancelled) return

      const openness = new Map<string, string | null>()
      for (const row of (dropRows ?? []) as { name: string; opens_at: string | null }[]) {
        openness.set(row.name, row.opens_at)
      }

      const rows = (data ?? []) as Product[]
      setProducts(
        openness.size === 0
          ? rows
          : rows.filter((product) => isDropVisible(product.drop_name, openness.get(product.drop_name))),
      )
      setLoadState('ready')
    }

    void loadProducts()

    return () => {
      cancelled = true
    }
  }, [version])

  return { products, loadState, errorMessage, reload }
}
