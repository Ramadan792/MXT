import { useEffect, useState } from 'react'
import Header from './components/Header'
import ProductGrid from './components/ProductGrid'
import { supabase } from './lib/supabase'
import type { Product } from './types/database'

type LoadState = 'loading' | 'ready' | 'error'

export default function App() {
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
      // RLS lets the anon key read active products only — no filter needed,
      // but we ask for active rows explicitly so the intent is obvious.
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

  return (
    <div className="min-h-screen">
      <Header />

      <main className="mx-auto max-w-5xl px-4">
        {/* Hero — Stage 1 is a placeholder, the full showroom comes later. */}
        <section className="border-b border-mxt-white/10 py-12 sm:py-16">
          <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">
            Limited drop
          </p>
          <h1 className="mt-3 font-display text-5xl leading-[0.9] uppercase sm:text-7xl">
            MXT First
            <br />
            Edition
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-mxt-white/60">
            Eleven foam-front trucker snapbacks. One size. When they are gone,
            they are gone.
          </p>
          <p className="mt-4 font-display text-xl tracking-wide">₦15,000</p>
        </section>

        <section className="py-10 sm:py-14">
          <div className="mb-5 flex items-baseline justify-between">
            <h2 className="font-display text-2xl uppercase tracking-wide">The drop</h2>
            {loadState === 'ready' && (
              <span className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/40">
                {products.length} styles
              </span>
            )}
          </div>

          {loadState === 'loading' && (
            <p className="text-sm text-mxt-white/50">Loading the shelf…</p>
          )}

          {loadState === 'error' && (
            <div className="border border-mxt-red/40 bg-mxt-red/5 p-4 text-sm text-mxt-white/80">
              <p className="font-medium text-mxt-red">Could not load products</p>
              <p className="mt-2 break-words text-mxt-white/60">{errorMessage}</p>
            </div>
          )}

          {loadState === 'ready' && <ProductGrid products={products} />}
        </section>
      </main>

      <footer className="border-t border-mxt-white/10">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-6 text-[10px] uppercase tracking-[0.25em] text-mxt-white/40">
          <span>© {new Date().getFullYear()} MXT</span>
          <span>Lagos, NG</span>
        </div>
      </footer>
    </div>
  )
}
