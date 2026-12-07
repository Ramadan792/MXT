import { useEffect, useState } from 'react'
import { readableAuthError, useAuth } from '../lib/authContext'

const fieldClass =
  'w-full rounded-md border border-mxt-white/15 bg-transparent px-4 py-3.5 text-sm text-mxt-white placeholder:text-mxt-white/40 transition-colors focus:border-mxt-white/50 focus:outline-none'

/**
 * The account gate.
 *
 * Caps are held to an account, so this is the smallest possible detour: sign
 * up (or sign in) right here. It opens two ways — a guest who tapped "add"
 * ("cap", and that cap joins the bag the moment the session appears), or a
 * guest who tapped the bag icon ("bag", because there is nothing of their own
 * to show them yet).
 */
export default function SignInPrompt({
  open,
  reason = 'cap',
  onClose,
}: {
  open: boolean
  reason?: 'cap' | 'bag'
  onClose: () => void
}) {
  const { signInWithGoogle, signInWithPassword, signUpWithPassword } = useAuth()

  const [mode, setMode] = useState<'signup' | 'signin'>('signup')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Every open starts clean.
  useEffect(() => {
    if (!open) return
    setMode('signup')
    setForm({ name: '', email: '', password: '' })
    setBusy(false)
    setError('')
    setNotice('')
  }, [open])

  useEffect(() => {
    if (!open) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  async function handleGoogle() {
    setError('')
    setNotice('')
    setBusy(true)
    const message = await signInWithGoogle()
    setBusy(false)
    if (message) setError(readableAuthError(message))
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
      if (message) setError(readableAuthError(message))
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
      setError(readableAuthError(result.error))
      return
    }
    if (result.needsConfirmation) {
      setNotice(
        `Account created. Open the link we sent to ${email}, then sign in — the cap stays here.`,
      )
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div onClick={onClose} className="absolute inset-0 bg-black/80" />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-prompt-title"
        className="relative max-h-[90vh] w-full max-w-sm overflow-y-auto bg-mxt-black p-6 shadow-[0_24px_80px_rgba(0,0,0,0.9)] sm:p-8"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 p-1.5 text-mxt-white/60 transition-colors hover:text-mxt-white"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>

        <h2
          id="signin-prompt-title"
          className="font-display text-2xl uppercase leading-none tracking-wide"
        >
          {reason === 'bag' ? 'Sign in to see your bag' : 'Sign up to bag it'}
        </h2>
        <p className="mt-3 text-xs leading-relaxed text-mxt-white/55">
          {reason === 'bag'
            ? 'A bag is kept to an account, so sign in to pick up where you left off — or make one and start filling it.'
            : 'Caps are held to an account, so your bag and your orders follow you. Make one and the cap goes straight in.'}
        </p>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={busy}
          className="mt-6 flex w-full items-center justify-center gap-3 rounded-full border border-mxt-white/25 px-5 py-3 text-xs font-medium transition-colors hover:border-mxt-white/60 disabled:opacity-50"
        >
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] text-mxt-white/30">
          <span className="h-px flex-1 bg-mxt-white/12" aria-hidden="true" />
          or
          <span className="h-px flex-1 bg-mxt-white/12" aria-hidden="true" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <input
              aria-label="Name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="Name"
              autoComplete="name"
              className={fieldClass}
            />
          )}

          <input
            aria-label="Email"
            type="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            placeholder="Email"
            autoComplete="email"
            className={fieldClass}
          />

          <input
            aria-label="Password"
            type="password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            placeholder="Password"
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            className={fieldClass}
          />

          {error && (
            <p role="alert" className="text-xs uppercase tracking-[0.15em] text-mxt-red">
              {error}
            </p>
          )}

          {notice && <p className="text-xs leading-relaxed text-mxt-white/60">{notice}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full bg-mxt-red px-6 py-3.5 font-display text-sm uppercase tracking-[0.12em] text-mxt-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'signin' ? 'signup' : 'signin')
            setError('')
            setNotice('')
          }}
          className="mt-4 w-full text-[10px] uppercase tracking-[0.25em] text-mxt-white/40 transition-colors hover:text-mxt-white"
        >
          {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  )
}
