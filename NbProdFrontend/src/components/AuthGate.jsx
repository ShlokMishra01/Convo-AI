"use client"

import { usePathname } from "next/navigation"
import { useAuthStore } from "@/app/allutils/store/authStore"
import FullScreenLoader from "@/components/FullScreenLoader"

/**
 * Holds the app back until the session has been restored.
 *
 * Only signed-in surfaces are gated. It previously wrapped EVERY route, which
 * meant the server sent a loading spinner for the marketing site and the docs
 * and injected the real content only after React hydrated. Search engines and
 * social scrapers therefore saw an empty page: none of the landing copy, none
 * of the documentation, and no structured data was in the server HTML at all.
 *
 * Public pages have nothing to wait for — they render immediately.
 */
const GATED_PREFIXES = ["/dashboard", "/super-admin", "/partner"]

export default function AuthGate({ children }) {
  const pathname = usePathname()
  const isAuthReady = useAuthStore((s) => s.isAuthReady)

  const needsSession = GATED_PREFIXES.some((p) => pathname?.startsWith(p))
  if (needsSession && !isAuthReady) return <FullScreenLoader />

  return children
}
