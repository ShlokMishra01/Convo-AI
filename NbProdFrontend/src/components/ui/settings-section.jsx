"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * SettingsNav — sticky section rail with scroll-spy.
 *
 * Gives a settings page a spine: you can see every section at once, jump to one,
 * and always know where you are. `sections` is [{ id, label, icon }]; each id must
 * match the id on the corresponding SettingsSection.
 */
export function SettingsNav({ sections, className }) {
  const [active, setActive] = React.useState(sections[0]?.id)
  // Set while a click-to-scroll is animating. Without it the observer fires
  // mid-scroll and overwrites the section the user actually asked for.
  const lockRef = React.useRef(null)

  React.useEffect(() => {
    const els = sections
      .map((s) => document.getElementById(s.id))
      .filter(Boolean)
    if (!els.length) return

    const lastId = sections[sections.length - 1].id

    /*
     * True only when the page is genuinely scrollable AND scrolled to its end.
     * The scrollable check matters during first paint: before fonts and data
     * land, scrollHeight can equal innerHeight, which would otherwise read as
     * "at the bottom" and light up the last section on load.
     */
    const atBottom = () => {
      const doc = document.documentElement
      const scrollable = doc.scrollHeight - window.innerHeight
      return scrollable > 40 && window.scrollY >= scrollable - 2
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (lockRef.current) return
        // Once the page is scrolled to the end, the final section is the one
        // being read even if it never reaches the top band — otherwise the last
        // entry in the rail can never become active on a short page.
        if (atBottom()) {
          setActive(lastId)
          return
        }
        // Otherwise the heading nearest the top of the viewport wins, so the rail
        // tracks reading position instead of flickering between overlaps.
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActive(visible[0].target.id)
      },
      { rootMargin: "-80px 0px -70% 0px", threshold: 0 }
    )

    els.forEach((el) => observer.observe(el))

    const onScroll = () => {
      if (lockRef.current) return
      if (atBottom()) setActive(lastId)
    }
    window.addEventListener("scroll", onScroll, { passive: true })

    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", onScroll)
    }
  }, [sections])

  return (
    <nav className={cn("space-y-0.5", className)} aria-label="Settings sections">
      {sections.map(({ id, label, icon: Icon }) => {
        const isActive = active === id
        return (
          <a
            key={id}
            href={`#${id}`}
            aria-current={isActive ? "true" : undefined}
            onClick={(e) => {
              e.preventDefault()
              setActive(id)
              // Hold the selection until the smooth scroll settles.
              clearTimeout(lockRef.current)
              lockRef.current = setTimeout(() => { lockRef.current = null }, 700)
              document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
            }}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
              isActive
                ? "bg-accent font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
            )}
          >
            {Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
            <span className="truncate">{label}</span>
          </a>
        )
      })}
    </nav>
  )
}

/**
 * SummaryStrip / SummaryFact — "what is this account actually doing right now".
 *
 * Derived live from the working values, so editing a control updates the summary
 * before you save. Reading four facts beats reading four sections.
 */
export function SummaryStrip({ children, className }) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4",
        className
      )}
    >
      {children}
    </dl>
  )
}

export function SummaryFact({ label, value, hint }) {
  return (
    <div className="bg-card px-4 py-3">
      <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-foreground truncate" title={typeof value === "string" ? value : undefined}>
        {value}
      </dd>
      {hint ? <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{hint}</p> : null}
    </div>
  )
}

/**
 * SettingsSection — a titled card that groups related settings.
 *
 * The house pattern for settings surfaces: a hairline-separated header carrying
 * an icon, title and one line of context, then a body of SettingRows. Matches
 * the card treatment used across the Bolcho/Voxa surfaces.
 */
export function SettingsSection({ id, title, description, action, children, className, ...props }) {
  return (
    /*
     * scroll-mt keeps the heading clear of the sticky topbar when jumped to from
     * the nav rail. The title sits outside the card so sections read as chapters
     * on the page rather than as a stack of identical boxes.
     */
    <section id={id} className={cn("scroll-mt-24", className)} {...props}>
      <div className="flex items-end justify-between gap-4 mb-3 px-0.5">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-foreground">{title}</h2>
          {description ? (
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{description}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="rounded-xl border border-border bg-card overflow-hidden ring-card">
        {children}
      </div>
    </section>
  )
}

/**
 * SettingRow — one setting: label and explanation on the left, control on the right.
 *
 * Keeping the control column right-aligned and consistently sized is what makes a
 * settings page scan as a single list rather than a pile of form fields. Rows are
 * separated by hairlines instead of boxes so the section reads as one object.
 *
 * `stacked` drops the control below the label — for controls too wide to sit
 * inline (a timeline, a pair of time pickers, a table).
 */
export function SettingRow({ label, description, htmlFor, control, children, stacked = false, className, ...props }) {
  const body = control ?? children
  return (
    /*
     * Inline rows cap the label column so the control never drifts to the far
     * edge of a wide card — a huge gutter between a label and its control is
     * what makes settings pages feel unfinished.
     */
    <div
      className={cn(
        "px-5 py-3.5 border-b border-hairline last:border-b-0 transition-colors",
        stacked ? "space-y-3" : "flex items-center justify-between gap-8",
        className
      )}
      {...props}
    >
      <div className={cn("min-w-0", !stacked && "max-w-[26rem]")}>
        <label
          htmlFor={htmlFor}
          className="block text-[13px] font-medium leading-none text-foreground"
        >
          {label}
        </label>
        {description ? (
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{description}</p>
        ) : null}
      </div>
      {body ? (
        <div className={cn(stacked ? "" : "shrink-0")}>{body}</div>
      ) : null}
    </div>
  )
}

/**
 * Callout — an inline advisory tied to a specific setting.
 *
 * `tone` maps onto the functional state tokens; it never invents a hue. Use
 * sparingly — a page where everything is called out has nothing called out.
 */
export function Callout({ tone = "muted", icon: Icon, children, className, ...props }) {
  const tones = {
    muted: "border-border bg-muted text-muted-foreground",
    warning: "border-warning/30 bg-warning/10 text-warning",
    destructive: "border-destructive/30 bg-destructive/10 text-destructive",
  }
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed",
        tones[tone] ?? tones.muted,
        className
      )}
      {...props}
    >
      {Icon ? <Icon className="h-3.5 w-3.5 shrink-0 mt-px" /> : null}
      <div className="min-w-0">{children}</div>
    </div>
  )
}
