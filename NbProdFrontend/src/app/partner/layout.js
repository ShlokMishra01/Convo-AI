"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { Button } from "@/components/ui/button"
import { LogOut, Building2 } from "lucide-react"
import { useLogout } from "@/app/allutils/services/authService"
import { useQuery } from "@tanstack/react-query"
import { useApi } from "@/app/allutils/hooks/useApi"
import { BolchoLogo } from "@/components/BolchoLogo"

/**
 * Partner console shell.
 *
 * Deliberately lighter chrome than the workspace dashboard: a partner is
 * choosing which client to work on, not working a pipeline. Once they open a
 * client they get the full dashboard, scoped to that workspace.
 */
export default function PartnerLayout({ children }) {
  const router = useRouter()
  const { token, role } = useAuthStore()
  const logout = useLogout()

  const api = useApi()
  const isPartner = role === "partner_owner" || role === "partner_admin"

  /*
   * The reseller tier ships switched off. The server already 404s every
   * /api/partner route, so this only avoids rendering an empty shell — it is
   * not the security boundary.
   */
  const { data: tierAvailable, isLoading: tierLoading } = useQuery({
    queryKey: ["partner-tier-available"],
    queryFn: async () => {
      try { await api.get("/api/partner/me"); return true }
      catch (e) { return e?.response?.status !== 404 }
    },
    enabled: Boolean(token) && isPartner,
    retry: false,
  })

  useEffect(() => {
    if (!token) router.replace("/login")
    else if (!isPartner) router.replace("/dashboard")
  }, [token, isPartner, router])

  if (!token || !isPartner) return null
  if (tierLoading) return null
  if (tierAvailable === false) {
    return (
      <div className="flex items-center justify-center min-h-screen p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <p className="text-sm font-semibold text-foreground">Not available yet</p>
          <p className="text-xs text-muted-foreground mt-1">
            The partner console is not enabled on this platform.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border glass">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-6">
            <BolchoLogo size={22} />
            <nav className="flex items-center gap-1">
              <Link
                href="/partner/clients"
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-foreground bg-accent"
              >
                <Building2 className="h-4 w-4" /> Clients
              </Link>
            </nav>
          </div>

          <Button
            variant="ghost" size="sm" className="gap-1.5 text-muted-foreground"
            onClick={async () => { await logout.mutateAsync(); router.push("/login") }}
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </Button>
        </div>
      </header>

      <main>{children}</main>
    </div>
  )
}
