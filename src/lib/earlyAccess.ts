/**
 * Early access, kept in the tab.
 *
 * A drop with a future `opens_at` is hidden from the shop. Entering its code
 * asks the server which drop it belongs to and remembers that name for this
 * session, so the caps appear without ever shipping the code list to the
 * browser. The order endpoint checks the same thing again.
 */

const KEY = 'mxt.early.drops'

export function unlockedDrops(): string[] {
  try {
    const raw = window.sessionStorage.getItem(KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === 'string') : []
  } catch {
    return []
  }
}

export function unlockDrop(name: string): void {
  try {
    const current = new Set(unlockedDrops())
    current.add(name)
    window.sessionStorage.setItem(KEY, JSON.stringify([...current]))
  } catch {
    // Private mode: the drop stays closed for this visit.
  }
}

/** A drop with no opening time, or one in the past, is live. */
export function isDropLive(opensAt: string | null | undefined, now = Date.now()): boolean {
  if (!opensAt) return true
  const time = new Date(opensAt).getTime()
  return Number.isNaN(time) ? true : time <= now
}

export function isDropVisible(
  name: string | null | undefined,
  opensAt: string | null | undefined,
): boolean {
  if (!name) return true
  if (isDropLive(opensAt)) return true
  return unlockedDrops().includes(name)
}

export function earlyCode(): string {
  try {
    return window.sessionStorage.getItem('mxt.early.code') ?? ''
  } catch {
    return ''
  }
}

export function rememberCode(code: string): void {
  try {
    window.sessionStorage.setItem('mxt.early.code', code)
  } catch {
    // ignore
  }
}
