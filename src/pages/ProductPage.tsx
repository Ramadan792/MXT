import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useCart } from '../lib/cartContext'
import type { Product } from '../types/database'
import { formatNaira } from '../lib/format'

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>()
  const { add } = useCart()
  const [product, setProduct] = useState<Product | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client || !slug) {
      setLoadState('error')
      setErrorMessage('Could not load this product.')
      return
    }

    let cancelled = false
    async function load() {
      const { data, error } = await client!
        .from('products')
        .select('*')
        .eq('slug', slug as string)
        .eq('is_active', true)
        .maybeSingle()

      if (cancelled) return
      if (error) {
        setErrorMessage(error.message)
        setLoadState('error')
        return
      }
      if (!data) {
        setErrorMessage('This cap is not on the wall.')
        setLoadState('error')
        return
      }
      setProduct(data)
      setLoadState('ready')
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [slug])

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
      <Link
        to="/shop"
        className="inline-block text-[10px] uppercase tracking-[0.3em] text-mxt-white/40 hover:text-mxt-white"
      >
        ← Back to the shop
      </Link>

      {loadState === 'loading' && (
        <p className="mt-8 text-sm text-mxt-white/50">Loading…</p>
      )}

      {loadState === 'error' && (
        <div className="mt-8 border border-mxt-red/40 bg-mxt-red/5 p-4 text-sm text-mxt-white/80">
          <p className="font-medium text-mxt-red">Could not load this cap</p>
          <p className="mt-2 break-words text-mxt-white/60">{errorMessage}</p>
        </div>
      )}

      {loadState === 'ready' && product && (
        <div className="mt-8 grid gap-10 sm:grid-cols-2 sm:gap-16">
          <div className="flex items-center justify-center">
            {product.images[0] ? (
              <img
                src={product.images[0]}
                alt={product.name}
                className="max-h-[70vh] w-full object-contain drop-shadow-[0_24px_32px_rgba(0,0,0,0.85)]"
              />
            ) : (
              <div className="flex aspect-square w-full items-center justify-center border border-dashed border-mxt-white/15 text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
                Image coming
              </div>
            )}
          </div>

          <div className="flex flex-col justify-center">
            <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">
              {product.drop_type === 'limited' ? 'Limited drop' : 'Restockable'}
            </p>
            <h1 className="mt-3 font-display text-4xl uppercase leading-[0.9] sm:text-5xl">
              {product.name}
            </h1>
            <p className="mt-5 font-display text-3xl tracking-wide">
              {formatNaira(product.price_ngn)}
            </p>

            <p className="mt-3 text-[10px] uppercase tracking-[0.25em] text-mxt-white/40">
              {product.stock === 1
                ? 'Last one on the wall'
                : product.stock <= 0
                  ? 'Sold the fuck out'
                  : `${product.stock} on the wall`}
            </p>

            <p className="mt-6 max-w-md text-sm leading-relaxed text-mxt-white/60">
              Foam-front trucker snapback. When it is gone, it is gone.
            </p>

            <div className="mt-8">
              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={() => add(product)}
                className="w-full bg-mxt-red px-6 py-4 font-display text-base uppercase tracking-[0.12em] text-mxt-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
              >
                {product.stock <= 0 ? 'Sold the fuck out' : 'Add to cart'}
              </button>
              <p className="mt-3 text-[10px] uppercase tracking-[0.25em] text-mxt-white/30">
                Bank transfer · Delivery or pickup
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
