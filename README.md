# MXT — storefront

E-commerce site for **MXT**, a Lagos streetwear cap brand. This repository is
currently at **Stage 2: the showroom wall**.

> Built so far: project scaffold, Supabase schema + seed + grants, Row Level
> Security, a Netlify config with a functions folder, and the showroom wall —
> every active cap hung on one wall, ordered by `sort_order`, with stock
> counts and the sold-out placard.
>
> Music: a playlist of the tracks in `public/music/` (listed in `TRACKS` inside
> `src/components/MusicPlayer.tsx`). They play in order and loop, with a mute
> button that remembers the choice. If none of the files are there, the mute
> button simply does not appear.

---

## Stack

| Layer      | Choice                                       |
| ---------- | -------------------------------------------- |
| Frontend   | React 18 + Vite + TypeScript + Tailwind CSS  |
| State      | Zustand (installed, first used in the cart)  |
| Database   | Supabase (Postgres + RLS, Auth, Storage)     |
| Server     | Netlify Functions (the only place secrets live) |
| Payments   | Bank transfer only, confirmed at /admin      |
| Fonts      | Anton (headings), Inter (body)               |

## Design tokens

Defined once in `tailwind.config.js`, used everywhere as Tailwind classes.

| Token            | Value     | Tailwind class            |
| ---------------- | --------- | ------------------------- |
| Background       | `#0B0B0C` | `bg-mxt-black`            |
| Text             | `#F2F2F0` | `text-mxt-white`          |
| Accent (MXT red) | `#D6141E` | `bg-mxt-red`, `text-mxt-red` |
| Heading font     | Anton     | `font-display`            |
| Body font        | Inter     | `font-sans` (default)     |

The sold-out label reads “sold the fuck out” **on-site only** — never in page
titles, meta descriptions, or social previews.

---

## Folder structure

```
.
├── index.html                  # page shell + Google Fonts (Anton, Inter)
├── netlify.toml                # build, functions folder, /api/* redirects
├── netlify/functions/          # server-side code (secrets live here)
│   └── health.ts               # GET /api/health — proves functions work
├── supabase/migrations/        # SQL, run in filename order
│   ├── ..._enums_sequence_helpers.sql
│   ├── ..._tables.sql
│   ├── ..._row_level_security.sql
│   └── ..._seed_stage1.sql
├── src/
│   ├── components/             # Header, ShowroomWall, WallPiece
│   ├── lib/                    # supabase client, money formatting
│   ├── types/database.ts       # shared types for every table
│   ├── App.tsx                 # placeholder home page
│   ├── index.css               # Tailwind entry
│   └── main.tsx
├── .env.example                # every variable, with where to find it
└── tailwind.config.js          # design tokens
```

`src/stores/` will appear in Stage 2 for the Zustand cart store.

---

## Local setup

Requires **Node 20+** (built with Node 24).

```bash
npm install            # install dependencies
cp .env.example .env   # then paste your Supabase URL + anon key
npm run dev            # http://localhost:5173
```

Other scripts:

```bash
npm run build      # type-check, then production build into dist/
npm run preview    # serve the production build locally
npm run lint       # ESLint
```

### Environment variables

Only two reach the browser, and that is safe because they are public by design:

| Variable                 | Used by         | Notes                              |
| ------------------------ | --------------- | ---------------------------------- |
| `VITE_SUPABASE_URL`      | browser         | Public.                            |
| `VITE_SUPABASE_ANON_KEY` | browser         | Public. RLS decides what it sees.  |
| `SUPABASE_URL`           | Netlify Functions | Server only.                     |
| `SUPABASE_SERVICE_ROLE_KEY` | Netlify Functions | Server only. **Bypasses RLS.** |

Anything prefixed `VITE_` is compiled into the JavaScript every visitor
downloads. The service role key must never carry that prefix, never be pasted
into a component, and never be committed. `.env` is git-ignored; if the service
key ever leaks, rotate it in Supabase → Project Settings → API.

---

## Database

Five migrations, applied in order:

1. **enums + sequence + helper** — `drop_type`, `order_status`,
   `delivery_method`; the `order_number_seq` counter (starts at 1042);
   `set_updated_at()`.
2. **tables** — `products`, `orders`, `order_items`, `settings`,
   `email_signups`, with indexes, triggers and CHECK constraints (money ≥ 0,
   stock ≥ 0, `subtotal + delivery_fee = total`).
3. **RLS** — public reads active products and public settings; orders,
   order_items and email_signups are closed to the public; the owner and the
   server can reach everything.
4. **grants** — table privileges (`GRANT`) for `anon`, `authenticated` and
   `service_role`. RLS decides which *rows* a role sees; a GRANT decides
   whether it may touch the table at all. Without this, the API answers
   `42501 permission denied for table products`. `anon` gets read-only on
   products and settings, nothing else.
5. **seed** — 3 caps at ₦15,000 (Black 5, Red 5, Camo 1) and the shop settings.
   Safe to re-run (`ON CONFLICT DO NOTHING`).

### Applying them

Easiest, no tooling to install: Supabase dashboard → **SQL Editor** → paste each
file in order and run it.

Or with the Supabase CLI (better long-term):

```bash
npm install -g supabase
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push          # runs any migration not yet applied
```

---

## Rules that apply to every future stage

1. **Prices and totals are calculated on the server**, inside a Netlify
   Function. The browser may say *what* it wants to buy, never what it costs.
2. **Money is stored as whole naira** (`integer`). ₦15,000 is `15000`. No
   floats, no kobo, no currency strings in the database.
3. **No card data ever touches our code, because no card is ever taken.** There
   is no payment gateway in this app: customers transfer to the shop's bank
   account, and the owner confirms at /admin, which is what sends the receipt.
4. **Secrets only on the server.** Service role key and any future payment
   secret live in Netlify env vars, read by functions, never by components.
5. **The pickup address is not public.** It lives in `settings` with
   `is_public = false` and is revealed to a customer only on a paid order.
