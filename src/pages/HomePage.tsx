import { Link } from 'react-router-dom'

/**
 * Home — one full-bleed image and the Shop button, nothing else.
 */
export default function HomePage() {
  return (
    <section className="relative flex min-h-[calc(100svh-4.5rem)] items-end justify-center overflow-hidden pb-[18vh]">
      <h1 className="sr-only">MXT First Edition</h1>

      <img
        src="/hero.jpg"
        alt=""
        aria-hidden="true"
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
