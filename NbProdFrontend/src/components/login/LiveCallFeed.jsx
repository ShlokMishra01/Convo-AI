"use client"

import { useEffect, useRef, useState } from "react"

/**
 * Ambient "live call feed" for the sign-in left panel.
 *
 * This is an ILLUSTRATION, not real data — the panel labels it as such. The
 * sequence below is a fixed script rather than randomised output so the panel
 * renders identically for everyone and cannot be mistaken for a live figure.
 *
 * Motion is CSS-driven (see the LOGIN AMBIENT MOTION block in globals.css) and
 * the JS timer that advances the script is suspended entirely under
 * prefers-reduced-motion, leaving a static, fully legible snapshot.
 */

// Masked to the point of being non-identifying: only a region prefix survives.
const SCRIPT = [
  { number: "+91 98••• ••12", region: "Bengaluru", outcome: "Callback booked", detail: "Tomorrow, 4:30 PM" },
  { number: "+91 99••• ••47", region: "Pune", outcome: "Routed to sales", detail: "Asked about pricing" },
  { number: "+91 70••• ••05", region: "Hyderabad", outcome: "Voicemail left", detail: "No pickup, 22s" },
  { number: "+91 88••• ••31", region: "Chennai", outcome: "Not interested", detail: "Marked do-not-call" },
  { number: "+91 97••• ••68", region: "Delhi NCR", outcome: "Demo booked", detail: "Thursday, 11:00 AM" },
  { number: "+91 63••• ••94", region: "Kolkata", outcome: "No answer", detail: "Retry queued" },
]

// Fixed bar heights — a waveform silhouette that still reads as one when the
// scaleY animation is switched off under reduced motion.
const BAR_HEIGHTS = [9, 16, 24, 13, 30, 19, 26, 11, 22, 15, 28, 12, 18, 8]

const DIAL_MS = 1500
const TALK_MS = 3400

// The three entries that would have *just* completed before the cursor reaches
// SCRIPT[0], newest first. Seeding from the tail (rather than from ahead of the
// cursor) keeps every row key unique as the list cycles: the list holds 3 of 6
// entries, so a number always leaves before it comes round again.
const SEED = [SCRIPT[5], SCRIPT[4], SCRIPT[3]]

export function LiveCallFeed() {
  const [cursor, setCursor] = useState(0)
  const [phase, setPhase] = useState("dialing") // "dialing" | "connected"
  // Seeded so the panel reads as a floor already mid-shift rather than
  // building up from an empty list on every page load.
  const [settled, setSettled] = useState(SEED)
  const [animate, setAnimate] = useState(true)
  const timer = useRef(null)

  // Respect the user's motion preference for the JS-driven sequence too, not
  // just the CSS keyframes — a silently re-rendering list is still motion.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sync = () => setAnimate(!mq.matches)
    sync()
    mq.addEventListener("change", sync)
    return () => mq.removeEventListener("change", sync)
  }, [])

  useEffect(() => {
    if (!animate) return undefined

    if (phase === "dialing") {
      timer.current = setTimeout(() => setPhase("connected"), DIAL_MS)
    } else {
      timer.current = setTimeout(() => {
        setSettled((prev) => [SCRIPT[cursor], ...prev].slice(0, 3))
        setCursor((prev) => (prev + 1) % SCRIPT.length)
        setPhase("dialing")
      }, TALK_MS)
    }

    return () => clearTimeout(timer.current)
  }, [phase, cursor, animate])

  // Under reduced motion the timer never runs, so this stays at SEED — a
  // static but complete snapshot rather than an empty list.
  const rows = settled

  const active = SCRIPT[cursor]
  const connected = phase === "connected"

  return (
    <div className="w-full max-w-sm">
      {/* Caption — states plainly that this is illustrative, so nothing here
          can be read as a live or verifiable metric. */}
      <div className="flex items-center gap-2 mb-4">
        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
          <span className="login-ring absolute inline-flex h-full w-full rounded-full bg-foreground/40" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-foreground/60" />
        </span>
        <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
          Sample activity
        </span>
      </div>

      {/* The whole widget is decorative; screen readers get the one-line
          summary below instead of a churning list of fake rows. */}
      <div
        className="rounded-xl border border-border bg-card/70 overflow-hidden"
        aria-hidden="true"
      >
        {/* Active attempt */}
        <div className="p-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-sm text-foreground tabular-nums">
              {active.number}
            </span>
            <span className="text-[11px] text-muted-foreground">{active.region}</span>
          </div>

          <div className="mt-3 flex items-end gap-[3px] h-8">
            {connected ? (
              BAR_HEIGHTS.map((h, i) => (
                <span
                  key={i}
                  className="login-bar w-[3px] rounded-full bg-foreground/30"
                  style={{ height: `${h}px`, animationDelay: `${(i % 5) * 0.11}s` }}
                />
              ))
            ) : (
              <span className="text-xs text-muted-foreground pb-1">Dialling…</span>
            )}
          </div>

          <div className="mt-3 h-px w-full bg-border overflow-hidden">
            {!connected && (
              <span
                key={cursor}
                className="login-sweep block h-full w-full bg-foreground/35"
              />
            )}
          </div>

          <p className="mt-2 text-[11px] text-muted-foreground">
            {connected ? "Agent speaking" : "Placing call"}
          </p>
        </div>

        {/* Settled outcomes */}
        {rows.length > 0 && (
          <ul className="border-t border-hairline divide-y divide-[hsl(var(--hairline))]">
            {rows.map((row, i) => (
              <li
                key={row.number}
                className="login-row flex items-center justify-between gap-3 px-4 py-2.5"
                style={{ animationDelay: `${i * 0.04}s` }}
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground truncate">
                    {row.outcome}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {row.detail}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground/70 tabular-nums shrink-0">
                  {row.number}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="sr-only">
        Decorative illustration of AI voice agent calls being placed and their
        outcomes recorded. Not live data.
      </p>
    </div>
  )
}
