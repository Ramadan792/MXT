import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { displayNameOf, readableAuthError as readableError, useAuth } from '../lib/authContext'
import { formatNaira } from '../lib/format'
import { fetchMyOrders } from '../lib/ordersApi'
import type { MyOrder } from '../lib/ordersApi'
import { statusLabel } from '../lib/orderStatus'
import { usePageMeta } from '../lib/seo'

const fieldClass =
  'w-full rounded-md border border-mxt-white/15 bg-transparent px-4 py-3.5 text-sm text-mxt-white placeholder:text-mxt-white/40 transition-colors focus:border-mxt-white/50 focus:outline-none'

/**
 * Account — sign up or sign in, then the profile.
 *
 * Accounts come from Supabase auth: Google in one click, or email and
 * password. Nothing about a customer's bag or orders is stored here; the page
 * shows who they are and lets them change the name shown on it.
 */
export default function AccountPage() {
  usePageMeta({
    title: 'Your account — MXT',
    description: 'Sign in to MXT to see your orders and the name on them.',
    path: '/account',
    noindex: true,
  })

  const {
    user,
    loading,
    configured,
    signInWithGoogle,
    signInWithPassword,
    signUpWithPassword,
    signOut,
    updateName,
  } = useAuth()

  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [nameDraft, setNameDraft] = useState('')
  const [nameNotice, setNameNotice] = useState('')

  const [orders, setOrders] = useState<MyOrder[]>([])
  const [ordersLoading, setOrdersLoading] = useState(true)

  useEffect(() => {
    if (!user) {
      setOrders([])
      setOrdersLoading(false)
      return
    }

    let cancelled = false
    setOrdersLoading(true)

    void fetchMyOrders().then((list) => {
      if (cancelled) return
      setOrders(list)
      setOrdersLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [user])

  // Google hands failures back in the URL fragment, not to our call.
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const query = new URLSearchParams(window.location.search)
    const description = hash.get('error_description') ?? query.get('error_description')
    if (description) {
      setError(readableError(description))
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  useEffect(() => {
    setNameDraft(user ? displayNameOf(user) : '')
  }, [user])

  async function handleGoogle() {
    setError('')
    setNotice('')
    setBusy(true)
    const message = await signInWithGoogle()
    setBusy(false)
    if (message) setError(readableError(message))
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')

    const email = form.email.trim()
    if (!email || !form.password) {
      setError('Email and password are both needed.')
      return
    }

    setBusy(true)

    if (mode === 'signin') {
      const message = await signInWithPassword(email, form.password)
      setBusy(false)
      if (message) setError(readableError(message))
      return
    }

    if (!form.name.trim()) {
      setBusy(false)
      setError('Add the name you want on your profile.')
      return
    }
    if (form.password.length < 8) {
      setBusy(false)
      setError('Use at least 8 characters for the password.')
      return
    }

    const result = await signUpWithPassword(form.name.trim(), email, form.password)
    setBusy(false)
    if (result.error) {
      setError(readableError(result.error))
      return
    }
    if (result.needsConfirmation) {
      setMode('signin')
      setForm({ name: '', email, password: '' })
      setNotice(`Account created. Open the link we sent to ${email}, then sign in.`)
    }
  }

  async function handleNameSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNameNotice('')
    setError('')

    const name = nameDraft.trim()
    if (!name) {
      setError('A name cannot be empty.')
      return
    }

    setBusy(true)
    const message = await updateName(name)
    setBusy(false)
    if (message) {
      setError(readableError(message))
      return
    }
    setNameNotice('Name saved.')
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/40">Opening your account</p>
      </main>
    )
  }

  if (!configured) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-4xl uppercase tracking-wide">Account</h1>
        <p className="mt-4 text-sm text-mxt-white/60">
          Accounts are not connected yet. Try again once the shop is live.
        </p>
      </main>
    )
  }

  if (user) {
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>
    const avatar = typeof meta.avatar_url === 'string' ? meta.avatar_url : null
    const provider = user.app_metadata?.provider === 'google' ? 'Google' : 'Email and password'
    const joined = new Date(user.created_at).toLocaleDateString('en-NG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    const initial = displayNameOf(user).charAt(0).toUpperCase()

    return (
      <main className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
        <h1 className="text-center font-display text-5xl uppercase leading-none tracking-wide sm:text-6xl">
          Account
        </h1>

        <section className="mt-10 rounded-lg border border-mxt-white/12 p-6 sm:p-8">
          <div className="flex items-center gap-4">
            {avatar ? (
              <img
                src={avatar}
                alt=""
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-full object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-mxt-red font-display text-2xl text-mxt-white"
              >
                {initial}
              </span>
            )}

            <div className="min-w-0">
              <p className="truncate font-display text-2xl uppercase tracking-wide">
                {displayNameOf(user)}
              </p>
              <p className="truncate text-xs text-mxt-white/50">{user.email}</p>
            </div>
          </div>

          <dl className="mt-7 space-y-3 border-t border-mxt-white/10 pt-6 text-xs">
            <div className="flex justify-between gap-4">
              <dt className="uppercase tracking-[0.2em] text-mxt-white/40">Signed up with</dt>
              <dd className="text-mxt-white/80">{provider}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="uppercase tracking-[0.2em] text-mxt-white/40">Member since</dt>
              <dd className="text-mxt-white/80">{joined}</dd>
            </div>
          </dl>

          <form onSubmit={handleNameSave} className="mt-7 border-t border-mxt-white/10 pt-6">
            <label htmlFor="account-name" className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/40">
              Display name
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <input
                id="account-name"
                name="display-name"
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                autoComplete="name"
                className={fieldClass}
              />
              <button
                type="submit"
                disabled={busy || nameDraft.trim() === displayNameOf(user)}
                className="shrink-0 rounded-full bg-mxt-white px-6 py-3 text-sm font-medium text-mxt-black transition-opacity hover:opacity-85 disabled:opacity-40"
              >
                Save
              </button>
            </div>
            {nameNotice && <p className="mt-2 text-xs text-mxt-white/50">{nameNotice}</p>}
          </form>
        </section>

        <section className="mt-6 rounded-lg border border-mxt-white/12 p-6 sm:p-8">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-sm uppercase tracking-[0.2em]">Your orders</h2>
            {orders.length > 0 && (
              <span className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/35">
                {orders.length}
              </span>
            )}
          </div>

          {ordersLoading ? (
            <p className="mt-4 text-xs text-mxt-white/40">Loading your orders…</p>
          ) : orders.length === 0 ? (
            <p className="mt-4 text-xs leading-relaxed text-mxt-white/45">
              Nothing on this account yet. Orders placed while signed in show up here.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-mxt-white/10">
              {orders.map((order) => (
                <li key={order.order_number}>
                  <Link
                    to={`/order/${order.order_number}`}
                    className="flex items-baseline justify-between gap-4 py-3 transition-colors hover:text-mxt-red"
                  >
                    <div className="min-w-0">
                      <p className="text-xs uppercase tracking-wide">{order.order_number}</p>
                      <p className="mt-0.5 text-[10px] uppercase tracking-[0.2em] text-mxt-white/40">
                        {new Date(order.created_at).toLocaleDateString('en-NG', {
                          day: 'numeric',
                          month: 'short',
                        })}{' '}
                        · {statusLabel(order.status)}
                      </p>
                    </div>
                    <p className="shrink-0 text-xs text-mxt-white/70">
                      {formatNaira(order.total_ngn)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {error && (
          <p role="alert" className="mt-4 text-center text-xs uppercase tracking-[0.2em] text-mxt-red">
            {error}
          </p>
        )}

        <div className="mt-8 flex flex-col items-center gap-4">
          <Link
            to="/shop"
            className="rounded-full border border-mxt-white/25 px-6 py-3 text-xs uppercase tracking-[0.2em] transition-colors hover:border-mxt-white/60"
          >
            Keep shopping
          </Link>
          <button
            type="button"
            onClick={() => {
              setNameNotice('')
              setError('')
              void signOut()
            }}
            className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/40 transition-colors hover:text-mxt-red"
          >
            Sign out
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <h1 className="text-center font-display text-5xl uppercase leading-none tracking-wide sm:text-6xl">
        Account
      </h1>

      <div className="mt-8 grid grid-cols-2 gap-1 rounded-full border border-mxt-white/12 p-1">
        {(['signin', 'signup'] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => {
              setMode(option)
              setError('')
              setNotice('')
            }}
            aria-pressed={mode === option}
            className={`rounded-full px-4 py-2.5 text-[11px] uppercase tracking-[0.2em] transition-colors ${
              mode === option ? 'bg-mxt-white text-mxt-black' : 'text-mxt-white/60 hover:text-mxt-white'
            }`}
          >
            {option === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={busy}
        className="mt-6 flex w-full items-center justify-center gap-3 rounded-full border border-mxt-white/25 px-6 py-3.5 text-sm font-medium transition-colors hover:border-mxt-white/60 disabled:opacity-50"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M21.6 12.2c0-.7-.06-1.4-.18-2.1H12v4h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.4Z"
            fill="currentColor"
            opacity="0.9"
          />
          <path
            d="M12 22c2.7 0 4.9-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1a6 6 0 0 1-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z"
            fill="currentColor"
            opacity="0.65"
          />
          <path
            d="M6.4 14a6 6 0 0 1 0-3.9V7.5H3.1a10 10 0 0 0 0 9l3.3-2.5Z"
            fill="currentColor"
            opacity="0.45"
          />
          <path
            d="M12 5.9c1.5 0 2.8.5 3.9 1.5l2.8-2.8A10 10 0 0 0 3.1 7.5L6.4 10A6 6 0 0 1 12 5.9Z"
            fill="currentColor"
            opacity="0.8"
          />
        </svg>
        Continue with Google
      </button>

      <div className="my-6 flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
        <span className="h-px flex-1 bg-mxt-white/12" aria-hidden="true" />
        or
        <span className="h-px flex-1 bg-mxt-white/12" aria-hidden="true" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'signup' && (
          <div>
            <label htmlFor="account-signup-name" className="sr-only">
              Name
            </label>
            <input
              id="account-signup-name"
              name="name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="Name"
              autoComplete="name"
              className={fieldClass}
            />
          </div>
        )}

        <div>
          <label htmlFor="account-email" className="sr-only">
            Email
          </label>
          <input
            id="account-email"
            name="email"
            type="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            placeholder="Email"
            autoComplete="email"
            className={fieldClass}
          />
        </div>

        <div>
          <label htmlFor="account-password" className="sr-only">
            Password
          </label>
          <input
            id="account-password"
            name="password"
            type="password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            placeholder="Password"
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            className={fieldClass}
          />
        </div>

        {error && (
          <p role="alert" className="text-xs uppercase tracking-[0.2em] text-mxt-red">
            {error}
          </p>
        )}

        {notice && <p className="text-xs leading-relaxed text-mxt-white/60">{notice}</p>}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-full bg-mxt-white px-9 py-3 text-sm font-medium text-mxt-black transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>

      <p className="mt-8 text-center text-[10px] uppercase tracking-[0.25em] text-mxt-white/30">
        Your bag stays with you either way
      </p>
    </main>
  )
}
