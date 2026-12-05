import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatNaira } from '../lib/format'
import { statusLabel } from '../lib/orderStatus'
import { usePageMeta } from '../lib/seo'

type TrackedOrder = {
  order_number: string
  status: string
  delivery_method: 'delivery' | 'pickup'
  delivery_state: string | null
  total_ngn: number
  created_at: string
  paid_at: string | null
  tracking_ref: string | null
  tracking_courier: string | null
  items: { name: string; qty: number; image: string | null }[]
}

const STEPS = ['awaiting_payment', 'paid', 'packed', 'out_for_delivery', 'delivered']

/**
 * "Where is my cap?" — order number plus the phone on the order, no login.
 *
 * The phone number is the password: order numbers get screenshotted and
 * forwarded, so the number alone must never open someone else's order.
 */
export default function TrackPage() {
  usePageMeta({
    title: 'Track your order — MXT',
    description: 'Check where your MXT order is with your order number and phone number.',
    path: '/track',
  })

  const [form, setForm] = useState({ order_number: '', phone: '' })
  const [order, setOrder] = useState<TrackedOrder | null>(null)
  const [state, setState] = useState<'idle' | 'looking' | 'found' | 'error'>('idle')
  const [message, setMessage] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state === 'looking') return

    setState('looking')
    setMessage('')
    setOrder(null)

    try {
      const response = await fetch('/api/track', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = (await response.json().catch(() => ({}))) as {
        order?: TrackedOrder
        error?: string
      }

      if (!response.ok || !data.order) {
        setState('error')
        setMessage(data.error ?? 'Could not find that order.')
        return
      }

      setOrder(data.order)
      setState('found')
    } catch {
      setState('error')
      setMessage('Could not reach the server.')
    }
  }

  const done = order ? STEPS.indexOf(order.status) : -1
  const ended = order?.status === 'cancelled' || order?.status === 'refunded'

  return (
    <main className="mx-auto max-w-xl px-4 py-12 sm:py-16">
      <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">Order status</p>
      <h1 className="mt-2 font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
        Track it
      </h1>
      <p className="mt-4 text-sm leading-relaxed text-mxt-white/55">
        Your order number and the phone number on the order. No account needed.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-3">
        <input
          value={form.order_number}
          onChange={(event) => setForm((current) => ({ ...current, order_number: event.target.value }))}
          placeholder="MXT-1234"
          autoComplete="off"
          className="w-full border border-mxt-white/20 bg-transparent px-4 py-3 text-sm"
          required
        />
        <input
          value={form.phone}
          onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
          placeholder="Phone on the order"
          inputMode="tel"
          autoComplete="tel"
          className="w-full border border-mxt-white/20 bg-transparent px-4 py-3 text-sm"
          required
        />
        <button
          type="submit"
          disabled={state === 'looking'}
          className="w-full bg-mxt-white px-6 py-4 font-display text-sm uppercase tracking-[0.12em] text-mxt-black transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          {state === 'looking' ? 'Looking…' : 'Find my order'}
        </button>
      </form>

      {message && state === 'error' && (
        <p role="status" className="mt-4 text-xs text-mxt-red">
          {message}
        </p>
      )}

      {order && (
        <section className="mt-10 border border-mxt-white/15 p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-display text-2xl uppercase tracking-wide">{order.order_number}</h2>
            <p className="text-[10px] uppercase tracking-[0.25em] text-mxt-red">
              {statusLabel(order.status)}
            </p>
          </div>

          {!ended && (
            <ol className="mt-6 space-y-3">
              {STEPS.map((step, index) => {
                const reached = index <= done
                return (
                  <li key={step} className="flex items-center gap-3">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        reached ? 'bg-mxt-red' : 'bg-mxt-white/20'
                      }`}
                    />
                    <span
                      className={`text-[11px] uppercase tracking-[0.18em] ${
                        reached ? 'text-mxt-white' : 'text-mxt-white/30'
                      }`}
                    >
                      {statusLabel(step)}
                    </span>
                  </li>
                )
              })}
            </ol>
          )}

          {order.tracking_ref && (
            <p className="mt-6 border-t border-mxt-white/10 pt-4 text-xs text-mxt-white/70">
              {order.tracking_courier ? `${order.tracking_courier} · ` : ''}
              <span className="font-medium tracking-wide">{order.tracking_ref}</span>
            </p>
          )}

          <ul className="mt-6 space-y-2 border-t border-mxt-white/10 pt-4">
            {order.items.map((item, index) => (
              <li key={`${item.name}-${index}`} className="flex items-center gap-3 text-xs">
                {item.image && (
                  <img src={item.image} alt="" className="h-10 w-10 object-contain" />
                )}
                <span className="flex-1 text-mxt-white/70">
                  {item.name} × {item.qty}
                </span>
              </li>
            ))}
          </ul>

          <p className="mt-4 flex items-baseline justify-between border-t border-mxt-white/10 pt-4 text-xs">
            <span className="text-mxt-white/50">
              {order.delivery_method === 'pickup' ? 'Pickup' : 'Delivery'}
              {order.delivery_state ? ` · ${order.delivery_state}` : ''}
            </span>
            <span className="font-display text-base tracking-wide">{formatNaira(order.total_ngn)}</span>
          </p>

          <Link
            to="/contact"
            className="mt-5 inline-block text-[10px] uppercase tracking-[0.25em] text-mxt-white/45 transition-colors hover:text-mxt-white"
          >
            Something wrong? Message us
          </Link>
        </section>
      )}
    </main>
  )
}
