import Link from "next/link"
import { Instrument_Serif } from "next/font/google"
import { cn } from "@/lib/utils"
import { Info, AlertTriangle, Lightbulb, ArrowRight, ExternalLink } from "lucide-react"

const display = Instrument_Serif({ subsets: ["latin"], weight: "400" })

/** Page title + standfirst. Every docs page opens with one. */
export function DocsHeader({ eyebrow, title, intro }) {
  return (
    <header className="mb-10 border-b border-hairline pb-8">
      {eyebrow && (
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-brand">{eyebrow}</p>
      )}
      <h1 className={`${display.className} mt-3 text-4xl leading-[1.1] tracking-tight md:text-5xl`}>
        {title}
      </h1>
      {intro && <p className="mt-5 text-lg leading-relaxed text-muted-foreground">{intro}</p>}
    </header>
  )
}

export function H2({ id, children }) {
  return (
    <h2 id={id} className="mt-12 scroll-mt-24 text-xl font-semibold tracking-tight text-foreground first:mt-0">
      {children}
    </h2>
  )
}

export function H3({ id, children }) {
  return (
    <h3 id={id} className="mt-8 scroll-mt-24 text-[15px] font-semibold text-foreground">{children}</h3>
  )
}

export function P({ children, className }) {
  return <p className={cn("mt-4 leading-relaxed text-muted-foreground", className)}>{children}</p>
}

export function UL({ children }) {
  return <ul className="mt-4 space-y-2 pl-5 text-muted-foreground [&>li]:list-disc [&>li]:leading-relaxed">{children}</ul>
}

/** Numbered walkthrough — the backbone of most pages here. */
export function Steps({ children }) {
  return <ol className="mt-6 space-y-5">{children}</ol>
}

export function Step({ n, title, children }) {
  return (
    <li className="flex gap-4">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-[10px] font-semibold tabular-nums text-muted-foreground">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <div className="mt-1.5 text-sm leading-relaxed text-muted-foreground [&>p]:mt-2 [&>p:first-child]:mt-0">
          {children}
        </div>
      </div>
    </li>
  )
}

/** Advisory box. `tone` maps onto the app's state tokens; it never invents a hue. */
export function Note({ tone = "info", title, children }) {
  const tones = {
    info: { cls: "border-border bg-muted", icon: Info, iconCls: "text-muted-foreground" },
    tip: { cls: "border-brand/30 bg-brand/5", icon: Lightbulb, iconCls: "text-brand" },
    warning: { cls: "border-warning/30 bg-warning/10", icon: AlertTriangle, iconCls: "text-warning" },
  }
  const { cls, icon: Icon, iconCls } = tones[tone] ?? tones.info
  return (
    <div className={cn("mt-6 flex gap-3 rounded-xl border px-4 py-3.5", cls)}>
      <Icon size={15} className={cn("mt-0.5 shrink-0", iconCls)} />
      <div className="min-w-0 text-sm leading-relaxed text-muted-foreground">
        {title && <p className="font-semibold text-foreground">{title}</p>}
        {children}
      </div>
    </div>
  )
}

/** Inline code / field name. */
export function C({ children }) {
  return (
    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">{children}</code>
  )
}

/** Code or payload block. Scrolls on its own so the page never does. */
export function Code({ children, label }) {
  return (
    <div className="mt-5 overflow-hidden rounded-xl border border-border">
      {label && (
        <p className="border-b border-hairline bg-muted px-4 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </p>
      )}
      <pre className="overflow-x-auto bg-card p-4 text-[12.5px] leading-relaxed">
        <code className="font-mono text-foreground">{children}</code>
      </pre>
    </div>
  )
}

/** Reference table. Wrapped so wide tables scroll instead of the page. */
export function Table({ head, rows }) {
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-hairline bg-muted">
            {head.map((h) => (
              <th key={h} className="px-4 py-2.5 text-left font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-hairline last:border-0">
              {r.map((cell, j) => (
                <td key={j} className={cn("px-4 py-2.5 align-top", j === 0 ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** "Next up" footer link. */
export function NextUp({ href, label }) {
  return (
    <div className="mt-14 border-t border-hairline pt-6">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Next</p>
      <Link href={href} className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-foreground transition-colors hover:text-brand">
        {label} <ArrowRight size={14} />
      </Link>
    </div>
  )
}

/** Link out to the Bolcho AI platform. */
export function BolchoAI({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
       className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2">
      {children} <ExternalLink size={11} />
    </a>
  )
}
