import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatNaira } from '../lib/format'
import { readOrder, saveOrder } from '../lib/checkout'
import type { PlacedOrder } from '../lib/checkout'
import { fetchMyOrder } from '../lib/ordersApi'
import { usePageMeta } from '../lib/seo'
import { trackEvent } from '../lib/track'
import { whatsappChatUrl } from '../lib/whatsapp'

const PAID_STATUSES = new Set([
  'paid',
  'packed',
  'out_for_delivery',
  'ready_for_pickup',
  'delivered',
])

/**
 * The confirmation screen after checkout: order number, how to pay, and — once
 * the money lands — the confirmation and the address it went to.
 *
 * Nothing here decides that an order is paid. It asks /api/payment-status,
 * which in turn asks the database and Paystack. The page polls while it is
 * waiting so a transfer that arrives while the tab is open flips to confirmed
 * on its own, without the customer refreshing.
 *
 * The order itself is read from sessionStorage, so it survives a reload in the
 * tab it was placed in and nowhere else. Without it, a direct visit or an old
 * link falls back to the "we cannot find it" screen instead of pretending.
 */
export default function OrderPage() {
  const { orderNumber } = useParams()
  const stored = orderNumber ? readOrder(orderNumber) : null

  const [order, setOrder] = useState<PlacedOrder | null>(stored)
  const [lookingUp, setLookingUp] = useState(!stored)
  const [status, setStatus] = useState(stored?.status ?? 'awaiting_payment')
  const [checking, setChecking] = useState(false)
  const [note, setNote] = useState('')

  const paid = PAID_STATUSES.has(status)
  const placedNumber = order?.order_number
  const [shareNote, setShareNote] = useState('')
  const [pickupAddress, setPickupAddress] = useState<string | null>(stored?.pickup_address ?? null)
  const [phoneInput, setPhoneInput] = useState('')
  const [lookupState, setLookupState] = useState<'idle' | 'looking' | 'error'>('idle')
  const [lookupNote, setLookupNote] = useState('')

  usePageMeta({
    title: orderNumber ? `Order ${orderNumber} — MXT` : 'Order — MXT',
    path: `/order/${orderNumber ?? ''}`,
    noindex: true,
  })

  useEffect(() => {
    if (placedNumber) trackEvent('order_placed')
  }, [placedNumber])

  // The tab that placed the order already has it. Any other tab — or the same
  // customer weeks later — reads it back from their account instead.
  useEffect(() => {
    if (stored || !orderNumber) return

    let cancelled = false

    void fetchMyOrder(orderNumber).then((found) => {
      if (cancelled) return
      if (found) {
        setOrder(found)
        setStatus(found.status ?? 'awaiting_payment')
        setPickupAddress(found.pickup_address ?? null)
      }
      setLookingUp(false)
    })

    return () => {
      cancelled = true
    }
  }, [stored, orderNumber])

  const checkPayment = useCallback(async () => {
    if (!orderNumber) return
    setChecking(true)
    try {
      const response = await fetch(`/api/payment-status?order=${encodeURIComponent(orderNumber)}`)
      const data = (await response.json().catch(() => null)) as
        | { status?: string; paid?: boolean }
        | null

      if (data?.status) {
        setStatus(data.status)
        if (data.paid) setNote('')
        else setNote('No payment has landed on this order yet.')
      } else {
        setNote('Could not check right now. Try again in a moment.')
      }
    } catch {
      setNote('Could not check right now. Check your connection.')
    } finally {
      setChecking(false)
    }
  }, [orderNumber])

  // Poll while the order is still waiting for money.
  useEffect(() => {
    if (!orderNumber || paid) return

    let cancelled = false
    const tick = () => {
      if (cancelled) return
      void checkPayment()
    }

    tick()
    const timer = window.setInterval(tick, 8000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [orderNumber, paid, checkPayment])

  // A paid pickup order carries its address, but the address is only handed out
  // after the money lands — so it is fetched when the status flips, not before.
  useEffect(() => {
    if (!paid || !orderNumber || !order?.customer_phone) return
    if (order.delivery_method !== 'pickup' || pickupAddress) return

    let cancelled = false

    void fetch('/api/order-lookup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ order_number: orderNumber, phone: order.customer_phone }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { order?: PlacedOrder } | null) => {
        const found = data?.order?.pickup_address
        if (!cancelled && found) setPickupAddress(found)
      })
      .catch(() => {
        // The confirmation email still carries it; the page says so below.
      })

    return () => {
      cancelled = true
    }
  }, [paid, order, orderNumber, pickupAddress])

  /**
   * The other way into a guest order: the phone number on it. Same bar as
   * /api/track, so an order number on its own still opens nothing.
   */
  async function findOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!orderNumber || lookupState === 'looking') return

    setLookupState('looking')
    setLookupNote('')

    try {
      const response = await fetch('/api/order-lookup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ order_number: orderNumber, phone: phoneInput }),
      })
      const data = (await response.json().catch(() => null)) as
        | { order?: PlacedOrder; error?: string }
        | null

      if (!response.ok || !data?.order) {
        setLookupState('error')
        setLookupNote(data?.error ?? 'Could not find that order.')
        return
      }

      saveOrder(data.order)
      setOrder(data.order)
      setStatus(data.order.status ?? 'awaiting_payment')
      setPickupAddress(data.order.pickup_address ?? null)
      setLookupState('idle')
    } catch {
      setLookupState('error')
      setLookupNote('Could not reach the server. Check your connection.')
    }
  }

  if (!order) {
    if (lookingUp) {
      return (
        <main className="mx-auto max-w-xl px-4 py-20 text-center sm:py-28">
          <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/40">
            Looking for that order
          </p>
        </main>
      )
    }

    return (
      <main className="mx-auto max-w-xl px-4 py-20 sm:py-28">
        <h1 className="font-display text-3xl uppercase leading-none tracking-wide sm:text-4xl">
          Open this order
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-mxt-white/55">
          The phone number you ordered with is the key. Signed in with the account that placed
          it? Then you do not need to type anything — this page reads it for you.
        </p>

        <form onSubmit={findOrder} className="mt-8 space-y-3">
          <input
            value={phoneInput}
            onChange={(event) => setPhoneInput(event.target.value)}
            placeholder="Phone on the order"
            inputMode="tel"
            autoComplete="tel"
            className="w-full border border-mxt-white/20 bg-transparent px-4 py-3 text-sm"
            required
          />
          <button
            type="submit"
            disabled={lookupState === 'looking'}
            className="w-full bg-mxt-white px-6 py-4 font-display text-sm uppercase tracking-[0.12em] text-mxt-black transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            {lookupState === 'looking' ? 'Looking\u2026' : 'Open my order'}
          </button>
        </form>

        {lookupNote && (
          <p role="status" className="mt-4 text-xs text-mxt-red">
            {lookupNote}
          </p>
        )}

        <p className="mt-6 text-[10px] uppercase tracking-[0.25em] text-mxt-white/30">
          Order number {orderNumber}
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/contact"
            className="rounded-full bg-mxt-white px-7 py-3 text-sm font-medium text-mxt-black transition-opacity hover:opacity-85"
          >
            Contact us
          </Link>
          <Link
            to="/shop"
            className="rounded-full border border-mxt-white/25 px-7 py-3 text-sm transition-colors hover:border-mxt-white/60"
          >
            Back to the store
          </Link>
        </div>
      </main>
    )
  }

  const helpUrl = whatsappChatUrl(
    order.whatsapp,
    `Hi MXT, I need help with order ${order.order_number} (${formatNaira(order.total_ngn)}).`,
  )

  const account = order.payment?.account ?? null
  const cardUrl = order.payment?.authorization_url ?? null
  const isCard = order.payment?.channel === 'card'
  const accountName = (account?.account_name ?? order.bank.account_name).trim()
  const accountNameMissing = accountName === '' || accountName.toUpperCase() === 'TBD'
  const holdUntil = new Date(order.reservation_expires_at).toLocaleTimeString('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <p className="text-[10px] uppercase tracking-[0.35em] text-mxt-red">
        {paid ? 'Payment confirmed' : 'Order placed'}
      </p>
      <h1 className="mt-3 font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
        {order.order_number}
      </h1>
      <p className="mt-3 text-sm text-mxt-white/55">
        Keep this number — it is how we find your order.
      </p>

      {paid ? (
        <section className="mt-8 border border-mxt-white/25 bg-mxt-white/[0.04] p-6">
          <h2 className="font-display text-lg uppercase tracking-wide">You&apos;re paid up</h2>
          <p className="mt-2 text-xs leading-relaxed text-mxt-white/60">
            {formatNaira(order.total_ngn)} received. Your caps are off the wall and yours.
          </p>
          <p className="mt-3 text-xs leading-relaxed text-mxt-white/60">
            {order.customer_email
              ? `Your receipt and the ${order.delivery_method === 'pickup' ? 'pickup' : 'delivery'} details are on their way to ${order.customer_email}.`
              : 'Your delivery details go out with the next dispatch message.'}
          </p>
        </section>
      ) : isCard && cardUrl ? (
        <section className="mt-8 border border-mxt-white/15 bg-mxt-white/[0.03] p-6">
          <h2 className="font-display text-lg uppercase tracking-wide">Card payment not finished</h2>
          <p className="mt-2 text-xs leading-relaxed text-mxt-white/55">
            Pay within {holdUntil}. Finish the payment on Paystack and this page updates by
            itself.
          </p>
          <a
            href={cardUrl}
            className="mt-5 inline-block w-full bg-mxt-red px-6 py-4 text-center font-display text-sm uppercase tracking-[0.12em] text-mxt-white transition-opacity hover:opacity-90"
          >
            Pay {formatNaira(order.total_ngn)} with card
          </a>
        </section>
      ) : (
        <section className="mt-8 border border-mxt-white/15 bg-mxt-white/[0.03] p-6">
          <h2 className="font-display text-lg uppercase tracking-wide">
            Transfer {formatNaira(order.total_ngn)}
          </h2>
          {order.payment?.test_mode && (
            <p className="mt-2 border border-mxt-red/40 bg-mxt-red/10 px-3 py-2 text-[11px] uppercase tracking-[0.15em] text-mxt-red">
              Test mode — payments are not live yet. Send the exact amount to the Sterling account
              below and message us on WhatsApp with your receipt; we will mark it paid and email your
              details.
            </p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-mxt-white/55">
            {account
              ? 'Transfer the exact amount to the account below. It is checked automatically — your order confirms itself the moment the money lands, your caps come off the wall then, and the confirmation email follows.'
              : 'Transfer the exact amount to the Sterling account below. It is not checked automatically in this mode — send us the receipt on WhatsApp and we will mark the order paid, drop your caps and email your details.'}{' '}
            Pay within {holdUntil}.
          </p>

          <dl className="mt-5 divide-y divide-mxt-white/10 border-y border-mxt-white/10 text-sm">
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/45">Bank</dt>
              <dd className="text-right">{account?.bank_name || order.bank.bank_name || '—'}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/45">
                Account number
              </dt>
              <dd className="flex items-center gap-3 text-right font-medium tracking-wide">
                {account?.account_number || order.bank.account_number || '—'}
                {account?.account_number && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(account.account_number)
                      setNote('Account number copied.')
                    }}
                    className="text-[9px] uppercase tracking-[0.2em] text-mxt-white/40 transition-colors hover:text-mxt-white"
                  >
                    Copy
                  </button>
                )}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/45">
                Account name
              </dt>
              <dd className="text-right">{accountNameMissing ? 'Confirm on WhatsApp' : accountName}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/45">
                Transfer description
              </dt>
              <dd className="text-right">{order.order_number}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => void checkPayment()}
            disabled={checking}
            className="mt-5 w-full bg-mxt-white px-6 py-4 font-display text-sm uppercase tracking-[0.12em] text-mxt-black transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            {checking ? 'Checking…' : 'I have sent it'}
          </button>

          <p className="mt-3 text-[10px] uppercase leading-relaxed tracking-[0.2em] text-mxt-white/30">
            {account
              ? 'This account number belongs to this order only.'
              : 'Send the receipt on WhatsApp and we will mark it paid.'}
          </p>

          {helpUrl && (
            <a
              href={helpUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block text-[10px] uppercase tracking-[0.25em] text-mxt-white/45 underline-offset-4 transition-colors hover:text-mxt-white hover:underline"
            >
              Payment problem? Message us
            </a>
          )}
        </section>
      )}

      {paid && (
        <section className="mt-6 border-t border-mxt-white/10 pt-6">
          <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/40">Wear it out</p>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-mxt-white/60">
            Post it, tag @mxt. The next drop moves on screenshots, not adverts.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `Just got my MXT — ${order.items.map((item) => item.name).join(' + ')}. ${window.location.origin}/shop`,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="border border-mxt-white/25 px-4 py-2.5 text-[10px] uppercase tracking-[0.18em] transition-colors hover:border-mxt-white/60"
            >
              Share on WhatsApp
            </a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(`${window.location.origin}/shop`)
                  .then(() => setShareNote('Shop link copied.'))
                  .catch(() => setShareNote('Could not copy the link.'))
              }}
              className="border border-mxt-white/25 px-4 py-2.5 text-[10px] uppercase tracking-[0.18em] transition-colors hover:border-mxt-white/60"
            >
              Copy the shop link
            </button>
          </div>
          {shareNote && (
            <p role="status" className="mt-2 text-[10px] uppercase tracking-[0.15em] text-mxt-white/45">
              {shareNote}
            </p>
          )}
        </section>
      )}

      {note && !paid && (
        <p className="mt-4 text-xs text-mxt-white/50" role="status">
          {note}
        </p>
      )}

      <section className="mt-10">
        <h2 className="font-display text-sm uppercase tracking-[0.2em]">What you ordered</h2>

        <ul className="mt-4 divide-y divide-mxt-white/10 border-y border-mxt-white/10">
          {order.items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="flex items-center gap-4 py-3">
              <div className="h-14 w-14 shrink-0 border border-mxt-white/10 bg-mxt-white/[0.03]">
                {item.image && (
                  <img
                    src={item.image}
                    alt={item.name}
                    className="h-full w-full object-contain p-1"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide">{item.name}</p>
                <p className="mt-0.5 text-[11px] text-mxt-white/40">Qty {item.qty}</p>
              </div>
              <p className="text-xs text-mxt-white/70">
                {formatNaira(item.unit_price_ngn * item.qty)}
              </p>
            </li>
          ))}
        </ul>

        <dl className="mt-4 space-y-2 text-xs">
          <div className="flex items-baseline justify-between">
            <dt className="text-mxt-white/50">Subtotal</dt>
            <dd>{formatNaira(order.subtotal_ngn)}</dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="text-mxt-white/50">
              {order.delivery_method === 'pickup' ? 'Pickup' : 'Delivery'}
            </dt>
            <dd>{order.delivery_fee_ngn === 0 ? 'Free' : formatNaira(order.delivery_fee_ngn)}</dd>
          </div>
          <div className="flex items-baseline justify-between border-t border-mxt-white/10 pt-3">
            <dt className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/50">
              {paid ? 'Total paid' : 'Total'}
            </dt>
            <dd className="font-display text-xl tracking-wide">{formatNaira(order.total_ngn)}</dd>
          </div>
        </dl>
      </section>

      <section className="mt-10 border-t border-mxt-white/10 pt-6 text-xs leading-relaxed text-mxt-white/50">
        <h2 className="font-display text-sm uppercase tracking-[0.2em] text-mxt-white">
          {order.delivery_method === 'pickup' ? 'Pickup' : 'Delivering to'}
        </h2>
        <p className="mt-3">
          {order.customer_name} · {order.customer_phone}
        </p>
        {order.delivery_method === 'pickup' ? (
          paid && pickupAddress ? (
            <p className="mt-1">
              Collect at <span className="text-mxt-white">{pickupAddress}</span>. Bring this order
              number and the phone you ordered with.
            </p>
          ) : (
            <p className="mt-1">
              {paid
                ? 'The pickup address is in your confirmation email.'
                : 'The pickup address comes with your confirmation email once payment lands.'}
            </p>
          )
        ) : (
          <p className="mt-1">
            {order.delivery_address}
            {order.delivery_state ? `, ${order.delivery_state}` : ''}
          </p>
        )}
        {order.customer_email && <p className="mt-1">{order.customer_email}</p>}
      </section>

      <div className="mt-10 flex flex-wrap gap-6">
        <Link
          to="/shop"
          className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/45 transition-colors hover:text-mxt-white"
        >
          ← Keep shopping
        </Link>
        <Link
          to="/track"
          className="text-[10px] uppercase tracking-[0.25em] text-mxt-white/45 transition-colors hover:text-mxt-white"
        >
          Track this order →
        </Link>
      </div>
    </main>
  )
}
