import { Link } from 'react-router-dom'
import { SITE_ORIGIN, usePageMeta } from '../lib/seo'

/**
 * Home — one full-bleed image and the Shop button, nothing else.
 */
export default function HomePage() {
  usePageMeta({
    title: 'MXT — Limited caps from Lagos',
    description:
      'MXT makes limited runs of foam-front trucker caps in Lagos. Small drops, delivered nationwide or collected in Lagos.',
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
      <h1 className="sr-only">MXT — limited caps from Lagos</h1>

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

      <Link
        to="/shop"
        className="relative z-10 rounded-md border border-mxt-white/80 px-8 py-3 text-sm text-mxt-white transition-colors hover:bg-mxt-white hover:text-mxt-black"
      >
        Shop
      </Link>
    </section>
  )
}
