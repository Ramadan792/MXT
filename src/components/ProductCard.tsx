import { formatNaira } from '../lib/format'
import type { Product } from '../types/database'

function stockLabel(stock: number): string {
  if (stock <= 0) return 'No stock'
  if (stock === 1) return 'Only 1 left'
  return `${stock} in stock`
}

export default function ProductCard({ product }: { product: Product }) {
  const image = product.images[0]
  const soldOut = product.stock <= 0

  return (
    <article className="group flex flex-col border border-mxt-white/10 bg-mxt-white/[0.02]">
      <div className="relative aspect-[4/5] overflow-hidden bg-mxt-white/5">
        {image ? (
          <img
            src={image}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
            No image
          </div>
        )}

        {soldOut && (
          <span className="absolute inset-x-0 bottom-0 bg-mxt-red px-3 py-2 text-center font-display text-sm uppercase tracking-[0.08em]">
            sold the fuck out
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="text-sm font-medium uppercase tracking-wide">{product.name}</h3>
        <p className="text-sm text-mxt-white/60">{formatNaira(product.price_ngn)}</p>
        <p className="mt-auto pt-4 text-[10px] uppercase tracking-[0.25em] text-mxt-white/45">
          {stockLabel(product.stock)}
        </p>
      </div>
    </article>
  )
}
