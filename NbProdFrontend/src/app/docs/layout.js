"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { BolchoLogo } from "@/components/BolchoLogo"
import { BOLCHO_LINKS } from "@/lib/links"
import { cn } from "@/lib/utils"
import { Menu, X, ExternalLink, ArrowRight } from "lucide-react"

/**
 * Documentation shell.
 *
 * A single source of navigation for every docs page, so adding a page means
 * adding one entry here. Grouped by the order someone actually does things:
 * set up the agent, teach it your business, feed it leads, act on the results.
 */
export const DOCS_NAV = [
  {
    group: "Getting started",
    items: [
      { href: "/docs", label: "Overview" },
      { href: "/docs/quickstart", label: "Quick start" },
      { href: "/docs/bolcho-ai", label: "Create an agent on Bolcho AI" },
      { href: "/docs/api-key", label: "Your API key" },
    ],
  },
  {
    group: "Your voice agents",
    items: [
      { href: "/docs/voice-agents", label: "Adding a voice agent" },
      { href: "/docs/business-labels", label: "Customising labels & fields" },
      { href: "/docs/outcomes", label: "Configuring call outcomes" },
      { href: "/docs/call-settings", label: "Call settings & retries" },
    ],
  },
  {
    group: "Bringing in leads",
    items: [
      { href: "/docs/lead-sources", label: "Lead sources" },
      { href: "/docs/importing", label: "Importing & Do Not Call" },
    ],
  },
  {
    group: "Acting on results",
    items: [
      { href: "/docs/workflows", label: "Workflows" },
      { href: "/docs/integrations", label: "WhatsApp, email & SMS" },
      { href: "/docs/calendar", label: "Calendar & bookings" },
    ],
  },
  {
    group: "Workspace",
    items: [
      { href: "/docs/team", label: "Team & roles" },
      { href: "/docs/plans", label: "Plans & limits" },
    ],
  },
]

export default function DocsLayout({ children }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  const Nav = () => (
    <nav className="space-y-6">
      {DOCS_NAV.map((section) => (
        <div key={section.group}>
          <p className="px-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {section.group}
          </p>
          <ul className="mt-2 space-y-0.5">
            {section.items.map((item) => {
              const activeItem = pathname === item.href
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    aria-current={activeItem ? "page" : undefined}
                    className={cn(
                      "block rounded-lg px-2.5 py-1.5 text-sm transition-colors",
                      activeItem
                        ? "bg-accent font-medium text-foreground"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}

      <div className="border-t border-hairline pt-5">
        <a
          href={BOLCHO_LINKS.assistants} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          Bolcho AI platform <ExternalLink size={12} />
        </a>
        <Link href="/pricing" className="block rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
          Pricing
        </Link>
      </div>
    </nav>
  )

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-50 border-b border-hairline glass">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-4">
            <button
              type="button" onClick={() => setOpen((v) => !v)}
              aria-label={open ? "Close navigation" : "Open navigation"}
              className="text-muted-foreground transition-colors hover:text-foreground lg:hidden"
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
            <Link href="/"><BolchoLogo size={22} /></Link>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground sm:inline">
              Docs
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">Sign in</Link>
            <Link href="/register" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.03]">
              Start free
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-10 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className={cn("lg:block", open ? "block" : "hidden")}>
          <div className="lg:sticky lg:top-24">
            <Nav />
          </div>
        </aside>

        <main className="min-w-0 max-w-3xl pb-20">{children}</main>
      </div>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-10 sm:flex-row">
          <Link href="/"><BolchoLogo size={18} className="opacity-70" /></Link>
          <Link href="/register" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
            Create your workspace <ArrowRight size={14} />
          </Link>
        </div>
      </footer>
    </div>
  )
}
