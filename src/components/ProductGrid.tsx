import { Link } from 'react-router-dom'
import { formatNaira, hasPriceSlash } from '../lib/format'
import type { Product } from '../types/database'

/**
 * The normal shop grid: every cap in an even tile, image / name / price.
 * The showroom wall is reserved for a single drop's page.
 *
 * Hovering a tile reveals a small cart button in the bottom-right corner,
 * which opens the quick view. Tapping the photo or the name opens the full
 * product page.
 *
 * The sold-out placard is on-site only, never in titles or metadata.
 */
export default function ProductGrid({
  products,
  onQuickView,
}: {
  products: Product[]
  onQuickView: (product: Product) => void
}) {
  if (products.length === 0) {
    return (
      <div className="border border-dashed border-mxt-white/15 p-10 text-center">
        <p className="font-display text-xl uppercase tracking-wide">Between drops right now</p>
        <p className="mt-2 text-sm text-mxt-white/50">
          Nothing is on sale this minute. Join the drop list below and you will hear first
          when the next run lands.
        </p>
      </div>
    )
  }

  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4">
      {products.map((product) => {
        const soldOut = product.stock <= 0

        return (
          <li key={product.id} className="group">
            <div className="relative aspect-square">
              <Link
                to={`/product/${product.slug}`}
                className="block h-full w-full"
                aria-label={product.name}
              >
                {product.images[0] ? (
                  <img
                    src={product.images[0]}
                    alt={product.name}
                    loading="lazy"
                    className="h-full w-full object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,0.7)] transition-transform duration-500 ease-out group-hover:scale-[1.05]"
                  />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
                    Image coming
                  </span>
                )}
              </Link>

              {soldOut ? (
                <span className="pointer-events-none absolute left-2 top-2 bg-mxt-red px-2 py-1 font-display text-[10px] uppercase tracking-[0.08em]">
                  sold the fuck out
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onQuickView(product)}
                  aria-label={`Add ${product.name} to cart`}
                  title="Add to cart"
                  className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-mxt-white p-2.5 text-mxt-black opacity-0 shadow-lg transition-all duration-300 hover:bg-mxt-red hover:text-mxt-white focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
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

            <h3 className="mt-3 text-xs font-medium uppercase tracking-wide transition-colors group-hover:text-mxt-red">
              <Link to={`/product/${product.slug}`}>{product.name}</Link>
            </h3>
            <p className="mt-1 text-xs text-mxt-white/55">
              {hasPriceSlash(product.compare_at_price_ngn) ? (
                <span className="mr-2 line-through text-mxt-white/35">
                  {formatNaira(product.compare_at_price_ngn!)}
                </span>
              ) : null}
              {formatNaira(product.price_ngn)}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
