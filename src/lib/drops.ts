import type { DropType } from '../types/database'

/** Human-readable label and blurb for each drop kind. */
export const DROP_LABEL: Record<DropType, string> = {
  limited: 'Limited drop',
  restockable: 'Restockable',
}

export const DROP_BLURB: Record<DropType, string> = {
  limited: 'One run. No restock.',
  restockable: 'Back when it sells out.',
}