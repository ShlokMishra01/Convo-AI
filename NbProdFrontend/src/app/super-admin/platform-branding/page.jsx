"use client"

import { useState, useEffect, useRef } from "react"
import { useApi } from "@/app/allutils/hooks/useApi"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { Loader2, Save, Palette, RotateCcw, Check, Building2, Type, Info } from "lucide-react"
import { useBranding } from "@/contexts/BrandingContext"
import { useQueryClient } from "@tanstack/react-query"
import { cn } from "@/lib/utils"

const DEFAULTS = {
  primaryColor: "#2e98a4",
  secondaryColor: "#e6f7f9",
  accentColor: "#0284c7",
  companyName: "Bolcho CRM",
  footerText: "Powered by Bolcho",
}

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


function ColorField({ label, description, value, onChange }) {
  const inputRef = useRef(null)
  const isValid = /^#[0-9A-Fa-f]{6}$/.test(value)
  return (
    <div className="flex items-center justify-between gap-4 py-3.5 border-b border-border/40 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Input value={value} onChange={e => onChange(e.target.value)}
          className={cn("w-28 h-8 text-xs font-mono uppercase", !isValid && "border-destructive")}
          maxLength={7} spellCheck={false} />
        <button type="button" onClick={() => inputRef.current?.click()}
          className="h-8 w-8 rounded-lg border-2 border-border/60 shadow-xs transition-all hover:scale-105 shrink-0 cursor-pointer"
          style={{ backgroundColor: isValid ? value : "hsl(var(--muted))" }} />
        <input ref={inputRef} type="color" value={isValid ? value : "#cccccc"} onChange={e => onChange(e.target.value)} className="sr-only" />
      </div>
    </div>
  )
}

export default function PlatformBrandingPage() {
  const api = useApi()
  const { branding: contextBranding } = useBranding()
  const queryClient = useQueryClient()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(DEFAULTS)

  useEffect(() => { loadBranding() }, [])

  const loadBranding = async () => {
    try {
      setLoading(true)
      const res = await api.get("/super-admin/platform-branding")
      const data = res?.data || res
      if (data?.branding) {
        setForm({
          primaryColor:   data.branding.primaryColor   || DEFAULTS.primaryColor,
          secondaryColor: data.branding.secondaryColor || DEFAULTS.secondaryColor,
          accentColor:    data.branding.accentColor    || DEFAULTS.accentColor,
          companyName:    data.branding.companyName    || DEFAULTS.companyName,
          footerText:     data.branding.footerText     || DEFAULTS.footerText,
        })
      }
    } catch { toast.error("Failed to load platform branding") }
    finally { setLoading(false) }
  }

  /*
   * Previously wrote --primary/--ring/--secondary/--accent onto the root element
   * on save, repainting the live UI in the workspace's colors. That is exactly what
   * the monochrome rebrand removes, and leaving it in made the notice below false
   * for the rest of the session. Colors are still persisted via the API; they
   * simply no longer drive the app palette.
   */

  const handleSave = async () => {
    try {
      setSaving(true)
      const res = await api.put("/super-admin/platform-branding", form)
      const data = res?.data || res
      if (data?.success) { 
        queryClient.invalidateQueries({ queryKey: ["agencyBranding"] });
        toast.success("Platform branding saved") 
      }
    } catch { toast.error("Failed to save platform branding") }
    finally { setSaving(false) }
  }

  const applyPalette = (palette) => { const [p, s, a] = palette.colors; setForm(prev => ({ ...prev, primaryColor: p, secondaryColor: s, accentColor: a })) }
  const isActivePalette = (palette) => { const [p, s, a] = palette.colors; return form.primaryColor.toLowerCase() === p.toLowerCase() && form.secondaryColor.toLowerCase() === s.toLowerCase() && form.accentColor.toLowerCase() === a.toLowerCase() }
  const set = (key) => (value) => setForm(prev => ({ ...prev, [key]: value }))

  const isDirty =
    form.primaryColor   !== (contextBranding?.primaryColor   || DEFAULTS.primaryColor) ||
    form.secondaryColor !== (contextBranding?.secondaryColor || DEFAULTS.secondaryColor) ||
    form.accentColor    !== (contextBranding?.accentColor    || DEFAULTS.accentColor) ||
    form.companyName    !== (contextBranding?.companyName    || DEFAULTS.companyName) ||
    form.footerText     !== (contextBranding?.footerText     || DEFAULTS.footerText)

  if (loading) return (
    <div className="p-6 flex items-center justify-center min-h-64">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  )

  return (
    <div className="p-6 space-y-5 max-w-4xl mx-auto">

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 bg-muted">
            <Palette className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Platform Branding</h1>
            <p className="text-sm text-muted-foreground">Customize default colors and identity for the platform.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="ghost" size="sm" onClick={() => setForm(DEFAULTS)} className="gap-1.5 text-muted-foreground">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving || !isDirty} className="gap-1.5">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Changes
          </Button>
        </div>
      </div>

      {/* Colors no longer drive the UI — notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted px-4 py-3 animate-fadeInUp" style={{ animationDelay: "25ms" }}>
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" />
        <p className="text-xs text-muted-foreground leading-relaxed">
          Color selections below are saved but no longer change the app UI. The interface now uses a
          fixed monochrome palette for every workspace. Workspace branding is limited to logo, company name
          and footer text.
        </p>
      </div>

      {/* Palette Presets */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "50ms" }}>
        <div className="px-5 py-4 border-b border-border/50">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">Color Palettes</p>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">Pick a curated preset or customize each color below.</p>
        </div>
        <div className="p-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {PALETTES.map(palette => {
              const [p, s, a] = palette.colors
              const active = isActivePalette(palette)
              return (
                <button key={palette.name} type="button" onClick={() => applyPalette(palette)}
                  className={cn("relative rounded-xl border-2 p-2.5 text-left transition-all duration-200 hover:shadow-sm",
                    active ? "border-primary shadow-sm" : "border-border hover:border-border/80")}>
                  <div className="flex gap-1 mb-2">
                    <div className="h-6 flex-1 rounded-md" style={{ backgroundColor: p }} />
                    <div className="h-6 flex-1 rounded-md" style={{ backgroundColor: s }} />
                    <div className="h-6 flex-1 rounded-md" style={{ backgroundColor: a }} />
                  </div>
                  <p className="text-[10px] font-semibold text-foreground/80 truncate">{palette.name}</p>
                  {active && (
                    <div className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary flex items-center justify-center">
                      <Check className="h-2.5 w-2.5 text-primary-foreground" />
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Custom Colors */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "100ms" }}>
        <div className="px-5 py-4 border-b border-border/50">
          <p className="text-sm font-semibold text-foreground">Custom Colors</p>
          <p className="text-xs text-muted-foreground mt-0.5">Fine-tune each color. Click the swatch to open a picker.</p>
        </div>
        <div className="px-5">
          <ColorField label="Primary Color" description="Buttons, active nav items, links, focus rings." value={form.primaryColor} onChange={set("primaryColor")} />
          <ColorField label="Secondary Color" description="Subtle backgrounds, secondary buttons, card tints." value={form.secondaryColor} onChange={set("secondaryColor")} />
          <ColorField label="Accent Color" description="Badges, highlights, chart lines, notifications." value={form.accentColor} onChange={set("accentColor")} />
        </div>
      </div>

      {/* Live Preview */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "150ms" }}>
        <div className="px-5 py-4 border-b border-border/50">
          <p className="text-sm font-semibold text-foreground">Live Preview</p>
          <p className="text-xs text-muted-foreground mt-0.5">How these colors appear on common UI elements.</p>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <button className="h-8 px-3.5 rounded-lg text-xs font-semibold text-white" style={{ backgroundColor: form.primaryColor }}>Primary</button>
            <button className="h-8 px-3.5 rounded-lg text-xs font-semibold border-2" style={{ borderColor: form.primaryColor, color: form.primaryColor, backgroundColor: form.secondaryColor }}>Outline</button>
            <button className="h-8 px-3.5 rounded-lg text-xs font-semibold text-white" style={{ backgroundColor: form.accentColor }}>Accent</button>
            <span className="h-6 px-2 rounded-full text-[11px] font-semibold flex items-center text-white" style={{ backgroundColor: form.primaryColor }}>Badge</span>
            <span className="h-6 px-2 rounded-full text-[11px] font-semibold flex items-center" style={{ backgroundColor: form.secondaryColor, color: form.primaryColor }}>Tag</span>
            <span className="text-xs font-medium underline underline-offset-2" style={{ color: form.accentColor }}>Link</span>
          </div>
          <div className="rounded-xl overflow-hidden border border-border/40 flex h-14">
            <div className="w-28 flex items-center justify-center text-[11px] font-semibold text-white" style={{ backgroundColor: form.primaryColor }}>Sidebar</div>
            <div className="flex-1 flex items-center px-4 gap-3" style={{ backgroundColor: form.secondaryColor }}>
              <div className="h-1.5 w-12 rounded-full" style={{ backgroundColor: form.primaryColor, opacity: 0.3 }} />
              <div className="h-1.5 w-8 rounded-full" style={{ backgroundColor: form.accentColor, opacity: 0.5 }} />
            </div>
          </div>
        </div>
      </div>

      {/* Company Info */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "200ms" }}>
        <div className="px-5 py-4 border-b border-border/50">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">Company Info</p>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">Shown on login page and footer for the default platform domain.</p>
        </div>
        <div className="p-5 space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-foreground">Company Name</Label>
            <Input value={form.companyName} onChange={e => set("companyName")(e.target.value)} placeholder="Bolcho CRM" className="h-9" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-foreground">Footer Text</Label>
            <Input value={form.footerText} onChange={e => set("footerText")(e.target.value)} placeholder="Powered by Bolcho" className="h-9" />
          </div>
        </div>
      </div>
    </div>
  )
}
