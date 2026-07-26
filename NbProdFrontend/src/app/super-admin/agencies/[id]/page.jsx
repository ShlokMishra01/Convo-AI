"use client"
import { useState, useEffect, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useForm } from "react-hook-form"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import {
  ArrowLeft, Edit, Building2, Mail, Globe, CreditCard, Users, Palette,
  DollarSign, Trash2, Upload, X, LogIn, Power, PowerOff, Check,
  ChevronRight, ChevronLeft, Loader2, Settings, Shield, Clock
} from "lucide-react"
import { toast } from "sonner"
import api from "@/app/allutils/lib/api"
import { useSwitchAgency } from "@/app/allutils/services/switchService"
import { cn } from "@/lib/utils"
import { roleLabel } from "@/lib/roles"

/* ─── Palette presets (same as the create dialog & Platform Branding) ─── */
const PALETTES = [
  { name: "Teal Platform",    colors: ["#2e98a4", "#e6f7f9", "#0284c7"] },
  { name: "Stripe Indigo",    colors: ["#635BFF", "#EEF2FF", "#80E9FF"] },
  { name: "Linear Violet",    colors: ["#5E6AD2", "#EEEEF9", "#818CF8"] },
  { name: "Vercel Blue",      colors: ["#0070F3", "#EFF6FF", "#00D4AA"] },
  { name: "Cobalt & Emerald", colors: ["#3B82F6", "#EFF6FF", "#34D399"] },
  { name: "Emerald Wave",     colors: ["#047857", "#ECFDF5", "#34D399"] },
  { name: "Coastal Sky",      colors: ["#0284C7", "#F0F9FF", "#38BDF8"] },
  { name: "Berry Purple",     colors: ["#A855F7", "#FAF5FF", "#C084FC"] },
  { name: "Rose & Coral",     colors: ["#E11D48", "#FFF1F2", "#FB923C"] },
  { name: "Slate & Amber",    colors: ["#475569", "#F8FAFC", "#F59E0B"] },
]

const EDIT_STEPS = [
  { id: "basic",    label: "Basic Info",     icon: Building2, desc: "Name, email & config" },
  { id: "branding", label: "Branding",       icon: Palette,   desc: "Colors & logo" },
  { id: "settings", label: "Settings",       icon: Settings,  desc: "Timezone & display" },
]

/* ─── Shared micro-components ─── */
function StepIndicator({ steps, current }) {
  return (
    <div className="flex flex-col gap-1 w-48 shrink-0">
      {steps.map((step, i) => {
        const done = i < current, active = i === current, Icon = step.icon
        return (
          <div key={step.id} className={cn("flex items-start gap-3 px-3 py-2.5 rounded-xl transition-all duration-200", active && "bg-accent")}>
            <div className={cn(
              "h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-all duration-200",
              done || active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
            )}>
              {done ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
            </div>
            <div className="min-w-0">
              <p className={cn("text-xs font-semibold leading-tight", active ? "text-foreground" : done ? "text-foreground/70" : "text-muted-foreground")}>{step.label}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{step.desc}</p>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function FieldRow({ label, required, error, children, hint }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-foreground">
        {label}{required && <span className="text-destructive ml-0.5">*</span>}
      </Label>
      {children}
      {hint && !error && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      {error && <p className="text-[11px] text-destructive">{error}</p>}
    </div>
  )
}

function ColorPicker({ label, value, onChange }) {
  const ref = useRef(null)
  const valid = /^#[0-9A-Fa-f]{6}$/.test(value)
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-foreground">{label}</Label>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => ref.current?.click()}
          className="h-9 w-9 rounded-lg border-2 border-border shrink-0 transition-transform hover:scale-105"
          style={{ backgroundColor: valid ? value : "hsl(var(--muted))" }} />
        <Input value={value} onChange={e => onChange(e.target.value)} className="h-9 font-mono text-xs uppercase" maxLength={7} />
        <input ref={ref} type="color" value={valid ? value : "#cccccc"} onChange={e => onChange(e.target.value)} className="sr-only" />
      </div>
    </div>
  )
}

function InfoRow({ label, value, icon: Icon }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-border/40 last:border-0">
      <div className="flex items-center gap-2.5 min-w-0">
        {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>
      <div className="text-sm font-medium text-foreground text-right shrink-0 ml-4">{value}</div>
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center gap-4">
        <Skeleton className="h-9 w-16" />
        <div className="space-y-2"><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-64" /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-xl" /><Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  )
}

/* ═══════════════════════ MAIN PAGE ═══════════════════════ */
export default function AgencyDetailsPage() {
  const params = useParams()
  const router = useRouter()
  const agencyId = params.id
  const queryClient = useQueryClient()
  const switchAgency = useSwitchAgency()

  const [editOpen, setEditOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const [isToggling, setIsToggling] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['agencyDetails', agencyId],
    queryFn: async () => (await api.get(`/super-admin/agencies/${agencyId}`)).data,
  })

  const agency = data?.agency
  const users = data?.users || []

  /* ── Actions ── */
  const handleRetryDomain = async () => {
    setIsRetrying(true)
    try {
      await api.post(`/super-admin/agencies/${agencyId}/retry-domain`)
      toast.success("Domain setup retry initiated")
      setTimeout(() => queryClient.invalidateQueries(['agencyDetails', agencyId]), 2000)
    } catch (err) { toast.error(err.response?.data?.message || "Failed") }
    finally { setIsRetrying(false) }
  }

  const handleToggleStatus = async () => {
    const newActive = !agency.isActive
    if (!confirm(`${newActive ? "Activate" : "Deactivate"} this workspace?${!newActive ? " All users will lose access." : ""}`)) return
    setIsToggling(true)
    try {
      await api.patch(`/super-admin/agencies/${agencyId}/activate`, { isActive: newActive })
      toast.success(`Workspace ${newActive ? "activated" : "deactivated"}`)
      queryClient.invalidateQueries(['agencyDetails', agencyId])
    } catch (err) { toast.error(err.response?.data?.message || "Failed") }
    finally { setIsToggling(false) }
  }

  const handleDelete = async () => {
    if (!confirm("Delete this workspace permanently? This cannot be undone.")) return
    setIsDeleting(true)
    try {
      await api.delete(`/super-admin/agencies/${agencyId}`)
      toast.success("Workspace deleted")
      router.push("/super-admin/agencies")
    } catch (err) { toast.error(err.response?.data?.message || "Failed") }
    finally { setIsDeleting(false) }
  }

  if (isLoading) return <DetailSkeleton />
  if (!agency) return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="text-center py-20 text-muted-foreground">Workspace not found</div>
    </div>
  )

  const domain = agency.domains?.[0]
  const sslOk = domain?.sslStatus === "active"

  const stats = [
    { label: "Credits", value: (agency.credits ?? 0).toLocaleString(), sub: "In workspace pool", icon: CreditCard },
    { label: "Users", value: `${users.length} / ${agency.maxUsers}`, sub: `${agency.maxUsers - users.length} slots left`, icon: Users },
    { label: "Max Leads", value: (agency.maxLeads ?? 0).toLocaleString(), sub: "Lead capacity", icon: Shield },
    { label: "Rate per minute", value: `₹${agency.costFactor || 18.7}/min`, sub: "Per-minute billing", icon: DollarSign },
  ]

  const statusBadge = (agency) => {
    if (agency.isActive === false) return <Badge color="red">Deactivated</Badge>
    const m = { active: "green", suspended: "red" }
    return <Badge color={m[agency.status] || "gray"}>{agency.status}</Badge>
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.back()} className="shrink-0 h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-foreground truncate">{agency.name}</h1>
              {statusBadge(agency)}
            </div>
            <p className="text-sm text-muted-foreground truncate">{agency.email}{domain && <span className="opacity-60"> · {domain.domain}</span>}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button size="sm" variant="outline" onClick={() => switchAgency.mutate(agencyId)} disabled={switchAgency.isPending || agency.isActive === false} className="gap-1.5">
            <LogIn className="h-3.5 w-3.5" /> Switch
          </Button>
          <Button size="sm" onClick={() => setEditOpen(true)} className="gap-1.5">
            <Edit className="h-3.5 w-3.5" /> Edit
          </Button>
          <Button size="sm" variant={agency.isActive !== false ? "destructive" : "default"} onClick={handleToggleStatus} disabled={isToggling} className="gap-1.5">
            {agency.isActive !== false ? <><PowerOff className="h-3.5 w-3.5" />{isToggling ? "..." : "Deactivate"}</> : <><Power className="h-3.5 w-3.5" />{isToggling ? "..." : "Activate"}</>}
          </Button>
          <Button size="sm" variant="ghost" onClick={handleDelete} disabled={isDeleting} className="text-destructive hover:text-destructive gap-1.5">
            <Trash2 className="h-3.5 w-3.5" /> {isDeleting ? "..." : "Delete"}
          </Button>
        </div>
      </div>

      {/* ── Stat Cards ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <div key={s.label} className="rounded-xl border border-border bg-card p-5 animate-fadeInUp" style={{ animationDelay: `${i * 50}ms` }}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{s.label}</p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-foreground">{s.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{s.sub}</p>
              </div>
              <div className="shrink-0 h-9 w-9 rounded-lg flex items-center justify-center bg-muted">
                <s.icon className="h-4 w-4 text-muted-foreground" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Info Grid ── */}
      <div className="grid gap-4 lg:grid-cols-2">

        {/* Details Card */}
        <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "200ms" }}>
          <div className="px-5 py-4 border-b border-border/50">
            <p className="text-sm font-semibold text-foreground">Workspace Details</p>
            <p className="text-xs text-muted-foreground mt-0.5">Core information</p>
          </div>
          <div className="px-5 py-1">
            <InfoRow label="Name" value={agency.name} icon={Building2} />
            <InfoRow label="Email" value={agency.email} icon={Mail} />
            <InfoRow label="Domain" value={domain?.domain || "No domain"} icon={Globe} />
            <InfoRow label="SSL Status" icon={Shield} value={
              <div className="flex items-center gap-2">
                <Badge variant={sslOk ? "success" : domain?.sslStatus === "error" ? "destructive" : "secondary"}>
                  {domain?.sslStatus || "pending"}
                </Badge>
                {domain?.sslStatus === "error" && (
                  <Button size="sm" variant="ghost" onClick={handleRetryDomain} disabled={isRetrying} className="h-6 text-xs px-2">
                    {isRetrying ? "..." : "Retry"}
                  </Button>
                )}
              </div>
            } />
            {domain?.setupError && (
              <div className="py-2 text-xs text-destructive">Error: {domain.setupError}</div>
            )}
            <InfoRow label="API Key" value={
              <span className="font-mono text-xs">{agency.bolchoToken ? `${agency.bolchoToken.slice(0, 12)}...` : "—"}</span>
            } icon={Shield} />
            <InfoRow label="Created" value={new Date(agency.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })} icon={Clock} />
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-4">

          {/* Branding Card */}
          <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "220ms" }}>
            <div className="px-5 py-4 border-b border-border/50">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-muted-foreground" />
                <p className="text-sm font-semibold text-foreground">Branding</p>
              </div>
            </div>
            <div className="px-5 py-4 space-y-4">
              {agency.branding?.logoUrl && (
                <div className="flex items-center gap-3">
                  <img src={agency.branding.logoUrl} alt="Logo" className="h-12 w-12 rounded-lg border object-contain" />
                  <p className="text-xs text-muted-foreground">Workspace Logo</p>
                </div>
              )}
              <div className="flex gap-3">
                {[
                  { label: "Primary", color: agency.branding?.primaryColor || "#2e98a4" },
                  { label: "Secondary", color: agency.branding?.secondaryColor || "#e6f7f9" },
                  { label: "Accent", color: agency.branding?.accentColor || "#0284c7" },
                ].map(c => (
                  <div key={c.label} className="flex-1 text-center">
                    <div className="h-8 rounded-lg border border-border/40 shadow-xs" style={{ backgroundColor: c.color }} />
                    <p className="text-[10px] text-muted-foreground mt-1.5">{c.label}</p>
                    <p className="text-[10px] font-mono text-muted-foreground/70">{c.color}</p>
                  </div>
                ))}
              </div>
              {agency.branding?.footerText && (
                <div className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Footer:</span> {agency.branding.footerText}</div>
              )}
            </div>
          </div>

          {/* Settings Card */}
          <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "250ms" }}>
            <div className="px-5 py-4 border-b border-border/50">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-muted-foreground" />
                <p className="text-sm font-semibold text-foreground">Settings</p>
              </div>
            </div>
            <div className="px-5 py-1">
              <InfoRow label="Timezone" value={agency.settings?.timezone || "UTC"} />
              <InfoRow label="Date Format" value={agency.settings?.dateFormat || "MM/DD/YYYY"} />
              <InfoRow label="Time Format" value={agency.settings?.timeFormat || "12-hour"} />
              <InfoRow label="Currency" value={agency.settings?.currency || "USD"} />
              {agency.settings?.costDisplay && (
                <>
                  <InfoRow label="Show Total Cost" value={
                    <Badge variant={agency.settings.costDisplay.showTotalCost ? "success" : "secondary"}>
                      {agency.settings.costDisplay.showTotalCost ? "Visible" : "Hidden"}
                    </Badge>
                  } />
                  <InfoRow label="Show Avg Price/Call" value={
                    <Badge variant={agency.settings.costDisplay.showAvgPricePerCall ? "success" : "secondary"}>
                      {agency.settings.costDisplay.showAvgPricePerCall ? "Visible" : "Hidden"}
                    </Badge>
                  } />
                </>
              )}
            </div>
          </div>

        </div>
      </div>

      {/* ── Users Table ── */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "300ms" }}>
        <div className="px-5 py-4 border-b border-border/50">
          <p className="text-sm font-semibold text-foreground">Users ({users.length})</p>
          <p className="text-xs text-muted-foreground mt-0.5">Users in this workspace</p>
        </div>
        {users.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">No users in this workspace</div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Credits</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map(user => (
                  <TableRow key={user._id}>
                    <TableCell className="font-medium text-sm">{user.email}</TableCell>
                    <TableCell className="text-sm">{user.firstName} {user.lastName}</TableCell>
                    <TableCell><Badge variant="outline" className="text-[10px]">{roleLabel(user.role)}</Badge></TableCell>
                    <TableCell className="text-sm">{(user.credits ?? 0).toLocaleString()}</TableCell>
                    <TableCell>
                      <Badge color={user.isActive ? "green" : "gray"} className="text-[10px]">
                        {user.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {user.createdAt ? new Date(user.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "N/A"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* ── Edit workspace dialog ── */}
      <EditAgencyDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        agency={agency}
        onSaved={() => queryClient.invalidateQueries(['agencyDetails', agencyId])}
      />
    </div>
  )
}

/* ═══════════════════════ EDIT WORKSPACE DIALOG ═══════════════════════ */
function EditAgencyDialog({ open, onOpenChange, agency, onSaved }) {
  const [step, setStep] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [logoPreview, setLogoPreview] = useState(null)
  const [logoFile, setLogoFile] = useState(null)
  const [primaryColor, setPrimaryColor] = useState("#2e98a4")
  const [secondaryColor, setSecondaryColor] = useState("#e6f7f9")
  const [accentColor, setAccentColor] = useState("#0284c7")

  const { register, handleSubmit, formState: { errors }, setValue, watch, trigger, reset } = useForm()

  // Populate form when dialog opens
  useEffect(() => {
    if (open && agency) {
      reset({
        name: agency.name || "",
        email: agency.email || "",
        domain: agency.domains?.[0]?.domain || "",
        bolchoToken: agency.bolchoToken || "",
        costFactor: agency.costFactor || 18.7,
        credits: agency.credits || 0,
        maxUsers: agency.maxUsers || 10,
        maxLeads: agency.maxLeads || 1000,
        status: agency.status || "active",
        allowAgencyTokenEdit: agency.allowAgencyTokenEdit || false,
        footerText: agency.branding?.footerText || "",
        timezone: agency.settings?.timezone || "UTC",
        dateFormat: agency.settings?.dateFormat || "MM/DD/YYYY",
        timeFormat: agency.settings?.timeFormat || "12-hour",
        currency: agency.settings?.currency || "USD",
        language: agency.settings?.language || "en",
        showTotalCost: agency.settings?.costDisplay?.showTotalCost !== undefined ? agency.settings.costDisplay.showTotalCost : true,
        showAvgPricePerCall: agency.settings?.costDisplay?.showAvgPricePerCall !== undefined ? agency.settings.costDisplay.showAvgPricePerCall : true,
      })
      setPrimaryColor(agency.branding?.primaryColor || "#2e98a4")
      setSecondaryColor(agency.branding?.secondaryColor || "#e6f7f9")
      setAccentColor(agency.branding?.accentColor || "#0284c7")
      setLogoPreview(agency.branding?.logoUrl || null)
      setLogoFile(null)
      setStep(0)
    }
  }, [open, agency, reset])

  const next = async () => {
    const fields = [
      ["name", "email", "bolchoToken", "costFactor"],
      [],
      [],
    ]
    const ok = await trigger(fields[step])
    if (ok) setStep(s => Math.min(s + 1, EDIT_STEPS.length - 1))
  }
  const back = () => setStep(s => Math.max(s - 1, 0))

  const handleLogoUpload = (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (!file.type.startsWith("image/")) { toast.error("Select an image"); return }
    if (file.size > 5 * 1024 * 1024) { toast.error("Max 5MB"); return }
    setLogoFile(file)
    const reader = new FileReader()
    reader.onloadend = () => setLogoPreview(reader.result)
    reader.readAsDataURL(file)
  }

  const onSubmit = async (data) => {
    setSubmitting(true)
    try {
      let logoUrl = undefined
      if (logoFile) {
        const fd = new FormData()
        fd.append("logo", logoFile)
        const r = await api.post("/super-admin/upload-logo", fd)
        logoUrl = r.data.logoUrl
      } else if (!logoPreview && agency.branding?.logoUrl) {
        logoUrl = null
      }

      const body = {
        name: data.name, email: data.email, domain: data.domain,
        bolchoToken: data.bolchoToken, costFactor: parseFloat(data.costFactor) || 18.7,
        credits: parseInt(data.credits) || 0, maxUsers: parseInt(data.maxUsers) || 10,
        maxLeads: parseInt(data.maxLeads) || 1000, status: data.status,
        allowAgencyTokenEdit: !!data.allowAgencyTokenEdit,
        primaryColor, secondaryColor, accentColor,
        footerText: data.footerText || null,
        timezone: data.timezone, dateFormat: data.dateFormat, timeFormat: data.timeFormat,
        currency: data.currency, language: data.language,
        showTotalCost: data.showTotalCost, showAvgPricePerCall: data.showAvgPricePerCall,
      }
      if (logoUrl !== undefined) body.logoUrl = logoUrl

      await api.put(`/super-admin/agencies/${agency._id}`, body)
      toast.success("Workspace updated!")
      onOpenChange(false)
      onSaved?.()
    } catch (err) { toast.error(err.response?.data?.message || "Failed") }
    finally { setSubmitting(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl p-0 gap-0 overflow-hidden">
        <DialogTitle className="sr-only">Edit Workspace</DialogTitle>
        <div className="flex h-[600px]">
          {/* Left sidebar */}
          <div className="w-52 shrink-0 border-r border-border/50 bg-muted/30 flex flex-col p-4 gap-4">
            <div className="px-1">
              <div className="h-8 w-8 rounded-lg flex items-center justify-center mb-3 bg-muted">
                <Edit className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-sm font-bold text-foreground leading-tight">Edit Workspace</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Step {step + 1} of {EDIT_STEPS.length}</p>
            </div>
            <div className="h-1 w-full bg-border rounded-full overflow-hidden">
              <div className="h-full rounded-full bg-primary transition-all duration-500"
                style={{ width: `${((step + 1) / EDIT_STEPS.length) * 100}%` }} />
            </div>
            <StepIndicator steps={EDIT_STEPS} current={step} />
          </div>

          {/* Right: form */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-6 py-5 border-b border-border/50">
              <p className="text-base font-bold text-foreground">{EDIT_STEPS[step].label}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{EDIT_STEPS[step].desc}</p>
            </div>

            <div className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">

                {/* ── Step 0: Basic Info ── */}
                {step === 0 && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <FieldRow label="Workspace Name" required error={errors.name?.message}>
                        <Input {...register("name", { required: "Required" })} className="h-9" />
                      </FieldRow>
                      <FieldRow label="Workspace Email" required error={errors.email?.message}>
                        <Input type="email" {...register("email", { required: "Required" })} className="h-9" />
                      </FieldRow>
                    </div>
                    <FieldRow label="Domain" hint="Workspace CRM domain">
                      <Input {...register("domain")} className="h-9" />
                    </FieldRow>
                    <FieldRow label="API Key" required error={errors.bolchoToken?.message} hint="API key for this workspace">
                      <Input {...register("bolchoToken", { required: "Required" })} className="h-9 font-mono text-xs" />
                    </FieldRow>
                    <div className="flex items-center gap-2 mt-2 -mb-2">
                      <input type="checkbox" id="allowAgencyTokenEdit" {...register("allowAgencyTokenEdit")} className="h-4 w-4 rounded border-border cursor-pointer" />
                      <label htmlFor="allowAgencyTokenEdit" className="text-xs text-foreground cursor-pointer select-none">Allow the workspace owner to edit the API key</label>
                    </div>
                    <FieldRow label="Rate per minute" required error={errors.costFactor?.message}>
                      <Input type="number" step="0.1" {...register("costFactor", { required: "Required", min: 0 })} className="h-9" />
                    </FieldRow>
                    <div className="grid grid-cols-3 gap-3">
                      <FieldRow label="Credits"><Input type="number" {...register("credits", { min: 0 })} className="h-9" /></FieldRow>
                      <FieldRow label="Max Users"><Input type="number" {...register("maxUsers", { min: 1 })} className="h-9" /></FieldRow>
                      <FieldRow label="Max Leads"><Input type="number" {...register("maxLeads", { min: 1 })} className="h-9" /></FieldRow>
                    </div>
                    <FieldRow label="Status">
                      <select {...register("status")} className="w-full h-9 px-3 text-sm border border-input rounded-lg bg-background text-foreground">
                        <option value="active">Active</option>
                        <option value="suspended">Suspended</option>
                      </select>
                    </FieldRow>
                  </>
                )}

                {/* ── Step 1: Branding ── */}
                {step === 1 && (
                  <>
                    <FieldRow label="Logo" hint="PNG or JPG, max 5MB">
                      <div className="flex items-center gap-4 pt-1">
                        {logoPreview ? (
                          <div className="relative h-16 w-16 rounded-xl border border-border overflow-hidden shrink-0">
                            <img src={logoPreview} alt="Logo" className="h-full w-full object-contain" />
                            <button type="button" onClick={() => { setLogoPreview(null); setLogoFile(null) }}
                              className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 hover:opacity-100 transition-opacity text-white rounded-xl">
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <label htmlFor="edit-logo-up" className="h-16 w-16 rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center shrink-0 cursor-pointer hover:border-primary/50 transition-colors">
                            <Upload className="h-5 w-5 text-muted-foreground" />
                            <span className="text-[10px] text-muted-foreground mt-1">Upload</span>
                          </label>
                        )}
                        <input id="edit-logo-up" type="file" accept="image/*" onChange={handleLogoUpload} className="sr-only" />
                        <div className="text-xs text-muted-foreground">
                          <p className="font-medium text-foreground">Workspace Logo</p>
                          <p className="mt-0.5">Shown in sidebar and login page</p>
                        </div>
                      </div>
                    </FieldRow>

                    {/* Colors no longer drive the UI — notice (mirrors Platform Branding) */}
                    <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted px-4 py-3">
                      <Info className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" />
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Color selections below are saved but no longer change the app UI. The interface
                        now uses a fixed monochrome palette for every workspace. Workspace branding is limited
                        to logo, company name and footer text.
                      </p>
                    </div>

                    {/* Palette Grid */}
                    <div className="space-y-2">
                      <Label className="text-xs font-medium text-foreground">Color Palette</Label>
                      <p className="text-[11px] text-muted-foreground -mt-1">Pick a preset or customize below</p>
                      <div className="grid grid-cols-5 gap-2">
                        {PALETTES.map((palette) => {
                          const [p, s, a] = palette.colors
                          const isActive = primaryColor.toLowerCase() === p.toLowerCase() && secondaryColor.toLowerCase() === s.toLowerCase() && accentColor.toLowerCase() === a.toLowerCase()
                          return (
                            <button key={palette.name} type="button"
                              onClick={() => { setPrimaryColor(p); setSecondaryColor(s); setAccentColor(a) }}
                              className={cn("relative rounded-lg border-2 p-2 text-left transition-all duration-200 hover:shadow-sm",
                                isActive ? "border-primary shadow-sm" : "border-border hover:border-border/80")}>
                              <div className="flex gap-1 mb-1.5">
                                <div className="h-5 flex-1 rounded" style={{ backgroundColor: p }} />
                                <div className="h-5 flex-1 rounded" style={{ backgroundColor: s }} />
                                <div className="h-5 flex-1 rounded" style={{ backgroundColor: a }} />
                              </div>
                              <p className="text-[10px] font-medium text-foreground/80 truncate leading-tight">{palette.name}</p>
                              {isActive && (
                                <div className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary flex items-center justify-center">
                                  <Check className="h-2.5 w-2.5 text-primary-foreground" />
                                </div>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <ColorPicker label="Primary" value={primaryColor} onChange={setPrimaryColor} />
                      <ColorPicker label="Secondary" value={secondaryColor} onChange={setSecondaryColor} />
                      <ColorPicker label="Accent" value={accentColor} onChange={setAccentColor} />
                    </div>

                    {/* Preview */}
                    <div className="rounded-xl border border-border overflow-hidden">
                      <div className="px-3 py-2 border-b border-border/50 bg-muted/30">
                        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Preview</p>
                      </div>
                      <div className="p-3 flex items-center gap-3 flex-wrap">
                        <button type="button" className="h-8 px-3 rounded-lg text-xs font-semibold text-white" style={{ backgroundColor: primaryColor }}>Primary</button>
                        <button type="button" className="h-8 px-3 rounded-lg text-xs font-semibold border-2" style={{ borderColor: primaryColor, color: primaryColor, backgroundColor: secondaryColor }}>Outline</button>
                        <button type="button" className="h-8 px-3 rounded-lg text-xs font-semibold text-white" style={{ backgroundColor: accentColor }}>Accent</button>
                        <span className="h-6 px-2 rounded-full text-[11px] font-semibold flex items-center text-white" style={{ backgroundColor: primaryColor }}>Badge</span>
                        <span className="text-xs font-medium underline underline-offset-2" style={{ color: accentColor }}>Link</span>
                      </div>
                    </div>

                    <FieldRow label="Footer Text" hint="Shown on login page footer">
                      <Input {...register("footerText")} placeholder="Powered by Acme" className="h-9" />
                    </FieldRow>
                  </>
                )}

                {/* ── Step 2: Settings ── */}
                {step === 2 && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <FieldRow label="Timezone">
                        <select {...register("timezone")} className="w-full h-9 px-3 text-sm border border-input rounded-lg bg-background text-foreground">
                          {[["UTC","UTC"],["America/New_York","EST"],["America/Chicago","CST"],["America/Los_Angeles","PST"],["Europe/London","GMT"],["Asia/Kolkata","IST"]].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </FieldRow>
                      <FieldRow label="Date Format">
                        <select {...register("dateFormat")} className="w-full h-9 px-3 text-sm border border-input rounded-lg bg-background text-foreground">
                          {[["MM/DD/YYYY","MM/DD/YYYY"],["DD/MM/YYYY","DD/MM/YYYY"],["YYYY-MM-DD","YYYY-MM-DD"]].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </FieldRow>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <FieldRow label="Time Format">
                        <select {...register("timeFormat")} className="w-full h-9 px-3 text-sm border border-input rounded-lg bg-background text-foreground">
                          <option value="12-hour">12-hour (AM/PM)</option>
                          <option value="24-hour">24-hour</option>
                        </select>
                      </FieldRow>
                      <FieldRow label="Currency">
                        <select {...register("currency")} className="w-full h-9 px-3 text-sm border border-input rounded-lg bg-background text-foreground">
                          {[["USD","USD ($)"],["EUR","EUR (€)"],["GBP","GBP (£)"],["INR","INR (₹)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </FieldRow>
                    </div>
                    <FieldRow label="Language">
                      <select {...register("language")} className="w-full h-9 px-3 text-sm border border-input rounded-lg bg-background text-foreground">
                        {[["en","English"],["es","Spanish"],["fr","French"],["de","German"]].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </FieldRow>

                    <div className="border-t border-border/50 pt-4 mt-2">
                      <p className="text-xs font-semibold text-foreground mb-3">Cost Display Settings</p>
                      <p className="text-[11px] text-muted-foreground mb-3">Control which cost metrics are shown in the dashboard.</p>
                      <div className="space-y-2.5">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input type="checkbox" {...register("showTotalCost")} className="h-4 w-4 rounded border-border" />
                          <span className="text-xs text-foreground">Show Total Cost in dashboard</span>
                        </label>
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input type="checkbox" {...register("showAvgPricePerCall")} className="h-4 w-4 rounded border-border" />
                          <span className="text-xs text-foreground">Show Average Price/Call in dashboard</span>
                        </label>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Footer nav */}
              <div className="px-6 py-4 border-t border-border/50 flex items-center justify-between shrink-0">
                <Button type="button" variant="ghost" size="sm" onClick={step === 0 ? () => onOpenChange(false) : back} className="gap-1.5">
                  {step > 0 && <ChevronLeft className="h-3.5 w-3.5" />}
                  {step === 0 ? "Cancel" : "Back"}
                </Button>
                <div className="flex items-center gap-1.5">
                  {EDIT_STEPS.map((_, i) => (
                    <div key={i} className={cn("h-1.5 rounded-full transition-all duration-300", i <= step ? "bg-primary" : "bg-border")}
                      style={{ width: i === step ? "20px" : "6px" }} />
                  ))}
                </div>
                {step < EDIT_STEPS.length - 1 ? (
                  <Button type="button" size="sm" onClick={next} className="gap-1.5">
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button type="button" size="sm" disabled={submitting} onClick={() => handleSubmit(onSubmit)()} className="gap-1.5">
                    {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {submitting ? "Saving..." : "Save Changes"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
