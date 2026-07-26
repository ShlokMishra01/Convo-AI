"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { Instrument_Serif } from "next/font/google"
import { BolchoLogo } from "@/components/BolchoLogo"
import { BOLCHO_LINKS } from "@/lib/links"
import { cn } from "@/lib/utils"
import {
  ArrowRight, Phone, Cable, Workflow, Users, Bot, KeyRound, Clock, ShieldBan,
  MessageSquare, Mail, CalendarCheck, Building2, GraduationCap, HeartPulse,
  ShieldCheck, Landmark, Car, ShoppingBag, Briefcase, Check, Repeat,
  ListChecks, Gauge, ExternalLink,
} from "lucide-react"

/*
 * Display face, scoped to this page — the product UI stays entirely on Inter.
 * A high-contrast serif against a neutral grotesk gives the public site an
 * editorial confidence the dashboard deliberately avoids.
 */
const display = Instrument_Serif({ subsets: ["latin"], weight: "400" })

/* The eight presets the product actually ships — real fields, real outcomes. */
const INDUSTRIES = [
  { id: "real_estate", icon: Building2, label: "Real Estate",
    fields: ["Budget", "Property Type", "Configuration", "Site Visit Date"],
    outcomes: ["Site Visit Booked", "Budget Mismatch", "Already Bought"] },
  { id: "education", icon: GraduationCap, label: "Education",
    fields: ["Course of Interest", "Qualification", "Preferred Mode", "Counselling Slot"],
    outcomes: ["Counselling Booked", "Admission Confirmed", "Fee Concern"] },
  { id: "healthcare", icon: HeartPulse, label: "Healthcare",
    fields: ["Department", "Preferred Doctor", "Appointment", "Visit Type"],
    outcomes: ["Appointment Booked", "Rescheduled", "Already Treated"] },
  { id: "insurance", icon: ShieldCheck, label: "Insurance",
    fields: ["Policy Type", "Existing Policy", "Renewal Date", "Sum Assured"],
    outcomes: ["Quote Requested", "Renewal Confirmed", "Already Covered"] },
  { id: "lending", icon: Landmark, label: "Lending",
    fields: ["Loan Type", "Amount Required", "Monthly Income", "Employment"],
    outcomes: ["Eligible & Interested", "Documents Pending", "Not Eligible"] },
  { id: "automotive", icon: Car, label: "Automotive",
    fields: ["Model of Interest", "Fuel Type", "Test Drive", "Exchange Vehicle"],
    outcomes: ["Test Drive Booked", "Booking Confirmed", "Bought Elsewhere"] },
  { id: "ecommerce", icon: ShoppingBag, label: "E-commerce",
    fields: ["Order ID", "Order Value", "Payment Mode", "Delivery Pincode"],
    outcomes: ["Order Confirmed", "Order Cancelled", "Address Updated"] },
  { id: "general", icon: Briefcase, label: "General Sales",
    fields: ["Company", "Requirement", "Meeting Time"],
    outcomes: ["Meeting Booked", "Qualified"] },
]

const RETRY_LADDER = [
  { n: 1, when: "Immediately",     event: "Lead arrives — dialling now",        result: "No answer" },
  { n: 2, when: "After 5 minutes", event: "Quick retry while they're still warm", result: "Busy" },
  { n: 3, when: "After 3 hours",   event: "Later the same day",                  result: "No answer" },
  { n: 4, when: "Next day",        event: "Fresh day, inside your calling window", result: "Answered" },
  { n: 5, when: "Following day",   event: "Only if still unreached",              result: "—" },
  { n: 6, when: "After 3 days",    event: "Final attempt before giving up",       result: "—" },
]


/**
 * Adds `.in-view` to everything marked `.reveal` as it scrolls in.
 *
 * One observer for the whole page rather than a component per section, and it
 * unobserves after firing so nothing re-animates on the way back up.
 */
function useScrollReveal() {
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    const els = document.querySelectorAll(".reveal")
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) { e.target.classList.add("in-view"); io.unobserve(e.target) }
        })
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
}

export default function HomeClient() {
  const [industry, setIndustry] = useState(0)
  const [autoplay, setAutoplay] = useState(true)
  const active = INDUSTRIES[industry]
  useScrollReveal()

  // Cycle the showcase until the visitor takes over. Motion-sensitive users opt out.
  useEffect(() => {
    if (!autoplay) return
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    const t = setInterval(() => setIndustry((i) => (i + 1) % INDUSTRIES.length), 4200)
    return () => clearInterval(t)
  }, [autoplay])

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ── Header ───────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 border-b border-hairline glass">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <BolchoLogo size={22} />
          <nav className="hidden items-center gap-8 md:flex">
            {[["Product", "#product"], ["Industries", "#industries"], ["Engine", "#engine"], ["Docs", "/docs"], ["Pricing", "/pricing"]].map(([label, href]) => (
              <a key={href} href={href} className="text-sm text-muted-foreground transition-colors hover:text-foreground">{label}</a>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            <a href={BOLCHO_LINKS.assistants} target="_blank" rel="noopener noreferrer"
               className="hidden rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex">
              Build an agent
            </a>
            <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">Sign in</Link>
            <Link href="/register" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.03]">Start free</Link>
          </div>
        </div>
      </header>

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 dotgrid opacity-70" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[520px]"
          style={{ background: "radial-gradient(60% 55% at 50% 0%, hsl(var(--accent-brand) / 0.10), transparent 70%)" }}
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-3xl px-6 pb-24 pt-20 text-center md:pb-32 md:pt-28">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-3.5 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-brand" />
            </span>
            Bring your own calling key — live in minutes
          </span>

          <h1 className={`${display.className} mt-7 text-[2.9rem] leading-[1.03] tracking-tight md:text-7xl`}>
            The CRM your <span className="text-brand">voice agents</span> actually work in.
          </h1>

          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Leads arrive, agents call them, outcomes come back — and every one of them
            lands in a pipeline built for exactly that. Not a generic CRM with calling
            bolted on the side.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/register" className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.03]">
              Create your workspace <ArrowRight size={16} />
            </Link>
            <a href="#product" className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-6 py-3 text-sm font-semibold transition-colors hover:bg-accent">
              See how it works
            </a>
          </div>

          <div className="mt-12 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm text-muted-foreground">
            {[[Bot, "Inbound + outbound"], [ListChecks, "8 industry templates"],
              [Cable, "Webhook, Meta, HubSpot"], [KeyRound, "Your own API key"]].map(([Icon, text]) => (
              <span key={text} className="inline-flex items-center gap-2"><Icon size={14} className="text-brand" /> {text}</span>
            ))}
          </div>
        </div>
      </section>

      {/* ── The loop ─────────────────────────────────────────── */}
      <section id="product" className="border-y border-hairline bg-muted/40">
        <div className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <div className="reveal"><SectionLabel n="01" text="The loop" /></div>
          <h2 className={`${display.className} mt-4 max-w-2xl text-4xl leading-[1.1] md:text-5xl`}>
            One loop, running without you.
          </h2>
          <p className="mt-5 max-w-xl text-muted-foreground">
            Every lead follows the same path. You configure it once; the platform runs
            it every working day.
          </p>

          <div className="mt-14 grid gap-4 md:grid-cols-4">
            {[
              { icon: Cable, tag: "Sources", title: "Leads arrive", body: "Webhook, Meta Lead Ads, HubSpot, Zoho or a CSV — deduplicated on the phone number." },
              { icon: Phone, tag: "Dialler", title: "Agents call", body: "Inside your calling window, respecting concurrency and the Do Not Call list." },
              { icon: Bot, tag: "Analysis", title: "AI reads the call", body: "Transcript, outcome, and the structured fields your business actually captures." },
              { icon: Workflow, tag: "Follow-up", title: "Workflows fire", body: "WhatsApp, email, SMS, a calendar invite or a stage change — automatically." },
            ].map((s, i) => (
              <div key={s.title} className="reveal relative rounded-xl border border-border bg-card p-6 ring-card card-hover" style={{ animationDelay: `${i * 90}ms` }}>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand">{s.tag}</span>
                <s.icon className="mt-4 h-5 w-5" />
                <h3 className="mt-4 text-sm font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                {i < 3 && <span aria-hidden="true" className="absolute -right-2 top-1/2 hidden h-px w-4 bg-border md:block" />}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Industries ───────────────────────────────────────── */}
      <section id="industries" className="border-b border-hairline">
        <div className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <div className="reveal"><SectionLabel n="02" text="Your vocabulary" /></div>
          <h2 className={`${display.className} mt-4 max-w-2xl text-4xl leading-[1.1] md:text-5xl`}>
            A CRM that already speaks your business.
          </h2>
          <p className="mt-5 max-w-xl text-muted-foreground">
            Pick your industry when you create an agent. Its lead fields and call
            outcomes are there from the first call — and yours to change.
          </p>

          <div className="mt-12 grid items-start gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
            <div className="flex min-w-0 gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
              {INDUSTRIES.map((ind, i) => (
                <button
                  key={ind.id}
                  onClick={() => { setIndustry(i); setAutoplay(false) }}
                  aria-current={i === industry ? "true" : undefined}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                    i === industry
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  }`}
                >
                  <ind.icon size={15} className={i === industry ? "text-brand" : ""} />
                  {ind.label}
                </button>
              ))}
            </div>

            <div key={active.id} className="animate-fadeInUp overflow-hidden rounded-xl border border-border bg-card ring-card">
              <div className="flex items-center gap-2 border-b border-hairline px-5 py-3.5">
                <active.icon size={15} className="text-brand" />
                <span className="text-sm font-semibold">{active.label}</span>
                <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Preset</span>
              </div>
              <div className="grid gap-px bg-hairline sm:grid-cols-2 min-h-[196px]">
                <div className="bg-card p-5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Lead fields</p>
                  <ul className="mt-3 space-y-2">
                    {active.fields.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-sm"><Check size={13} className="shrink-0 text-brand" /> {f}</li>
                    ))}
                  </ul>
                </div>
                <div className="bg-card p-5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Call outcomes</p>
                  <ul className="mt-3 space-y-2">
                    {active.outcomes.map((o) => (
                      <li key={o} className="flex items-center gap-2 text-sm"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> {o}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <p className="border-t border-hairline px-5 py-3 text-xs text-muted-foreground">
                Plus the fields every workspace gets — name, phone, email — and outcomes
                for callbacks, Do Not Call and unreachable leads.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── The engine (inverted) ────────────────────────────── */}
      <section id="engine" className="border-b border-hairline bg-primary text-primary-foreground">
        <div className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] opacity-60">03 — The engine</p>
          <h2 className={`${display.className} mt-4 max-w-2xl text-4xl leading-[1.1] md:text-5xl`}>
            Persistence, without the pestering.
          </h2>
          <p className="mt-5 max-w-xl opacity-70">
            Most leads don&rsquo;t answer first time. The dialler keeps trying on a schedule
            you control, inside hours you set, and stops the moment someone asks it to.
          </p>

          <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] opacity-50">Retry ladder</p>
              <RetryLadderAnimation />
            </div>

            <div className="space-y-3">
              {[
                { icon: Clock, title: "Calling window", body: "Only dials inside your hours, in your timezone. Weekends optional." },
                { icon: Gauge, title: "Concurrency", body: "Choose how many calls run at once. Throughput scales with it." },
                { icon: ShieldBan, title: "Do Not Call", body: "Import a list. Those numbers are never dialled again." },
              ].map((f) => (
                <div key={f.title} className="rounded-xl border border-primary-foreground/15 p-4">
                  <div className="flex items-center gap-2">
                    <f.icon size={15} className="opacity-70" />
                    <p className="text-sm font-semibold">{f.title}</p>
                  </div>
                  <p className="mt-1.5 text-sm opacity-60">{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Feature grid ─────────────────────────────────────── */}
      <section className="border-b border-hairline">
        <div className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <div className="reveal"><SectionLabel n="04" text="What you get" /></div>
          <h2 className={`${display.className} mt-4 max-w-2xl text-4xl leading-[1.1] md:text-5xl`}>
            Everything the loop needs. Nothing it doesn&rsquo;t.
          </h2>

          <div className="mt-14 grid gap-px overflow-hidden rounded-xl border border-border bg-hairline sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: Bot, title: "Voice agents", body: "Pair an assistant with a number. Inbound answers, outbound dials your pipeline." },
              { icon: Cable, title: "Lead sources", body: "Webhooks with HMAC, Meta Lead Ads, two-way HubSpot sync, Zoho, CSV import." },
              { icon: Workflow, title: "Workflows", body: "Trigger on a stage change or call outcome. Send, wait, branch, book, update." },
              { icon: MessageSquare, title: "WhatsApp & SMS", body: "AiSensy, Gupshup, Interakt, Wati, 360dialog, Twilio, MessageBird, Vonage, Plivo." },
              { icon: Mail, title: "Email", body: "Mailchimp, SendGrid, Resend, Postmark, Mailgun and MailerLite." },
              { icon: CalendarCheck, title: "Bookings", body: "Agents book into Google Calendar. Appointments land in your pipeline." },
              { icon: Repeat, title: "Call analysis", body: "Transcript, outcome, sentiment and the structured fields you defined." },
              { icon: Users, title: "Your team", body: "Invite colleagues, set owners and members, control what each can spend." },
              { icon: KeyRound, title: "Your own key", body: "Bring your calling API key. Your provider bills you directly — no markup." },
            ].map((f) => (
              <div key={f.title} className="reveal bg-card p-6 transition-colors hover:bg-accent/40">
                <f.icon className="h-5 w-5 text-brand" />
                <h3 className="mt-4 text-sm font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Integrations ─────────────────────────────────────── */}
      <section id="integrations" className="border-b border-hairline bg-muted/40">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <p className="text-center font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            Connects to what you already run
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-10 gap-y-5">
            {["HubSpot", "Meta Lead Ads", "Zoho", "Google Calendar", "AiSensy", "Gupshup",
              "Wati", "Twilio", "Mailchimp", "SendGrid", "Resend", "Plivo"].map((n) => (
              <span key={n} className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">{n}</span>
            ))}
          </div>
        </div>
      </section>

      {/* ── Build on Bolcho AI ───────────────────────────────── */}
      <section className="border-b border-hairline">
        <div className="mx-auto max-w-6xl px-6 py-24 md:py-28">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <div className="reveal"><SectionLabel n="05" text="Where agents are built" /></div>
              <h2 className={`${display.className} mt-4 text-4xl leading-[1.1] md:text-5xl`}>
                Build the agent. <span className="text-brand">Run it here.</span>
              </h2>
              <p className="mt-5 max-w-md text-muted-foreground">
                Your assistant — its prompt, its voice, its phone number — is built on
                Bolcho AI. This CRM is where it goes to work: the leads it calls, the
                outcomes it records, the follow-ups it triggers.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a
                  href={BOLCHO_LINKS.assistants} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.03]"
                >
                  Create your voice agent <ExternalLink size={15} />
                </a>
                <Link href="/register" className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-6 py-3 text-sm font-semibold transition-colors hover:bg-accent">
                  Set up the CRM
                </Link>
              </div>
            </div>

            {/* The handoff, made concrete. */}
            <div className="rounded-xl border border-border bg-card p-6 ring-card">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">How they fit together</p>
              <ol className="mt-5 space-y-5">
                {[
                  { n: "1", where: "On Bolcho AI", what: "Design the assistant and attach a phone number." },
                  { n: "2", where: "On Bolcho AI", what: "Copy its Agent ID and Phone number ID." },
                  { n: "3", where: "In this CRM", what: "Link them to a voice agent and pick your industry." },
                  { n: "4", where: "In this CRM", what: "Point it at your leads — it starts calling." },
                ].map((r) => (
                  <li key={r.n} className="flex gap-4">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border text-[10px] font-semibold tabular-nums text-muted-foreground">
                      {r.n}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-brand">{r.where}</p>
                      <p className="mt-0.5 text-sm text-foreground">{r.what}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* ── Close ────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 dotgrid opacity-70" aria-hidden="true" />
        <div className="relative mx-auto max-w-2xl px-6 py-28 text-center md:py-36">
          <h2 className={`${display.className} text-4xl leading-[1.1] md:text-6xl`}>
            Set it up once. <span className="text-brand">Let it run.</span>
          </h2>
          <p className="mx-auto mt-6 max-w-lg text-muted-foreground">
            Create a workspace, add your calling key, point a voice agent at your leads.
            There&rsquo;s no sales call in the way.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/register" className="inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3.5 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.03]">
              Start free <ArrowRight size={16} />
            </Link>
            <Link href="/login" className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-7 py-3.5 text-sm font-semibold transition-colors hover:bg-accent">
              Sign in
            </Link>
          </div>
          <p className="mt-6 text-xs text-muted-foreground">No credit card. Bring your own calling key.</p>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-10 sm:flex-row">
          <BolchoLogo size={18} className="opacity-70" />
          <p className="font-mono text-xs text-muted-foreground">
            © {new Date().getFullYear()} Bolcho — a CRM for voice AI teams
          </p>
        </div>
      </footer>
    </div>
  )
}


/**
 * The retry ladder, animated.
 *
 * Steps through the attempts so the schedule reads as something that *happens*
 * rather than a list of intervals. It starts only once scrolled into view, and
 * stops entirely under prefers-reduced-motion — where it renders the full
 * ladder statically, which is the same information without the movement.
 */
function RetryLadderAnimation() {
  const [step, setStep] = useState(0)
  const [started, setStarted] = useState(false)
  const [reduced, setReduced] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)")
    if (mq?.matches) { setReduced(true); return }

    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setStarted(true); io.disconnect() } },
      { threshold: 0.35 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!started || reduced) return
    // Pause on the answered attempt, then loop back to the top.
    const delay = RETRY_LADDER[step]?.result === "Answered" ? 3200 : 1900
    const t = setTimeout(() => setStep((i) => (i + 1) % RETRY_LADDER.length), delay)
    return () => clearTimeout(t)
  }, [step, started, reduced])

  const active = RETRY_LADDER[step]
  const answered = active?.result === "Answered"

  return (
    <div ref={ref}>
      <ol className="mt-5 flex min-w-0 overflow-x-auto pb-2">
        {RETRY_LADDER.map((rung, i) => {
          const isPast = reduced || i < step
          const isNow = !reduced && i === step
          return (
            <li key={rung.n} className="relative min-w-[110px] flex-1 pr-3 last:pr-0">
              <div className="flex items-center gap-2">
                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center">
                  {isNow && !answered && (
                    <span aria-hidden="true" className="dial-pulse absolute inset-0 rounded-full bg-primary-foreground/30" />
                  )}
                  <span
                    className={cn(
                      "relative z-10 flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-semibold tabular-nums transition-colors duration-300",
                      isNow && answered ? "border-transparent bg-brand text-white"
                        : isNow ? "border-primary-foreground bg-primary-foreground text-primary"
                        : isPast ? "border-primary-foreground/50 text-primary-foreground"
                        : "border-primary-foreground/20 text-primary-foreground/40"
                    )}
                  >
                    {isNow && answered ? <Check size={12} /> : rung.n}
                  </span>
                </span>
                {i < RETRY_LADDER.length - 1 && (
                  <span aria-hidden="true" className="relative h-px flex-1 overflow-hidden bg-primary-foreground/15">
                    {(isPast || isNow) && (
                      <span className={cn("absolute inset-0 bg-primary-foreground/60", isNow && "track-fill")} />
                    )}
                  </span>
                )}
              </div>
              <p className={cn("mt-2.5 text-xs font-medium transition-opacity duration-300",
                               isNow || isPast ? "opacity-100" : "opacity-40")}>
                Attempt {rung.n}
              </p>
              <p className={cn("text-xs transition-opacity duration-300",
                               isNow || isPast ? "opacity-60" : "opacity-30")}>
                {rung.when}
              </p>
            </li>
          )
        })}
      </ol>

      {/* What is happening right now. Fixed height so the layout never jumps. */}
      <div className="mt-5 flex min-h-[52px] items-center gap-3 rounded-xl border border-primary-foreground/15 px-4 py-3">
        {reduced ? (
          <p className="text-sm opacity-70">
            Six attempts across five days, then the lead is marked unreachable.
          </p>
        ) : (
          <>
            {answered ? (
              <span className="flex items-end gap-[2px]" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="talk-bar block h-3 w-[3px] rounded-full bg-brand"
                        style={{ animationDelay: `${i * 110}ms` }} />
                ))}
              </span>
            ) : (
              <Phone size={15} className="shrink-0 opacity-70" />
            )}
            <div className="min-w-0">
              <p key={`${step}-e`} className="animate-fadeIn text-sm font-medium">{active.event}</p>
              <p key={`${step}-r`} className={cn("animate-fadeIn text-xs", answered ? "text-brand" : "opacity-55")}>
                {answered ? "Answered — analysing the call, then workflows fire" : active.result}
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/* Numbered eyebrow. The numbering is real — the page reads as a sequence. */
function SectionLabel({ n, text }) {
  return (
    <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
      <span className="text-brand">{n}</span> — {text}
    </p>
  )
}
