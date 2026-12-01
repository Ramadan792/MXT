export default function Header() {
  return (
    <header className="sticky top-0 z-10 border-b border-mxt-white/10 bg-mxt-black/85 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <span className="font-display text-3xl leading-none tracking-wide">MXT</span>
        <span className="text-[10px] uppercase tracking-[0.35em] text-mxt-white/50">
          Lagos
        </span>
      </div>
    </header>
  )
}
