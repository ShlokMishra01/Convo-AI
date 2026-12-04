"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { useBranding } from "@/contexts/BrandingContext"
import { APP_NAME } from "@/lib/brand"

/**
 * Sets the tab title to the workspace name inside the app.
 *
 * Scoped to signed-in surfaces on purpose. It previously ran on every route and
 * overwrote document.title client-side, which meant the marketing and docs
 * pages had their SEO titles replaced with "Bolcho CRM" the moment React
 * hydrated — Google executes JS, so that was actively costing us the per-page
 * titles the metadata API produces.
 */
const APP_PREFIXES = ["/dashboard", "/super-admin", "/partner"]

export default function DynamicTitle() {
  const { branding, isDefault } = useBranding()
  const pathname = usePathname()

  useEffect(() => {
    const inApp = APP_PREFIXES.some((p) => pathname?.startsWith(p))
    if (!inApp) return // leave marketing/docs titles to the metadata API

    document.title = !isDefault && branding?.companyName
      ? `${branding.companyName} — ${APP_NAME}`
      : APP_NAME
  }, [branding, isDefault, pathname])

  return null
}
