import { Link } from 'react-router-dom'
import { formatNaira, hasPriceSlash } from '../lib/format'
import type { Product } from '../types/database'

/**
 * One cap on the wall.
 *
 * The photos are cut out (white studio background removed) so each cap floats
 * against the dark wall with a soft shadow and a thin lit shelf underneath.
 *
 * Sold-out pieces keep the same space but get the red placard. The label is
 * on-site only, never in titles or metadata.
 */

function stockLine(stock: number): string {
  if (stock === 1) return 'last one on the wall'
  return `${stock} on the wall`
}

export default function WallPiece({
  product,
  index,
  onQuickView,
}: {
  product: Product
  index: number
  onQuickView: (product: Product) => void
}) {
  const image = product.images[0]
  const soldOut = product.stock <= 0
  const tag = String(index + 1).padStart(2, '0')

  return (
    <figure className="group flex flex-col">
      <div className="relative">
        <div className="relative flex aspect-[4/5] items-center justify-center">
          {/* A soft dark shadow pool behind the piece — keeps the cap grounded
              without a white glow around the cut-out edges. */}
          <div
            aria-hidden="true"
            className="absolute inset-x-[6%] bottom-[8%] top-[10%] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.55),transparent_70%)] blur-xl"
          />

          {image ? (
            <Link to={`/product/${product.slug}`} className="relative block max-h-full w-full">
              <img
                src={image}
                alt={product.name}
                loading="lazy"
                className="max-h-full w-full object-contain drop-shadow-[0_20px_28px_rgba(0,0,0,0.85)] transition-transform duration-700 ease-out group-hover:-translate-y-1.5"
              />
            </Link>
          ) : (
            <span className="relative text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
              Image coming
            </span>
          )}

          <span className="absolute left-0 top-0 font-display text-xs uppercase tracking-[0.2em] text-mxt-white/45">
            {tag}
          </span>

          {soldOut && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="-rotate-3 bg-mxt-red px-4 py-2 font-display text-base uppercase tracking-[0.08em] shadow-lg sm:text-lg">
                sold the fuck out
              </span>
            </div>
          )}

          {!soldOut && (
            <button
              type="button"
              onClick={() => onQuickView(product)}
              aria-label={`Add ${product.name} to cart`}
              title="Add to cart"
              className="pointer-events-none absolute bottom-1 right-0 rounded-full bg-mxt-white p-2.5 text-mxt-black opacity-0 shadow-lg transition-all duration-300 hover:bg-mxt-red hover:text-mxt-white focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M5.2 8h13.6l-1 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8L5.2 8Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M9 8V6.8a3 3 0 0 1 6 0V8"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M12 11.5v5M9.7 14h4.6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </div>

        {/* The lit shelf under the piece. */}
        <div aria-hidden="true" className="relative">
          <div className="absolute left-1/2 top-1/2 h-10 w-[78%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,118,38,0.3),transparent_72%)] blur-md" />
          <div className="relative mx-auto h-px w-[70%] bg-gradient-to-r from-transparent via-mxt-white/40 to-transparent" />
        </div>
      </div>

      <figcaption className="mt-6 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium uppercase tracking-wide">
          <Link to={`/product/${product.slug}`} className="hover:text-mxt-red transition-colors">
            {product.name}
          </Link>
        </h3>
        <p className="shrink-0 text-sm text-mxt-white/55">
          {hasPriceSlash(product.compare_at_price_ngn) ? (
            <span className="mr-2 text-xs text-mxt-white/35 line-through">
              {formatNaira(product.compare_at_price_ngn!)}
            </span>
          ) : null}
          {formatNaira(product.price_ngn)}
        </p>
      </figcaption>

      {!soldOut && (
        <p className="mt-1 text-[10px] uppercase tracking-[0.25em] text-mxt-white/40">
          {stockLine(product.stock)}
        </p>
      )}
    </figure>
  )
}
