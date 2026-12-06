import { useState } from 'react'
import { Link } from 'react-router-dom'
import { POLICIES, policyPath } from '../lib/policies'

type Status = 'idle' | 'sending' | 'done' | 'error'

/**
 * Site footer — drop-list email field on the right, "Terms and Policies"
 * with a hover/focus menu on the left, socials bottom-right.
 */
export default function SiteFooter() {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [message, setMessage] = useState('')
  const [policiesOpen, setPoliciesOpen] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status === 'sending') return

    const value = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setStatus('error')
      setMessage('Enter a valid email address.')
      return
    }

    setStatus('sending')
    setMessage('')

    try {
      const response = await fetch('/api/email-signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: value }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }

      if (!response.ok) {
        throw new Error(data.error ?? 'Could not save your email. Try again.')
      }

      setStatus('done')
      setMessage("You're on the list.")
      setEmail('')
    } catch (error) {
      setStatus('error')
      setMessage(
        error instanceof Error ? error.message : 'Could not save your email. Try again.',
      )
    }
  }

  return (
    <footer className="border-t border-mxt-white/10">
      <div className="mx-auto max-w-6xl px-4 pb-6 pt-10 sm:pt-14">
        <div className="flex flex-wrap items-start justify-between gap-10">
          <div className="w-full max-w-md">
            <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/45">
              Join the drop list
            </p>
            <p className="mt-2 text-xs leading-relaxed text-mxt-white/50">
              First look at every drop, before it goes public.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 w-full">
            <div className="flex items-center gap-4 rounded-full border border-mxt-white/25 px-6 py-3.5 transition-colors focus-within:border-mxt-white/60">
              <label htmlFor="drop-list-email" className="sr-only">
                Email address
              </label>
              <input
                id="drop-list-email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (status !== 'sending') {
                    setStatus('idle')
                    setMessage('')
                  }
                }}
                placeholder="EMAIL ADDRESS"
                autoComplete="email"
                className="w-full bg-transparent text-[10px] uppercase tracking-[0.2em] text-mxt-white placeholder:text-mxt-white/40 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Join the drop list"
                disabled={status === 'sending'}
                className="p-1 text-mxt-white/70 transition-colors hover:text-mxt-white disabled:opacity-40"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4 12h15m-6-6 6 6-6 6"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>

            <p
              className={`mt-2 min-h-4 text-[10px] uppercase tracking-[0.2em] ${
                status === 'error' ? 'text-mxt-red' : 'text-mxt-white/45'
              }`}
              role="status"
            >
              {message}
            </p>
            </form>

            <div className="relative mt-10">
            <Link
              to="/track"
              className="mb-3 block text-xs text-mxt-white/70 transition-colors hover:text-mxt-white"
            >
              Track your order
            </Link>

            <div
              onMouseEnter={() => setPoliciesOpen(true)}
              onMouseLeave={() => setPoliciesOpen(false)}
              className="group"
            >
              <button
                type="button"
                aria-expanded={policiesOpen}
                aria-controls="policy-menu"
                onClick={() => setPoliciesOpen((open) => !open)}
                className="text-xs text-mxt-white/70 transition-colors group-hover:text-mxt-white"
              >
                Terms and Policies
              </button>

              <div
                id="policy-menu"
                className={`absolute bottom-full left-0 mb-3 w-44 rounded-md bg-mxt-white p-2 text-mxt-black shadow-xl transition-all duration-200 ${
                  policiesOpen
                    ? 'visible translate-y-0 opacity-100'
                    : 'invisible translate-y-1 opacity-0'
                }`}
              >
                {POLICIES.map((policy) => (
                  <Link
                    key={policy.slug}
                    to={policyPath(policy.slug)}
                    onClick={() => setPoliciesOpen(false)}
                    className="block rounded px-3 py-2 text-xs text-mxt-black/80 transition-colors hover:bg-black/5 hover:text-mxt-black"
                  >
                    {policy.title.replace(' Policy', ' policy')}
                  </Link>
                ))}
              </div>
            </div>

              <p className="mt-3 text-[10px] uppercase tracking-[0.2em] text-mxt-white/25">
                © {new Date().getFullYear()} MXT
              </p>
            </div>
          </div>

          <div className="flex items-center gap-5 pb-1 text-mxt-white/60">
            <a
              href="https://www.instagram.com"
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
              className="transition-colors hover:text-mxt-white"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect
                  x="3.5"
                  y="3.5"
                  width="17"
                  height="17"
                  rx="5"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.4" />
                <circle cx="17.2" cy="6.8" r="1" fill="currentColor" />
              </svg>
            </a>

            <a
              href="https://www.tiktok.com"
              target="_blank"
              rel="noreferrer"
              aria-label="TikTok"
              className="transition-colors hover:text-mxt-white"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M14 4v9.5a3.5 3.5 0 1 1-3.5-3.5"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M14 6.2c.6 1.5 1.9 2.6 3.6 2.8"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </a>

            <Link
              to="/contact"
              aria-label="WhatsApp"
              className="transition-colors hover:text-mxt-white"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4.5 19.5 5.7 16A7.6 7.6 0 1 1 8.6 18.9l-4.1.6Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <path
                  d="M9.5 9.2c.2 1 .8 2 1.6 2.7.7.7 1.6 1.2 2.5 1.4l.8-1.1 1.4.6-.3 1.4c-1.3.5-2.9-.1-4.3-1.4-1.4-1.3-2.1-2.8-1.7-4.1l1.4-.2.6 1.4-.9.8Z"
                  fill="currentColor"
                />
              </svg>
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
