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
