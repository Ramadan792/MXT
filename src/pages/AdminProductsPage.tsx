import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../lib/authContext'
import { formatNaira, hasPriceSlash } from '../lib/format'
import { authHeaders } from '../lib/ordersApi'
import { usePageMeta } from '../lib/seo'
import type { Drop, DropType, Product } from '../types/database'

type ProductDraft = {
  slug: string
  name: string
  price_ngn: string
  compare_at_price_ngn: string
  stock: string
  drop_name: string
  drop_type: DropType
  is_active: boolean
  images: string[]
  sort_order: string
}

const emptyDraft: ProductDraft = {
  slug: '',
  name: '',
  price_ngn: '15000',
  compare_at_price_ngn: '',
  stock: '0',
  drop_name: '',
  drop_type: 'limited',
  is_active: true,
  images: [],
  sort_order: '0',
}

const buttonBase =
  'border px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] transition-colors disabled:opacity-40'
const buttonOn = `${buttonBase} border-mxt-white bg-mxt-white text-mxt-black hover:opacity-85`
const buttonOff = `${buttonBase} border-mxt-white/25 text-mxt-white/70 hover:border-mxt-white/60 hover:text-mxt-white`

function draftFromProduct(product: Product): ProductDraft {
  return {
    slug: product.slug,
    name: product.name,
    price_ngn: String(product.price_ngn),
    compare_at_price_ngn: product.compare_at_price_ngn != null ? String(product.compare_at_price_ngn) : '',
    stock: String(product.stock),
    drop_name: product.drop_name ?? 'MXT First Edition',
    drop_type: product.drop_type,
    is_active: product.is_active,
    images: product.images ?? [],
    sort_order: String(product.sort_order),
  }
}

function draftToPayload(draft: ProductDraft) {
  return {
    slug: draft.slug,
    name: draft.name,
    price_ngn: Number(draft.price_ngn),
    compare_at_price_ngn: draft.compare_at_price_ngn.trim() === '' ? null : Number(draft.compare_at_price_ngn),
    stock: Number(draft.stock),
    drop_name: draft.drop_name,
    drop_type: draft.drop_type,
    is_active: draft.is_active,
    images: draft.images,
    sort_order: Number(draft.sort_order),
  }
}

type WaitlistRow = { email: string; created_at: string; product: string }

type ReviewRow = {
  id: string
  name: string
  rating: number
  body: string
  approved: boolean
  created_at: string
  product: string
}

/** ISO timestamp → the value a datetime-local input expects, in local time. */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

/**
 * One drop's opening time and early-access code.
 *
 * A drop with a future opening time is hidden from the shop and the catalog
 * until the code opens it. The code itself never comes back from the server —
 * only whether one exists.
 */
function DropRow({
  drop,
  capCount,
  onDelete,
  onShelfChanged,
  onSaved,
}: {
  drop: Drop
  capCount: number
  onDelete: () => void
  onShelfChanged: (message: string) => void
  onSaved: () => void
}) {
  const [opensAt, setOpensAt] = useState(toLocalInput(drop.opens_at))
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  async function shelf(active: boolean) {
    setBusy(true)
    setNote('')
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'set_drop_shelf', name: drop.name, active }),
      })
      const data = (await response.json().catch(() => null)) as
        | { message?: string; error?: string }
        | null
      if (!response.ok) {
        setNote(data?.error ?? 'Could not move the drop.')
        return
      }
      onShelfChanged(data?.message ?? 'Done.')
    } catch {
      setNote('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  async function save(clearCode: boolean) {
    setBusy(true)
    setNote('')
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({
          action: 'schedule_drop',
          name: drop.name,
          opens_at: opensAt ? new Date(opensAt).toISOString() : '',
          code,
          clear_code: clearCode,
        }),
      })
      const data = (await response.json().catch(() => null)) as { error?: string } | null
      if (!response.ok) {
        setNote(data?.error ?? 'Could not save.')
        return
      }
      setCode('')
      setNote(clearCode ? 'Code removed.' : 'Saved.')
      onSaved()
    } catch {
      setNote('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm uppercase tracking-wide">
          {drop.name}
          <span className="ml-2 text-[9px] uppercase tracking-[0.2em] text-mxt-white/35">
            {capCount} cap{capCount === 1 ? '' : 's'}
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {drop.has_code && (
            <span className="text-[9px] uppercase tracking-[0.2em] text-mxt-white/40">
              code set
            </span>
          )}
          <span className="text-[9px] uppercase tracking-[0.2em] text-mxt-white/40">
            {drop.opens_at ? 'scheduled' : 'live'}
          </span>
          <button
            type="button"
            onClick={() => void shelf(false)}
            disabled={busy || capCount === 0}
            className={buttonOff}
          >
            Off shelf
          </button>
          <button
            type="button"
            onClick={() => void shelf(true)}
            disabled={busy || capCount === 0}
            className={buttonOff}
          >
            Back on shelf
          </button>
          <button type="button" onClick={onDelete} disabled={busy} className={buttonOff}>
            Delete
          </button>
        </div>
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
        <label className="block">
          <span className="text-[9px] uppercase tracking-[0.2em] text-mxt-white/35">
            Opens at (empty = live now)
          </span>
          <input
            type="datetime-local"
            value={opensAt}
            onChange={(event) => setOpensAt(event.target.value)}
            className="mt-1 w-full border border-mxt-white/20 bg-transparent px-2 py-1.5 text-xs [color-scheme:dark]"
          />
        </label>
        <label className="block">
          <span className="text-[9px] uppercase tracking-[0.2em] text-mxt-white/35">
            Early code
          </span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder={drop.has_code ? '••••' : 'e.g. MXT-EARLY'}
            className="mt-1 w-full border border-mxt-white/20 bg-transparent px-2 py-1.5 text-xs"
          />
        </label>
        <button
          type="button"
          onClick={() => void save(false)}
          disabled={busy}
          className={buttonOff}
        >
          Save
        </button>
        {drop.has_code && (
          <button
            type="button"
            onClick={() => void save(true)}
            disabled={busy}
            className={buttonOff}
          >
            Clear code
          </button>
        )}
      </div>

      {note && (
        <p className="mt-1 text-[10px] uppercase tracking-[0.15em] text-mxt-white/45">{note}</p>
      )}
    </li>
  )
}

export default function AdminProductsPage() {
  usePageMeta({ title: 'Admin — products — MXT', path: '/admin/products', noindex: true })

  const { user, loading } = useAuth()
  const [products, setProducts] = useState<Product[]>([])
  const [drops, setDrops] = useState<Drop[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading')
  const [newDropName, setNewDropName] = useState('')
  const [dropBusy, setDropBusy] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [uploading, setUploading] = useState(false)
  const [waitlist, setWaitlist] = useState<WaitlistRow[]>([])
  const [reviews, setReviews] = useState<ReviewRow[]>([])
  const [deskNote, setDeskNote] = useState('')
  const [bulk, setBulk] = useState({ drop_name: '', price_ngn: '15000', stock: '1' })
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkNote, setBulkNote] = useState('')

  const load = useCallback(async () => {
    setState('loading')
    try {
      const response = await fetch('/api/admin-products', {
        headers: await authHeaders(),
        cache: 'no-store',
      })
      if (response.status === 401 || response.status === 403) {
        setState('denied')
        return
      }
      if (!response.ok) {
        setState('error')
        return
      }
      const data = (await response.json().catch(() => null)) as { products?: Product[] } | null
      setProducts(data?.products ?? [])
      setState('ready')
    } catch {
      setState('error')
    }
  }, [])

  const loadDrops = useCallback(async () => {
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'list_drops' }),
      })
      if (!response.ok) return
      const data = (await response.json().catch(() => null)) as { drops?: Drop[] } | null
      setDrops(data?.drops ?? [])
    } catch {
      // ignore
    }
  }, [])

  const loadDeskLists = useCallback(async () => {
    try {
      const headers = { 'content-type': 'application/json', ...(await authHeaders()) }

      const [waitlistResponse, reviewsResponse] = await Promise.all([
        fetch('/api/admin-products', {
          method: 'POST',
          headers,
          body: JSON.stringify({ action: 'list_waitlist' }),
        }),
        fetch('/api/admin-products', {
          method: 'POST',
          headers,
          body: JSON.stringify({ action: 'list_reviews' }),
        }),
      ])

      const waitlistData = (await waitlistResponse.json().catch(() => null)) as {
        waitlist?: WaitlistRow[]
      } | null
      const reviewData = (await reviewsResponse.json().catch(() => null)) as {
        reviews?: ReviewRow[]
      } | null

      setWaitlist(waitlistData?.waitlist ?? [])
      setReviews(reviewData?.reviews ?? [])
    } catch {
      // A desk section failing must never take the catalogue down with it.
    }
  }, [])

  useEffect(() => {
    if (loading) return
    if (!user) {
      setState('denied')
      return
    }
    void load()
    void loadDrops()
    void loadDeskLists()
  }, [user, loading, load, loadDrops, loadDeskLists])

  async function createDrop() {
    const name = newDropName.trim()
    if (!name) return
    setDropBusy(true)
    setNote('')
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'create_drop', name }),
      })
      const data = (await response.json().catch(() => null)) as { drop?: Drop; error?: string } | null
      if (!response.ok) {
        setNote(data?.error ?? 'Could not create the drop.')
        return
      }
      if (data?.drop) {
        setDrops((current) =>
          [...current, data.drop!].sort((a, b) => a.name.localeCompare(b.name)),
        )
        setNewDropName('')
        setNote(`Drop “${data.drop.name}” created.`)
        await loadDrops()
      } else {
        setNote('Drop created, but the server did not return it. Refreshing…')
        await loadDrops()
      }
    } catch {
      setNote('Could not reach the server.')
    } finally {
      setDropBusy(false)
    }
  }

  async function deleteDrop(id: string) {
    setDropBusy(true)
    setNote('')
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'delete_drop', id }),
      })
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null
        setNote(data?.error ?? 'Could not delete the drop.')
        return
      }
      setDrops((current) => current.filter((drop) => drop.id !== id))
      setNote('Drop deleted.')
    } catch {
      setNote('Could not reach the server.')
    } finally {
      setDropBusy(false)
    }
  }

  /** One cap on or off the wall, without opening the whole form. */
  async function setProductActive(product: Product, active: boolean) {
    setNote('')
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'update', id: product.id, product: { is_active: active } }),
      })
      const data = (await response.json().catch(() => null)) as { error?: string } | null
      if (!response.ok) {
        setNote(data?.error ?? 'That did not go through.')
        return
      }
      setProducts((current) =>
        current.map((item) => (item.id === product.id ? { ...item, is_active: active } : item)),
      )
      setNote(`${product.name} ${active ? 'back on the wall' : 'off the wall'}.`)
    } catch {
      setNote('Could not reach the server.')
    }
  }

  async function deleteProduct(product: Product) {
    if (!window.confirm(`Delete ${product.name}? This cannot be undone.`)) return

    setNote('')
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'delete_product', id: product.id }),
      })
      const data = (await response.json().catch(() => null)) as
        | { message?: string; error?: string }
        | null
      if (!response.ok) {
        setNote(data?.error ?? 'Could not delete it.')
        return
      }
      setNote(data?.message ?? 'Deleted.')
      if (editingId === product.id) startNew()
      await load()
      await loadDrops()
    } catch {
      setNote('Could not reach the server.')
    }
  }

  function startNew() {
    setEditingId(null)
    setDraft(emptyDraft)
    setNote('')
  }

  function startEdit(product: Product) {
    setEditingId(product.id)
    setDraft(draftFromProduct(product))
    setNote('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function save() {
    setBusy(true)
    setNote('')
    try {
      const action = editingId ? 'update' : 'create'
      const body =
        action === 'create'
          ? { action, product: draftToPayload(draft) }
          : { action, id: editingId, product: draftToPayload(draft) }

      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify(body),
      })

      const data = (await response.json().catch(() => null)) as
        | { product?: Product; error?: string; restock_emails?: number }
        | null

      if (!response.ok) {
        setNote(data?.error ?? 'That did not go through.')
        return
      }

      const restocked = data?.restock_emails ?? 0
      setNote(
        `${editingId ? 'Product updated.' : 'Product added.'}${
          restocked > 0 ? ` ${restocked} on the waitlist emailed.` : ''
        }`,
      )
      if (data?.product) {
        setProducts((current) => {
          const without = current.filter((item) => item.id !== data.product!.id)
          return [...without, data.product!].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
        })
      }
      await load()
      if (!editingId) setDraft(emptyDraft)
    } catch {
      setNote('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

    /**
   * Strip the background, then upload. Shared by the single-image picker and
   * the drop-day batch, so both produce the same floating cut-out.
   */
  async function processImage(file: File): Promise<string> {
    let uploadFile: File = file
    try {
      const { removeBackground } = await import('@imgly/background-removal')
      const blob = await removeBackground(file, { output: { format: 'image/png' } })
      uploadFile = new File([blob], file.name.replace(/\.[^.]+$/, '') + '.png', {
        type: 'image/png',
      })
    } catch {
      // Fall back to the original image if background removal fails.
      uploadFile = file
    }

    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const result = String(reader.result ?? '')
        resolve(result.split(',')[1] ?? '')
      }
      reader.onerror = () => reject(new Error('read failed'))

      reader.readAsDataURL(uploadFile)
    })

    const response = await fetch('/api/admin-products', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({
        action: 'upload_image',
        filename: uploadFile.name,
        contentType: uploadFile.type,
        data,
      }),
    })

    const payload = (await response.json().catch(() => null)) as { url?: string; error?: string } | null
    if (!response.ok || !payload?.url) {
      throw new Error(payload?.error ?? 'Image upload failed.')
    }

    return payload.url
  }

  async function uploadImage(file: File) {
    setUploading(true)
    setNote('')
    try {
      const url = await processImage(file)
      setDraft((current) => ({ ...current, images: [...current.images, url] }))
      setNote('Image uploaded.')
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not upload the image.')
    } finally {
      setUploading(false)
    }
  }

  /**
   * Drop day: one drop name, one price, a folder of photos. Each photo becomes
   * a cap named after its file, so eight caps take one pass instead of eight
   * forms.
   */
  async function addBulk(files: File[]) {
    const dropName = bulk.drop_name.trim()
    if (!dropName) {
      setBulkNote('Choose the drop these caps belong to first.')
      return
    }

    setBulkBusy(true)
    setBulkNote('')

    let added = 0
    const failures: string[] = []

    for (const file of files) {
      try {
        const url = await processImage(file)
        const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
        const name = base || 'MXT cap'
        const slug = name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')

        const response = await fetch('/api/admin-products', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(await authHeaders()) },
          body: JSON.stringify({
            action: 'create',
            product: {
              slug,
              name,
              price_ngn: Number(bulk.price_ngn),
              stock: Number(bulk.stock),
              drop_name: dropName,
              drop_type: 'limited',
              is_active: true,
              images: [url],
              sort_order: 0,
            },
          }),
        })

        const data = (await response.json().catch(() => null)) as { error?: string } | null
        if (!response.ok) throw new Error(data?.error ?? 'Could not add it.')
        added += 1
      } catch (error) {
        failures.push(`${file.name}: ${error instanceof Error ? error.message : 'failed'}`)
      }
    }

    setBulkNote(
      `${added} cap${added === 1 ? '' : 's'} added${
        failures.length > 0 ? ` · ${failures.length} failed (${failures[0]})` : ''
      }.`,
    )
    setBulkBusy(false)
    await load()
    await loadDrops()
  }

  async function setReviewApproved(id: string, approved: boolean) {
    setDeskNote('')
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'approve_review', id, approved }),
      })
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null
        setDeskNote(data?.error ?? 'Could not update the review.')
        return
      }
      setReviews((current) =>
        current.map((review) => (review.id === id ? { ...review, approved } : review)),
      )
      setDeskNote(approved ? 'Review published.' : 'Review hidden.')
    } catch {
      setDeskNote('Could not reach the server.')
    }
  }

  async function deleteReview(id: string) {
    setDeskNote('')
    try {
      const response = await fetch('/api/admin-products', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'delete_review', id }),
      })
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null
        setDeskNote(data?.error ?? 'Could not delete the review.')
        return
      }
      setReviews((current) => current.filter((review) => review.id !== id))
      setDeskNote('Review deleted.')
    } catch {
      setDeskNote('Could not reach the server.')
    }
  }

  function downloadWaitlist() {
    const rows = [
      ['email', 'cap', 'joined'],
      ...waitlist.map((row) => [row.email, row.product, row.created_at]),
    ]
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'mxt-waitlist.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  function removeImage(url: string) {
    setDraft((current) => ({
      ...current,
      images: current.images.filter((image) => image !== url),
    }))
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
    <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-mxt-white/10 pb-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">Owner</p>
          <h1 className="mt-2 font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
            Product desk
          </h1>
        </div>
        <div className="flex gap-2">
          <Link to="/admin" className={buttonOff}>
            Orders
          </Link>
          <button type="button" onClick={startNew} className={buttonOn}>
            New product
          </button>
        </div>
      </div>

      {note && (
        <p role="status" className="mt-4 text-xs uppercase tracking-[0.15em] text-mxt-white/60">
          {note}
        </p>
      )}

      <section className="mt-8 border border-mxt-white/12 p-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-mxt-white/10 pb-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">Drops</p>
            <h2 className="mt-1 font-display text-xl uppercase tracking-wide">Create a drop</h2>
          </div>
        </div>

        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void createDrop()
          }}
        >
          <label className="min-w-[220px] flex-1">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Drop name</span>
            <input
              type="text"
              value={newDropName}
              onChange={(event) => setNewDropName(event.target.value)}
              placeholder="e.g. MXT Second Drop"
              className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
            />
          </label>
          <button type="submit" disabled={dropBusy || !newDropName.trim()} className={buttonOn}>
            {dropBusy ? 'Saving…' : 'Create drop'}
          </button>
        </form>

        {drops.length > 0 && (
          <ul className="mt-4 divide-y divide-mxt-white/10">
            {drops.map((drop) => (
              <DropRow
                key={drop.id}
                drop={drop}
                capCount={products.filter((product) => product.drop_name === drop.name).length}
                onDelete={() => void deleteDrop(drop.id)}
                onShelfChanged={(message) => {
                  setNote(message)
                  void load()
                }}
                onSaved={() => void loadDrops()}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8 grid gap-8 lg:grid-cols-2">
        <div className="border border-mxt-white/12 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-mxt-white/10 pb-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">Waitlist</p>
              <h2 className="mt-1 font-display text-xl uppercase tracking-wide">
                {waitlist.length} waiting
              </h2>
            </div>
            {waitlist.length > 0 && (
              <button type="button" onClick={downloadWaitlist} className={buttonOff}>
                Download CSV
              </button>
            )}
          </div>

          {waitlist.length === 0 ? (
            <p className="mt-3 text-xs leading-relaxed text-mxt-white/45">
              Nobody is waiting right now. A sold-out cap collects them here, and they are mailed
              when it is back.
            </p>
          ) : (
            <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto text-[11px] text-mxt-white/60">
              {waitlist.slice(0, 100).map((row, index) => (
                <li key={`${row.email}-${index}`} className="flex justify-between gap-3">
                  <span className="truncate">{row.email}</span>
                  <span className="shrink-0 text-mxt-white/35">{row.product}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border border-mxt-white/12 p-5">
          <div className="border-b border-mxt-white/10 pb-3">
            <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">Reviews</p>
            <h2 className="mt-1 font-display text-xl uppercase tracking-wide">
              {reviews.filter((review) => !review.approved).length} to approve
            </h2>
          </div>

          {reviews.length === 0 ? (
            <p className="mt-3 text-xs leading-relaxed text-mxt-white/45">
              No reviews yet. A paid order can write one on its cap page; nothing goes public until
              you approve it here.
            </p>
          ) : (
            <ul className="mt-3 max-h-72 divide-y divide-mxt-white/10 overflow-y-auto">
              {reviews.map((review) => (
                <li key={review.id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs uppercase tracking-wide">
                      {review.name}{' '}
                      <span className="text-mxt-red">{'★'.repeat(review.rating)}</span>
                    </p>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-mxt-white/35">
                      {review.product} · {review.approved ? 'live' : 'pending'}
                    </p>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-mxt-white/60">{review.body}</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void setReviewApproved(review.id, !review.approved)}
                      className={buttonOff}
                    >
                      {review.approved ? 'Hide' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteReview(review.id)}
                      className={buttonOff}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {deskNote && (
        <p role="status" className="mt-4 text-xs uppercase tracking-[0.15em] text-mxt-white/60">
          {deskNote}
        </p>
      )}

      <section className="mt-8 grid gap-8 lg:grid-cols-[360px_1fr]">
        <form
          className="space-y-4 border border-mxt-white/12 p-5"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <h2 className="font-display text-xl uppercase tracking-wide">
            {editingId ? 'Edit product' : 'Add product'}
          </h2>

          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Name</span>
            <input
              value={draft.name}
              onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
              className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
              required
            />
          </label>

          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Slug</span>
            <input
              value={draft.slug}
              onChange={(event) => setDraft((current) => ({ ...current, slug: event.target.value }))}
              className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
              required
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Price (₦)</span>
              <input
                type="number"
                min="0"
                step="1"
                value={draft.price_ngn}
                onChange={(event) => setDraft((current) => ({ ...current, price_ngn: event.target.value }))}
                className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
                required
              />
            </label>

            <label className="block">
              <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Stock</span>
              <input
                type="number"
                min="0"
                step="1"
                value={draft.stock}
                onChange={(event) => setDraft((current) => ({ ...current, stock: event.target.value }))}
                className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
                required
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">
              Compare-at price (₦, blank = no slash)
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={draft.compare_at_price_ngn}
              onChange={(event) =>
                setDraft((current) => ({ ...current, compare_at_price_ngn: event.target.value }))
              }
              className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Drop</span>
            <select
              value={draft.drop_name}
              onChange={(event) =>
                setDraft((current) => ({ ...current, drop_name: event.target.value }))
              }
              className="mt-1 w-full border border-mxt-white/20 bg-mxt-black px-3 py-2 text-sm"
              required
            >
              <option value="">Choose a drop</option>
              {drops.map((drop) => (
                <option key={drop.id} value={drop.name}>
                  {drop.name}
                </option>
              ))}
              {draft.drop_name && !drops.some((drop) => drop.name === draft.drop_name) && (
                <option value={draft.drop_name}>{draft.drop_name} (not a drop)</option>
              )}
            </select>
            <span className="mt-1 block text-[9px] uppercase leading-relaxed tracking-[0.15em] text-mxt-white/30">
              Only drops you have created. Add one above first.
            </span>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Drop type</span>
              <select
                value={draft.drop_type}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, drop_type: event.target.value as DropType }))
                }
                className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
              >
                <option value="limited">Limited</option>
                <option value="restockable">Restockable</option>
              </select>
            </label>

            <label className="block">
              <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Sort order</span>
              <input
                type="number"
                min="0"
                step="1"
                value={draft.sort_order}
                onChange={(event) => setDraft((current) => ({ ...current, sort_order: event.target.value }))}
                className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(event) => setDraft((current) => ({ ...current, is_active: event.target.checked }))}
            />
            Active on storefront
          </label>

          <div>
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Images</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {draft.images.map((image) => (
                <div key={image} className="relative h-16 w-16 overflow-hidden border border-mxt-white/15">
                  <img src={image} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeImage(image)}
                    className="absolute right-0 top-0 bg-mxt-black/80 px-1 text-[10px] text-mxt-white"
                    aria-label="Remove image"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <label className="mt-3 inline-block cursor-pointer border border-mxt-white/25 px-3 py-2 text-[10px] uppercase tracking-[0.18em] hover:border-mxt-white/60">
              {uploading ? 'Uploading…' : 'Upload image'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                disabled={uploading}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void uploadImage(file)
                  event.target.value = ''
                }}
              />
            </label>
          </div>

          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={busy} className={buttonOn}>
              {busy ? 'Saving…' : editingId ? 'Save changes' : 'Add product'}
            </button>
            {editingId && (
              <button type="button" onClick={startNew} className={buttonOff}>
                Cancel
              </button>
            )}
          </div>
        </form>

        <div>
          <h2 className="font-display text-xl uppercase tracking-wide">Catalogue</h2>
          {state === 'loading' && <p className="mt-4 text-sm text-mxt-white/50">Loading products…</p>}
          {state === 'error' && <p className="mt-4 text-sm text-mxt-red">Could not load products.</p>}
          {state === 'ready' && products.length === 0 && (
            <p className="mt-4 text-sm text-mxt-white/50">No products yet.</p>
          )}
          {state === 'ready' && products.length > 0 && (
            <ul className="mt-4 divide-y divide-mxt-white/10">
              {products.map((product) => (
                <li key={product.id} className="flex flex-wrap items-center gap-4 py-4">
                  <div className="h-14 w-14 shrink-0 overflow-hidden border border-mxt-white/15 bg-mxt-white/5">
                    {product.images?.[0] ? (
                      <img src={product.images[0]} alt="" className="h-full w-full object-cover" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-lg uppercase tracking-wide">{product.name}</p>
                    <p className="text-[11px] text-mxt-white/45">
                      {product.slug} · {product.drop_name || 'MXT First Edition'} · {product.drop_type} · sort {product.sort_order}
                    </p>
                  </div>
                  <div className="text-right">
                    {hasPriceSlash(product.compare_at_price_ngn) ? (
                      <p className="text-[10px] uppercase tracking-[0.18em] text-mxt-white/40 line-through">
                        {formatNaira(product.compare_at_price_ngn!)}
                      </p>
                    ) : null}
                    <p className="font-display text-base tracking-wide">{formatNaira(product.price_ngn)}</p>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/40">
                      {product.stock} in stock · {product.is_active ? 'on the wall' : 'off the wall'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => startEdit(product)} className={buttonOff}>
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void setProductActive(product, !product.is_active)}
                      className={buttonOff}
                    >
                      {product.is_active ? 'Off shelf' : 'On shelf'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteProduct(product)}
                      className={buttonOff}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="mt-8 border border-mxt-white/12 p-5">
        <div>
          <p className="text-[10px] uppercase tracking-[0.4em] text-mxt-red">Drop day</p>
          <h2 className="mt-1 font-display text-xl uppercase tracking-wide">
            Add a whole drop at once
          </h2>
          <p className="mt-2 max-w-xl text-xs leading-relaxed text-mxt-white/45">
            Pick the drop, set one price and stock, then choose every photo. Each photo becomes a
            cap named after its file, background removed like the single upload.
          </p>
        </div>

        <form
          className="mt-4 grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]"
          onSubmit={(event) => {
            event.preventDefault()
            const form = event.currentTarget
            const input = form.querySelector<HTMLInputElement>('input[type="file"]')
            const files = Array.from(input?.files ?? [])
            if (files.length === 0) {
              setBulkNote('Choose at least one photo.')
              return
            }
            void addBulk(files)
            if (input) input.value = ''
          }}
        >
          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Drop</span>
            <select
              value={bulk.drop_name}
              onChange={(event) =>
                setBulk((current) => ({ ...current, drop_name: event.target.value }))
              }
              className="mt-1 w-full border border-mxt-white/20 bg-mxt-black px-3 py-2 text-sm"
              required
            >
              <option value="">Choose a drop</option>
              {drops.map((drop) => (
                <option key={drop.id} value={drop.name}>
                  {drop.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">
              Price (₦)
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={bulk.price_ngn}
              onChange={(event) =>
                setBulk((current) => ({ ...current, price_ngn: event.target.value }))
              }
              className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">
              Stock each
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={bulk.stock}
              onChange={(event) =>
                setBulk((current) => ({ ...current, stock: event.target.value }))
              }
              className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Photos</span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              disabled={bulkBusy}
              className="mt-1 w-full text-[10px] text-mxt-white/60 file:mr-2 file:border-0 file:bg-mxt-white/10 file:px-2 file:py-1.5 file:text-[10px] file:uppercase file:tracking-[0.15em] file:text-mxt-white"
            />
          </label>

          <button type="submit" disabled={bulkBusy} className={`${buttonOn} self-end`}>
            {bulkBusy ? 'Adding…' : 'Add caps'}
          </button>
        </form>

        {bulkNote && (
          <p role="status" className="mt-3 text-[10px] uppercase tracking-[0.15em] text-mxt-white/50">
            {bulkNote}
          </p>
        )}
      </section>
    </main>
  )
}
