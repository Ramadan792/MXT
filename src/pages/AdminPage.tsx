import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../lib/authContext'
import { formatNaira } from '../lib/format'
import { statusLabel } from '../lib/orderStatus'
import { authHeaders } from '../lib/ordersApi'
import { usePageMeta } from '../lib/seo'

type AdminOrder = {
  order_number: string
  status: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  delivery_method: 'delivery' | 'pickup'
  delivery_state: string | null
  delivery_address: string | null
  total_ngn: number
  created_at: string
  paid_at: string | null
  stock_shortfall_at: string | null
  receipt_sent: boolean
  payment_channel: string | null
  has_account: boolean
  tracking_ref: string | null
  tracking_courier: string | null
  items: { name: string; qty: number }[]
}

type WeekStats = {
  views: number
  adds: number
  checkouts: number
  orders: number
  paid: number
  revenue_ngn: number
}

/**
 * The rider's reference, saved against the order so the customer's tracking
 * page has something real to show.
 */
function TrackingForm({ order, onSaved }: { order: AdminOrder; onSaved: () => void }) {
  const [reference, setReference] = useState(order.tracking_ref ?? '')
  const [courier, setCourier] = useState(order.tracking_courier ?? '')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  async function save() {
    setBusy(true)
    setNote('')
    try {
      const response = await fetch('/api/admin-orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({
          order_number: order.order_number,
          action: 'set_tracking',
          tracking_ref: reference,
          tracking_courier: courier,
        }),
      })
      const data = (await response.json().catch(() => null)) as { error?: string } | null
      if (!response.ok) {
        setNote(data?.error ?? 'Could not save.')
        return
      }
      setNote('Saved.')
      onSaved()
    } catch {
      setNote('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 border-t border-mxt-white/10 pt-3">
      <p className="text-[9px] uppercase tracking-[0.2em] text-mxt-white/35">Rider reference</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          value={courier}
          onChange={(event) => setCourier(event.target.value)}
          placeholder="Courier (e.g. GIG)"
          className="w-32 border border-mxt-white/20 bg-transparent px-2 py-1.5 text-xs"
        />
        <input
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          placeholder="Tracking ref"
          className="min-w-40 flex-1 border border-mxt-white/20 bg-transparent px-2 py-1.5 text-xs"
        />
        <button type="button" onClick={() => void save()} disabled={busy} className={buttonOff}>
          Save ref
        </button>
      </div>
      {note && (
        <p className="mt-1 text-[10px] uppercase tracking-[0.15em] text-mxt-white/45">{note}</p>
      )}
    </div>
  )
}

type Action = 'mark_paid' | 'set_status' | 'cancel' | 'refund' | 'resend_receipt'

const FILTERS = [
  '',
  'awaiting_payment',
  'paid',
  'packed',
  'out_for_delivery',
  'ready_for_pickup',
  'delivered',
  'cancelled',
] as const

const buttonBase =
  'border px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] transition-colors disabled:opacity-40'
const buttonOn = `${buttonBase} border-mxt-white bg-mxt-white text-mxt-black hover:opacity-85`
const buttonOff = `${buttonBase} border-mxt-white/25 text-mxt-white/70 hover:border-mxt-white/60 hover:text-mxt-white`

/**
 * The order desk.
 *
 * Owner-only: the function checks the account against `public.owners` and
 * refuses everybody else, so this page is safe to leave on the same domain.
 * It exists because moving an order between nine statuses used to mean opening
 * the Supabase table editor on a phone.
 */
export default function AdminPage() {
  usePageMeta({ title: 'Admin — MXT', path: '/admin', noindex: true })

  const { user, loading } = useAuth()

  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading')
  const [filter, setFilter] = useState<string>('')
  const [busy, setBusy] = useState<string>('')
  const [note, setNote] = useState('')
  const [stats, setStats] = useState<WeekStats | null>(null)

  const load = useCallback(async (status: string) => {
    setState('loading')
    try {
      const response = await fetch(
        `/api/admin-orders${status ? `?status=${encodeURIComponent(status)}` : ''}`,
        { headers: await authHeaders(), cache: 'no-store' },
      )

      if (response.status === 401 || response.status === 403) {
        setState('denied')
        return
      }
      if (!response.ok) {
        setState('error')
        return
      }

      const data = (await response.json().catch(() => null)) as {
        orders?: AdminOrder[]
        stats?: WeekStats
      } | null
      setOrders(data?.orders ?? [])
      setStats(data?.stats ?? null)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [])

  useEffect(() => {
    if (loading) return
    if (!user) {
      setState('denied')
      return
    }
    void load(filter)
  }, [user, loading, filter, load])

  async function act(order: AdminOrder, action: Action, status?: string) {
    setBusy(order.order_number)
    setNote('')
    try {
      const response = await fetch('/api/admin-orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ order_number: order.order_number, action, status }),
      })

      const data = (await response.json().catch(() => null)) as
        | { error?: string; emailed?: boolean; restocked?: number; stock_shortfall?: boolean }
        | null

      if (!response.ok) {
        setNote(data?.error ?? 'That did not go through.')
        return
      }

      const bits = [`${order.order_number} updated`]
      if (typeof data?.restocked === 'number' && data.restocked > 0) {
        bits.push(`${data.restocked} back on the wall`)
      }
      if (data?.stock_shortfall) bits.push('stock was short — check the shelf')
      bits.push(data?.emailed ? 'customer emailed' : 'no email sent')
      setNote(bits.join(' · '))

      await load(filter)
    } catch {
      setNote('Could not reach the server.')
    } finally {
      setBusy('')
    }
  }

  function exportCsv() {
    const header = [
      'order',
      'status',
      'name',
      'phone',
      'email',
      'method',
      'state',
      'address',
      'total_ngn',
      'created_at',
      'paid_at',
      'tracking_ref',
    ]
    const rows = orders.map((order) => [
      order.order_number,
      order.status,
      order.customer_name,
      order.customer_phone,
      order.customer_email ?? '',
      order.delivery_method,
      order.delivery_state ?? '',
      order.delivery_address ?? '',
      order.total_ngn,
      order.created_at,
      order.paid_at ?? '',
      order.tracking_ref ?? '',
    ])
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')

    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `mxt-orders-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  function copySlip(order: AdminOrder) {
    const lines = [
      `MXT ${order.order_number} · ${statusLabel(order.status)}`,
      order.customer_name,
      order.customer_phone,
      order.delivery_method === 'pickup'
        ? 'PICKUP'
        : `DELIVER: ${order.delivery_address ?? ''}, ${order.delivery_state ?? ''}`,
      ...order.items.map((item) => `${item.qty} × ${item.name}`),
      `Total: ${formatNaira(order.total_ngn)}`,
      order.tracking_ref
        ? `Ref: ${order.tracking_courier ? `${order.tracking_courier} ` : ''}${order.tracking_ref}`
        : '',
    ].filter(Boolean)

    void navigator.clipboard
      ?.writeText(lines.join('\n'))
      .then(() => setNote(`Slip for ${order.order_number} copied — paste it to the rider.`))
      .catch(() => setNote('Could not copy the slip.'))
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-20 text-center">
        <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-white/40">Opening</p>
      </main>
    )
  }

  if (state === 'denied') {
    return <Navigate to="/" replace />
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-mxt-white/10 pb-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">Owner</p>
          <h1 className="mt-2 font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
            Order desk
          </h1>
          <Link to="/admin/products" className="mt-3 inline-block text-[10px] uppercase tracking-[0.2em] text-mxt-white/60 hover:text-mxt-white">
            Product desk →
          </Link>
          {stats && (
            <p className="mt-3 text-[10px] uppercase leading-relaxed tracking-[0.16em] text-mxt-white/35">
              Last 7 days · {stats.views} views · {stats.adds} bags · {stats.checkouts} checkouts ·{' '}
              {stats.paid} paid · {formatNaira(stats.revenue_ngn)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={orders.length === 0}
            className={buttonOff}
          >
            CSV
          </button>
          {FILTERS.map((option) => (
            <button
              key={option || 'all'}
              type="button"
              onClick={() => setFilter(option)}
              aria-pressed={filter === option}
              className={filter === option ? buttonOn : buttonOff}
            >
              {option ? statusLabel(option) : 'All'}
            </button>
          ))}
        </div>
      </div>

      {note && (
        <p role="status" className="mt-4 text-xs uppercase tracking-[0.15em] text-mxt-white/60">
          {note}
        </p>
      )}

      {state === 'loading' && (
        <p className="mt-8 text-sm text-mxt-white/50">Loading orders…</p>
      )}

      {state === 'error' && (
        <p className="mt-8 text-sm text-mxt-red">
          Could not load the orders. Try again in a moment.
        </p>
      )}

      {state === 'ready' && orders.length === 0 && (
        <p className="mt-8 text-sm text-mxt-white/50">No orders here.</p>
      )}

      {state === 'ready' && orders.length > 0 && (
        <ul className="mt-8 space-y-4">
          {orders.map((order) => {
            const working = busy === order.order_number
            const paidUp = ['paid', 'packed', 'out_for_delivery', 'ready_for_pickup', 'delivered'].includes(
              order.status,
            )
            const endsHere = order.status === 'cancelled' || order.status === 'refunded'

            return (
              <li key={order.order_number} className="border border-mxt-white/12 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div>
                    <p className="font-display text-xl uppercase tracking-wide">
                      {order.order_number}
                      <span className="ml-3 text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">
                        {statusLabel(order.status)}
                      </span>
                    </p>
                    <p className="mt-1 text-[11px] text-mxt-white/50">
                      {order.customer_name} · {order.customer_phone}
                      {order.delivery_method === 'pickup' ? ' · pickup' : ` · ${order.delivery_state ?? 'delivery'}`}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-display text-lg tracking-wide">{formatNaira(order.total_ngn)}</p>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/40">
                      {new Date(order.created_at).toLocaleDateString('en-NG', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-xs text-mxt-white/55">
                  {order.items.map((item) => `${item.name} × ${item.qty}`).join(' · ') || 'No items'}
                </p>

                {order.delivery_address && (
                  <p className="mt-1 text-[11px] text-mxt-white/40">{order.delivery_address}</p>
                )}

                {paidUp && (
                  <TrackingForm order={order} onSaved={() => void load(filter)} />
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {order.stock_shortfall_at && (
                    <span className="border border-mxt-red/50 bg-mxt-red/10 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-mxt-red">
                      Stock was short
                    </span>
                  )}
                  {!order.receipt_sent && paidUp && (
                    <span className="border border-mxt-white/25 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-mxt-white/60">
                      No receipt
                    </span>
                  )}
                  {!order.has_account && (
                    <span className="border border-mxt-white/25 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-mxt-white/50">
                      Guest checkout
                    </span>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {order.status === 'awaiting_payment' && (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void act(order, 'mark_paid')}
                      className={buttonOn}
                    >
                      Mark paid
                    </button>
                  )}

                  {order.status === 'paid' && (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void act(order, 'set_status', 'packed')}
                      className={buttonOn}
                    >
                      Packed
                    </button>
                  )}

                  {order.status === 'packed' && (
                    <>
                      <button
                        type="button"
                        disabled={working}
                        onClick={() =>
                          void act(
                            order,
                            'set_status',
                            order.delivery_method === 'pickup' ? 'ready_for_pickup' : 'out_for_delivery',
                          )
                        }
                        className={buttonOn}
                      >
                        {order.delivery_method === 'pickup' ? 'Ready for pickup' : 'Out for delivery'}
                      </button>
                      <button
                        type="button"
                        disabled={working}
                        onClick={() => void act(order, 'set_status', 'delivered')}
                        className={buttonOff}
                      >
                        Delivered
                      </button>
                    </>
                  )}

                  {(order.status === 'out_for_delivery' || order.status === 'ready_for_pickup') && (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void act(order, 'set_status', 'delivered')}
                      className={buttonOn}
                    >
                      Delivered
                    </button>
                  )}

                  {paidUp && (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void act(order, 'resend_receipt')}
                      className={buttonOff}
                    >
                      Resend receipt
                    </button>
                  )}

                  <button type="button" onClick={() => copySlip(order)} className={buttonOff}>
                    Copy slip
                  </button>

                  {!endsHere && (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void act(order, 'cancel')}
                      className={buttonOff}
                    >
                      {paidUp ? 'Cancel + restock' : 'Cancel'}
                    </button>
                  )}

                  {paidUp && order.status !== 'refunded' && (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void act(order, 'refund')}
                      className={buttonOff}
                    >
                      Refund
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
