import { Link, useParams } from 'react-router-dom'
import { findPolicy } from '../lib/policies'
import { usePageMeta } from '../lib/seo'

/**
 * A single policy page, e.g. /policies/privacy-policy.
 */
export default function PolicyPage() {
  const { slug } = useParams<{ slug: string }>()
  const policy = findPolicy(slug)

  usePageMeta({
    title: policy ? `${policy.title} — MXT` : 'Page not found — MXT',
    description: policy
      ? `${policy.title} for MXT, a headwear label in Lagos, Nigeria. Last updated ${policy.updated}.`
      : undefined,
    path: `/policies/${slug ?? ''}`,
    noindex: !policy,
  })

  if (!policy) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16">
        <h1 className="font-display text-4xl uppercase">Page not found</h1>
        <Link
          to="/"
          className="mt-6 inline-block text-[10px] uppercase tracking-[0.3em] text-mxt-white/50 hover:text-mxt-white"
        >
          ← Back home
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <h1 className="font-display text-4xl uppercase leading-none tracking-wide sm:text-6xl">
        {policy.title}
      </h1>
      <p className="mt-4 text-xs text-mxt-white/40">Last updated: {policy.updated}</p>

      <div className="mt-10 space-y-10">
        {policy.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="font-display text-2xl uppercase leading-tight tracking-wide text-mxt-white/90">
              {section.heading}
            </h2>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-mxt-white/60">
              {section.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  )
}
