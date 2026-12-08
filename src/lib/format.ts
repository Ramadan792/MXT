/**
 * Money helpers.
 *
 * Rule for the whole project: money is stored and moved around as an integer
 * number of whole naira. Formatting for humans happens only at render time.
 */

const naira = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
})

/** 15000 -> "₦15,000" */
export function formatNaira(amountNgn: number): string {
  return naira.format(amountNgn)
}

/**
 * A cap is "on a slash" when an original (compare-at) price exists. The server
 * rejects a compare-at price that is not higher than the sale price, so no
 * extra check is needed here.
 */
export function hasPriceSlash(compareAtNgn: number | null): boolean {
  return compareAtNgn !== null
}
