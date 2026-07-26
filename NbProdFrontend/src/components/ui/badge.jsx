"use client"

import * as React from "react"
import { cva } from "class-variance-authority"
import { cn } from "@/lib/utils"

// ─── Legacy shadcn variant system (kept for backward compatibility) ───────────
export const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground shadow-xs hover:brightness-110",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground shadow-xs hover:brightness-110",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground shadow-xs hover:brightness-110",
        outline:
          "text-foreground border-border",
        success:
          "border-transparent bg-success/10 text-success",
        warning:
          "border-transparent bg-warning/10 text-warning",
        info:
          "border-transparent bg-info/10 text-info",
        soft:
          "border-transparent bg-primary/10 text-primary",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

// ─── New dot-pill Badge (design-system) ───────────────────────────────────────

/*
 * The `color` prop names below are the public API of this badge and are used at
 * ~40 call-sites, so they stay. What changed with the monochrome rebrand is what
 * each name resolves to: instead of ten literal hues, they collapse onto the four
 * functional state tokens. Names that meant the same state now render the same.
 *
 *   green / teal / olive  → success
 *   red                   → destructive
 *   orange / yellow       → warning
 *   blue / indigo / purple→ info (neutral ink)
 *   gray                  → muted
 *
 * Badges always render a text label alongside the dot, so collapsing the hues
 * never makes two states indistinguishable — the label carries the meaning.
 */
const token = (name) => ({
  border: `hsl(var(--${name}) / 0.4)`,
  text: `hsl(var(--${name}))`,
  dot: `hsl(var(--${name}))`,
})

const COLOR_MAP = {
  green:  token("success"),
  teal:   token("success"),
  olive:  token("success"),
  red:    token("destructive"),
  orange: token("warning"),
  yellow: token("warning"),
  blue:   token("info"),
  indigo: token("info"),
  purple: token("info"),
  gray:   token("muted-foreground"),
}

const SIZE_MAP = {
  sm: { padding: "3px 8px",  fontSize: "12px", dotSize: 6, gap: 4 },
  md: { padding: "4px 10px", fontSize: "13px", dotSize: 7, gap: 5 },
  lg: { padding: "5px 12px", fontSize: "14px", dotSize: 8, gap: 6 },
}

/**
 * Badge — outline pill with a dot indicator.
 *
 * Props
 * ─────────────────────────────────────────
 * color     "green" | "olive" | "red" | "orange" | "yellow" | "blue" | "indigo" | "purple" | "gray" | "teal"
 * size      "sm" | "md" | "lg"
 * dot       boolean — show the leading dot (default true)
 * variant   legacy shadcn variant — when passed, renders the old variant-based badge
 * children  — label text
 * className — extra classes
 *
 * When `variant` is provided the component falls back to the legacy shadcn pill
 * so all existing usages remain unchanged.
 */
function Badge({
  color,
  size = "sm",
  dot = true,
  variant,
  className = "",
  children,
  ...rest
}) {
  // ── Legacy path: if a `variant` prop is passed fall back to shadcn style ──
  if (variant !== undefined) {
    return (
      <div className={cn(badgeVariants({ variant }), className)} {...rest}>
        {children}
      </div>
    )
  }

  // ── New dot-pill path ──
  const resolvedColor = color && COLOR_MAP[color] ? color : "gray"
  const c = COLOR_MAP[resolvedColor]
  const s = SIZE_MAP[size] || SIZE_MAP.sm

  return (
    <span
      className={cn(
        "inline-flex items-center font-medium leading-none whitespace-nowrap",
        className
      )}
      style={{
        padding: s.padding,
        fontSize: s.fontSize,
        gap: s.gap,
        border: `1px solid ${c.border}`,
        borderRadius: 16,
        color: c.text,
      }}
      {...rest}
    >
      {dot && (
        <span
          className="shrink-0 rounded-full"
          style={{ width: s.dotSize, height: s.dotSize, background: c.dot }}
        />
      )}
      {children}
    </span>
  )
}

/** Export color list for convenience */
Badge.colors = Object.keys(COLOR_MAP)

export { Badge }
