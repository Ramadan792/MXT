import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useCart } from '../lib/cartContext'
import { formatNaira } from '../lib/format'

/**
 * The bag, sliding in from the right after an add. The footer carries the
 * subtotal and the checkout link; delivery is priced on the next page.
 */
export default function CartDrawer() {
  const { items, count, subtotal, open, setOpen, setQty, remove } = useCart()

  useEffect(() => {
    if (!open) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, setOpen])

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`}
    >
      <div
        onClick={() => setOpen(false)}
        className={`absolute inset-0 bg-black/70 transition-opacity duration-300 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <aside
        role="dialog"
        aria-label="Your bag"
        className={`absolute inset-y-0 right-0 flex w-[88%] max-w-md flex-col bg-mxt-black shadow-[0_0_60px_rgba(0,0,0,0.8)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-mxt-white/10 px-6 py-5">
          <p className="font-display text-xl uppercase tracking-wide">
            Bag {count > 0 && <span className="text-mxt-red">({count})</span>}
          </p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close bag"
            className="p-1 text-mxt-white/80 transition-colors hover:text-mxt-white"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <p className="text-sm text-mxt-white/60">Your bag is empty.</p>
            <Link
              to="/shop"
              onClick={() => setOpen(false)}
              className="rounded-full border border-mxt-white/30 px-6 py-3 text-[10px] uppercase tracking-[0.25em] transition-colors hover:border-mxt-white/70"
            >
              Shop the store
            </Link>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-mxt-white/10 overflow-y-auto px-6">
              {items.map((item) => (
                <li key={item.slug} className="flex gap-4 py-5">
                  <Link
                    to={`/product/${item.slug}`}
                    onClick={() => setOpen(false)}
                    className="h-20 w-20 shrink-0 border border-mxt-white/10 bg-mxt-white/[0.03]"
                  >
                    {item.image && (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="h-full w-full object-contain p-1.5"
                      />
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <p className="text-xs uppercase tracking-wide">{item.name}</p>
                    <p className="mt-1 text-xs text-mxt-white/55">
                      {formatNaira(item.price_ngn)}
                    </p>

                    <div className="mt-3 flex items-center gap-4">
                      <div className="flex items-center border border-mxt-white/20">
                        <button
                          type="button"
                          onClick={() => setQty(item.slug, item.qty - 1)}
                          aria-label={`Fewer ${item.name}`}
                          className="px-2.5 py-1 text-mxt-white/70 transition-colors hover:text-mxt-white"
                        >
                          −
                        </button>
                        <span className="min-w-6 text-center text-xs">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => setQty(item.slug, item.qty + 1)}
                          aria-label={`More ${item.name}`}
                          className="px-2.5 py-1 text-mxt-white/70 transition-colors hover:text-mxt-white"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => remove(item.slug)}
                        className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/40 transition-colors hover:text-mxt-red"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <p className="shrink-0 text-xs text-mxt-white/80">
                    {formatNaira(item.price_ngn * item.qty)}
                  </p>
                </li>
              ))}
            </ul>

            <div className="border-t border-mxt-white/10 px-6 py-5">
              <div className="flex items-baseline justify-between">
                <span className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/50">
                  Subtotal
                </span>
                <span className="font-display text-xl tracking-wide">
                  {formatNaira(subtotal)}
                </span>
              </div>
              <Link
                to="/checkout"
                onClick={() => setOpen(false)}
                className="mt-4 block w-full bg-mxt-red px-6 py-4 text-center font-display text-sm uppercase tracking-[0.12em] text-mxt-white transition-opacity hover:opacity-90"
              >
                Checkout
              </Link>
              <p className="mt-3 text-[10px] uppercase tracking-[0.25em] text-mxt-white/30">
                Bank transfer · Delivery or pickup
              </p>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
