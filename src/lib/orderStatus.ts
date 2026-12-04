export const STATUS_LABEL: Record<string, string> = {
  awaiting_payment: 'Waiting for payment',
  paid: 'Paid',
  packed: 'Packed',
  out_for_delivery: 'Out for delivery',
  ready_for_pickup: 'Ready for pickup',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  expired: 'Expired',
  refunded: 'Refunded',
}

export function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status
}
