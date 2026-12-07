import { Link } from 'react-router-dom'
import { usePageMeta } from '../lib/seo'

/**
 * A real dead end instead of a silent redirect home.
 *
 * The catch-all route used to `Navigate to="/"`, so a mistyped address looked
 * like a working page with a 200 behind it. This renders an honest page and
 * marks it noindex; netlify.toml answers the same URLs with a 404 status.
 */
export default function NotFoundPage() {
  usePageMeta({
    title: 'Nothing on this wall — MXT',
    description: 'That page is not part of the MXT store.',
    path: window.location.pathname,
    noindex: true,
  })

  return (
    <main className="mx-auto max-w-xl px-4 py-20 text-center sm:py-28">
      <p className="text-[10px] uppercase tracking-[0.35em] text-mxt-red">404</p>
      <h1 className="mt-3 font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
        Nothing on this wall
      </h1>
      <p className="mt-4 text-sm leading-relaxed text-mxt-white/55">
        That address is not a page here. The caps are, though.
      </p>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          to="/shop"
          className="rounded-full bg-mxt-white px-7 py-3 text-sm font-medium text-mxt-black transition-opacity hover:opacity-85"
        >
          Shop the caps
        </Link>
        <Link
          to="/"
          className="rounded-full border border-mxt-white/25 px-7 py-3 text-sm transition-colors hover:border-mxt-white/60"
        >
          Back home
        </Link>
      </div>

      <p className="mt-10 text-[10px] uppercase tracking-[0.25em] text-mxt-white/30">
        Looking for an order? Try{' '}
        <Link to="/track" className="underline-offset-4 hover:text-mxt-white hover:underline">
          tracking it
        </Link>
      </p>
    </main>
  )
}
