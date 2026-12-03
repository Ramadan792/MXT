/**
 * WhatsApp links.
 *
 * The number is stored in `settings` as the owner types it (0813…), but
 * wa.me needs the international form (234813…). Anything that is already
 * international is left alone.
 */

export function toWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')
  if (!digits) return null
  return digits.startsWith('0') ? `234${digits.slice(1)}` : digits
}

export function whatsappChatUrl(
  raw: string | null | undefined,
  message?: string,
): string | null {
  const number = toWhatsAppNumber(raw)
  if (!number) return null
  return message
    ? `https://wa.me/${number}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${number}`
}
