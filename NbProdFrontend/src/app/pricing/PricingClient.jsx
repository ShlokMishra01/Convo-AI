"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Instrument_Serif } from "next/font/google"
import { BolchoLogo } from "@/components/BolchoLogo"
import api from "@/app/allutils/lib/api"
import { Check, ArrowRight, Minus } from "lucide-react"
import { cn } from "@/lib/utils"
import { SEO_PLANS } from "@/lib/planData"

const display = Instrument_Serif({ subsets: ["latin"], weight: "400" })

/* Order and labels for the comparison table. Mirrors LIMIT_LABELS server-side. */
const LIMIT_ROWS = [
  { key: "voiceAgents", label: "Voice agents" },
  { key: "callsAnalysedPerMonth", label: "Calls analysed / month" },
  { key: "leads", label: "Leads stored" },
  { key: "workflows", label: "Workflows" },
  { key: "humanAgents", label: "Human agents" },
]

const fmt = (v) => (v === null || v === undefined ? "Unlimited" : v.toLocaleString())

export default function PricingClient() {
  /*
   * Seeded with the mirrored catalogue so the table is present in the server
   * HTML — it previously rendered only after the fetch resolved, which left the
   * indexed page with no prices on it at all. The API response still wins.
   */
  const [plans, setPlans] = useState(SEO_PLANS)
  const [loading, setLoading] = useState(false)

  // Plans come from the API so this page can never drift from what is enforced.
  useEffect(() => {
    api.get("/api/agency/plans")
      .then((r) => { if (r.data?.plans?.length) setPlans(r.data.plans) })
      .catch(() => { /* keep the mirrored catalogue */ })
  }, [])

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-50 border-b border-hairline glass">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/"><BolchoLogo size={22} /></Link>
          <div className="flex items-center gap-1.5">
            <Link href="/docs" className="rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">Docs</Link>
            <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">Sign in</Link>
            <Link href="/register" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.03]">Start free</Link>
          </div>
        </div>
      </header>

      {/* ── Header ─────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-hairline">
        <div className="pointer-events-none absolute inset-0 dotgrid opacity-70" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[380px]"
          style={{ background: "radial-gradient(60% 55% at 50% 0%, hsl(var(--accent-brand) / 0.10), transparent 70%)" }}
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-3xl px-6 pb-16 pt-20 text-center md:pt-24">
          <h1 className={`${display.className} text-[2.7rem] leading-[1.05] tracking-tight md:text-6xl`}>
            Priced on <span className="text-brand">calls</span>, not seats you don&rsquo;t use.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            You bring your own calling key, so your provider bills you for the minutes.
            We charge for the platform that runs them — measured by the calls we analyse.
          </p>
        </div>
      </section>

      {/* ── Plan cards ─────────────────────────────────────── */}
      <section className="border-b border-hairline bg-muted/40">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
          {loading ? (
            <div className="grid gap-4 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-[420px] animate-pulse rounded-xl border border-border bg-card" />)}
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-4">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className={cn(
                    "relative flex flex-col rounded-xl border bg-card p-6 ring-card",
                    p.popular ? "border-brand/50 shadow-medium" : "border-border"
                  )}
                >
                  {p.popular && (
                    <span className="absolute -top-2.5 left-6 rounded-full bg-brand px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-white">
                      Most popular
                    </span>
                  )}

                  <h2 className="text-sm font-semibold">{p.name}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{p.tagline}</p>

                  <p className="mt-5 flex items-baseline gap-1">
                    <span className={`${display.className} text-4xl tracking-tight`}>${p.priceUsd}</span>
                    <span className="text-sm text-muted-foreground">/ month</span>
                  </p>

                  <Link
                    href="/register"
                    className={cn(
                      "mt-5 inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold transition-transform hover:scale-[1.02]",
                      p.popular ? "bg-primary text-primary-foreground" : "border border-border bg-card hover:bg-accent"
                    )}
                  >
                    {p.priceUsd === 0 ? "Start free" : `Choose ${p.name}`} <ArrowRight size={14} />
                  </Link>

                  {/* The metered numbers, up front — they decide the plan. */}
                  <dl className="mt-6 space-y-2 border-t border-hairline pt-5">
                    {LIMIT_ROWS.map((row) => (
                      <div key={row.key} className="flex items-baseline justify-between gap-3">
                        <dt className="text-xs text-muted-foreground">{row.label}</dt>
                        <dd className="text-xs font-semibold tabular-nums">{fmt(p.limits[row.key])}</dd>
                      </div>
                    ))}
                  </dl>

                  <ul className="mt-6 space-y-2 border-t border-hairline pt-5">
                    {p.features.map((f) => (
                      <li key={f} className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                        <Check size={13} className="mt-0.5 shrink-0 text-brand" /> {f}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <p className="mt-8 text-center text-xs text-muted-foreground">
            All plans include every integration. Telephony is billed by your own calling
            provider — we never mark it up.
          </p>
        </div>
      </section>

      {/* ── Comparison ─────────────────────────────────────── */}
      {!loading && plans.length > 0 && (
        <section className="border-b border-hairline">
          <div className="mx-auto max-w-6xl px-6 py-16 md:py-24">
            <h2 className={`${display.className} text-3xl leading-[1.1] md:text-4xl`}>Compare the limits</h2>
            <div className="mt-8 overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-hairline bg-muted/50">
                    <th className="px-5 py-3 text-left font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Limit</th>
                    {plans.map((p) => (
                      <th key={p.id} className="px-5 py-3 text-right font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{p.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {LIMIT_ROWS.map((row) => (
                    <tr key={row.key} className="border-b border-hairline last:border-0">
                      <td className="px-5 py-3 text-foreground">{row.label}</td>
                      {plans.map((p) => (
                        <td key={p.id} className="px-5 py-3 text-right tabular-nums text-muted-foreground">
                          {p.limits[row.key] === null
                            ? <span className="inline-flex items-center gap-1 text-foreground"><Minus size={11} className="text-brand" /> Unlimited</span>
                            : p.limits[row.key].toLocaleString()}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              A call counts once it is answered and analysed. Unanswered attempts and
              retries do not count against your monthly allowance.
            </p>
          </div>
        </section>
      )}

      {/* ── Close ──────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 dotgrid opacity-70" aria-hidden="true" />
        <div className="relative mx-auto max-w-2xl px-6 py-24 text-center md:py-28">
          <h2 className={`${display.className} text-4xl leading-[1.1] md:text-5xl`}>
            Start on Free. <span className="text-brand">Upgrade when it pays.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-lg text-muted-foreground">
            No credit card to begin. Your workspace keeps everything if you change plan.
          </p>
          <Link href="/register" className="mt-8 inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3.5 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.03]">
            Create your workspace <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-10 sm:flex-row">
          <Link href="/"><BolchoLogo size={18} className="opacity-70" /></Link>
          <p className="font-mono text-xs text-muted-foreground">
            © {new Date().getFullYear()} Bolcho — a CRM for voice AI teams
          </p>
        </div>
      </footer>
    </div>
  )
}
