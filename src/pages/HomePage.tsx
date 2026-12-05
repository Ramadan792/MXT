import { Link } from 'react-router-dom'
import { SITE_ORIGIN, usePageMeta } from '../lib/seo'

/**
 * Home — one full-bleed image and the Shop button, nothing else.
 */
export default function HomePage() {
  usePageMeta({
    title: 'MXT — Limited streetwear caps from Lagos',
    description:
      'MXT drops small runs of foam-front trucker caps in Lagos, Nigeria. Shop the current drop, pay by bank transfer, and get nationwide delivery or pickup in Lagos.',
    path: '/',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: 'MXT',
      url: SITE_ORIGIN,
      logo: `${SITE_ORIGIN}/logo.webp`,
      image: `${SITE_ORIGIN}/hero.jpg`,
      address: { '@type': 'PostalAddress', addressLocality: 'Lagos', addressCountry: 'NG' },
      currenciesAccepted: 'NGN',
    },
  })

  return (
    <section className="relative flex min-h-[calc(100svh-4.5rem)] items-end justify-center overflow-hidden pb-[18vh]">
      <img
        src="/hero.jpg"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover opacity-80"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-mxt-black/40 via-transparent to-mxt-black/80"
      />

      <div className="relative z-10 flex max-w-sm flex-col items-center gap-7 px-6 text-center">
        <Link
          to="/shop"
          className="rounded-md border border-mxt-white/80 px-8 py-3 text-sm text-mxt-white transition-colors hover:bg-mxt-white hover:text-mxt-black"
        >
          Shop
        </Link>

        {/* Plain sentences, not decoration: this is what a search engine or an
            answer engine has to quote when someone asks what MXT sells. */}
        <div>
          <h1 className="font-display text-2xl uppercase leading-[1.05] tracking-[0.06em]">
            MXT — caps out of Lagos
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-mxt-white/60">
            MXT is a streetwear label in Lagos, Nigeria, making small runs of foam-front trucker
            caps. Each drop is limited, and when a cap is gone it is gone. Caps ship nationwide or
            get collected in Lagos, paid by bank transfer.
          </p>
        </div>
      </div>
    </section>
  )
}
