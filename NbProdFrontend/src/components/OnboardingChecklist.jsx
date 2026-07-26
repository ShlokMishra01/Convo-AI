"use client"

import { useMemo, useState, useEffect } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useApi } from "@/app/allutils/hooks/useApi"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { BOLCHO_LINKS } from "@/lib/links"
import {
  Check, KeyRound, Bot, Contact, Cable, Users, ChevronRight, X,
} from "lucide-react"

const DISMISS_KEY = "onboarding_dismissed"

/**
 * Setup checklist for a new workspace.
 *
 * Every step is derived from real data — not a stored flag — so it stays honest
 * if something is later removed, and a workspace that was set up before this
 * existed shows as complete rather than being nagged.
 *
 * Renders nothing once the required steps are done, or if dismissed.
 */
export default function OnboardingChecklist() {
  const api = useApi()
  const { role, isSuperAdmin, activeUserId, activeAgencyId } = useAuthStore()
  const [dismissed, setDismissed] = useState(true) // assume dismissed until localStorage is read

  const isOwner = role === "agency_owner" || isSuperAdmin

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "true")
    } catch {
      setDismissed(false)
    }
  }, [])

  const { data: agency, isLoading: agencyLoading } = useQuery({
    queryKey: ["Agency-details", activeAgencyId],
    queryFn: async () => (await api.get("/api/agency/details")).data?.agency || {},
    enabled: isOwner,
    staleTime: 30_000,
  })

  const { data: agents = [], isLoading: agentsLoading } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId],
    queryFn: async () => (await api.get("/category/get-categories")).data?.categories || [],
    staleTime: 30_000,
  })

  const { data: leadCount = 0, isLoading: leadsLoading } = useQuery({
    queryKey: ["onboarding-lead-count", activeUserId, activeAgencyId],
    queryFn: async () =>
      (await api.get("/lead/get-leads?page=1&limit=1")).data?.pagination?.total || 0,
    staleTime: 30_000,
  })

  const { data: teamCount = 0 } = useQuery({
    queryKey: ["onboarding-team-count", activeAgencyId],
    queryFn: async () => {
      const res = await api.get("/api/agency/users")
      const users = res.data?.users || res.data || []
      return Array.isArray(users) ? users.length : 0
    },
    enabled: isOwner,
    staleTime: 30_000,
  })

  const loading = agencyLoading || agentsLoading || leadsLoading

  const steps = useMemo(
    () => [
      {
        id: "api-key",
        title: "Add your calling API key",
        description: "Get it from Bolcho AI — your agents cannot call without it.",
        href: "/dashboard/account#api-key",
        cta: "Add key",
        icon: KeyRound,
        done: Boolean(agency?.callingToken?.hasToken),
        required: true,
      },
      {
        id: "agent",
        title: "Create a voice agent",
        description: "Build it on Bolcho AI, then link it here.",
        href: "/dashboard/voice-agents",
        cta: "Link agent",
        icon: Bot,
        done: agents.length > 0,
        required: true,
      },
      {
        id: "leads",
        title: "Add your first leads",
        description: "Import a CSV or add one by hand.",
        href: "/dashboard/leads",
        cta: "Add leads",
        icon: Contact,
        done: leadCount > 0,
        required: true,
      },
      {
        id: "source",
        title: "Connect a lead source",
        description: "Bring leads in automatically from webhooks, Facebook or HubSpot.",
        href: "/dashboard/lead-sources",
        cta: "Connect",
        icon: Cable,
        done: false, // optional; never blocks completion
        required: false,
      },
      {
        id: "team",
        title: "Invite your team",
        description: "Add colleagues from your company to this workspace.",
        href: "/dashboard/users",
        cta: "Invite",
        icon: Users,
        done: teamCount > 1,
        required: false,
      },
    ],
    [agency, agents.length, leadCount, teamCount]
  )

  const required = steps.filter((s) => s.required)
  const doneCount = required.filter((s) => s.done).length
  const allRequiredDone = doneCount === required.length

  // Only owners can complete these, and there's nothing to show once set up.
  if (!isOwner || dismissed || (!loading && allRequiredDone)) return null

  if (loading) {
    return <Skeleton className="h-44 rounded-xl mb-6" />
  }

  const handleDismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, "true") } catch {}
    setDismissed(true)
  }

  return (
    <section className="mb-6 rounded-xl border border-border bg-card overflow-hidden ring-card animate-fadeInUp">
      <header className="flex items-start justify-between gap-4 px-5 py-4 border-b border-hairline">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
            Finish setting up
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {doneCount} of {required.length} required steps done — your agents start calling once these are complete.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {/* Progress as a compact meter; the count above carries the number. */}
          <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
            {required.map((s) => (
              <span
                key={s.id}
                className={cn(
                  "h-1.5 w-8 rounded-full transition-colors",
                  s.done ? "bg-primary" : "bg-border"
                )}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss setup checklist"
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <ol className="divide-y divide-hairline">
        {steps.map((step) => (
          <li
            key={step.id}
            className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-accent/40"
          >
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
                step.done
                  ? "border-success/40 bg-success/10 text-success"
                  : "border-border bg-muted text-muted-foreground"
              )}
            >
              {step.done ? <Check className="h-3.5 w-3.5" /> : <step.icon className="h-3.5 w-3.5" />}
            </span>

            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-[13px] font-medium",
                  step.done ? "text-muted-foreground line-through" : "text-foreground"
                )}
              >
                {step.title}
                {!step.required && (
                  <span className="ml-2 text-[10px] font-normal uppercase tracking-wider text-muted-foreground">
                    Optional
                  </span>
                )}
              </p>
              {!step.done && (
                <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>
              )}
            </div>

            {!step.done && (
              <Button asChild size="sm" variant="outline" className="shrink-0 gap-1">
                <Link href={step.href}>
                  {step.cta} <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
