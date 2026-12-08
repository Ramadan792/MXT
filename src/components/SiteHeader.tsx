import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useCart } from '../lib/cartContext'

const LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/catalog', label: 'Catalog', end: false },
  { to: '/contact', label: 'Contact', end: false },
  { to: '/account', label: 'Account', end: false },
]

/**
 * The site navbar.
 *
 * Hamburger on the left, logo dead centre, account + bag on the right — the
 * layout of the reference store. The links live inside the drawer so the bar
 * stays quiet, and the drawer slides in from the left.
 */
export default function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { pathname } = useLocation()
  const { count, openBag } = useCart()

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 8)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Any navigation closes the drawer.
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  // Escape closes it, and the page behind it does not scroll while open.
  useEffect(() => {
    if (!menuOpen) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-30 transition-colors duration-200 ${
          scrolled ? 'bg-mxt-black/50 backdrop-blur' : 'bg-transparent'
        }`}
      >
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center px-4 py-3 sm:py-4">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            className="-ml-1 justify-self-start p-1 text-mxt-white/80 transition-colors hover:text-mxt-white"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 9h16M4 15h16" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>

          <Link to="/" aria-label="MXT home" className="justify-self-center">
            <img src="/logo.webp" alt="MXT" className="h-9 w-auto sm:h-11" />
          </Link>

          <div className="flex items-center gap-4 justify-self-end sm:gap-5">
            <Link
              to="/account"
              aria-label="Account"
              className="p-1 text-mxt-white/80 transition-colors hover:text-mxt-white"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.4" />
                <path
                  d="M5 20c.9-3.4 3.7-5.2 7-5.2s6.1 1.8 7 5.2"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </Link>

            <button
              type="button"
              onClick={openBag}
              aria-label={count > 0 ? `Open bag, ${count} items` : 'Open bag'}
              className="relative p-1 text-mxt-white/80 transition-colors hover:text-mxt-white"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M5.2 8h13.6l-1 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8L5.2 8Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <path
                  d="M9 8V6.8a3 3 0 0 1 6 0V8"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>

              {count > 0 && (
                <span className="absolute -right-1 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-mxt-red px-1 text-[10px] font-medium leading-none text-mxt-white">
                  {count}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Slide-out menu. Kept mounted so the panel can animate both ways. */}
      <div
        id="site-menu"
        aria-hidden={!menuOpen}
        className={`fixed inset-0 z-50 ${menuOpen ? '' : 'pointer-events-none'}`}
      >
        <div
          onClick={() => setMenuOpen(false)}
          className={`absolute inset-0 bg-black/70 transition-opacity duration-300 ${
            menuOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <aside
          className={`absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-mxt-black px-6 pb-8 pt-4 shadow-[0_0_60px_rgba(0,0,0,0.8)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            menuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
              className="p-1 text-mxt-white/80 transition-colors hover:text-mxt-white"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>

            <img src="/logo.webp" alt="" className="h-9 w-auto" />
            <span className="w-6" aria-hidden="true" />
          </div>

          <nav className="mt-14 flex flex-col gap-7">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `font-display text-3xl uppercase tracking-wide transition-colors ${
                    isActive ? 'text-mxt-red' : 'text-mxt-white hover:text-mxt-red'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <p className="mt-auto text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
            MXT First Edition
          </p>
        </aside>
      </div>
    </>
  )
}
