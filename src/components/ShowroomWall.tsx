import type { Product } from '../types/database'
import WallPiece from './WallPiece'

/**
 * The showroom wall.
 *
 * One wall, every cap on it, staggered at three heights so it reads like
 * physical stock hung up rather than a uniform product listing. Order comes
 * from `sort_order` in the database, so the owner controls the wall by
 * dragging rows in the Supabase table editor.
 */

/** Uneven heights per column, so the wall does not look machine-aligned. */
function stagger(index: number): string {
  if (index % 3 === 1) return 'sm:mt-12'
  if (index % 3 === 2) return 'sm:mt-5'
  return ''
}

export default function ShowroomWall({
  products,
  onQuickView,
}: {
  products: Product[]
  onQuickView: (product: Product) => void
}) {
  if (products.length === 0) {
    return (
      <div className="border border-dashed border-mxt-white/15 p-10 text-center">
        <p className="font-display text-xl uppercase tracking-wide">The wall is empty</p>
        <p className="mt-2 text-sm text-mxt-white/50">
          Every cap in this drop has sold. Join the drop list below and you will hear about
          the next run first.
        </p>
      </div>
    )
  }

  const piecesLeft = products.reduce((total, product) => total + product.stock, 0)
  const soldOutCount = products.filter((product) => product.stock <= 0).length

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3 border-b border-mxt-white/10 pb-4">
        <div>
          <h2 className="font-display text-3xl uppercase leading-none tracking-wide sm:text-4xl">
            On the wall
          </h2>
          <p className="mt-2 text-[10px] uppercase tracking-[0.3em] text-mxt-white/40">
            {products.length} styles · {piecesLeft} pieces left
            {soldOutCount > 0 ? ` · ${soldOutCount} gone` : ''}
          </p>
        </div>
        <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
          No restock
        </p>
      </div>

      <ul className="grid grid-cols-2 gap-x-6 gap-y-14 sm:gap-x-10 sm:gap-y-20 lg:grid-cols-3">
        {products.map((product, index) => (
          <li key={product.id} className={stagger(index)}>
            <WallPiece product={product} index={index} onQuickView={onQuickView} />
          </li>
        ))}
      </ul>
    </div>
  )
}
