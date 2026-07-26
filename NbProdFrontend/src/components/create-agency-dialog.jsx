"use client"

import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import api from "@/app/allutils/lib/api"
import { cn } from "@/lib/utils"
import {
  Building2, Globe, Palette, User, Check,
  ChevronRight, ChevronLeft, Upload, X, Loader2
} from "lucide-react"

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

const STEPS = [
  { id: "basic",       label: "Workspace Info",   icon: Building2, desc: "Name, email & domain" },
  { id: "config",      label: "Configuration", icon: Globe,     desc: "API key, credits & limits" },
  { id: "branding",    label: "Branding",      icon: Palette,   desc: "Colors & logo" },
  { id: "owner",       label: "Owner",         icon: User,      desc: "Owner credentials" },
]

function StepIndicator({ steps, current }) {
  return (
    <div className="flex flex-col gap-1 w-48 shrink-0">
      {steps.map((step, i) => {
        const done    = i < current
        const active  = i === current
        const Icon    = step.icon
        return (
          <div key={step.id} className={cn("flex items-start gap-3 px-3 py-2.5 rounded-xl transition-all duration-200", active && "bg-accent")}>
            {/* icon circle */}
            <div
              className={cn(
                "h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-all duration-200",
                done || active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
            </div>
            <div className="min-w-0">
              <p className={cn("text-xs font-semibold leading-tight", active ? "text-foreground" : done ? "text-foreground/70" : "text-muted-foreground")}>
                {step.label}
              </p>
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
        <button
          type="button"
          onClick={() => ref.current?.click()}
          className="h-9 w-9 rounded-lg border-2 border-border shrink-0 transition-transform hover:scale-105"
          style={{ backgroundColor: valid ? value : "hsl(var(--muted))" }}
        />
        <Input
          value={value}
          onChange={e => onChange(e.target.value)}
          className="h-9 font-mono text-xs uppercase"
          maxLength={7}
        />
        <input ref={ref} type="color" value={valid ? value : "#cccccc"} onChange={e => onChange(e.target.value)} className="sr-only" />
      </div>
    </div>
  )
}

export function CreateAgencyDialog({ open, onOpenChange }) {
  const router = useRouter()

  const [step, setStep]           = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [logoPreview, setLogoPreview] = useState(null)
  const [logoFile, setLogoFile]   = useState(null)
  const [primaryColor, setPrimaryColor] = useState("#3B82F6")
  const [secondaryColor, setSecondaryColor] = useState("#EFF6FF")
  const [accentColor, setAccentColor] = useState("#34D399")

  const { register, handleSubmit, formState: { errors }, setValue, watch, trigger, reset } = useForm({
    defaultValues: {
      domainType: "default",
      timezone: "UTC",
      dateFormat: "MM/DD/YYYY",
      timeFormat: "12-hour",
      currency: "USD",
      credits: 0,
      maxUsers: 10,
      maxLeads: 1000,
    }
  })

  const domainType = watch("domainType")

  useEffect(() => {
    if (domainType === "default") setValue("domain", "agency.bolcho.ai")
    else setValue("domain", "")
  }, [domainType, setValue])

  // reset on close
  useEffect(() => {
    if (!open) {
      setTimeout(() => { setStep(0); reset(); setLogoPreview(null); setLogoFile(null); setPrimaryColor("#3B82F6"); setSecondaryColor("#EFF6FF"); setAccentColor("#34D399") }, 300)
    }
  }, [open, reset])

  const STEP_FIELDS = [
    ["name", "email", "domainType", "domain"],
    ["bolchoToken", "costFactor", "credits", "maxUsers", "maxLeads"],
    [],
    ["ownerEmail", "ownerPassword", "ownerFirstName"],
  ]

  const next = async () => {
    const ok = await trigger(STEP_FIELDS[step])
    if (ok) setStep(s => Math.min(s + 1, STEPS.length - 1))
  }
  const back = () => setStep(s => Math.max(s - 1, 0))

  const handleLogoUpload = (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (!file.type.startsWith("image/")) { toast.error("Please select an image"); return }
    if (file.size > 5 * 1024 * 1024) { toast.error("Max 5MB"); return }
    setLogoFile(file)
    const reader = new FileReader()
    reader.onloadend = () => setLogoPreview(reader.result)
    reader.readAsDataURL(file)
  }

  const onSubmit = async (data) => {
    setSubmitting(true)
    try {
      let logoUrl = null
      if (logoFile) {
        const fd = new FormData()
        fd.append("logo", logoFile)
        const r = await api.post("/super-admin/upload-logo", fd)
        logoUrl = r.data.logoUrl
      }
      const res = await api.post("/super-admin/agencies", {
        name: data.name, email: data.email, domain: data.domain, domainType: data.domainType,
        bolchoToken: data.bolchoToken, costFactor: parseFloat(data.costFactor) || 18.7,
        allowAgencyTokenEdit: !!data.allowAgencyTokenEdit,
        credits: parseInt(data.credits) || 0, maxUsers: parseInt(data.maxUsers) || 10,
        maxLeads: parseInt(data.maxLeads) || 1000,
        primaryColor, secondaryColor, accentColor,
        footerText: data.footerText || null, logoUrl,
        timezone: data.timezone, dateFormat: data.dateFormat, timeFormat: data.timeFormat, currency: data.currency,
        ownerEmail: data.ownerEmail, ownerPassword: data.ownerPassword,
        ownerFirstName: data.ownerFirstName, ownerLastName: data.ownerLastName || "",
        ownerCompanyName: data.ownerCompanyName || data.name,
      })
      toast.success("Workspace created!")
      onOpenChange(false)
      router.push(`/super-admin/agencies/${res.data.agency.id}`)
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to create workspace")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl p-0 gap-0 overflow-hidden">
        <DialogTitle className="sr-only">Create Workspace</DialogTitle>
        <div className="flex h-[600px]">
          {/* Left sidebar */}
          <div className="w-52 shrink-0 border-r border-border/50 bg-muted/30 flex flex-col p-4 gap-4">
            {/* Title */}
            <div className="px-1">
              <div className="h-8 w-8 rounded-lg flex items-center justify-center mb-3 bg-muted">
                <Building2 className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-sm font-bold text-foreground leading-tight">Create Workspace</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Step {step + 1} of {STEPS.length}</p>
            </div>

            {/* Progress bar */}
            <div className="h-1 w-full bg-border rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
              />
            </div>

            {/* Step list */}
            <StepIndicator steps={STEPS} current={step} />
          </div>

          {/* Right: form */}
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Form header */}
            <div className="px-6 py-5 border-b border-border/50">
              <p className="text-base font-bold text-foreground">{STEPS[step].label}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{STEPS[step].desc}</p>
            </div>

            {/* Scrollable form body */}
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">

                {/* ── Step 0: Basic Info ── */}
                {step === 0 && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <FieldRow label="Workspace Name" required error={errors.name?.message}>
                        <Input {...register("name", { required: "Required" })} placeholder="Acme Corp" className="h-9" />
                      </FieldRow>
                      <FieldRow label="Workspace Email" required error={errors.email?.message}>
                        <Input type="email" {...register("email", { required: "Required", pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Invalid email" } })} placeholder="hello@acme.com" className="h-9" />
                      </FieldRow>
                    </div>

                    <FieldRow label="Domain Type" required>
                      <div className="flex gap-4 pt-1">
                        {[
                          { value: "default", label: "Default Domain", sub: "agency.bolcho.ai" },
                          { value: "custom",  label: "Custom Domain",  sub: "your own domain" },
                        ].map(opt => {
                          const checked = domainType === opt.value
                          return (
                            <label key={opt.value} className={cn(
                              "flex-1 flex items-start gap-2.5 p-3 rounded-xl border-2 cursor-pointer transition-all",
                              checked ? "border-primary bg-primary/5" : "border-border hover:border-border/80"
                            )}>
                              <input type="radio" value={opt.value} {...register("domainType")} className="sr-only" />
                              <div className="h-4 w-4 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0 transition-all"
                                style={{ borderColor: checked ? primary : "hsl(var(--border))", backgroundColor: checked ? primary : "transparent" }}>
                                {checked && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                              </div>
                              <div>
                                <p className="text-xs font-semibold text-foreground">{opt.label}</p>
                                <p className="text-[11px] text-muted-foreground">{opt.sub}</p>
                              </div>
                            </label>
                          )
                        })}
                      </div>
                    </FieldRow>

                    <FieldRow label="Domain" required error={errors.domain?.message}
                      hint={domainType === "default" ? "Uses the main platform domain" : "Custom domain for this workspace's CRM"}>
                      <Input {...register("domain", { required: "Required" })} disabled={domainType === "default"}
                        placeholder={domainType === "default" ? "agency.bolcho.ai" : "crm.acme.com"}
                        className={cn("h-9", domainType === "default" && "bg-muted text-muted-foreground")} />
                    </FieldRow>
                  </>
                )}

                {/* ── Step 1: Config ── */}
                {step === 1 && (
                  <>
                    <FieldRow label="API Key" required error={errors.bolchoToken?.message}
                      hint="API key for this workspace's calls">
                      <Input {...register("bolchoToken", { required: "Required" })} placeholder="vak_live_..." className="h-9 font-mono text-xs" />
                    </FieldRow>
                    
                    <div className="flex items-center gap-2 -mt-1 mb-2">
                      <input type="checkbox" id="allowAgencyTokenEdit" {...register("allowAgencyTokenEdit")} className="h-4 w-4 rounded border-border cursor-pointer" />
                      <label htmlFor="allowAgencyTokenEdit" className="text-xs text-foreground cursor-pointer select-none">Allow the workspace owner to edit the API key</label>
                    </div>

                    <FieldRow label="Rate per minute" required error={errors.costFactor?.message}
                      hint="Fixed cost per call minute for this workspace">
                      <Input type="number" step="0.1" {...register("costFactor", { required: "Required", min: 0 })} placeholder="18.7" className="h-9" />
                    </FieldRow>

                    <div className="grid grid-cols-3 gap-3">
                      <FieldRow label="Initial Credits">
                        <Input type="number" {...register("credits", { min: 0 })} placeholder="0" className="h-9" />
                      </FieldRow>
                      <FieldRow label="Max Users">
                        <Input type="number" {...register("maxUsers", { min: 1 })} placeholder="10" className="h-9" />
                      </FieldRow>
                      <FieldRow label="Max Leads">
                        <Input type="number" {...register("maxLeads", { min: 1 })} placeholder="1000" className="h-9" />
                      </FieldRow>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <FieldRow label="Timezone">
                        <select {...register("timezone")} className="w-full h-9 px-3 text-sm border border-input rounded-lg bg-background text-foreground">
                          {[["UTC","UTC"],["America/New_York","EST"],["America/Chicago","CST"],["America/Los_Angeles","PST"],["Europe/London","GMT"],["Asia/Kolkata","IST"]].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </FieldRow>
                      <FieldRow label="Currency">
                        <select {...register("currency")} className="w-full h-9 px-3 text-sm border border-input rounded-lg bg-background text-foreground">
                          {[["USD","USD ($)"],["EUR","EUR (€)"],["GBP","GBP (£)"],["INR","INR (₹)"]].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </FieldRow>
                    </div>
                  </>
                )}

                {/* ── Step 2: Branding ── */}
                {step === 2 && (
                  <>
                    {/* Logo upload */}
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
                          <label htmlFor="logo-up" className="h-16 w-16 rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center shrink-0 cursor-pointer hover:border-primary/50 transition-colors">
                            <Upload className="h-5 w-5 text-muted-foreground" />
                            <span className="text-[10px] text-muted-foreground mt-1">Upload</span>
                          </label>
                        )}
                        <input id="logo-up" type="file" accept="image/*" onChange={handleLogoUpload} className="sr-only" />
                        <div className="text-xs text-muted-foreground">
                          <p className="font-medium text-foreground">Workspace Logo</p>
                          <p className="mt-0.5">Shown in sidebar and login page</p>
                        </div>
                      </div>
                    </FieldRow>

                    {/* Color Palette Presets */}
                    <div className="space-y-2">
                      <Label className="text-xs font-medium text-foreground">Color Palette</Label>
                      <p className="text-[11px] text-muted-foreground -mt-1">Pick a preset or customize below</p>
                      <div className="grid grid-cols-5 gap-2">
                        {PALETTES.map((palette) => {
                          const [p, s, a] = palette.colors
                          const isActive = primaryColor.toLowerCase() === p.toLowerCase() && secondaryColor.toLowerCase() === s.toLowerCase() && accentColor.toLowerCase() === a.toLowerCase()
                          return (
                            <button
                              key={palette.name}
                              type="button"
                              onClick={() => { setPrimaryColor(p); setSecondaryColor(s); setAccentColor(a) }}
                              className={cn(
                                "relative rounded-lg border-2 p-2 text-left transition-all duration-200 hover:shadow-sm group",
                                isActive ? "border-primary shadow-sm" : "border-border hover:border-border/80"
                              )}
                            >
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

                    {/* Custom Colors */}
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
                        <button type="button" className="h-8 px-3 rounded-lg text-xs font-semibold text-white" style={{ backgroundColor: primaryColor }}>
                          Primary
                        </button>
                        <button type="button" className="h-8 px-3 rounded-lg text-xs font-semibold border-2" style={{ borderColor: primaryColor, color: primaryColor, backgroundColor: secondaryColor }}>
                          Outline
                        </button>
                        <button type="button" className="h-8 px-3 rounded-lg text-xs font-semibold text-white" style={{ backgroundColor: accentColor }}>
                          Accent
                        </button>
                        <span className="h-6 px-2 rounded-full text-[11px] font-semibold flex items-center text-white" style={{ backgroundColor: primaryColor }}>
                          Badge
                        </span>
                        <span className="text-xs font-medium underline underline-offset-2" style={{ color: accentColor }}>Link</span>
                      </div>
                    </div>

                    <FieldRow label="Footer Text" hint="Shown on login page footer">
                      <Input {...register("footerText")} placeholder="Powered by Acme" className="h-9" />
                    </FieldRow>
                  </>
                )}

                {/* ── Step 3: Owner ── */}
                {step === 3 && (
                  <>
                    <div className="flex items-start gap-2.5 p-3 rounded-xl text-xs bg-muted text-muted-foreground">
                      <User className="h-4 w-4 shrink-0 mt-0.5" />
                      <p>This creates the workspace owner account. They'll be able to manage their workspace and invite users.</p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <FieldRow label="Owner Email" required error={errors.ownerEmail?.message}>
                        <Input type="email" {...register("ownerEmail", { required: "Required", pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Invalid email" } })} placeholder="owner@acme.com" className="h-9" />
                      </FieldRow>
                      <FieldRow label="Password" required error={errors.ownerPassword?.message}>
                        <Input type="password" {...register("ownerPassword", { required: "Required", minLength: { value: 6, message: "Min 6 chars" } })} placeholder="••••••••" className="h-9" />
                      </FieldRow>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <FieldRow label="First Name" required error={errors.ownerFirstName?.message}>
                        <Input {...register("ownerFirstName", { required: "Required" })} placeholder="John" className="h-9" />
                      </FieldRow>
                      <FieldRow label="Last Name">
                        <Input {...register("ownerLastName")} placeholder="Doe" className="h-9" />
                      </FieldRow>
                    </div>

                    <FieldRow label="Company Name" hint="Leave blank to use the workspace name">
                      <Input {...register("ownerCompanyName")} placeholder="Acme Corporation" className="h-9" />
                    </FieldRow>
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
                  {STEPS.map((_, i) => (
                    <div key={i} className={cn("h-1.5 rounded-full transition-all duration-300", i <= step ? "bg-primary" : "bg-border")}
                      style={{ width: i === step ? "20px" : "6px" }} />
                  ))}
                </div>

                {step < STEPS.length - 1 ? (
                  <Button type="button" size="sm" onClick={next} className="gap-1.5">
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button type="submit" size="sm" disabled={submitting} className="gap-1.5">
                    {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {submitting ? "Creating..." : "Create Workspace"}
                  </Button>
                )}
              </div>
            </form>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
