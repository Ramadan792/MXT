export type Policy = {
  slug: string
  title: string
  updated: string
  sections: { heading: string; body: string[] }[]
}

export const POLICIES: Policy[] = [
  {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    updated: '2 December 2026',
    sections: [
      {
        heading: 'Who we are',
        body: [
          'MXT is a headwear brand based in Lagos, Nigeria. This policy explains what we do with the information you give us when you buy a cap, join the drop list, or message us.',
        ],
      },
      {
        heading: 'Information we collect',
        body: [
          'When you place an order we collect your name, phone number, and — if you choose delivery — your delivery address and state. Email is optional and only used to confirm the order or to tell you about a drop.',
          'We also keep the messages you send us on WhatsApp or email so we can answer them and keep a record of the order.',
        ],
      },
      {
        heading: 'How we use it',
        body: [
          'To confirm, pack and deliver your order. To answer your questions. To send drop updates if you joined the list. Nothing else.',
        ],
      },
      {
        heading: 'Payments',
        body: [
          'Orders are paid by bank transfer. We never ask for card numbers and this site does not collect or store card details.',
        ],
      },
      {
        heading: 'Who we share it with',
        body: [
          'Only the courier that delivers your order (your name, phone and address) and the services that host this site and its database. We do not sell or rent your information to anyone.',
        ],
      },
      {
        heading: 'Cookies',
        body: [
          'This site does not run advertising or analytics cookies. Your browser only stores what is needed for the page to work.',
        ],
      },
      {
        heading: 'Your details',
        body: [
          'You can ask us for a copy of what we hold about you, ask us to correct it, or ask us to delete it. Message us on WhatsApp or use the contact page and we will sort it out.',
        ],
      },
      {
        heading: 'Changes',
        body: [
          'If this policy changes we will update the date at the top of this page.',
        ],
      },
    ],
  },
  {
    slug: 'shipping-policy',
    title: 'Shipping Policy',
    updated: '2 December 2026',
    sections: [
      {
        heading: 'Where we deliver',
        body: [
          'We deliver across Nigeria. Pickup in Lagos is also available by arrangement.',
        ],
      },
      {
        heading: 'Dispatch times',
        body: [
          'Orders are packed and handed to the courier within 1–2 business days of your payment being confirmed. Orders placed on a Sunday or public holiday start counting the next business day.',
        ],
      },
      {
        heading: 'Delivery times',
        body: [
          'Lagos: 1–3 business days after dispatch. Outside Lagos: 2–5 business days after dispatch, depending on the state.',
        ],
      },
      {
        heading: 'Fees',
        body: [
          'The delivery fee depends on your state and is confirmed before you pay. It is shown on your order summary and again on WhatsApp.',
        ],
      },
      {
        heading: 'Pickup',
        body: [
          'If you choose pickup, we send the exact address on WhatsApp once your payment is confirmed. Please bring your order number.',
        ],
      },
      {
        heading: 'Tracking',
        body: [
          'We send the courier details and tracking information on WhatsApp as soon as your parcel leaves us.',
        ],
      },
      {
        heading: 'If delivery fails',
        body: [
          'If the courier cannot reach you within 3 days of the first attempt, the parcel comes back to us. We will refund the cap price and keep the delivery fee, or re-send it at your cost.',
        ],
      },
    ],
  },
  {
    slug: 'refund-policy',
    title: 'Refund Policy',
    updated: '2 December 2026',
    sections: [
      {
        heading: 'All sales are final',
        body: [
          'Caps are produced in small runs, so we do not accept returns or refunds because you changed your mind or chose the wrong colour. Please check the photos and description before you pay.',
        ],
      },
      {
        heading: 'Damaged or wrong item',
        body: [
          'If your cap arrives damaged or you received the wrong one, message us within 48 hours of delivery with photos of the cap and the packaging. We will replace it if it is still in stock, or refund you in full if it is not.',
        ],
      },
      {
        heading: 'Refund timing',
        body: [
          'Approved refunds are sent back to the bank account you paid from within 5 business days. You keep the original transfer receipt, so keep it until your order is settled.',
        ],
      },
      {
        heading: 'Sold-out orders',
        body: [
          'If a cap sells out between your order and our confirmation, we refund you in full — cap price and delivery fee.',
        ],
      },
      {
        heading: 'Sale items',
        body: [
          'Discounted caps follow the same rules as full-price caps.',
        ],
      },
    ],
  },
]

export function findPolicy(slug: string | undefined): Policy | undefined {
  return POLICIES.find((policy) => policy.slug === slug)
}

export function policyPath(slug: string): string {
  return `/policies/${slug}`
}
