"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useForm, Controller } from "react-hook-form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import {
  ArrowLeft, UserPlus, Loader2, AlertTriangle, Info,
  UserCircle, Building2, Globe, Eye,
} from "lucide-react"
import { useMutation, useQuery } from "@tanstack/react-query"
import api from "@/app/allutils/lib/api"
import { toast } from "sonner"
import { useAuthStore } from "@/app/allutils/store/authStore"
import {
  SettingsSection, SettingRow, Callout, SettingsNav,
} from "@/components/ui/settings-section"
import { cn } from "@/lib/utils"

/* Native selects, styled to the token set — one class, used by every select. */
const SELECT_CLASS =
  "w-64 bg-background px-3 py-2 rounded-lg border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"

const TIMEZONES = [
  ["", "Use agency default"], ["UTC", "UTC"],
  ["America/New_York", "EST — America/New_York"], ["America/Chicago", "CST — America/Chicago"],
  ["America/Denver", "MST — America/Denver"], ["America/Los_Angeles", "PST — America/Los_Angeles"],
  ["Europe/London", "GMT — Europe/London"], ["Europe/Paris", "CET — Europe/Paris"],
  ["Asia/Kolkata", "IST — Asia/Kolkata"], ["Asia/Tokyo", "JST — Asia/Tokyo"],
  ["Australia/Sydney", "AEST — Australia/Sydney"],
]
const DATE_FORMATS = [
  ["", "Use agency default"], ["MM/DD/YYYY", "MM/DD/YYYY"], ["DD/MM/YYYY", "DD/MM/YYYY"],
  ["YYYY-MM-DD", "YYYY-MM-DD"], ["DD-MM-YYYY", "DD-MM-YYYY"],
]
const TIME_FORMATS = [
  ["", "Use agency default"], ["12-hour", "12-hour (AM/PM)"], ["24-hour", "24-hour"],
]
const CURRENCIES = [
  ["", "Use agency default"], ["USD", "USD ($)"], ["EUR", "EUR (€)"], ["GBP", "GBP (£)"],
  ["INR", "INR (₹)"], ["JPY", "JPY (¥)"], ["CAD", "CAD (C$)"], ["AUD", "AUD (A$)"], ["CNY", "CNY (¥)"],
]
const LANGUAGES = [
  ["", "Use agency default"], ["en", "English"], ["es", "Spanish"], ["fr", "French"],
  ["de", "German"], ["ja", "Japanese"], ["zh", "Chinese"],
]

const SECTIONS = [
  { id: "identity", label: "Sign-in details", icon: UserCircle },
  { id: "billing", label: "Company & rate", icon: Building2 },
  { id: "localization", label: "Regional format", icon: Globe },
  { id: "visibility", label: "Dashboard visibility", icon: Eye },
]

function FieldError({ error }) {
  if (!error) return null
  return <p className="text-xs text-destructive mt-1.5">{error.message}</p>
}

export default function CreateUserPage() {
  const router = useRouter()
  const { role, isSuperAdmin } = useAuthStore()

  const isAllowed = role === "agency_owner" || isSuperAdmin

  /*
   * Every hook runs unconditionally. The unauthorised early return used to sit
   * above these, so the hook count changed with `role` and React threw
   * "Rendered fewer hooks than expected" whenever the store hydrated after the
   * first paint.
   */
  const { data: agencyData } = useQuery({
    queryKey: ['agencyDetails'],
    queryFn: async () => (await api.get("/api/agency/details")).data,
    enabled: isAllowed,
  })

  const {
    register, handleSubmit, control, reset, formState: { errors },
  } = useForm({
    defaultValues: {
      firstName: "", lastName: "", email: "", password: "",
      companyName: "", costFactor: "",
      timezone: "", dateFormat: "", timeFormat: "", currency: "", language: "",
      showTotalCost: true, showAvgPricePerCall: true,
    }
  })

  const agencyRate = agencyData?.agency?.costFactor
  const costDisplay = agencyData?.agency?.settings?.costDisplay

  /*
   * defaultValues are captured once, on the first render — at which point the
   * agency query has not resolved. The previous version read
   * `agencyData?.agency?.costFactor` straight into defaultValues, so the agency
   * rate and the agency's cost-display defaults were *always* dropped and the
   * rate field opened empty. Seed them once the agency actually arrives.
   */
  useEffect(() => {
    if (!agencyData) return
    reset((current) => ({
      ...current,
      costFactor: current.costFactor === "" ? (agencyRate ?? "") : current.costFactor,
      showTotalCost: costDisplay?.showTotalCost ?? true,
      showAvgPricePerCall: costDisplay?.showAvgPricePerCall ?? true,
    }), { keepDirtyValues: true })
  }, [agencyData, agencyRate, costDisplay, reset])

  const createUser = useMutation({
    mutationFn: async (userData) => (await api.post("/api/agency/users", userData)).data,
    onSuccess: () => {
      toast.success("User created")
      router.push("/dashboard/users")
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to create user")
    },
  })

  const onSubmit = (formData) => {
    const {
      timezone, dateFormat, timeFormat, currency, language,
      showTotalCost, showAvgPricePerCall, ...userData
    } = formData

    const payload = { ...userData }

    // Only send a regional setting when it was explicitly chosen; an empty
    // string means "inherit from the agency", which the backend expects as absent.
    if (timezone) payload.timezone = timezone
    if (dateFormat) payload.dateFormat = dateFormat
    if (timeFormat) payload.timeFormat = timeFormat
    if (currency) payload.currency = currency
    if (language) payload.language = language

    if (showTotalCost !== undefined) payload.showTotalCost = showTotalCost
    if (showAvgPricePerCall !== undefined) payload.showAvgPricePerCall = showAvgPricePerCall

    createUser.mutate(payload)
  }

  if (!isAllowed) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <p className="text-sm font-semibold text-foreground">Not authorized</p>
          <p className="text-xs text-muted-foreground mt-1">
            Only agency owners can invite users to this workspace.
          </p>
        </div>
      </div>
    )
  }

  const pending = createUser.isPending

  return (
    <div className="p-6 pb-16 max-w-6xl mx-auto">

      <div className="flex items-center gap-3 mb-6 animate-fadeInUp">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0"
          onClick={() => router.push("/dashboard/users")}
          aria-label="Back to users"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Invite user</h1>
          <p className="text-sm text-muted-foreground">
            Create a sign-in for a teammate in this agency.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="grid gap-8 lg:grid-cols-[190px_minmax(0,1fr)]">
          <aside className="hidden lg:block">
            <div className="sticky top-20"><SettingsNav sections={SECTIONS} /></div>
          </aside>

          <div className="min-w-0 space-y-8">

            {/* ── Sign-in details ─────────────────────────────── */}
            <SettingsSection
              id="identity"
              title="Sign-in details"
              description="How this person identifies themselves when they log in."
              className="animate-fadeInUp"
            >
              <SettingRow
                label="First name"
                htmlFor="firstName"
                control={
                  <div className="w-64">
                    <Input
                      id="firstName"
                      className={cn(errors.firstName && "border-destructive focus-visible:ring-destructive")}
                      aria-invalid={!!errors.firstName}
                      {...register("firstName", { required: "Enter a first name." })}
                    />
                    <FieldError error={errors.firstName} />
                  </div>
                }
              />
              <SettingRow
                label="Last name"
                htmlFor="lastName"
                control={
                  <div className="w-64">
                    <Input
                      id="lastName"
                      className={cn(errors.lastName && "border-destructive focus-visible:ring-destructive")}
                      aria-invalid={!!errors.lastName}
                      {...register("lastName", { required: "Enter a last name." })}
                    />
                    <FieldError error={errors.lastName} />
                  </div>
                }
              />
              <SettingRow
                label="Email address"
                description="They sign in with this address. It must be unique across the agency."
                htmlFor="email"
                control={
                  <div className="w-64">
                    <Input
                      id="email"
                      type="email"
                      autoComplete="off"
                      className={cn("font-mono text-xs", errors.email && "border-destructive focus-visible:ring-destructive")}
                      aria-invalid={!!errors.email}
                      {...register("email", {
                        required: "Enter an email address.",
                        pattern: {
                          value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                          message: "That does not look like a valid email address.",
                        },
                      })}
                    />
                    <FieldError error={errors.email} />
                  </div>
                }
              />
              <SettingRow
                label="Temporary password"
                description="Share it with them directly. They can change it from their account page."
                htmlFor="password"
                control={
                  <div className="w-64">
                    <Input
                      id="password"
                      type="password"
                      autoComplete="new-password"
                      className={cn(errors.password && "border-destructive focus-visible:ring-destructive")}
                      aria-invalid={!!errors.password}
                      {...register("password", {
                        required: "Set a password for this user.",
                        minLength: { value: 6, message: "Use at least 6 characters." },
                      })}
                    />
                    <FieldError error={errors.password} />
                  </div>
                }
              />
            </SettingsSection>

            {/* ── Company & rate ──────────────────────────────── */}
            <SettingsSection
              id="billing"
              title="Company & rate"
              description="What this user is billed at for the calls their voice agents place."
              className="animate-fadeInUp"
            >
              <SettingRow
                label="Company name"
                description="Optional. Shown on their dashboard if their company differs from yours."
                htmlFor="companyName"
                control={<Input id="companyName" className="w-64" {...register("companyName")} />}
              />
              <SettingRow
                label="Rate per minute"
                description={
                  agencyRate != null
                    ? `Credits deducted per connected minute. It cannot go below your agency rate of ${agencyRate}.`
                    : "Credits deducted for each minute of connected call time."
                }
                htmlFor="costFactor"
                control={
                  <div className="w-64">
                    <Input
                      id="costFactor"
                      type="number"
                      step="0.1"
                      placeholder={agencyRate?.toString() || "0"}
                      className={cn("text-right tabular-nums", errors.costFactor && "border-destructive focus-visible:ring-destructive")}
                      aria-invalid={!!errors.costFactor}
                      {...register("costFactor", {
                        required: "Set a rate per minute.",
                        min: {
                          value: agencyRate || 0,
                          message: `Cannot be below your agency rate of ${agencyRate || 0}.`,
                        },
                      })}
                    />
                    <FieldError error={errors.costFactor} />
                  </div>
                }
              />
              <div className="px-5 py-4">
                <Callout icon={Info}>
                  New users start with <strong className="text-foreground">0 credits</strong>. Once
                  they exist you can transfer credits to them from your pool on the users list.
                </Callout>
              </div>
            </SettingsSection>

            {/* ── Regional format ─────────────────────────────── */}
            <SettingsSection
              id="localization"
              title="Regional format"
              description="How dates, times and money are written for this user. Anything left on the agency default follows your settings."
              className="animate-fadeInUp"
            >
              <SettingRow label="Time zone" htmlFor="timezone" control={
                <select id="timezone" className={SELECT_CLASS} {...register("timezone")}>
                  {TIMEZONES.map(([v, l]) => <option key={v || "default"} value={v}>{l}</option>)}
                </select>
              } />
              <SettingRow label="Date format" htmlFor="dateFormat" control={
                <select id="dateFormat" className={SELECT_CLASS} {...register("dateFormat")}>
                  {DATE_FORMATS.map(([v, l]) => <option key={v || "default"} value={v}>{l}</option>)}
                </select>
              } />
              <SettingRow label="Time format" htmlFor="timeFormat" control={
                <select id="timeFormat" className={SELECT_CLASS} {...register("timeFormat")}>
                  {TIME_FORMATS.map(([v, l]) => <option key={v || "default"} value={v}>{l}</option>)}
                </select>
              } />
              <SettingRow label="Currency" htmlFor="currency" control={
                <select id="currency" className={SELECT_CLASS} {...register("currency")}>
                  {CURRENCIES.map(([v, l]) => <option key={v || "default"} value={v}>{l}</option>)}
                </select>
              } />
              <SettingRow label="Language" htmlFor="language" control={
                <select id="language" className={SELECT_CLASS} {...register("language")}>
                  {LANGUAGES.map(([v, l]) => <option key={v || "default"} value={v}>{l}</option>)}
                </select>
              } />
            </SettingsSection>

            {/* ── Dashboard visibility ────────────────────────── */}
            <SettingsSection
              id="visibility"
              title="Dashboard visibility"
              description="Cost figures are sensitive. Hide them if this user should not see what calls cost."
              className="animate-fadeInUp"
            >
              <Controller
                control={control}
                name="showTotalCost"
                render={({ field }) => (
                  <SettingRow
                    label="Show total cost"
                    description="The total credits spent, on their dashboard."
                    control={
                      <Switch
                        checked={!!field.value}
                        onCheckedChange={field.onChange}
                        aria-label="Show total cost on this user's dashboard"
                      />
                    }
                  />
                )}
              />
              <Controller
                control={control}
                name="showAvgPricePerCall"
                render={({ field }) => (
                  <SettingRow
                    label="Show average price per call"
                    description="What a typical call costs, on their dashboard."
                    control={
                      <Switch
                        checked={!!field.value}
                        onCheckedChange={field.onChange}
                        aria-label="Show average price per call on this user's dashboard"
                      />
                    }
                  />
                )}
              />
            </SettingsSection>

            {Object.keys(errors).length > 0 && (
              <Callout tone="destructive" icon={AlertTriangle}>
                Some details are missing or invalid. Check the highlighted fields above.
              </Callout>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => router.push("/dashboard/users")}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={pending} className="gap-1.5">
                {pending
                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  : <UserPlus className="h-3.5 w-3.5" />}
                {pending ? "Creating…" : "Create user"}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}
