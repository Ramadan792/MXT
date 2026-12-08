import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useCart } from '../lib/cartContext'
import type { Product } from '../types/database'
import { formatNaira, hasPriceSlash } from '../lib/format'
import { isDropVisible } from '../lib/earlyAccess'
import { trackEvent } from '../lib/track'
import { SITE_ORIGIN, usePageMeta } from '../lib/seo'
import NotifyMe from '../components/NotifyMe'
import Reviews from '../components/Reviews'

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>()
  const { add } = useCart()
  const [product, setProduct] = useState<Product | null>(null)
  const [activeImage, setActiveImage] = useState(0)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [shareNote, setShareNote] = useState('')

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

      // A drop with a future opening time stays closed even if someone has the
      // direct link. The order endpoint checks this again.
      if (data.drop_name) {
        const { data: dropRows } = await client!
          .from('drops')
          .select('name, opens_at')
          .eq('name', data.drop_name)
          .limit(1)

        const drop = (dropRows ?? [])[0] as { name: string; opens_at: string | null } | undefined

        if (cancelled) return
        if (drop && !isDropVisible(drop.name, drop.opens_at)) {
          setErrorMessage(`The ${drop.name} drop is not open yet.`)
          setLoadState('error')
          return
        }
      }

      setProduct(data)
      setActiveImage(0)
      setLoadState('ready')
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [slug])

  useEffect(() => {
    if (!product) return
    trackEvent('view_product', { slug: product.slug, drop: product.drop_name })
  }, [product])

  const soldOut = Boolean(product) && product!.stock <= 0

  /** The address this page was actually reached on, without its query string. */
  function shareUrl(): string {
    return window.location.href.split(/[?#]/)[0]
  }

  function copyLink(): void {
    void navigator.clipboard
      ?.writeText(shareUrl())
      .then(() => setShareNote('Link copied.'))
      .catch(() => setShareNote('Could not copy the link.'))
  }

  const jsonLd = useMemo(() => {
    if (!product) return null
    return {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      // Schema.org wants absolute URLs; the catalogue stores paths like /wall/x.webp.
      image: product.images.map((src) =>
        /^https?:/i.test(src) ? src : `${SITE_ORIGIN}${src.startsWith('/') ? '' : '/'}${src}`,
      ),
      description: `${product.name} is a foam-front trucker cap from the ${product.drop_name} drop, made in small numbers in Lagos, Nigeria.`,
      brand: { '@type': 'Brand', name: 'MXT' },
      offers: {
        '@type': 'Offer',
        url: `${SITE_ORIGIN}/product/${product.slug}`,
        priceCurrency: 'NGN',
        price: product.price_ngn,
        availability:
          product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
    }
  }, [product])

  usePageMeta({
    title: product ? `${product.name} cap — MXT Lagos` : 'MXT caps',
    description: product
      ? `${product.name} is a foam-front trucker cap from the ${product.drop_name} drop. ${formatNaira(product.price_ngn)}. Delivered nationwide in Nigeria or collected in Lagos.`
      : undefined,
    path: `/product/${slug ?? ''}`,
    image: product?.images?.[0],
    type: 'product',
    noindex: loadState === 'error',
    jsonLd,
  })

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
          <Link
            to="/shop"
            className="mt-4 inline-block text-[10px] uppercase tracking-[0.25em] text-mxt-white/60 underline-offset-4 hover:text-mxt-white hover:underline"
          >
            See what is on the wall
          </Link>
        </div>
      )}

      {loadState === 'ready' && product && (
        <div className="mt-8 grid gap-10 sm:grid-cols-2 sm:gap-16">
          <div>
            <div className="flex items-center justify-center">
              {product.images[activeImage] ? (
                <img
                  src={product.images[activeImage]}
                  alt={product.name}
                  className="max-h-[70vh] w-full object-contain drop-shadow-[0_24px_32px_rgba(0,0,0,0.85)]"
                />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center border border-dashed border-mxt-white/15 text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
                  Image coming
                </div>
              )}
            </div>

            {product.images.length > 1 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {product.images.map((image, index) => (
                  <li key={image}>
                    <button
                      type="button"
                      onClick={() => setActiveImage(index)}
                      aria-label={`Photo ${index + 1}`}
                      aria-pressed={index === activeImage}
                      className={`h-16 w-16 border transition-colors ${
                        index === activeImage
                          ? 'border-mxt-white'
                          : 'border-mxt-white/15 hover:border-mxt-white/50'
                      }`}
                    >
                      <img src={image} alt="" className="h-full w-full object-contain p-1" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col justify-center">
            <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">
              {product.drop_name}
            </p>
            <h1 className="mt-3 font-display text-4xl uppercase leading-[0.9] sm:text-5xl">
              {product.name}
            </h1>
            <p className="mt-5 font-display text-3xl tracking-wide">
              {hasPriceSlash(product.compare_at_price_ngn) ? (
                <span className="mr-3 text-xl text-mxt-white/40 line-through">
                  {formatNaira(product.compare_at_price_ngn!)}
                </span>
              ) : null}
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
                disabled={soldOut}
                onClick={() => {
                  add(product)
                  trackEvent('add_to_cart', { slug: product.slug, drop: product.drop_name })
                }}
                className="w-full bg-mxt-red px-6 py-4 font-display text-base uppercase tracking-[0.12em] text-mxt-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
              >
                {soldOut ? 'Sold the fuck out' : 'Add to cart'}
              </button>
              <p className="mt-3 text-[10px] uppercase tracking-[0.25em] text-mxt-white/30">
                Bank transfer · Delivery or pickup
              </p>

              <div className="mt-6 flex flex-wrap gap-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `${product.name} — MXT. ${shareUrl()}`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="border border-mxt-white/25 px-4 py-2.5 text-[10px] uppercase tracking-[0.18em] transition-colors hover:border-mxt-white/60"
                >
                  Share on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={copyLink}
                  className="border border-mxt-white/25 px-4 py-2.5 text-[10px] uppercase tracking-[0.18em] transition-colors hover:border-mxt-white/60"
                >
                  Copy link
                </button>
              </div>
              {shareNote && (
                <p
                  role="status"
                  className="mt-2 text-[10px] uppercase tracking-[0.15em] text-mxt-white/45"
                >
                  {shareNote}
                </p>
              )}

              {soldOut && <NotifyMe slug={product.slug} name={product.name} />}
            </div>
          </div>
        </div>
      )}

      {loadState === 'ready' && product && <Reviews slug={product.slug} name={product.name} />}
    </main>
  )
}
