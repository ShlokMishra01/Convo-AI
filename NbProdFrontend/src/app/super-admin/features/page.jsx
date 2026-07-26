"use client"

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useApi } from "@/app/allutils/hooks/useApi"
import { Switch } from "@/components/ui/switch"
import { Skeleton } from "@/components/ui/skeleton"
import { SettingsSection, SettingRow, Callout } from "@/components/ui/settings-section"
import { ToggleRight, Info } from "lucide-react"
import { toast } from "sonner"

/**
 * Platform features.
 *
 * Product tiers that ship in the codebase but stay switched off until launch.
 * The server is the real gate — every route in a disabled tier 404s — so this
 * page only drives the flag.
 */

const FEATURES = [
  {
    name: "partnerTier",
    title: "Partner / reseller product",
    description:
      "Lets partner accounts onboard and manage client workspaces, with their own credit pool and rate margin. Also enables custom domains, which are partner-only.",
    whenOff:
      "Partner sign-in is refused and every partner route returns 404. Existing partner records and their client workspaces are untouched — turning this back on restores them exactly as they were.",
  },
]

export default function PlatformFeaturesPage() {
  const api = useApi()
  const queryClient = useQueryClient()

  const { data: flags, isLoading } = useQuery({
    queryKey: ["feature-flags"],
    queryFn: async () => (await api.get("/super-admin/feature-flags")).data?.flags || {},
  })

  const toggle = useMutation({
    mutationFn: async ({ name, enabled }) =>
      (await api.put("/super-admin/feature-flags", { name, enabled })).data,
    onSuccess: (data, { name, enabled }) => {
      queryClient.setQueryData(["feature-flags"], data.flags)
      toast.success(`${FEATURES.find((f) => f.name === name)?.title ?? name} ${enabled ? "enabled" : "disabled"}`)
    },
    onError: (err) => toast.error(err?.response?.data?.message || "Could not update that setting"),
  })

  if (isLoading) {
    return (
      <div className="p-6 space-y-6 max-w-4xl mx-auto">
        <div className="space-y-2"><Skeleton className="h-7 w-52" /><Skeleton className="h-4 w-80" /></div>
        <Skeleton className="h-44 rounded-xl" />
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 animate-fadeInUp">
        <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <ToggleRight className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Platform features</h1>
          <p className="text-sm text-muted-foreground">
            Switch whole product tiers on or off. Changes take effect immediately.
          </p>
        </div>
      </div>

      <SettingsSection
        id="tiers"
        title="Product tiers"
        description="Built and tested, released when you decide."
        className="animate-fadeInUp"
      >
        {FEATURES.map((f) => {
          const enabled = Boolean(flags?.[f.name])
          return (
            <div key={f.name}>
              <SettingRow
                label={f.title}
                description={f.description}
                control={
                  <Switch
                    checked={enabled}
                    disabled={toggle.isPending}
                    onCheckedChange={(v) => toggle.mutate({ name: f.name, enabled: v })}
                    aria-label={f.title}
                  />
                }
              />
              {!enabled && (
                <div className="px-5 pb-4 -mt-1">
                  <Callout icon={Info}>{f.whenOff}</Callout>
                </div>
              )}
            </div>
          )
        })}
      </SettingsSection>
    </div>
  )
}
