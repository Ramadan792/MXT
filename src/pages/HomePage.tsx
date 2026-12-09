import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SITE_ORIGIN, usePageMeta } from '../lib/seo'
import { startMusicNow } from '../lib/musicPlayback'

const SLIDES = ['/home-male.jpg', '/home-female.jpg']

/**
 * Home — a slideshow of the two picked shots, with the Shop button.
 */
export default function HomePage() {
  const [index, setIndex] = useState(0)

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
      image: `${SITE_ORIGIN}/home-male.jpg`,
      address: { '@type': 'PostalAddress', addressLocality: 'Lagos', addressCountry: 'NG' },
      currenciesAccepted: 'NGN',
    },
  })

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % SLIDES.length)
    }, 4500)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <section className="relative flex min-h-[calc(100svh-4.5rem)] items-end justify-center overflow-hidden pb-[18vh]">
      {SLIDES.map((src, i) => (
        <img
          key={src}
          src={src}
          alt=""
          aria-hidden="true"
          fetchPriority={i === 0 ? 'high' : 'low'}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${
            i === index ? 'opacity-85' : 'opacity-0'
          }`}
        />
      ))}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-mxt-black/40 via-transparent to-mxt-black/80"
      />

      <div className="relative z-10 flex max-w-sm flex-col items-center gap-7 px-6 text-center">
        <Link
          to="/shop"
          // The tap itself starts the music, so the shop page opens with sound
          // instead of waiting for a later gesture.
          onPointerDown={startMusicNow}
          onClick={startMusicNow}
          className="rounded-md border border-mxt-white/80 px-8 py-3 text-sm text-mxt-white transition-colors hover:bg-mxt-white hover:text-mxt-black"
        >
          Shop
        </Link>
      </div>
    </section>
  )
}