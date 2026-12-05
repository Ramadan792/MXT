import { useEffect, useState } from 'react'

type Review = {
  name: string
  rating: number
  body: string
  image: string | null
  created_at: string
}

/**
 * Reviews, owner-approved only.
 *
 * A review can only be written by someone with a paid order that contains this
 * cap, proved by the order number plus the email on that order. Everything
 * lands as unapproved, and the product desk publishes it.
 */
export default function Reviews({ slug, name }: { slug: string; name: string }) {
  const [reviews, setReviews] = useState<Review[]>([])
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ order_number: '', email: '', rating: '5', body: '' })
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false

    void fetch(`/api/reviews?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { reviews?: Review[] } | null) => {
        if (!cancelled) setReviews(data?.reviews ?? [])
      })
      .catch(() => {
        // No reviews to show is not an error worth putting on the page.
      })

    return () => {
      cancelled = true
    }
  }, [slug])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state === 'sending') return

    setState('sending')
    setMessage('')

    try {
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...form, rating: Number(form.rating), slug }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }

      if (!response.ok) {
        setState('error')
        setMessage(data.error ?? 'Could not save the review.')
        return
      }

      setState('done')
      setForm({ order_number: '', email: '', rating: '5', body: '' })
      setMessage('Sent. It goes up once we have read it.')
    } catch {
      setState('error')
      setMessage('Could not reach the server.')
    }
  }

  if (reviews.length === 0 && !open) {
    return (
      <section className="mt-14 border-t border-mxt-white/10 pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-sm uppercase tracking-[0.2em]">Reviews</h2>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45 transition-colors hover:text-mxt-white"
          >
            Bought one? Write the first
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="mt-14 border-t border-mxt-white/10 pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-sm uppercase tracking-[0.2em]">
          Reviews {reviews.length > 0 && <span className="text-mxt-white/40">({reviews.length})</span>}
        </h2>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45 transition-colors hover:text-mxt-white"
        >
          {open ? 'Close' : 'Write a review'}
        </button>
      </div>

      {reviews.length > 0 && (
        <ul className="mt-5 space-y-5">
          {reviews.map((review, index) => (
            <li key={`${review.created_at}-${index}`} className="border-l border-mxt-white/15 pl-4">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-xs uppercase tracking-wide">{review.name}</span>
                <span className="text-[10px] tracking-[0.3em] text-mxt-red" aria-label={`${review.rating} out of 5`}>
                  {'★'.repeat(review.rating)}
                  <span className="text-mxt-white/20">{'★'.repeat(5 - review.rating)}</span>
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-mxt-white/70">{review.body}</p>
              {review.image && (
                <img src={review.image} alt="" className="mt-3 h-24 w-24 object-cover" />
              )}
            </li>
          ))}
        </ul>
      )}

      {open && (
        <form onSubmit={submit} className="mt-6 space-y-3 border border-mxt-white/12 p-4">
          <p className="text-[10px] uppercase leading-relaxed tracking-[0.18em] text-mxt-white/40">
            Only a paid order can review {name}. Use the order number and the email on that order.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={form.order_number}
              onChange={(event) => setForm((current) => ({ ...current, order_number: event.target.value }))}
              placeholder="MXT-1234"
              className="w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
              required
            />
            <input
              type="email"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              placeholder="Email on the order"
              className="w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
              required
            />
          </div>

          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Rating</span>
            <select
              value={form.rating}
              onChange={(event) => setForm((current) => ({ ...current, rating: event.target.value }))}
              className="mt-1 w-full border border-mxt-white/20 bg-mxt-black px-3 py-2 text-sm"
            >
              <option value="5">5 — perfect</option>
              <option value="4">4</option>
              <option value="3">3</option>
              <option value="2">2</option>
              <option value="1">1 — not for me</option>
            </select>
          </label>

          <textarea
            value={form.body}
            onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
            placeholder="How does it fit? How is the red in person?"
            rows={3}
            maxLength={600}
            className="w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
            required
          />

          <button
            type="submit"
            disabled={state === 'sending'}
            className="bg-mxt-white px-5 py-3 font-display text-[11px] uppercase tracking-[0.15em] text-mxt-black transition-opacity hover:opacity-85 disabled:opacity-40"
          >
            {state === 'sending' ? 'Sending…' : 'Send review'}
          </button>

          {message && (
            <p
              role="status"
              className={`text-[10px] uppercase tracking-[0.15em] ${
                state === 'error' ? 'text-mxt-red' : 'text-mxt-white/50'
              }`}
            >
              {message}
            </p>
          )}
        </form>
      )}
    </section>
  )
}
