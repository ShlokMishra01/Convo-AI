"use client"

import { cn } from "@/lib/utils"

/**
 * Converts a hex color into a { bg, border, text } style set.
 * All three are derived from a single hex — light bg, medium border, full text color.
 */
function hexToColorSet(hex) {
  if (!hex || hex.length < 7) return null
  try {
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    return {
      backgroundColor: `rgba(${r},${g},${b},0.10)`,
      borderColor:     `rgba(${r},${g},${b},0.45)`,
      color:           hex,
    }
  } catch {
    return null
  }
}

/** Finds an outcome in the outcomes array by displayName or internalName. */
export function resolveOutcome(value, outcomes = []) {
  if (!value) return null
  return outcomes.find(
    (o) => o.displayName === value || o.internalName === value
  ) || null
}

/**
 * Returns inline style for an outcome badge using the schema color.
 * Returns undefined if no color found.
 */
export function getOutcomeStyle(value, outcomes = []) {
  const outcome = resolveOutcome(value, outcomes)
  return outcome?.color ? hexToColorSet(outcome.color) : undefined
}

/**
 * OutcomeBadge
 *
 * Props:
 *   value     — outcome value (displayName or internalName)
 *   outcomes  — array of outcome objects from API (with .color, .displayName, .internalName)
 *   color     — optional direct hex color (bypasses outcomes lookup — useful for standalone use)
 *   className — extra classes
 *   size      — "sm" (default) | "md"
 */
export function OutcomeBadge({ value, outcomes = [], color, className, size = "sm" }) {
  if (!value && !color) return null

  const outcome = resolveOutcome(value, outcomes)

  const displayName =
    outcome?.displayName ||
    (value
      ? value.replace(/_/g, " ").replace(/-/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())
      : "")

  // Priority: explicit color prop → schema color → fallback
  const resolvedColor = color || outcome?.color
  const styles = resolvedColor ? hexToColorSet(resolvedColor) : null

  const sizeClass = size === "md"
    ? "px-3 py-1 text-sm"
    : "px-2.5 py-0.5 text-xs"

  if (styles) {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-full font-medium border whitespace-nowrap",
          sizeClass,
          className
        )}
        style={styles}
      >
        {displayName}
      </span>
    )
  }

  // Fallback when no color is available
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full font-medium border border-border bg-muted text-muted-foreground whitespace-nowrap",
        sizeClass,
        className
      )}
    >
      {displayName}
    </span>
  )
}
