import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ProductGrid from '../components/ProductGrid'
import QuickView from '../components/QuickView'
import ShowroomWall from '../components/ShowroomWall'
import { useProducts } from '../hooks/useProducts'
import { usePageMeta } from '../lib/seo'
import { trackEvent } from '../lib/track'
import type { Product } from '../types/database'

/**
 * Shop — the whole store in a normal grid, no drop labels.
 *
 * The showroom wall is only used when a specific drop is opened from the
 * catalog (`?drop=…`), so the styled view never leaks into the store.
 */
export default function ShopPage() {
  const { products, loadState, errorMessage } = useProducts()
  const [params] = useSearchParams()
  const [quickView, setQuickView] = useState<Product | null>(null)
  const drop = params.get('drop')
  const activeDrop = drop ? decodeURIComponent(drop) : null

  const list = activeDrop
    ? products.filter((product) => product.drop_name === activeDrop)
    : products

  usePageMeta({
    title: activeDrop ? `${activeDrop} — MXT` : 'The store — MXT',
    description: activeDrop
      ? `Every cap in ${activeDrop}. Limited runs from Lagos.`
      : 'Foam-front trucker caps from Lagos. Limited runs, delivered or collected.',
    path: activeDrop ? `/shop?drop=${encodeURIComponent(activeDrop)}` : '/shop',
  })

  useEffect(() => {
    trackEvent('view_shop', { drop: activeDrop })
  }, [activeDrop])

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <div className="mb-8 border-b border-mxt-white/10 pb-4">
        {activeDrop && (
          <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">
            {activeDrop}
          </p>
        )}
        <h1
          className={`font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl ${
            activeDrop ? 'mt-2' : ''
          }`}
        >
          MXT Store
        </h1>
      </div>

      {loadState === 'loading' && (
        <p className="text-sm text-mxt-white/50">Loading the store…</p>
      )}

      {loadState === 'error' && (
        <div className="border border-mxt-red/40 bg-mxt-red/5 p-4 text-sm text-mxt-white/80">
          <p className="font-medium text-mxt-red">Could not load products</p>
          <p className="mt-2 break-words text-mxt-white/60">{errorMessage}</p>
        </div>
      )}

      {loadState === 'ready' &&
        (activeDrop ? (
          <div className="wall-surface">
            <ShowroomWall products={list} onQuickView={setQuickView} />
          </div>
        ) : (
          <ProductGrid products={list} onQuickView={setQuickView} />
        ))}

      <QuickView product={quickView} onClose={() => setQuickView(null)} />
    </main>
  )
}
