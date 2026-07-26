"use client"

export default function FullScreenLoader() {
  return (
    <div className="fixed inset-0 z-[100] flex bg-background" aria-label="Loading">

      {/* ── Sidebar skeleton ─────────────────────────────── */}
      <aside
        className="hidden md:flex flex-col w-[220px] shrink-0 border-r border-sidebar-border"
        style={{ background: "hsl(var(--sidebar-background))" }}
      >
        {/* Logo area */}
        <div className="h-[57px] flex items-center px-5 border-b border-white/10">
          <div className="h-5 w-28 rounded-md bg-white/10 animate-pulse" />
        </div>

        {/* Nav items */}
        <div className="flex-1 px-3 pt-5 space-y-1.5">
          {[80, 60, 70, 60, 75, 65].map((w, i) => (
            <div
              key={i}
              className="h-9 rounded-lg flex items-center gap-3 px-3"
              style={{
                background: i === 0 ? "hsl(var(--sidebar-accent))" : "transparent",
                opacity: i === 0 ? 1 : 0.5,
              }}
            >
              <div className="h-4 w-4 rounded bg-white/15 animate-pulse shrink-0" />
              <div
                className="h-3 rounded bg-white/15 animate-pulse"
                style={{ width: `${w}%`, animationDelay: `${i * 80}ms` }}
              />
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-white/10">
          <div className="h-11 rounded-xl bg-white/8 animate-pulse" />
        </div>
      </aside>

      {/* ── Main area ────────────────────────────────────── */}
      <div className="flex flex-col flex-1 overflow-hidden">

        {/* Header */}
        <header className="h-14 shrink-0 flex items-center justify-between px-6 border-b border-border bg-card">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-muted animate-pulse" />
            <div className="h-px w-5 bg-border" />
            <div className="h-3 w-24 rounded-full bg-muted animate-pulse" />
          </div>
          <div className="h-7 w-20 rounded-lg bg-muted animate-pulse" />
        </header>

        {/* Content */}
        <main className="flex-1 overflow-hidden p-6">

          {/* Stat cards row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-border bg-card p-5 space-y-3"
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <div className="flex justify-between items-start">
                  <div className="h-3 w-20 rounded-full bg-muted animate-pulse" />
                  <div className="h-7 w-7 rounded-lg bg-muted animate-pulse" />
                </div>
                <div className="h-7 w-16 rounded-md bg-muted animate-pulse" />
                <div className="h-2.5 w-24 rounded-full bg-muted/60 animate-pulse" />
              </div>
            ))}
          </div>

          {/* Charts row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex justify-between items-center">
                <div className="h-3.5 w-28 rounded-full bg-muted animate-pulse" />
                <div className="h-7 w-24 rounded-lg bg-muted animate-pulse" />
              </div>
              <div className="h-[180px] rounded-lg bg-muted/40 animate-pulse" />
            </div>
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="h-3.5 w-24 rounded-full bg-muted animate-pulse" />
              <div className="h-[180px] rounded-full bg-muted/40 animate-pulse mx-auto aspect-square" />
            </div>
          </div>

        </main>
      </div>

      {/* ── Subtle top progress bar ───────────────────────── */}
      <div className="fixed top-0 left-0 right-0 h-[2px] overflow-hidden z-[101]">
        <div
          className="h-full w-1/2 animate-progress-bar rounded-full"
          style={{ background: "hsl(var(--primary))" }}
        />
      </div>
    </div>
  )
}
