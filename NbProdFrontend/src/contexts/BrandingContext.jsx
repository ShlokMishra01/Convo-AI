"use client"
import { createContext, useContext, useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import api from "@/app/allutils/lib/api"
import { APP_NAME, APP_FOOTER } from "@/lib/brand"

const BrandingContext = createContext({
  branding: null,
  isLoading: true,
  isDefault: true,
  domain: null,
})

export const useBranding = () => {
  const context = useContext(BrandingContext)
  if (!context) {
    throw new Error("useBranding must be used within BrandingProvider")
  }
  return context
}

const DEFAULT_BRANDING = {
  logoUrl: null,
  // Kept for API/shape compatibility only — these no longer drive the UI
  // palette, which is fixed monochrome in globals.css.
  primaryColor: "#1a1a1a",
  secondaryColor: "#f5f5f5",
  accentColor: "#1a1a1a",
  footerText: APP_FOOTER,
  companyName: APP_NAME,
}

// ─── localStorage helpers ────────────────────────────────────────────────────
const CACHE_TTL = 1000 * 60 * 60 * 24 // 24 hours

const readCache = (domain) => {
  try {
    const raw = localStorage.getItem(`branding_${domain}`)
    if (!raw) return null
    const { data, ts } = JSON.parse(raw)
    if (Date.now() - ts > CACHE_TTL) {
      localStorage.removeItem(`branding_${domain}`)
      return null
    }
    return data
  } catch {
    return null
  }
}

const writeCache = (domain, data) => {
  try {
    localStorage.setItem(`branding_${domain}`, JSON.stringify({ data, ts: Date.now() }))
  } catch {}
}

// ─── CSS variable helpers ────────────────────────────────────────────────────
// hexToHSL/adjustLightness were removed with the monochrome rebrand — nothing
// derives theme tokens from agency hexes any more.

/*
 * Bolcho monochrome rebrand: the UI palette is fixed in globals.css and is the
 * same for every tenant, so we no longer derive theme tokens from an agency's
 * primaryColor/secondaryColor.
 *
 * The `--brand-*` variables are kept — legacy call-sites still read them — but
 * they now alias the theme tokens rather than agency hexes. Aliasing (instead of
 * writing literal values) is what keeps them correct in both light and dark,
 * since the token they point at is already mode-aware.
 *
 * Agencies still white-label through logo, name, and footer text; only color is
 * centralized. `branding.primaryColor` is left untouched in the API and DB, so
 * this is reversible without a migration.
 */
function applyBrandingCSSVars(branding) {
  if (typeof document === "undefined" || !branding) return
  const root = document.documentElement

  root.style.setProperty("--brand-primary", "hsl(var(--primary))")
  root.style.setProperty("--brand-primary-hsl", "var(--primary)")
  root.style.setProperty("--brand-primary-light", "hsl(var(--muted))")
  root.style.setProperty("--brand-secondary", "hsl(var(--secondary))")
  root.style.setProperty("--brand-secondary-hsl", "var(--secondary)")
  root.style.setProperty("--brand-accent", "hsl(var(--accent))")
  root.style.setProperty("--brand-accent-hsl", "var(--accent)")
}

export const BrandingProvider = ({ children }) => {
  const [domain, setDomain] = useState(null)

  useEffect(() => {
    if (typeof window !== "undefined") {
      setDomain(window.location.hostname)
    }
  }, [])

  const { data, isLoading } = useQuery({
    queryKey: ["agencyBranding", domain],
    queryFn: async () => {
      if (!domain) return null
      try {
        const response = await api.get(`/api/agency/by-domain?domain=${domain}`)
        writeCache(domain, response.data) // persist for next load
        return response.data
      } catch {
        // Fall back to cache if available
        const cached = readCache(domain)
        if (cached) return cached
        return { agency: null, branding: DEFAULT_BRANDING, isDefault: true }
      }
    },
    enabled: !!domain,
    staleTime: 1000 * 60 * 5,
  })

  const branding = data?.branding || DEFAULT_BRANDING
  const isDefault = data?.isDefault !== false

  // Apply CSS vars when fresh API data arrives
  useEffect(() => {
    if (data?.branding) {
      applyBrandingCSSVars(data.branding)
    }
  }, [data])

  return (
    <BrandingContext.Provider
      value={{
        branding,
        isLoading,
        isDefault,
        domain,
        agency: data?.agency,
      }}
    >
      {children}
    </BrandingContext.Provider>
  )
}
