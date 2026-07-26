import Image from "next/image"
import bolchoWordmark from "../../public/bolcho-crm.png"
import bolchoSymbol from "../../public/bolcho-symbol.png"
import { cn } from "@/lib/utils"

/**
 * Bolcho CRM lockup.
 *
 * The supplied PNG sets "CRM" at roughly a fifth of the wordmark's height, so
 * at any usable header size it renders 4–5px tall and becomes unreadable.
 *
 * Rather than scale the whole mark up until "CRM" is legible — which makes
 * "bolcho" overpowering — this crops the artwork to the wordmark alone and
 * typesets "CRM" alongside it. That gives independent control of its size,
 * weight and tracking, so the lockup stays balanced from 18px to 40px.
 *
 * If a properly proportioned logo file arrives, this component is the only
 * thing that needs to change.
 */
export function BolchoLogo({ size = 24, className, showCrm = true }) {
  // The wordmark occupies the top ~64% of the source image; the rest is the
  // small "CRM" we are replacing with live text.
  const WORDMARK_RATIO = 0.64
  const SOURCE = { w: 540, h: 196 }
  const wordmarkH = size
  const wordmarkW = Math.round(wordmarkH * (SOURCE.w / (SOURCE.h * WORDMARK_RATIO)))

  return (
    <span className={cn("inline-flex items-end gap-[0.34em]", className)}>
      <span
        className="relative block overflow-hidden shrink-0"
        style={{ height: wordmarkH, width: wordmarkW }}
      >
        <Image
          src={bolchoWordmark}
          alt="Bolcho"
          priority
          style={{
            // Scale so the wordmark portion fills the box, anchored to the top
            // so the small baked-in "CRM" falls outside it.
            height: wordmarkH / WORDMARK_RATIO,
            width: wordmarkW,
            objectFit: "cover",
            objectPosition: "top left",
            maxWidth: "none",
          }}
        />
      </span>
      {showCrm && (
        <span
          aria-hidden="true"
          className="font-semibold leading-none tracking-[0.16em] text-foreground"
          style={{ fontSize: size * 0.42, paddingBottom: size * 0.08 }}
        >
          CRM
        </span>
      )}
      <span className="sr-only">Bolcho CRM</span>
    </span>
  )
}

export default BolchoLogo

/**
 * The Bolcho symbol on its own — for collapsed rails and anywhere too narrow
 * for the full wordmark.
 *
 * Replaces a CSS crop of the wordmark that was standing in for a real mark: it
 * clipped mid-glyph and read as "bo" rather than a symbol. This is the actual
 * brand asset.
 */
export function BolchoMark({ size = 28, className }) {
  return (
    <Image
      src={bolchoSymbol}
      alt="Bolcho"
      width={size}
      height={size}
      priority
      className={cn("object-contain", className)}
      style={{ height: size, width: "auto" }}
    />
  )
}
