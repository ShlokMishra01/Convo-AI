"use client"

import { useState, useEffect, useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  CalendarIcon, TrendingUp, Users, Phone, Target, PhoneCall, Zap,
  BarChart3, LayoutDashboard, ArrowRight, CheckCircle2, PhoneOff
} from "lucide-react"
import { format } from "date-fns"
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartTooltip,
  ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, Label
} from "recharts"
import { useApi } from "@/app/allutils/hooks/useApi"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { useRouter } from "next/navigation"
import { useLocalization } from "@/hooks/useLocalization"
import { formatCurrency } from "@/utils/localization"
import { SummaryStrip, SummaryFact } from "@/components/ui/settings-section"
import AnalyticsSkeleton from "./AnalyticsSkeleton"
import { cn } from "@/lib/utils"

const ANALYTICS_CATEGORY_KEY = "analytics-dashboard-category"

// ─────────────────────────────────────────────────────────────────────────────
// SMALL HELPERS
// ─────────────────────────────────────────────────────────────────────────────

const CHART_TEXT  = "hsl(var(--muted-foreground))"
const CHART_GRID  = "hsl(var(--border))"

/*
 * Categorical series identity. Assigned in fixed order and never cycled
 * per-render: series 1 is always chart-1, so the same thing keeps the same
 * swatch across every chart on the page and across reloads.
 */
const CHART_SERIES = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
]

function pct(a, b) { return b > 0 ? ((a / b) * 100).toFixed(1) : "0.0" }
const num = (n) => (n ?? 0).toLocaleString()

const PERIOD_LABEL = {
  today: "today",
  yesterday: "yesterday",
  week: "the last 7 days",
  month: "the last 30 days",
  custom: "the selected range",
}

/**
 * HeadlineMetric — the two or three numbers the page exists to answer.
 *
 * `primary` gets the largest type on the page. Everything else on the surface
 * is deliberately quieter so that scanning the top row is enough to know how
 * the account is doing.
 */
function HeadlineMetric({ label, value, hint, icon: Icon, primary, delay = 0 }) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card ring-card animate-fadeInUp",
        primary ? "p-6" : "p-5"
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
          {label}
        </p>
        <Icon className={cn("shrink-0 text-muted-foreground", primary ? "h-4 w-4" : "h-3.5 w-3.5")} />
      </div>
      <p
        className={cn(
          "mt-3 font-bold tracking-tight tabular-nums text-foreground",
          primary ? "text-5xl" : "text-3xl"
        )}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">{hint}</p>
      ) : null}
    </div>
  )
}

function ChartShell({ title, description, icon: Icon, delay = 0, className, children }) {
  return (
    <div
      className={cn("rounded-xl border border-border bg-card overflow-hidden ring-card animate-fadeInUp", className)}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="px-5 py-4 border-b border-hairline flex items-center gap-3">
        <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

/**
 * ChartEmpty — says what the chart would show and what produces the data.
 * A bare "no data" leaves the user with nothing to act on.
 */
function ChartEmpty({ icon: Icon, title, description }) {
  return (
    <div className="flex flex-col items-center justify-center h-[220px] gap-2 px-6 text-center">
      <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center">
        <Icon className="h-5 w-5 text-muted-foreground/50" />
      </div>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description ? (
        <p className="text-xs text-muted-foreground max-w-[280px] leading-relaxed">{description}</p>
      ) : null}
    </div>
  )
}

/** Shared legend. Rendered whenever a chart carries two or more series. */
function ChartLegend({ items, shape = "line" }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 mt-3">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-1.5">
          <span
            className={cn("inline-block shrink-0", shape === "line" ? "w-3 h-[2px] rounded" : "w-2.5 h-2.5 rounded-sm")}
            style={{ backgroundColor: it.color }}
          />
          <span className="text-[11px] text-muted-foreground">{it.label}</span>
        </div>
      ))}
    </div>
  )
}

function ChartTip({ active, payload, label, labelFormatter }) {
  if (!active || !payload?.length) return null
  const displayLabel = labelFormatter ? labelFormatter(label) : label
  return (
    <div className="bg-card border border-border px-3 py-2.5 rounded-lg shadow-elevated">
      <p className="text-[11px] font-semibold text-foreground mb-1.5">{displayLabel}</p>
      {payload.map((e, i) => (
        <div key={i} className="flex items-center gap-1.5 text-[11px] mb-0.5 last:mb-0">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: e.color }} />
          <span className="text-muted-foreground">{e.name}:</span>
          <span className="font-semibold text-foreground tabular-nums">{num(e.value)}</span>
        </div>
      ))}
    </div>
  )
}

/** Uppercase tracked column head — the house table treatment. */
function Th({ children, align = "right", className }) {
  return (
    <th
      className={cn(
        "py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground",
        align === "left" ? "text-left" : "text-right",
        className
      )}
    >
      {children}
    </th>
  )
}

function TableEmpty({ colSpan, title, description }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-6 py-12 text-center">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">{description}</p>
      </td>
    </tr>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// CONVERSION FUNNEL
// ─────────────────────────────────────────────────────────────────────────────
function ConversionFunnel({ totalCalls, connected, qualified, qualifiedLabel }) {
  const stages = [
    { label: "Calls placed", value: totalCalls, icon: Phone,        pctVal: 100 },
    { label: "Connected",    value: connected,  icon: PhoneCall,    pctVal: parseFloat(pct(connected, totalCalls)) },
    { label: qualifiedLabel, value: qualified,  icon: CheckCircle2, pctVal: parseFloat(pct(qualified, totalCalls)) },
  ]

  return (
    <div className="space-y-3 pt-1">
      {stages.map((s, i) => (
        <div key={s.label}>
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <s.icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="text-sm text-foreground font-medium truncate">{s.label}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-bold text-foreground tabular-nums">{num(s.value)}</span>
              <span className="text-[11px] text-muted-foreground w-11 text-right tabular-nums">
                {i === 0 ? "100%" : `${s.pctVal.toFixed(1)}%`}
              </span>
            </div>
          </div>
          <div className="h-7 rounded-md bg-muted overflow-hidden">
            <div
              className="h-full rounded-md bg-primary transition-all duration-700"
              style={{
                width: `${Math.max(s.pctVal, s.value > 0 ? 2 : 0)}%`,
                opacity: 1 - i * 0.28,
              }}
            />
          </div>
          {i < stages.length - 1 && (
            <div className="flex justify-center mt-1">
              <ArrowRight className="h-3 w-3 text-muted-foreground/40 rotate-90" />
            </div>
          )}
        </div>
      ))}

      {/* Drop-off summary */}
      <div className="mt-4 pt-4 border-t border-hairline grid grid-cols-2 gap-3">
        <div className="text-center rounded-lg bg-muted py-2.5">
          <p className="text-[11px] text-muted-foreground">Answer rate</p>
          <p className="text-base font-bold text-foreground mt-0.5 tabular-nums">{pct(connected, totalCalls)}%</p>
        </div>
        <div className="text-center rounded-lg bg-muted py-2.5">
          <p className="text-[11px] text-muted-foreground">Conversion rate</p>
          <p className="text-base font-bold text-foreground mt-0.5 tabular-nums">{pct(qualified, totalCalls)}%</p>
        </div>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
export default function AdvancedAnalytics() {
  const { token, activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore()
  const [period, setPeriod] = useState("today")
  const [customStartDate, setCustomStartDate] = useState(null)
  const [customEndDate, setCustomEndDate]     = useState(null)
  const [isStartOpen, setIsStartOpen]         = useState(false)
  const [isEndOpen, setIsEndOpen]             = useState(false)
  const [selectedCategoryId, setSelectedCategoryId] = useState("")

  const api    = useApi()
  const router = useRouter()
  const { settings: locale } = useLocalization()

  // ── Auth queries ──────────────────────────────────────────────────────────
  const { data: userDetails } = useQuery({
    queryKey: ["userDetails", activeUserId, token],
    queryFn:  async () => (await api.post("/auth/get-user", {})).data,
    enabled:  !!token,
  })
  const { data: agencyData } = useQuery({
    queryKey: ["agencyDetails"],
    queryFn:  async () => (await api.get("/api/agency/details")).data,
    enabled:  !!token,
  })
  const { data: categoriesData } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn:  async () => (await api.get("/category/get-categories")).data,
    enabled:  !!token,
  })

  const categories = categoriesData?.categories || []

  const showTotalCost      = userDetails?.localization?.costDisplay?.showTotalCost      ?? agencyData?.agency?.settings?.costDisplay?.showTotalCost      ?? true
  const showAvgPricePerCall= userDetails?.localization?.costDisplay?.showAvgPricePerCall ?? agencyData?.agency?.settings?.costDisplay?.showAvgPricePerCall ?? true

  useEffect(() => { if (!token) router.push("/login") }, [token, router])

  // ── Voice agent persistence ───────────────────────────────────────────────
  useEffect(() => {
    if (!categories.length || selectedCategoryId) return
    const persisted = typeof window !== "undefined" ? localStorage.getItem(ANALYTICS_CATEGORY_KEY) || "" : ""
    const valid     = persisted && categories.some(c => c._id === persisted) ? persisted : ""
    const id        = valid || categories[0]?._id || ""
    if (id) setSelectedCategoryId(id)
  }, [categories, selectedCategoryId])

  useEffect(() => {
    if (selectedCategoryId && typeof window !== "undefined")
      localStorage.setItem(ANALYTICS_CATEGORY_KEY, selectedCategoryId)
  }, [selectedCategoryId])

  // ── Analytics fetch ───────────────────────────────────────────────────────
  const periodMap = { today:"today", yesterday:"yesterday", week:"last7days", month:"last30days", custom:"custom" }

  const fetchAnalytics = async () => {
    const payload = {
      period: periodMap[period] || period,
      ...(period === "custom" && customStartDate && customEndDate && {
        startDate: new Date(customStartDate).toISOString(),
        endDate:   new Date(customEndDate).toISOString(),
      }),
      ...(selectedCategoryId && { categoryId: selectedCategoryId }),
    }
    return (await api.post("/statistics/advanced", payload)).data
  }

  const isEnabled = !!token && (period !== "custom" || !!(customStartDate && customEndDate))

  const { data: raw = {}, isLoading, error } = useQuery({
    queryKey: ["advanced-analytics", period, customStartDate, customEndDate, selectedCategoryId, activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn:  fetchAnalytics,
    enabled:  isEnabled,
    refetchOnWindowFocus: false,
    retry: 1,
  })

  // ── All useMemo hooks MUST be before any early return (Rules of Hooks) ──────
  const areaData = useMemo(() => {
    const src = raw.leadPerformanceData || []
    if (src.length === 1) {
      return [{ date: "–", totalLeads: 0, qualifiedLeads: 0 }, ...src]
    }
    return src
  }, [raw.leadPerformanceData])

  // A series of all-zero points is visually a flat line at the axis; treat it as
  // empty so the reader gets an explanation instead of a chart of nothing.
  const areaHasValues = useMemo(
    () => (raw.leadPerformanceData || []).some(d => (d.totalLeads || 0) > 0 || (d.qualifiedLeads || 0) > 0),
    [raw.leadPerformanceData]
  )

  const hourlyData = useMemo(() => {
    const src = raw.hourlyCallsData || []
    let first = 0, last = 23
    for (let i = 0; i < src.length; i++) {
      if (src[i].calls > 0 || src[i].qualifiedLeads > 0) { first = Math.max(0, i - 1); break }
    }
    for (let i = src.length - 1; i >= 0; i--) {
      if (src[i].calls > 0 || src[i].qualifiedLeads > 0) { last = Math.min(23, i + 1); break }
    }
    const filtered = src.slice(first, last + 1)
    return filtered.length > 1 ? filtered : src.slice(6, 22)
  }, [raw.hourlyCallsData])

  const outcomePieTotal = useMemo(() =>
    (raw.finalOutcomeData || []).reduce((s, d) => s + d.value, 0),
  [raw.finalOutcomeData])

  /*
   * One swatch per outcome name, resolved once. Slice, legend and tooltip all
   * read from this map — previously the tooltip re-derived the colour with a
   * fallback index of 0, so any outcome missing from outcomeDefinitions showed
   * the chart-1 swatch in the tooltip while its slice was drawn in another.
   */
  const outcomeColors = useMemo(() => {
    const defs = raw.outcomeDefinitions || []
    const map = {}
    ;(raw.finalOutcomeData || []).forEach((entry, idx) => {
      const defIdx = defs.findIndex(o =>
        o.displayName === entry.name ||
        o.internalName === entry.name?.toLowerCase().replace(/\s+/g, "_")
      )
      const i = defIdx >= 0 ? defIdx : idx
      map[entry.name] = CHART_SERIES[i % CHART_SERIES.length]
    })
    return map
  }, [raw.finalOutcomeData, raw.outcomeDefinitions])

  // ── Loading / error states ────────────────────────────────────────────────
  if (!token || isLoading) return <AnalyticsSkeleton />
  if (error) return (
    <div className="rounded-xl border border-border bg-card p-12 text-center ring-card">
      <p className="text-sm font-medium text-foreground">Analytics could not be loaded</p>
      <p className="text-xs text-muted-foreground mt-1">{error.message}</p>
    </div>
  )

  // ── Derived values ────────────────────────────────────────────────────────
  const dashSettings   = raw.dashboardSettings  || null
  const categoryInfo   = raw.category

  const successLabel = dashSettings?.labels?.qualifiedLeads || raw.successOutcomeLabel || "Qualified Leads"

  const labels = {
    totalCalls:     dashSettings?.labels?.totalCalls     || "Total Calls",
    connectedCalls: dashSettings?.labels?.connectedCalls || "Connected Calls",
    totalLeads:     dashSettings?.labels?.totalLeads     || "Total Leads",
    qualifiedLeads: successLabel,
    successRate:    dashSettings?.labels?.successRate    || (categoryInfo?.type === "inbound" ? "Conversion Rate" : "Success Rate"),
  }

  const mv = {
    totalCalls:      dashSettings?.metrics?.showTotalCalls      !== false,
    connectedCalls:  dashSettings?.metrics?.showConnectedCalls  !== false,
    totalLeads:      dashSettings?.metrics?.showTotalLeads      !== false,
    qualifiedLeads:  dashSettings?.metrics?.showQualifiedLeads  !== false,
    liveCalls:       dashSettings?.metrics?.showLiveCalls       !== false,
    totalMinutes:    dashSettings?.metrics?.showTotalMinutes    !== false,
    avgCallLength:   dashSettings?.metrics?.showAvgCallLength   !== false,
    successRate:     dashSettings?.metrics?.showSuccessRate     !== false,
    answerRate:      dashSettings?.metrics?.showAnswerRate      !== false,
    totalCost:       dashSettings?.metrics?.showTotalCost       !== false && showTotalCost,
    avgPricePerCall: dashSettings?.metrics?.showAvgPricePerCall !== false && showAvgPricePerCall,
  }

  const cv = {
    leadPerformance:      dashSettings?.charts?.showLeadPerformance      !== false,
    outcomeDistribution:  dashSettings?.charts?.showOutcomeDistribution  !== false,
    hourlyDistribution:   dashSettings?.charts?.showHourlyDistribution   !== false,
    agentPerformance:     dashSettings?.charts?.showAgentPerformance     !== false,
    leadSourcePerformance:dashSettings?.charts?.showLeadSourcePerformance!== false,
  }

  // Format helpers
  const fmtMin = (m) => {
    if (!m) return "0m"
    const h = Math.floor(m / 60), min = Math.floor(m) % 60
    return h > 0 ? `${h}h ${min}m` : `${min}m`
  }
  const fmtSec = (s) => {
    if (!s) return "0:00"
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s) % 60
    return h > 0 ? `${h}h ${m}m` : `${m}:${sec.toString().padStart(2, "0")}`
  }
  const fmtCurrency = (amount) => formatCurrency(amount, locale)
  const fmtPct = (v) => `${v?.toFixed(1) || "0.0"}%`

  // ── Non-hook derived values ───────────────────────────────────────────────
  const hasHourlyActivity = (raw.hourlyCallsData || []).some(h => h.calls > 0)

  // Core numbers
  const totalCalls  = raw.nonErrorCalls   || 0
  const connected   = raw.totalConnectedCalls || 0
  const qualified   = raw.successLeads    || raw.qualifiedLeads || 0
  const totalLeads  = raw.totalLeads      || 0
  const liveCalls   = raw.liveConcurrentCalls ?? 0
  const successRateVal = raw.successRate ?? raw.bookingRate

  const hasActivity = totalCalls > 0 || totalLeads > 0
  const periodWord  = PERIOD_LABEL[period] || "this period"
  const agentName   = categories.find(c => c._id === selectedCategoryId)?.category

  /*
   * Hierarchy: the outcome, the rate that produced it, and the volume it came
   * from. Everything else on this page is a supporting fact, not a headline —
   * eleven equal-weight tiles told the reader nothing about what to look at.
   */
  const headline = [
    mv.qualifiedLeads && {
      key: "qualified", label: labels.qualifiedLeads, value: num(qualified), icon: Target, primary: true,
      hint: totalCalls > 0
        ? `${pct(qualified, totalCalls)}% of ${num(totalCalls)} calls placed ${periodWord}`
        : `${periodWord.charAt(0).toUpperCase()}${periodWord.slice(1)}`,
    },
    mv.successRate && {
      key: "rate", label: labels.successRate, value: fmtPct(successRateVal), icon: TrendingUp,
      hint: `Share of calls ending in ${successLabel.toLowerCase()}`,
    },
    mv.connectedCalls && {
      key: "connected", label: labels.connectedCalls, value: num(connected), icon: PhoneCall,
      hint: `${pct(connected, totalCalls)}% answer rate`,
    },
  ].filter(Boolean).slice(0, 3)

  // Secondary facts — quiet by design; read only when a headline prompts a question.
  const facts = [
    mv.totalCalls     && { label: labels.totalCalls,  value: num(totalCalls),  hint: `placed ${periodWord}` },
    mv.totalLeads     && { label: labels.totalLeads,  value: num(totalLeads),  hint: "in this pipeline" },
    mv.liveCalls      && {
      label: "Live calls",
      value: (
        <span className="flex items-center gap-1.5">
          {liveCalls > 0 && <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse shrink-0" />}
          <span className="tabular-nums">{num(liveCalls)}</span>
        </span>
      ),
      hint: liveCalls > 0 ? "in progress now" : "nothing on a call",
    },
    mv.totalMinutes   && { label: "Talk time",        value: fmtMin(raw.totalCallMinutes), hint: "connected minutes" },
    mv.avgCallLength  && { label: "Avg call length",  value: fmtSec(raw.avgCallLength),    hint: "per connected call" },
    mv.answerRate     && { label: "Answer rate",      value: fmtPct(raw.callAnswerRate),   hint: "connected ÷ placed" },
    mv.totalCost      && { label: "Total cost",       value: fmtCurrency(raw.totalCost),   hint: `spend ${periodWord}` },
    mv.avgPricePerCall&& { label: "Cost per call",    value: fmtCurrency(raw.avgPricePerCall), hint: "per connected call" },
  ].filter(Boolean)

  // The strip lays out in fours; pad the last row so it doesn't show bare rule.
  const factPadding = (4 - (facts.length % 4)) % 4

  // ── RENDER ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">

      {/* ── HEADER ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <LayoutDashboard className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Analytics</h1>
            <p className="text-sm text-muted-foreground">
              {agentName ? `${agentName} — ${periodWord}` : `Calling performance ${periodWord}`}
            </p>
          </div>
        </div>

        <div className="flex gap-2 items-center flex-wrap animate-fadeInUp" style={{ animationDelay: "50ms" }}>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-[148px] h-9 text-sm">
              <SelectValue placeholder="Period" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="week">Last 7 Days</SelectItem>
              <SelectItem value="month">Last 30 Days</SelectItem>
              <SelectItem value="custom">Custom Range</SelectItem>
            </SelectContent>
          </Select>

          <Select value={selectedCategoryId} onValueChange={setSelectedCategoryId}>
            <SelectTrigger className="w-[164px] h-9 text-sm">
              <SelectValue placeholder="Select voice agent" />
            </SelectTrigger>
            <SelectContent>
              {categories.map(c => (
                <SelectItem key={c._id} value={c._id}>{c.category}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {period === "custom" && (
            <>
              <Popover open={isStartOpen} onOpenChange={setIsStartOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 w-[128px] justify-start gap-1.5 font-normal text-sm">
                    <CalendarIcon className="h-3.5 w-3.5" />
                    {customStartDate ? format(new Date(customStartDate), "MMM dd") : "Start"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={customStartDate}
                    onSelect={d => { setCustomStartDate(d); setIsStartOpen(false) }}
                    disabled={d => d > new Date() || (customEndDate && d > new Date(customEndDate))} />
                </PopoverContent>
              </Popover>
              <Popover open={isEndOpen} onOpenChange={setIsEndOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 w-[128px] justify-start gap-1.5 font-normal text-sm">
                    <CalendarIcon className="h-3.5 w-3.5" />
                    {customEndDate ? format(new Date(customEndDate), "MMM dd") : "End"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={customEndDate}
                    onSelect={d => { setCustomEndDate(d); setIsEndOpen(false) }}
                    disabled={d => d > new Date() || (customStartDate && d < new Date(customStartDate))} />
                </PopoverContent>
              </Popover>
            </>
          )}
        </div>
      </div>

      {!hasActivity ? (
        /*
         * Nothing happened in the window. A grid of eleven zeroes is not an
         * answer — say what's missing and what to change.
         */
        <div className="rounded-xl border border-border bg-card ring-card px-6 py-16 text-center animate-fadeInUp">
          <div className="h-12 w-12 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
            <PhoneOff className="h-5 w-5 text-muted-foreground/60" />
          </div>
          <p className="text-sm font-semibold text-foreground">
            No calls {periodWord}
            {agentName ? ` for ${agentName}` : ""}
          </p>
          <p className="text-xs text-muted-foreground mt-1.5 max-w-sm mx-auto leading-relaxed">
            Nothing was dialled in this window, so there is nothing to chart yet. Widen
            the period, switch voice agent, or add leads for this agent to start calling.
          </p>
          <div className="flex items-center justify-center gap-2 mt-5">
            <Button size="sm" onClick={() => router.push("/dashboard/leads")}>Add leads</Button>
            <Button variant="outline" size="sm" onClick={() => setPeriod("month")}>
              View last 30 days
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* ── HEADLINE: the two or three numbers that matter ── */}
          {headline.length > 0 && (
            <div
              className={cn(
                "grid gap-4",
                headline.length === 3 ? "md:grid-cols-[1.5fr_1fr_1fr]"
                  : headline.length === 2 ? "md:grid-cols-[1.5fr_1fr]" : "grid-cols-1"
              )}
            >
              {/* `key` is pulled out of the object rather than spread — React
                  warns when a spread carries a key, because a spread key is not
                  treated as a real list key. */}
              {headline.map(({ key, ...h }, i) => (
                <HeadlineMetric key={key} {...h} delay={i * 50} />
              ))}
            </div>
          )}

          {/* ── SUPPORTING FACTS ── */}
          {facts.length > 0 && (
            <SummaryStrip className="animate-fadeInUp">
              {facts.map(f => <SummaryFact key={f.label} {...f} />)}
              {Array.from({ length: factPadding }, (_, i) => (
                <div key={`pad-${i}`} className="bg-card" aria-hidden="true" />
              ))}
            </SummaryStrip>
          )}

          {/* ── LEAD PERFORMANCE + OUTCOME DONUT ── */}
          {(cv.leadPerformance || cv.outcomeDistribution) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

              {/* Area chart — two series, so a legend is required */}
              {cv.leadPerformance && (
                <ChartShell title="Lead performance" description={`Daily trend — total vs ${successLabel.toLowerCase()}`}
                  icon={TrendingUp} delay={200}>
                  {!areaHasValues ? (
                    <ChartEmpty
                      icon={TrendingUp}
                      title="No leads in this window"
                      description={`This chart plots leads created per day against those that reach ${successLabel.toLowerCase()}. Pick a longer period to see a trend.`}
                    />
                  ) : (
                    <>
                      <div className="h-[240px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={areaData} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
                            <defs>
                              <linearGradient id="aGradTotal" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%"  stopColor={CHART_SERIES[0]} stopOpacity={0.18} />
                                <stop offset="95%" stopColor={CHART_SERIES[0]} stopOpacity={0}    />
                              </linearGradient>
                              <linearGradient id="aGradQual" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%"  stopColor={CHART_SERIES[1]} stopOpacity={0.5}  />
                                <stop offset="95%" stopColor={CHART_SERIES[1]} stopOpacity={0.05} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} vertical={false} />
                            <XAxis dataKey="date" tick={{ fill: CHART_TEXT, fontSize: 11 }}
                              axisLine={false} tickLine={false}
                              tickFormatter={v => { try { return v === "–" ? "–" : format(new Date(v), "MMM d") } catch { return v } }} />
                            {/* Single y-axis: both series are lead counts on one scale. */}
                            <YAxis tick={{ fill: CHART_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                            <RechartTooltip
                              cursor={{ stroke: CHART_GRID }}
                              content={<ChartTip labelFormatter={v => { try { return v === "–" ? "Start" : format(new Date(v), "MMM d, yyyy") } catch { return v } }} />}
                            />
                            <Area type="monotone" dataKey="totalLeads" stroke={CHART_SERIES[0]} strokeWidth={2}
                              fill="url(#aGradTotal)" name={labels.totalLeads} dot={false}
                              activeDot={{ r: 4, fill: CHART_SERIES[0], strokeWidth: 0 }} />
                            <Area type="monotone" dataKey="qualifiedLeads" stroke={CHART_SERIES[1]} strokeWidth={2.5}
                              fill="url(#aGradQual)" name={successLabel} dot={false}
                              activeDot={{ r: 5, fill: CHART_SERIES[1], strokeWidth: 2, stroke: "hsl(var(--card))" }} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                      <ChartLegend
                        items={[
                          { label: labels.totalLeads, color: CHART_SERIES[0] },
                          { label: successLabel,      color: CHART_SERIES[1] },
                        ]}
                      />
                    </>
                  )}
                </ChartShell>
              )}

              {/* Donut with centre total */}
              {cv.outcomeDistribution && (
                <ChartShell title="Outcome distribution" description="Completed calls by outcome"
                  icon={Users} delay={250}>
                  {!raw.finalOutcomeData?.length ? (
                    <ChartEmpty
                      icon={Users}
                      title="No outcomes recorded"
                      description="An outcome is set when a call completes and the agent classifies it. Once calls finish, their outcomes appear here."
                    />
                  ) : (
                    <>
                      <div className="h-[220px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={raw.finalOutcomeData}
                              cx="50%" cy="50%"
                              innerRadius={62} outerRadius={90}
                              dataKey="value"
                              paddingAngle={2}
                              strokeWidth={0}
                            >
                              {raw.finalOutcomeData.map((entry, i) => (
                                <Cell key={i} fill={outcomeColors[entry.name]} />
                              ))}
                              <Label
                                content={({ viewBox }) => {
                                  const { cx, cy } = viewBox
                                  return (
                                    <g>
                                      <text x={cx} y={cy - 6} textAnchor="middle" dominantBaseline="middle"
                                        fontSize={22} fontWeight="700" fill="hsl(var(--foreground))">
                                        {num(outcomePieTotal)}
                                      </text>
                                      <text x={cx} y={cy + 14} textAnchor="middle" dominantBaseline="middle"
                                        fontSize={10} fill="hsl(var(--muted-foreground))">
                                        Completed
                                      </text>
                                    </g>
                                  )
                                }}
                              />
                            </Pie>
                            <RechartTooltip
                              content={({ active, payload }) => {
                                if (!active || !payload?.length) return null
                                const d = payload[0]
                                const pctVal = outcomePieTotal > 0 ? ((d.value / outcomePieTotal) * 100).toFixed(1) : "0"
                                return (
                                  <div className="bg-card border border-border px-3 py-2 rounded-lg shadow-elevated">
                                    <div className="flex items-center gap-1.5 text-[11px]">
                                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: outcomeColors[d.name] }} />
                                      <span className="font-semibold text-foreground">{d.name}</span>
                                    </div>
                                    <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">{num(d.value)} leads · {pctVal}%</p>
                                  </div>
                                )
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      {/* Legend doubles as the readout — a donut alone can't be read precisely */}
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mt-2">
                        {raw.finalOutcomeData.map((entry) => {
                          const pctVal = outcomePieTotal > 0 ? ((entry.value / outcomePieTotal) * 100).toFixed(0) : "0"
                          return (
                            <div key={entry.name} className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: outcomeColors[entry.name] }} />
                              <span className="text-[11px] text-muted-foreground truncate flex-1">{entry.name}</span>
                              <span className="text-[11px] font-semibold text-foreground shrink-0 tabular-nums">{pctVal}%</span>
                            </div>
                          )
                        })}
                      </div>
                    </>
                  )}
                </ChartShell>
              )}
            </div>
          )}

          {/* ── FUNNEL + HOURLY DISTRIBUTION ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

            <ChartShell title="Call conversion funnel" description={`Placed → connected → ${successLabel.toLowerCase()}`}
              icon={Zap} delay={300}>
              {totalCalls === 0 ? (
                <ChartEmpty
                  icon={Zap}
                  title="No calls to funnel yet"
                  description="Once calls are placed this shows how many were answered and how many reached a successful outcome."
                />
              ) : (
                <ConversionFunnel
                  totalCalls={totalCalls}
                  connected={connected}
                  qualified={qualified}
                  qualifiedLabel={successLabel}
                />
              )}
            </ChartShell>

            {/* Hourly bars — two series, single shared count axis, legend below */}
            {cv.hourlyDistribution && (
              <ChartShell title="Hourly activity" description="Call volume by hour of day"
                icon={BarChart3} delay={350}>
                {!hasHourlyActivity ? (
                  <ChartEmpty
                    icon={BarChart3}
                    title="No calls to break down by hour"
                    description="This shows which hours your calls connect best, so you can tighten the calling window in Settings."
                  />
                ) : (
                  <>
                    <div className="h-[240px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={hourlyData} margin={{ top: 6, right: 4, left: -18, bottom: 0 }} barGap={2}>
                          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} vertical={false} />
                          <XAxis dataKey="hour"
                            tickFormatter={h => `${String(h).padStart(2,"0")}h`}
                            tick={{ fill: CHART_TEXT, fontSize: 10 }} axisLine={false} tickLine={false} />
                          {/* Both series are counts — one axis, never a second scale. */}
                          <YAxis tick={{ fill: CHART_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <RechartTooltip
                            cursor={{ fill: "hsl(var(--muted))" }}
                            content={<ChartTip labelFormatter={h => `${String(h).padStart(2,"0")}:00`} />}
                          />
                          <Bar dataKey="calls"          fill={CHART_SERIES[0]} name="Calls"         radius={[3,3,0,0]} maxBarSize={20} />
                          <Bar dataKey="qualifiedLeads" fill={CHART_SERIES[1]} name={successLabel}  radius={[3,3,0,0]} maxBarSize={20} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <ChartLegend
                      shape="square"
                      items={[
                        { label: "Calls",     color: CHART_SERIES[0] },
                        { label: successLabel, color: CHART_SERIES[1] },
                      ]}
                    />
                  </>
                )}
              </ChartShell>
            )}
          </div>

          {/* ── PERFORMANCE TABLES ── */}
          {(cv.agentPerformance || cv.leadSourcePerformance) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

              {cv.agentPerformance && (
                <div className="rounded-xl border border-border bg-card overflow-hidden ring-card animate-fadeInUp"
                  style={{ animationDelay: "400ms" }}>
                  <div className="px-5 py-4 border-b border-hairline flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <Users className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Voice agent performance</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Calls and conversion by agent</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-hairline">
                          <Th align="left">Agent</Th>
                          <Th className="w-20">Calls</Th>
                          <Th className="w-24">Connected</Th>
                          <Th className="w-24">{successLabel}</Th>
                          <Th className="w-16">Rate</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {!raw.agentPerformanceData?.length ? (
                          <TableEmpty
                            colSpan={5}
                            title="No agent activity in this window"
                            description="Each voice agent that placed a call appears here with its answer and conversion rate."
                          />
                        ) : (
                          raw.agentPerformanceData.map((item, i) => (
                            <tr key={i} className="border-b border-hairline last:border-0 hover:bg-accent/50 transition-colors">
                              <td className="px-4 py-3">
                                <p className="text-sm font-medium text-foreground">{item.assistantName || "Unnamed agent"}</p>
                                <p className="text-xs text-muted-foreground">{item.categoryName || "—"}</p>
                              </td>
                              <td className="px-4 py-3 text-right text-sm text-muted-foreground tabular-nums">{num(item.totalCalls)}</td>
                              <td className="px-4 py-3 text-right text-sm text-muted-foreground tabular-nums">{num(item.connectedCalls)}</td>
                              <td className="px-4 py-3 text-right text-sm font-semibold text-foreground tabular-nums">{num(item.qualifiedLeads)}</td>
                              <td className="px-4 py-3 text-right text-[11px] font-semibold text-muted-foreground tabular-nums">
                                {pct(item.qualifiedLeads ?? 0, item.totalCalls ?? 0)}%
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {cv.leadSourcePerformance && (
                <div className="rounded-xl border border-border bg-card overflow-hidden ring-card animate-fadeInUp"
                  style={{ animationDelay: "450ms" }}>
                  <div className="px-5 py-4 border-b border-hairline flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <Target className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Lead source performance</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Conversion by where the lead came from</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-hairline">
                          <Th align="left">Source</Th>
                          <Th className="w-20">Leads</Th>
                          <Th className="w-24">Completed</Th>
                          <Th className="w-24">{successLabel}</Th>
                          <Th className="w-28">Rate</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {!raw.leadSourcePerformanceData?.length ? (
                          <TableEmpty
                            colSpan={5}
                            title="No lead sources in this window"
                            description="Leads carry the source they arrived from — a campaign, an integration or a CSV import. Sources appear here once those leads are called."
                          />
                        ) : (
                          raw.leadSourcePerformanceData.map((src, i) => (
                            <tr key={i} className="border-b border-hairline last:border-0 hover:bg-accent/50 transition-colors">
                              <td className="px-4 py-3 text-sm font-medium text-foreground">{src.leadSource || "Unknown source"}</td>
                              <td className="px-4 py-3 text-right text-sm text-muted-foreground tabular-nums">{num(src.totalLeads)}</td>
                              <td className="px-4 py-3 text-right text-sm text-muted-foreground tabular-nums">{num(src.completedLeads)}</td>
                              <td className="px-4 py-3 text-right text-sm font-semibold text-foreground tabular-nums">{num(src.qualifiedLeads)}</td>
                              <td className="px-4 py-3">
                                <div className="flex items-center justify-end gap-2">
                                  <div className="w-12 h-1.5 rounded-full bg-muted overflow-hidden">
                                    <div className="h-full rounded-full bg-primary" style={{
                                      width: `${Math.min(src.conversionRate ?? 0, 100)}%`
                                    }} />
                                  </div>
                                  <span className="text-[11px] font-semibold text-foreground w-9 text-right tabular-nums">
                                    {fmtPct(src.conversionRate ?? 0)}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
