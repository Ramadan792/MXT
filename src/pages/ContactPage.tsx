import { useEffect, useState } from 'react'
import { usePageMeta } from '../lib/seo'
import { supabase } from '../lib/supabase'
import { toWhatsAppNumber } from '../lib/whatsapp'

const EMPTY_FORM = { name: '', email: '', phone: '', comment: '' }

/**
 * Contact — the reference layout: Name / Email / Phone / Comment and Submit.
 *
 * There is no inbox table, so Submit hands the filled-in message to WhatsApp,
 * which is where the owner actually answers. The direct chat link sits
 * underneath the form as well.
 */
export default function ContactPage() {
  usePageMeta({
    title: 'Contact MXT — Lagos, Nigeria',
    description:
      'Message MXT about an order, a size, a delivery or a drop. The shop answers on WhatsApp, and pickup in Lagos is arranged the same way.',
    path: '/contact',
  })

  const [displayNumber, setDisplayNumber] = useState<string | null>(null)
  const [waNumber, setWaNumber] = useState<string | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState('')

  useEffect(() => {
    const client = supabase
    if (!client) return

    let cancelled = false
    async function load() {
      const { data } = await client!
        .from('settings')
        .select('key, value')
        .eq('is_public', true)
        .in('key', ['whatsapp'])

      if (cancelled || !data) return
      const row = data.find((entry) => entry.key === 'whatsapp')
      setDisplayNumber(row?.value ?? null)
      setWaNumber(toWhatsAppNumber(row?.value))
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (!form.name.trim() || !form.comment.trim()) {
      setError('Add your name and a message.')
      return
    }

    if (!waNumber) {
      setError('WhatsApp is not set up yet. Try again later.')
      return
    }

    const lines = [
      `Name: ${form.name.trim()}`,
      form.email.trim() ? `Email: ${form.email.trim()}` : null,
      form.phone.trim() ? `Phone: ${form.phone.trim()}` : null,
      '',
      form.comment.trim(),
    ].filter((line) => line !== null)

    window.open(
      `https://wa.me/${waNumber}?text=${encodeURIComponent(lines.join('\n'))}`,
      '_blank',
      'noopener',
    )
  }

  const fieldClass =
    'w-full rounded-md border border-mxt-white/15 bg-transparent px-4 py-3.5 text-sm text-mxt-white placeholder:text-mxt-white/40 transition-colors focus:border-mxt-white/50 focus:outline-none'

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
      <h1 className="text-center font-display text-5xl uppercase leading-none tracking-wide sm:text-6xl">
        Contact
      </h1>

      <form onSubmit={handleSubmit} className="mt-10 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="contact-name" className="sr-only">
              Name
            </label>
            <input
              id="contact-name"
              name="name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="Name"
              autoComplete="name"
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="contact-email" className="sr-only">
              Email
            </label>
            <input
              id="contact-email"
              name="email"
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              placeholder="Email"
              autoComplete="email"
              className={fieldClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="contact-phone" className="sr-only">
            Phone
          </label>
          <input
            id="contact-phone"
            name="phone"
            type="tel"
            value={form.phone}
            onChange={(event) => setForm({ ...form, phone: event.target.value })}
            placeholder="Phone"
            autoComplete="tel"
            className={fieldClass}
          />
        </div>

        <div>
          <label htmlFor="contact-comment" className="sr-only">
            Comment
          </label>
          <textarea
            id="contact-comment"
            name="comment"
            rows={8}
            value={form.comment}
            onChange={(event) => setForm({ ...form, comment: event.target.value })}
            placeholder="Comment"
            className={`${fieldClass} resize-y`}
          />
        </div>

        {error && (
          <p role="alert" className="text-xs uppercase tracking-[0.2em] text-mxt-red">
            {error}
          </p>
        )}

        <div>
          <button
            type="submit"
            className="rounded-full bg-mxt-white px-9 py-3 text-sm font-medium text-mxt-black transition-opacity hover:opacity-85"
          >
            Submit
          </button>
        </div>
      </form>

      <div className="mt-12 flex flex-col items-center gap-3 border-t border-mxt-white/10 pt-8 text-center">
        <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/40">
          Rather talk it out?
        </p>
        {waNumber ? (
          <a
            href={`https://wa.me/${waNumber}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-mxt-white/25 px-6 py-3 text-xs uppercase tracking-[0.2em] transition-colors hover:border-mxt-white/60"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
            Chat on WhatsApp
          </a>
        ) : (
          <p className="text-xs text-mxt-white/40">WhatsApp number coming soon.</p>
        )}
        {displayNumber && (
          <p className="text-xs text-mxt-white/40">{displayNumber}</p>
        )}
      </div>
    </main>
  )
}
