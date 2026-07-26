"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useApi } from "@/app/allutils/hooks/useApi"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { SummaryStrip, SummaryFact, Callout } from "@/components/ui/settings-section"
import {
  Building2, Plus, LogIn, Search, AlertTriangle, Loader2, KeyRound, Coins,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

function ClientsSkeleton() {
  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex justify-between">
        <div className="space-y-2"><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-72" /></div>
        <Skeleton className="h-9 w-32" />
      </div>
      <Skeleton className="h-[68px] rounded-xl" />
      <Skeleton className="h-72 rounded-xl" />
    </div>
  )
}

/** Field in the onboarding dialog. */
function Field({ label, hint, error, children }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-foreground">{label}</label>
      {children}
      {error ? (
        <p className="text-[11px] text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-muted-foreground leading-relaxed">{hint}</p>
      ) : null}
    </div>
  )
}

export default function PartnerClientsPage() {
  const api = useApi()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { setToken, setActiveAgencyId, role } = useAuthStore()

  const [search, setSearch] = useState("")
  const [addOpen, setAddOpen] = useState(false)
  const [form, setForm] = useState({
    name: "", ownerEmail: "", ownerPassword: "", ownerFirstName: "", costFactor: "", credits: "",
  })
  const [errors, setErrors] = useState({})

  const isPartner = role === "partner_owner" || role === "partner_admin"

  const { data: partner, isLoading: partnerLoading } = useQuery({
    queryKey: ["partner-me"],
    queryFn: async () => (await api.get("/api/partner/me")).data?.partner || null,
    enabled: isPartner,
  })

  const { data: clients = [], isLoading: clientsLoading } = useQuery({
    queryKey: ["partner-clients"],
    queryFn: async () => (await api.get("/api/partner/clients")).data?.clients || [],
    enabled: isPartner,
  })

  const createClient = useMutation({
    mutationFn: async (payload) => (await api.post("/api/partner/clients", payload)).data,
    onSuccess: (data) => {
      toast.success(`${data?.client?.name || "Client"} onboarded`)
      queryClient.invalidateQueries({ queryKey: ["partner-clients"] })
      queryClient.invalidateQueries({ queryKey: ["partner-me"] })
      setAddOpen(false)
      setForm({ name: "", ownerEmail: "", ownerPassword: "", ownerFirstName: "", costFactor: "", credits: "" })
      setErrors({})
    },
    onError: (err) => {
      const message = err?.response?.data?.message || "Could not onboard this client"
      setErrors({ form: message })
    },
  })

  const switchClient = useMutation({
    mutationFn: async (agencyId) => (await api.post("/api/partner/switch-client", { agencyId })).data,
    onSuccess: (data, agencyId) => {
      // The server mints a token scoped to that workspace; swap it in and go.
      setToken(data.accessToken)
      setActiveAgencyId(agencyId)
      queryClient.clear()
      toast.success(`Now managing ${data?.client?.name || "client"}`)
      router.push("/dashboard")
    },
    onError: (err) => toast.error(err?.response?.data?.message || "Could not open that workspace"),
  })

  if (!isPartner) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <Building2 className="h-8 w-8 mx-auto mb-3 text-muted-foreground/50" />
          <p className="text-sm font-semibold text-foreground">Partner console</p>
          <p className="text-xs text-muted-foreground mt-1">
            This area is for partner accounts that manage client workspaces.
          </p>
        </div>
      </div>
    )
  }

  if (partnerLoading || clientsLoading) return <ClientsSkeleton />

  const visible = clients.filter((c) =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.email?.toLowerCase().includes(search.toLowerCase())
  )

  const validate = () => {
    const next = {}
    if (!form.name.trim()) next.name = "Enter the client's company name"
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.ownerEmail)) next.ownerEmail = "Enter a valid email"
    if (form.ownerPassword.length < 8) next.ownerPassword = "At least 8 characters"
    if (form.costFactor && parseFloat(form.costFactor) < (partner?.costFactor ?? 0)) {
      next.costFactor = `Must be at least your rate of ${partner?.costFactor}`
    }
    if (form.credits && Number(form.credits) > (partner?.credits ?? 0)) {
      next.credits = `You have ${partner?.credits} available`
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const atLimit = partner && clients.length >= partner.maxAgencies

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Client workspaces</h1>
            <p className="text-sm text-muted-foreground">
              The businesses you run voice agents for. Open one to manage it as its owner.
            </p>
          </div>
        </div>
        <Button size="sm" className="gap-1.5 shrink-0" onClick={() => setAddOpen(true)} disabled={atLimit}>
          <Plus className="h-3.5 w-3.5" /> Onboard client
        </Button>
      </div>

      {/* Commercials at a glance */}
      <SummaryStrip className="animate-fadeInUp">
        <SummaryFact label="Clients" value={`${clients.length} of ${partner?.maxAgencies ?? "—"}`} />
        <SummaryFact label="Credits available" value={(partner?.credits ?? 0).toLocaleString()} hint="to allocate" />
        <SummaryFact label="Your rate" value={`${partner?.costFactor ?? "—"}/min`} hint="floor for clients" />
        <SummaryFact
          label="White-label"
          value={partner?.whiteLabelEnabled ? "Enabled" : "Off"}
          hint={partner?.whiteLabelEnabled ? "custom domains" : undefined}
        />
      </SummaryStrip>

      {atLimit && (
        <Callout tone="warning" icon={AlertTriangle}>
          You have reached your plan limit of {partner.maxAgencies} client workspaces.
          Contact support to raise it.
        </Callout>
      )}

      {clients.length > 0 && (
        <div className="relative max-w-xs animate-fadeInUp">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search clients…" value={search}
            onChange={(e) => setSearch(e.target.value)} className="h-9 pl-9"
          />
        </div>
      )}

      {/* Clients */}
      <div className="rounded-xl border border-border bg-card overflow-hidden ring-card animate-fadeInUp">
        {visible.length === 0 ? (
          <div className="text-center py-16 px-6">
            <Building2 className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
            <p className="text-sm font-medium text-foreground">
              {search ? "No clients match that search" : "No client workspaces yet"}
            </p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">
              {search
                ? "Try a different name or email."
                : "Onboard a client to give them their own workspace — their leads, voice agents and team, billed through you."}
            </p>
            {!search && !atLimit && (
              <Button size="sm" className="gap-1.5 mt-4" onClick={() => setAddOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Onboard your first client
              </Button>
            )}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b border-hairline">
                <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Client</TableHead>
                <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Status</TableHead>
                <TableHead className="text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Rate</TableHead>
                <TableHead className="text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Credits</TableHead>
                <TableHead className="text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Users</TableHead>
                <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Calling key</TableHead>
                <TableHead className="w-28 text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((c) => (
                <TableRow key={c.id} className="hover:bg-accent/50 transition-colors border-b border-hairline">
                  <TableCell>
                    <p className="text-sm font-medium text-foreground">{c.name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{c.email}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn(
                      "text-[10px] font-normal",
                      c.isActive ? "border-success/40 text-success" : "border-border text-muted-foreground"
                    )}>
                      {c.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-sm tabular-nums text-foreground">{c.costFactor}</TableCell>
                  <TableCell className="text-right text-sm tabular-nums text-foreground">
                    {(c.credits ?? 0).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right text-sm tabular-nums text-muted-foreground">{c.userCount}</TableCell>
                  <TableCell>
                    {c.hasCallingKey ? (
                      <span className="inline-flex items-center gap-1 text-xs text-success">
                        <KeyRound className="h-3 w-3" /> Set
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-warning">
                        <AlertTriangle className="h-3 w-3" /> Missing
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline" size="sm" className="h-7 gap-1.5 text-xs"
                      disabled={switchClient.isPending}
                      onClick={() => switchClient.mutate(c.id)}
                    >
                      <LogIn className="h-3.5 w-3.5" /> Open
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Onboard a client */}
      <AlertDialog open={addOpen} onOpenChange={setAddOpen}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Onboard a client</AlertDialogTitle>
            <AlertDialogDescription>
              Creates their workspace and an owner account. They sign in with the
              email and password you set here.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-4 py-1">
            <Field label="Company name" error={errors.name}>
              <Input value={form.name} placeholder="Sunrise Realty"
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            </Field>
            <Field label="Owner name" hint="Who runs this workspace day to day.">
              <Input value={form.ownerFirstName} placeholder="Meera"
                onChange={(e) => setForm((p) => ({ ...p, ownerFirstName: e.target.value }))} />
            </Field>
            <Field label="Owner email" error={errors.ownerEmail}>
              <Input type="email" value={form.ownerEmail} placeholder="owner@sunriserealty.com"
                onChange={(e) => setForm((p) => ({ ...p, ownerEmail: e.target.value }))} />
            </Field>
            <Field label="Temporary password" error={errors.ownerPassword} hint="Share it with them; they can change it after signing in.">
              <Input type="password" value={form.ownerPassword} placeholder="At least 8 characters"
                onChange={(e) => setForm((p) => ({ ...p, ownerPassword: e.target.value }))} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Rate per minute" error={errors.costFactor}
                hint={`Your floor is ${partner?.costFactor}. The difference is your margin.`}
              >
                <Input type="number" value={form.costFactor} placeholder={String(partner?.costFactor ?? "")}
                  className="text-right tabular-nums"
                  onChange={(e) => setForm((p) => ({ ...p, costFactor: e.target.value }))} />
              </Field>
              <Field label="Credits" error={errors.credits} hint={`${(partner?.credits ?? 0).toLocaleString()} available.`}>
                <Input type="number" value={form.credits} placeholder="0"
                  className="text-right tabular-nums"
                  onChange={(e) => setForm((p) => ({ ...p, credits: e.target.value }))} />
              </Field>
            </div>

            {errors.form && <Callout tone="destructive" icon={AlertTriangle}>{errors.form}</Callout>}
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={createClient.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (!validate()) return
                createClient.mutate({
                  name: form.name.trim(),
                  ownerEmail: form.ownerEmail.trim().toLowerCase(),
                  ownerPassword: form.ownerPassword,
                  ownerFirstName: form.ownerFirstName.trim(),
                  ...(form.costFactor ? { costFactor: parseFloat(form.costFactor) } : {}),
                  ...(form.credits ? { credits: Number(form.credits) } : {}),
                })
              }}
            >
              {createClient.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
              {createClient.isPending ? "Creating…" : "Onboard client"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
