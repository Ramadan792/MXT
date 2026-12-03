import type { DropType } from '../types/database'

/** The order drops appear in the catalog and filters. */
export const DROP_ORDER: DropType[] = ['limited', 'restockable']

/** The only drop that is live right now. */
export const CURRENT_DROP_NAME = 'MXT First Edition'

export const DROP_LABEL: Record<DropType, string> = {
  limited: 'Limited drop',
  restockable: 'Restockable',
}

export const DROP_BLURB: Record<DropType, string> = {
  limited: 'One run. No restock.',
  restockable: 'Back when it sells out.',
}

export function isDropType(value: string | null): value is DropType {
  return value === 'limited' || value === 'restockable'
}
