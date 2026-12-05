import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { failed: boolean }

/**
 * Without this, one thrown render error leaves the black page with a header
 * and footer and nothing in between — which is exactly what a mistyped route
 * looked like before the catch-all redirect existed.
 *
 * The panel says what a customer can actually do: reload, or message the shop.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Netlify keeps function logs, not browser logs. One structured line is
    // enough for a browser console screenshot, and no PII is included.
    console.error('[mxt] render failed', error.message, info.componentStack?.slice(0, 500))
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-mxt-black px-6 text-center">
        <p className="text-[10px] uppercase tracking-[0.3em] text-mxt-red">MXT</p>
        <h1 className="mt-4 text-3xl uppercase tracking-[0.06em] text-mxt-white sm:text-4xl">
          Something broke
        </h1>
        <p className="mt-4 max-w-sm text-sm leading-relaxed text-mxt-white/60">
          The page stopped loading properly. Reload it — your bag is still in this tab.
          If it keeps happening, message us and we will sort it out.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="border border-mxt-white/25 px-6 py-3 text-[10px] uppercase tracking-[0.2em] text-mxt-white transition-colors hover:border-mxt-white/70"
          >
            Reload the page
          </button>
          <a
            href="/contact"
            className="border border-mxt-red bg-mxt-red px-6 py-3 text-[10px] uppercase tracking-[0.2em] text-mxt-white transition-opacity hover:opacity-90"
          >
            Message us
          </a>
        </div>
      </div>
    )
  }
}
