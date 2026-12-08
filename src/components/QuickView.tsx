import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCart } from '../lib/cartContext'
import { formatNaira, hasPriceSlash } from '../lib/format'
import type { Product } from '../types/database'

/**
 * The quick view: a small window over the shop with the photo, price and a
 * quantity, so a cap can be added without leaving the grid. The full product
 * page is one click away for anyone who wants the whole thing.
 */
export default function QuickView({
  product,
  onClose,
}: {
  product: Product | null
  onClose: () => void
}) {
  const { add } = useCart()
  const [qty, setQty] = useState(1)

  // A new product starts back at one.
  useEffect(() => {
    setQty(1)
  }, [product?.slug])

  useEffect(() => {
    if (!product) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [product, onClose])

  if (!product) return null

  const soldOut = product.stock <= 0
  const max = Math.max(1, Math.min(product.stock, 10))

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div onClick={onClose} className="absolute inset-0 bg-black/75" />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className="relative grid max-h-[90vh] w-full max-w-3xl overflow-y-auto bg-mxt-black shadow-[0_24px_80px_rgba(0,0,0,0.8)] sm:grid-cols-2"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute right-3 top-3 z-10 p-1.5 text-mxt-white/70 transition-colors hover:text-mxt-white"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>

        <div className="flex items-center justify-center p-6">
          {product.images[0] ? (
            <img
              src={product.images[0]}
              alt={product.name}
              className="max-h-[52vh] w-full object-contain drop-shadow-[0_18px_26px_rgba(0,0,0,0.8)]"
            />
          ) : (
            <span className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
              Image coming
            </span>
          )}
        </div>

        <div className="flex flex-col p-6 sm:p-8">
          <h2 className="font-display text-2xl uppercase leading-none tracking-wide sm:text-3xl">
            {product.name}
          </h2>
          <p className="mt-3 text-base text-mxt-white/80">
            {hasPriceSlash(product.compare_at_price_ngn) ? (
              <span className="mr-2 text-sm text-mxt-white/40 line-through">
                {formatNaira(product.compare_at_price_ngn!)}
              </span>
            ) : null}
            {formatNaira(product.price_ngn)}
          </p>

          {soldOut ? (
            <p className="mt-5 font-display text-sm uppercase tracking-[0.1em] text-mxt-red">
              Sold the fuck out
            </p>
          ) : (
            <>
              <div className="mt-6 flex items-center gap-4">
                <div className="flex items-center rounded-md border border-mxt-white/25">
                  <button
                    type="button"
                    onClick={() => setQty((value) => Math.max(1, value - 1))}
                    aria-label="Fewer"
                    className="px-3 py-2 text-mxt-white/70 transition-colors hover:text-mxt-white"
                  >
                    −
                  </button>
                  <span className="min-w-8 text-center text-sm">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((value) => Math.min(max, value + 1))}
                    aria-label="More"
                    className="px-3 py-2 text-mxt-white/70 transition-colors hover:text-mxt-white"
                  >
                    +
                  </button>
                </div>
                <p className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/40">
                  {product.stock === 1 ? 'Last one' : `${product.stock} left`}
                </p>
              </div>

              <div className="mt-auto space-y-3 pt-8">
                <button
                  type="button"
                  onClick={() => {
                    add(product, qty)
                    onClose()
                  }}
                  className="w-full rounded-md bg-mxt-red px-6 py-4 font-display text-sm uppercase tracking-[0.12em] text-mxt-white transition-opacity hover:opacity-90"
                >
                  Add to cart
                </button>

                <Link
                  to={`/product/${product.slug}`}
                  onClick={onClose}
                  className="block w-full rounded-md border border-mxt-white/25 px-6 py-4 text-center font-display text-sm uppercase tracking-[0.12em] transition-colors hover:border-mxt-white/60"
                >
                  View full details
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
