"use client"
import { useEffect } from "react"
import { useRouter, useParams } from "next/navigation"
import { useForm, Controller } from "react-hook-form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
  ArrowLeft, Save, Loader2, AlertTriangle, Info,
  UserCircle, Building2, Globe, Eye, ShieldCheck,
} from "lucide-react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import api from "@/app/allutils/lib/api"
import { toast } from "sonner"
import { useAuthStore } from "@/app/allutils/store/authStore"
import {
  SettingsSection, SettingRow, Callout, SettingsNav, SummaryStrip, SummaryFact,
} from "@/components/ui/settings-section"
import { cn } from "@/lib/utils"
import { roleLabel } from "@/lib/roles"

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


function EditUserSkeleton() {
  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <div className="space-y-2"><Skeleton className="h-7 w-44" /><Skeleton className="h-4 w-72" /></div>
      <Skeleton className="h-[76px] rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  )
}

function FieldError({ error }) {
  if (!error) return null
  return <p className="text-xs text-destructive mt-1.5">{error.message}</p>
}

export default function EditUserPage() {
  const router = useRouter()
  const params = useParams()
  const { role, isSuperAdmin } = useAuthStore()
  const queryClient = useQueryClient()
  const userId = params.id

  const isAllowed = role === "agency_owner" || isSuperAdmin

  /*
   * All hooks run unconditionally — the unauthorised early return used to sit
   * above them, so the hook count changed with `role` and React threw
   * "Rendered fewer hooks than expected" once the auth store hydrated.
   */
  const { data, isLoading } = useQuery({
    queryKey: ['agencyUser', userId],
    queryFn: async () => {
      const response = await api.get("/api/agency/users")
      const users = response.data.users || []
      return users.find(u => u._id === userId)
    },
    enabled: !!userId && isAllowed,
  })

  const { data: agencyData } = useQuery({
    queryKey: ['agencyDetails'],
    queryFn: async () => (await api.get("/api/agency/details")).data,
    enabled: isAllowed,
  })

  const {
    register, handleSubmit, control, reset, formState: { errors, isDirty },
  } = useForm({
    defaultValues: {
      email: "", firstName: "", lastName: "", companyName: "", password: "",
      costFactor: "", isActive: true,
      timezone: "", dateFormat: "", timeFormat: "", currency: "", language: "",
      showTotalCost: true, showAvgPricePerCall: true,
    }
  })

  const agencyRate = agencyData?.agency?.costFactor
  const agencyCostDisplay = agencyData?.agency?.settings?.costDisplay

  /*
   * reset() instead of a pile of setValue() calls: it re-establishes the
   * baseline, so `isDirty` reflects "changed since loaded" rather than being
   * true the moment the record lands.
   */
  useEffect(() => {
    if (!data) return
    reset({
      email: data.email || "",
      firstName: data.firstName || "",
      lastName: data.lastName || "",
      companyName: data.companyName || "",
      password: "",
      costFactor: data.costFactor ?? "",
      isActive: data.isActive !== false,
      timezone: data.localization?.timezone || "",
      dateFormat: data.localization?.dateFormat || "",
      timeFormat: data.localization?.timeFormat || "",
      currency: data.localization?.currency || "",
      language: data.localization?.language || "",
      showTotalCost:
        data.localization?.costDisplay?.showTotalCost
        ?? agencyCostDisplay?.showTotalCost
        ?? true,
      showAvgPricePerCall:
        data.localization?.costDisplay?.showAvgPricePerCall
        ?? agencyCostDisplay?.showAvgPricePerCall
        ?? true,
    })
  }, [data, agencyCostDisplay, reset])

  const updateUser = useMutation({
    mutationFn: async (userData) => (await api.put(`/api/agency/users/${userId}`, userData)).data,
    onSuccess: () => {
      toast.success("User updated")
      queryClient.invalidateQueries(['agencyUsers'])
      queryClient.invalidateQueries(['agencyUser', userId])
      router.push("/dashboard/users")
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to update user")
    },
  })

  const onSubmit = (formData) => {
    const updateData = { ...formData }
    // An untouched password field means "keep the current one".
    if (!updateData.password) delete updateData.password
    updateUser.mutate(updateData)
  }

  if (!isAllowed) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <p className="text-sm font-semibold text-foreground">Not authorized</p>
          <p className="text-xs text-muted-foreground mt-1">
            Only agency owners can edit users in this workspace.
          </p>
        </div>
      </div>
    )
  }

  if (isLoading) return <EditUserSkeleton />

  if (!data) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <p className="text-sm font-semibold text-foreground">User not found</p>
          <p className="text-xs text-muted-foreground mt-1">
            This user may have been deleted, or they belong to another agency.
          </p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => router.push("/dashboard/users")}>
            Back to users
          </Button>
        </div>
      </div>
    )
  }

  const isOwner = data.role === "agency_owner"
  const fullName = [data.firstName, data.lastName].filter(Boolean).join(" ") || data.email
  const pending = updateUser.isPending

  const SECTIONS = [
    { id: "identity", label: "Sign-in details", icon: UserCircle },
    { id: "access", label: "Access", icon: ShieldCheck },
    { id: "billing", label: "Company & rate", icon: Building2 },
    { id: "localization", label: "Regional format", icon: Globe },
    { id: "visibility", label: "Dashboard visibility", icon: Eye },
  ]

  return (
    <div className="p-6 pb-28 max-w-6xl mx-auto">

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
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-foreground truncate">{fullName}</h1>
          <p className="text-sm text-muted-foreground">
            Edit this user's sign-in, rate and dashboard.
          </p>
        </div>
        <Badge variant={isOwner ? "soft" : "outline"} className="ml-auto shrink-0 text-[10px] px-1.5 py-0">
          {roleLabel(data.role)}
        </Badge>
      </div>

      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="grid gap-8 lg:grid-cols-[190px_minmax(0,1fr)]">
          <aside className="hidden lg:block">
            <div className="sticky top-20"><SettingsNav sections={SECTIONS} /></div>
          </aside>

          <div className="min-w-0 space-y-8">

            {/* State at a glance */}
            <SummaryStrip className="animate-fadeInUp">
              <SummaryFact label="Role" value={roleLabel(data.role)} />
              <SummaryFact
                label="Status"
                value={data.isActive !== false ? "Active" : "Deactivated"}
                hint={data.isActive !== false ? "can sign in" : "cannot sign in"}
              />
              <SummaryFact
                label="Credits"
                value={(Number(data.credits) || 0).toLocaleString()}
                hint="allocate from the users list"
              />
              <SummaryFact
                label="Rate per minute"
                value={data.costFactor ?? "—"}
                hint={agencyRate != null ? `agency floor ${agencyRate}` : undefined}
              />
            </SummaryStrip>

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
                description="Changing this changes the address they sign in with."
                htmlFor="email"
                control={
                  <div className="w-64">
                    <Input
                      id="email"
                      type="email"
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
                label="New password"
                description="Leave blank to keep their current password."
                htmlFor="password"
                control={
                  <div className="w-64">
                    <Input
                      id="password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Unchanged"
                      className={cn(errors.password && "border-destructive focus-visible:ring-destructive")}
                      aria-invalid={!!errors.password}
                      {...register("password", {
                        minLength: { value: 6, message: "Use at least 6 characters." },
                      })}
                    />
                    <FieldError error={errors.password} />
                  </div>
                }
              />
            </SettingsSection>

            {/* ── Access ──────────────────────────────────────── */}
            <SettingsSection
              id="access"
              title="Access"
              description="Whether this user can sign in and run calls."
              className="animate-fadeInUp"
            >
              <Controller
                control={control}
                name="isActive"
                render={({ field }) => (
                  <SettingRow
                    label="Account active"
                    description="When off, they cannot sign in and their campaigns and workflows stop running."
                    control={
                      <Switch
                        checked={!!field.value}
                        onCheckedChange={field.onChange}
                        disabled={isOwner}
                        aria-label="Account active"
                      />
                    }
                  />
                )}
              />
              {isOwner && (
                <div className="px-5 py-4">
                  <Callout tone="warning" icon={AlertTriangle}>
                    The agency owner cannot be deactivated — it would lock the workspace.
                  </Callout>
                </div>
              )}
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
              {data.role === "agency_user" ? (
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
              ) : (
                <div className="px-5 py-4">
                  <Callout icon={Info}>
                    The rate per minute is set at agency level for this role and is managed on
                    the Account page.
                  </Callout>
                </div>
              )}
              <div className="px-5 py-4">
                <Callout icon={Info}>
                  This user holds{" "}
                  <strong className="text-foreground tabular-nums">
                    {(Number(data.credits) || 0).toLocaleString()}
                  </strong>{" "}
                  credits. Credits are transferred from the users list, not from this form.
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
          </div>
        </div>

        {/*
          Sticky save bar, matching Settings: it appears only once something has
          actually changed, so the page is quiet at rest and the action is always
          in reach however far you have scrolled.
        */}
        {isDirty && (
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border glass">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
              <p className="text-xs text-muted-foreground">You have unsaved changes.</p>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => router.push("/dashboard/users")}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={pending} className="gap-1.5">
                  {pending
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    : <Save className="h-3.5 w-3.5" />}
                  {pending ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </form>
    </div>
  )
}
