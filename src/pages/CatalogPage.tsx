import { Link } from 'react-router-dom'
import { useProducts } from '../hooks/useProducts'
import { DROP_BLURB, DROP_LABEL } from '../lib/drops'

/**
 * Catalog — the categorized view. Products are grouped by drop and shown as
 * full-bleed tiles, like the reference catalog. Tapping a tile opens the shop
 * filtered to that drop.
 */
export default function CatalogPage() {
  const { products, loadState, errorMessage } = useProducts()

  const dropNames = Array.from(
    new Set(products.map((product) => product.drop_name).filter(Boolean)),
  )
  const groups = dropNames.map((name) => {
    const items = products.filter((product) => product.drop_name === name)
    const type = items[0]?.drop_type ?? 'limited'
    return { name, type, items }
  })

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3 border-b border-mxt-white/10 pb-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">
            Grouped by drop
          </p>
          <h1 className="mt-2 font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
            Catalog
          </h1>
        </div>
        <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/40">
          {products.length} styles
        </p>
      </div>

      {loadState === 'loading' && (
        <p className="text-sm text-mxt-white/50">Loading the catalog…</p>
      )}

      {loadState === 'error' && (
        <div className="border border-mxt-red/40 bg-mxt-red/5 p-4 text-sm text-mxt-white/80">
          <p className="font-medium text-mxt-red">Could not load the catalog</p>
          <p className="mt-2 break-words text-mxt-white/60">{errorMessage}</p>
        </div>
      )}

      {loadState === 'ready' && (
        <div className="grid gap-4 sm:grid-cols-2">
          {groups.map((group) => {
            const cover = group.items.find((item) => item.images[0])?.images[0]
            return (
              <Link
                key={group.name}
                to={`/shop?drop=${encodeURIComponent(group.name)}`}
                className="group relative block aspect-[4/3] overflow-hidden border border-mxt-white/10 bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.06),transparent_70%)]"
              >
                {cover && (
                  <img
                    src={cover}
                    alt=""
                    className="absolute inset-0 h-full w-full object-contain p-6 drop-shadow-[0_18px_24px_rgba(0,0,0,0.85)] transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30" />

                <div className="absolute inset-0 flex flex-col justify-between p-5">
                  <span className="self-end text-lg text-mxt-white/70 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5">
                    ↗
                  </span>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/55">
                      {group.items.length} styles
                    </p>
                    <h2 className="mt-1 font-display text-3xl uppercase leading-none tracking-wide">
                      {group.name}
                    </h2>
                    <p className="mt-1 text-xs text-mxt-white/55">
                      {DROP_LABEL[group.type]} · {DROP_BLURB[group.type]}
                    </p>
                  </div>
                </div>
              </Link>
            )
          })}

          {groups.length === 0 && (
            <p className="text-sm text-mxt-white/50">No drops on the wall yet.</p>
          )}
        </div>
      )}
    </main>
  )
}
