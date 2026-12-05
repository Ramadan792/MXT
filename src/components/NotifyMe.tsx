import { useState } from 'react'

/**
 * The sold-out cap is the normal end state of a five-cap run, so it should not
 * be a dead end. One field, one request, and the owner gets a list of people to
 * mail when it comes back.
 */
export default function NotifyMe({ slug, name }: { slug: string; name: string }) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const [message, setMessage] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state === 'sending') return

    const value = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setState('error')
      setMessage('Enter a valid email address.')
      return
    }

    setState('sending')
    setMessage('')

    try {
      const response = await fetch('/api/notify-me', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug, email: value }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }

      if (!response.ok) {
        setState('error')
        setMessage(data.error ?? 'Could not save your email. Try again.')
        return
      }

      setState('done')
      setEmail('')
      setMessage(`We will email you the moment ${name} is back.`)
    } catch {
      setState('error')
      setMessage('Could not reach the server.')
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 max-w-sm">
      <label
        htmlFor="notify-email"
        className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/45"
      >
        Tell me when it is back
      </label>
      <div className="mt-2 flex items-center gap-2 border-b border-mxt-white/25 pb-2 focus-within:border-mxt-white/60">
        <input
          id="notify-email"
          type="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            if (state !== 'sending') {
              setState('idle')
              setMessage('')
            }
          }}
          placeholder="EMAIL ADDRESS"
          autoComplete="email"
          className="w-full bg-transparent text-[11px] uppercase tracking-[0.15em] placeholder:text-mxt-white/30 focus:outline-none"
        />
        <button
          type="submit"
          disabled={state === 'sending'}
          className="whitespace-nowrap text-[10px] uppercase tracking-[0.2em] text-mxt-white/70 transition-colors hover:text-mxt-white disabled:opacity-40"
        >
          {state === 'sending' ? 'Saving…' : 'Notify me'}
        </button>
      </div>
      {message && (
        <p
          role="status"
          className={`mt-2 text-[10px] uppercase tracking-[0.15em] ${
            state === 'error' ? 'text-mxt-red' : 'text-mxt-white/45'
          }`}
        >
          {message}
        </p>
      )}
    </form>
  )
}
