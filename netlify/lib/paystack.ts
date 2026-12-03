/**
 * Paystack, wrapped small.
 *
 * Two ways to pay, both on Paystack:
 *
 *  - Card: `transaction/initialize` returns a hosted checkout URL. We send the
 *    customer there, they pay, Paystack sends them back to /order/<number> and
 *    fires a webhook at us.
 *
 *  - Transfer: `charge` with a `bank_transfer` object creates a temporary
 *    account number tied to that one transaction (Paystack calls it "Pay with
 *    Transfer"). The moment a credit lands in it for the amount, Paystack
 *    fires `charge.success` at our webhook. That is the "listener" — we cannot
 *    read the shop's real bank account, and no bank in Nigeria exposes a
 *    credit-alert stream, so Paystack's own ledger is what gets listened to.
 *
 * Every call returns a result object instead of throwing, because the caller
 * has real work to undo (release stock) when a payment cannot be started.
 */

const BASE = 'https://api.paystack.co'

type Envelope<T> = { status?: boolean; message?: string; data?: T }

export type PaystackResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string }

export type TransferAccount = {
  account_number: string
  account_name: string
  bank_name: string
  expires_at: string
}

export type CardPayment = {
  authorization_url: string
  access_code: string
  reference: string
}

async function call<T>(
  secretKey: string,
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown },
): Promise<PaystackResult<T>> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, {
      method: init.method,
      headers: {
        authorization: `Bearer ${secretKey}`,
        'content-type': 'application/json',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  } catch {
    return { ok: false, message: 'Could not reach Paystack.' }
  }

  const envelope = (await response.json().catch(() => null)) as Envelope<T> | null

  if (!response.ok || !envelope?.status || envelope.data === undefined) {
    return { ok: false, message: envelope?.message ?? `Paystack answered ${response.status}.` }
  }

  return { ok: true, data: envelope.data }
}

/** A temporary account number for one order's exact amount. */
export async function createTransferAccount(options: {
  secretKey: string
  email: string
  amountNgn: number
  reference: string
  expiresAt: string
}): Promise<PaystackResult<TransferAccount>> {
  const result = await call<{
    account_number?: string
    account_name?: string
    bank?: { name?: string }
    account_expires_at?: string
  }>(options.secretKey, '/charge', {
    method: 'POST',
    body: {
      email: options.email,
      amount: Math.round(options.amountNgn * 100),
      reference: options.reference,
      bank_transfer: { account_expires_at: options.expiresAt },
    },
  })

  if (!result.ok) return result

  const { account_number, account_name, bank, account_expires_at } = result.data

  if (!account_number || !account_name) {
    return { ok: false, message: 'Paystack did not return an account number.' }
  }

  return {
    ok: true,
    data: {
      account_number,
      account_name,
      bank_name: bank?.name ?? '',
      expires_at: account_expires_at ?? options.expiresAt,
    },
  }
}

/** The hosted card checkout page. */
export async function createCardCheckout(options: {
  secretKey: string
  email: string
  amountNgn: number
  reference: string
  callbackUrl: string
}): Promise<PaystackResult<CardPayment>> {
  const result = await call<{
    authorization_url?: string
    access_code?: string
    reference?: string
  }>(options.secretKey, '/transaction/initialize', {
    method: 'POST',
    body: {
      email: options.email,
      amount: Math.round(options.amountNgn * 100),
      reference: options.reference,
      callback_url: options.callbackUrl,
      channels: ['card'],
    },
  })

  if (!result.ok) return result

  const { authorization_url, access_code, reference } = result.data

  if (!authorization_url) {
    return { ok: false, message: 'Paystack did not return a checkout URL.' }
  }

  return {
    ok: true,
    data: {
      authorization_url,
      access_code: access_code ?? '',
      reference: reference ?? options.reference,
    },
  }
}

/** Ask Paystack what actually happened to a reference. */
export async function verifyTransaction(
  secretKey: string,
  reference: string,
): Promise<PaystackResult<{ status: string; amount: number; reference: string }>> {
  return call<{ status?: string; amount?: number; reference?: string }>(
    secretKey,
    `/transaction/verify/${encodeURIComponent(reference)}`,
    { method: 'GET' },
  ).then((result) => {
    if (!result.ok) return result
    return {
      ok: true as const,
      data: {
        status: result.data.status ?? 'unknown',
        amount: Number(result.data.amount ?? 0),
        reference: result.data.reference ?? reference,
      },
    }
  })
}

/**
 * Paystack signs each webhook with HMAC-SHA512 of the raw body, keyed on the
 * secret key, and puts it in `x-paystack-signature`. Without this check anyone
 * who found the URL could mark orders paid for free.
 */
export async function isValidWebhookSignature(
  rawBody: string,
  signature: string | null,
  secretKey: string,
): Promise<boolean> {
  if (!signature) return false

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretKey),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign'],
  )
  const digest = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)),
  )

  let expected = ''
  for (const byte of digest) expected += byte.toString(16).padStart(2, '0')

  if (expected.length !== signature.length) return false

  // Compare in constant time so the signature cannot be guessed byte by byte.
  let difference = 0
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index)
  }
  return difference === 0
}
