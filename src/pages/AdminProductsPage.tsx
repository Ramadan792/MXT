import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../lib/authContext'
import { formatNaira } from '../lib/format'
import { authHeaders } from '../lib/ordersApi'
import type { Drop, DropType, Product } from '../types/database'

type ProductDraft = {
  slug: string
  name: string
  price_ngn: string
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
    stock: Number(draft.stock),
    drop_name: draft.drop_name,
    drop_type: draft.drop_type,
    is_active: draft.is_active,
    images: draft.images,
    sort_order: Number(draft.sort_order),
  }
}

export default function AdminProductsPage() {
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

  useEffect(() => {
    if (loading) return
    if (!user) {
      setState('denied')
      return
    }
    void load()
    void loadDrops()
  }, [user, loading, load, loadDrops])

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
        | { product?: Product; error?: string }
        | null

      if (!response.ok) {
        setNote(data?.error ?? 'That did not go through.')
        return
      }

      setNote(editingId ? 'Product updated.' : 'Product added.')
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

  async function uploadImage(file: File) {
    setUploading(true)
    setNote('')
    try {
      // Strip the background so the cap floats on its own (3D drop-shadow).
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
        setNote(payload?.error ?? 'Image upload failed.')
        return
      }

      setDraft((current) => ({ ...current, images: [...current.images, payload.url!] }))
      setNote('Image uploaded.')
    } catch {
      setNote('Could not upload the image.')
    } finally {
      setUploading(false)
    }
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
              <li key={drop.id} className="flex items-center justify-between gap-3 py-2">
                <span className="text-sm uppercase tracking-wide">{drop.name}</span>
                <button
                  type="button"
                  onClick={() => void deleteDrop(drop.id)}
                  disabled={dropBusy}
                  className={buttonOff}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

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
            <span className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/45">Drop name</span>
            <input
              type="text"
              list="drop-name-options"
              value={draft.drop_name}
              onChange={(event) => setDraft((current) => ({ ...current, drop_name: event.target.value }))}
              className="mt-1 w-full border border-mxt-white/20 bg-transparent px-3 py-2 text-sm"
              required
            />
            <datalist id="drop-name-options">
              {drops.map((drop) => (
                <option key={drop.id} value={drop.name} />
              ))}
              {Array.from(new Set(products.map((p) => p.drop_name).filter(Boolean)))
                .filter((name) => !drops.some((drop) => drop.name === name))
                .map((name) => (
                  <option key={name} value={name} />
                ))}
            </datalist>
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
                    <p className="font-display text-base tracking-wide">{formatNaira(product.price_ngn)}</p>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-mxt-white/40">
                      {product.stock} in stock · {product.is_active ? 'active' : 'hidden'}
                    </p>
                  </div>
                  <button type="button" onClick={() => startEdit(product)} className={buttonOff}>
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  )
}
