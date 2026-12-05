import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '../lib/cartContext'
import { formatNaira } from '../lib/format'
import { saveOrder } from '../lib/checkout'
import type { PlacedOrder } from '../lib/checkout'
import { NIGERIAN_STATES } from '../lib/states'
import { supabase } from '../lib/supabase'
import { authHeaders } from '../lib/ordersApi'
import { earlyCode } from '../lib/earlyAccess'
import { usePageMeta } from '../lib/seo'
import { trackEvent } from '../lib/track'

type DeliveryMethod = 'delivery' | 'pickup'
type PaymentMethod = 'card' | 'transfer'

const fieldClass =
  'w-full rounded-md border border-mxt-white/15 bg-transparent px-4 py-3.5 text-sm text-mxt-white placeholder:text-mxt-white/40 transition-colors focus:border-mxt-white/50 focus:outline-none'

const labelClass = 'mb-2 block text-[10px] uppercase tracking-[0.3em] text-mxt-white/45'

/**
 * Checkout — bank transfer only.
 *
 * The page collects who and where, and shows a running estimate. It never
 * sends prices: the totals shown here are the browser's best guess from the
 * public fees, and the server prices the order again before it writes it. The
 * confirmation page shows the numbers that actually got saved.
 */
export default function CheckoutPage() {
  const { items, subtotal, clear, setOpen } = useCart()
  const navigate = useNavigate()

  usePageMeta({
    title: 'Checkout — MXT',
    description: 'Name, phone, delivery and payment for your MXT order.',
    path: '/checkout',
    noindex: true,
  })

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    method: 'delivery' as DeliveryMethod,
    payment: 'transfer' as PaymentMethod,
    state: 'Lagos',
    address: '',
  })

  const [fees, setFees] = useState({
    local: 3000,
    other: 6000,
    localStates: ['lagos', 'ogun'],
    minutes: 30,
  })

  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    trackEvent('checkout_start')
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client) return

    let cancelled = false
    async function load() {
      const { data } = await client!
        .from('settings')
        .select('key, value')
        .eq('is_public', true)
        .in('key', [
          'delivery_fee_local',
          'delivery_fee_other',
          'local_states',
          'reservation_minutes',
        ])

      if (cancelled || !data) return

      const map = new Map(data.map((row) => [row.key, row.value]))
      const number = (key: string, fallback: number) => {
        const parsed = Number(map.get(key))
        return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : fallback
      }

      setFees({
        local: number('delivery_fee_local', 3000),
        other: number('delivery_fee_other', 6000),
        localStates: (map.get('local_states') ?? 'Lagos, Ogun')
          .split(',')
          .map((entry) => entry.trim().toLowerCase())
          .filter(Boolean),
        minutes: Math.max(5, number('reservation_minutes', 30)),
      })
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const deliveryFee =
    form.method === 'pickup'
      ? 0
      : fees.localStates.includes(form.state.toLowerCase())
        ? fees.local
        : fees.other
  const total = subtotal + deliveryFee

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (form.name.trim().length < 2) {
      setError('Add the name the order is for.')
      return
    }

    if (form.phone.replace(/\D/g, '').length < 7) {
      setError('Add a phone number we can reach you on.')
      return
    }

    // The confirmation and the delivery details are emailed, so this is the
    // one contact detail we cannot skip.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Add an email address for your confirmation and delivery details.')
      return
    }

    if (form.method === 'delivery' && form.address.trim().length < 8) {
      setError('Add the full delivery address.')
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(await authHeaders()),
        },
        body: JSON.stringify({
          items: items.map((item) => ({ slug: item.slug, qty: item.qty })),
          name: form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          payment_method: form.payment,
          delivery_method: form.method,
          delivery_state: form.method === 'delivery' ? form.state : null,
          delivery_address: form.method === 'delivery' ? form.address.trim() : null,
          // Lets an early-access drop be bought before it opens. Checked on the
          // server against drop_codes — this is a hint, never the authority.
          early_code: earlyCode() || null,
        }),
      })

      // A store page instead of JSON means the request never reached the
      // checkout function at all — say that plainly instead of blaming the
      // order.
      if (!(response.headers.get('content-type') ?? '').includes('application/json')) {
        setError(
          'Checkout is not reachable from this address. Open the site on its store domain and try again.',
        )
        return
      }

      const data = (await response.json().catch(() => null)) as
        | { order?: PlacedOrder; error?: string }
        | null

      if (!response.ok || !data?.order) {
        setError(data?.error ?? 'We could not place the order. Try again.')
        return
      }

      saveOrder(data.order)
      clear()
      setOpen(false)

      // Card payments finish on Paystack's page, which sends the customer back
      // to the confirmation screen afterwards.
      const checkoutUrl = data.order.payment?.authorization_url
      if (checkoutUrl) {
        window.location.assign(checkoutUrl)
        return
      }

      navigate(`/order/${data.order.order_number}`)
    } catch {
      setError('We could not reach the store. Check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-20 text-center sm:py-28">
        <h1 className="font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
          Checkout
        </h1>
        <p className="mt-4 text-sm text-mxt-white/55">Your bag is empty.</p>
        <Link
          to="/shop"
          className="mt-8 inline-block rounded-full bg-mxt-white px-8 py-3 text-sm font-medium text-mxt-black transition-opacity hover:opacity-85"
        >
          Shop the store
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
      <h1 className="font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
        Checkout
      </h1>
      <p className="mt-3 text-xs uppercase tracking-[0.25em] text-mxt-white/40">
        Card or bank transfer · Pay within {fees.minutes} minutes
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-10 grid gap-12 lg:grid-cols-[1.05fr_0.95fr]"
      >
        <div className="space-y-8">
          <section className="space-y-4">
            <h2 className="font-display text-sm uppercase tracking-[0.2em]">Your details</h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="checkout-name" className={labelClass}>
                  Name
                </label>
                <input
                  id="checkout-name"
                  name="name"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Name"
                  autoComplete="name"
                  required
                  className={fieldClass}
                />
              </div>

              <div>
                <label htmlFor="checkout-phone" className={labelClass}>
                  Phone
                </label>
                <input
                  id="checkout-phone"
                  name="phone"
                  type="tel"
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  placeholder="0803 000 0000"
                  autoComplete="tel"
                  required
                  className={fieldClass}
                />
              </div>
            </div>

            <div>
              <label htmlFor="checkout-email" className={labelClass}>
                Email
              </label>
              <input
                id="checkout-email"
                name="email"
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                placeholder="Email"
                autoComplete="email"
                required
                className={fieldClass}
              />
              <p className="mt-2 text-[10px] uppercase tracking-[0.2em] text-mxt-white/30">
                Your receipt and delivery details go here.
              </p>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="font-display text-sm uppercase tracking-[0.2em]">
              Delivery or pickup
            </h2>

            <div className="grid grid-cols-2 gap-3">
              {(['delivery', 'pickup'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={form.method === option}
                  onClick={() => setForm({ ...form, method: option })}
                  className={`border px-4 py-3 text-[10px] uppercase tracking-[0.25em] transition-colors ${
                    form.method === option
                      ? 'border-mxt-white bg-mxt-white text-mxt-black'
                      : 'border-mxt-white/20 text-mxt-white/60 hover:border-mxt-white/50'
                  }`}
                >
                  {option === 'delivery' ? 'Delivery' : 'Pickup'}
                </button>
              ))}
            </div>

            {form.method === 'delivery' ? (
              <>
                <div>
                  <label htmlFor="checkout-state" className={labelClass}>
                    State
                  </label>
                  <select
                    id="checkout-state"
                    name="state"
                    value={form.state}
                    onChange={(event) => setForm({ ...form, state: event.target.value })}
                    className={`${fieldClass} bg-mxt-black`}
                  >
                    {NIGERIAN_STATES.map((state) => (
                      <option key={state} value={state}>
                        {state}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-[10px] uppercase tracking-[0.2em] text-mxt-white/30">
                    {fees.localStates.includes(form.state.toLowerCase())
                      ? `Local delivery · ${formatNaira(fees.local)}`
                      : `Nationwide delivery · ${formatNaira(fees.other)}`}
                  </p>
                </div>

                <div>
                  <label htmlFor="checkout-address" className={labelClass}>
                    Delivery address
                  </label>
                  <textarea
                    id="checkout-address"
                    name="address"
                    rows={3}
                    value={form.address}
                    onChange={(event) => setForm({ ...form, address: event.target.value })}
                    placeholder="Street, area, landmark, city"
                    autoComplete="street-address"
                    className={`${fieldClass} resize-y`}
                  />
                </div>
              </>
            ) : (
              <p className="border border-mxt-white/10 bg-mxt-white/[0.03] px-4 py-3.5 text-xs leading-relaxed text-mxt-white/55">
                We send the pickup address with your payment details after you place the order.
                Pickup is free.
              </p>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="font-display text-sm uppercase tracking-[0.2em]">Payment</h2>

            <div className="grid grid-cols-2 gap-3">
              {(['transfer', 'card'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={form.payment === option}
                  onClick={() => setForm({ ...form, payment: option })}
                  className={`border px-4 py-3 text-[10px] uppercase tracking-[0.25em] transition-colors ${
                    form.payment === option
                      ? 'border-mxt-white bg-mxt-white text-mxt-black'
                      : 'border-mxt-white/20 text-mxt-white/60 hover:border-mxt-white/50'
                  }`}
                >
                  {option === 'transfer' ? 'Bank transfer' : 'Card'}
                </button>
              ))}
            </div>

            <p className="text-xs leading-relaxed text-mxt-white/50">
              {form.payment === 'transfer'
                ? 'You get an account number for this order on the next screen. It confirms itself as soon as the money lands — no receipt to send.'
                : 'You pay on Paystack\u2019s secure checkout and come straight back here. We never see or store your card.'}
            </p>
          </section>
        </div>

        <aside className="h-fit border border-mxt-white/10 bg-mxt-white/[0.03] p-5 sm:p-6 lg:sticky lg:top-24">
          <h2 className="font-display text-sm uppercase tracking-[0.2em]">Your bag</h2>

          <ul className="mt-4 divide-y divide-mxt-white/10">
            {items.map((item) => (
              <li key={item.slug} className="flex items-center gap-3 py-3">
                <div className="h-14 w-14 shrink-0 border border-mxt-white/10 bg-mxt-black">
                  {item.image && (
                    <img
                      src={item.image}
                      alt={item.name}
                      className="h-full w-full object-contain p-1"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] uppercase tracking-wide">{item.name}</p>
                  <p className="mt-0.5 text-[11px] text-mxt-white/40">Qty {item.qty}</p>
                </div>
                <p className="text-[11px] text-mxt-white/70">
                  {formatNaira(item.price_ngn * item.qty)}
                </p>
              </li>
            ))}
          </ul>

          <dl className="mt-4 space-y-2 border-t border-mxt-white/10 pt-4 text-xs">
            <div className="flex items-baseline justify-between">
              <dt className="text-mxt-white/50">Subtotal</dt>
              <dd>{formatNaira(subtotal)}</dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-mxt-white/50">
                {form.method === 'pickup' ? 'Pickup' : 'Delivery'}
              </dt>
              <dd>{deliveryFee === 0 ? 'Free' : formatNaira(deliveryFee)}</dd>
            </div>
            <div className="flex items-baseline justify-between border-t border-mxt-white/10 pt-3">
              <dt className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/50">
                Total
              </dt>
              <dd className="font-display text-xl tracking-wide">{formatNaira(total)}</dd>
            </div>
          </dl>

          {error && (
            <p role="alert" className="mt-4 text-xs leading-relaxed text-mxt-red">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-5 w-full bg-mxt-red px-6 py-4 font-display text-sm uppercase tracking-[0.12em] text-mxt-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Placing order…' : 'Place order'}
          </button>

          <p className="mt-3 text-[10px] uppercase leading-relaxed tracking-[0.2em] text-mxt-white/30">
            Bank transfer only. No card details are taken anywhere on this site.
          </p>
        </aside>
      </form>
    </main>
  )
}
