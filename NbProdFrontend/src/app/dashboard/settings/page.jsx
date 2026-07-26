"use client";

import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  BarChart3, Tag, Eye, Save, RefreshCw, Info, Layers, Loader2, AlertTriangle,
} from "lucide-react";
import {
  SettingsSection, SettingRow, Callout, SettingsNav, SummaryStrip, SummaryFact,
} from "@/components/ui/settings-section";

const LOCAL_STORAGE_KEY = "dashboard-settings-category";

/* The three groups of settings, kept as data so defaults, reset, dirty-checking
 * and rendering all read from one source instead of four hand-copied lists. */
const METRIC_FIELDS = [
  ["showTotalCalls", "Total calls", "Every call placed, connected or not."],
  ["showConnectedCalls", "Connected calls", "Calls a person actually answered."],
  ["showTotalLeads", "Total leads", "Leads that entered the pipeline."],
  ["showQualifiedLeads", "Qualified leads", "Leads that met your qualifying outcome."],
  ["showLiveCalls", "Live calls", "Calls in progress right now."],
  ["showTotalMinutes", "Total minutes", "Connected talk time across all calls."],
  ["showAvgCallLength", "Average call length", "Mean duration of a connected call."],
  ["showSuccessRate", "Success rate", "Share of calls that reached your goal outcome."],
  ["showAnswerRate", "Answer rate", "Share of calls that were picked up."],
  ["showTotalCost", "Total cost", "Credits spent. Hide it from users who should not see cost."],
  ["showAvgPricePerCall", "Average price per call", "Credits spent divided by calls placed."],
];

const CHART_FIELDS = [
  ["showLeadPerformance", "Lead performance", "Leads and conversions over time."],
  ["showOutcomeDistribution", "Outcome distribution", "How calls ended, by outcome."],
  ["showHourlyDistribution", "Hourly distribution", "Which hours of the day connect best."],
  ["showAgentPerformance", "Agent performance", "Results broken down by voice agent."],
  ["showLeadSourcePerformance", "Lead source performance", "Results broken down by lead source."],
];

const LABEL_FIELDS = [
  ["qualifiedLeads", "Qualified leads", "e.g. Bookings, Appointments"],
  ["successRate", "Success rate", "e.g. Conversion rate"],
  ["totalCalls", "Total calls", "e.g. Total conversations"],
  ["connectedCalls", "Connected calls", "e.g. Answered calls"],
  ["totalLeads", "Total leads", "e.g. Total prospects"],
];

const DEFAULT_METRICS = Object.fromEntries(METRIC_FIELDS.map(([k]) => [k, true]));
const DEFAULT_CHARTS = Object.fromEntries(CHART_FIELDS.map(([k]) => [k, true]));
const DEFAULT_LABELS = Object.fromEntries(LABEL_FIELDS.map(([k]) => [k, ""]));

const SECTIONS = [
  { id: "metrics", label: "Metrics", icon: Eye },
  { id: "charts", label: "Charts", icon: BarChart3 },
  { id: "labels", label: "Custom labels", icon: Tag },
];

function SettingsSkeleton() {
  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <div className="space-y-2"><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-80" /></div>
      <Skeleton className="h-16 rounded-xl" />
      <Skeleton className="h-[76px] rounded-xl" />
      <Skeleton className="h-96 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}

export default function DashboardSettingsPage() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { token, activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();

  const isAllowed = isSuperAdmin || role === "agency_owner";

  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [metrics, setMetrics] = useState(DEFAULT_METRICS);
  const [labels, setLabels] = useState(DEFAULT_LABELS);
  const [charts, setCharts] = useState(DEFAULT_CHARTS);

  const { data: categoriesData } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: async () => (await api.get("/category/get-categories")).data,
    enabled: !!token && isAllowed,
  });

  const categories = useMemo(() => categoriesData?.categories || [], [categoriesData]);

  useEffect(() => {
    if (!isAllowed || !categories.length || selectedCategoryId) return;
    const persisted = typeof window !== "undefined" ? window.localStorage.getItem(LOCAL_STORAGE_KEY) || "" : "";
    const validPersisted = persisted && categories.some(c => c._id === persisted) ? persisted : "";
    const initialId = validPersisted || categories[0]?._id || "";
    if (initialId) setSelectedCategoryId(initialId);
  }, [categories, selectedCategoryId, isAllowed]);

  useEffect(() => {
    if (selectedCategoryId && typeof window !== "undefined") {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, selectedCategoryId);
    }
  }, [selectedCategoryId]);

  const { data: settingsData, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["dashboard-settings", activeUserId, activeAgencyId, selectedCategoryId],
    queryFn: async () => {
      if (!selectedCategoryId) return null;
      return (await api.get(`/api/dashboard/settings?categoryId=${selectedCategoryId}`)).data;
    },
    enabled: !!token && !!selectedCategoryId && isAllowed,
  });

  /*
   * The saved server state for the selected voice agent, normalised so the
   * working state and the baseline are always the same shape — that is what
   * makes the dirty check below trustworthy.
   *
   * BUG FIX: this used to be an `onSuccess` callback on the useQuery above.
   * react-query removed per-query onSuccess/onError/onSettled in v5 (this repo
   * is on ^5.62), so the callback never ran: the page always rendered the
   * hardcoded all-on defaults regardless of what was saved, and pressing Save
   * then wrote those defaults back over the agent's real configuration.
   */
  const savedValues = useMemo(() => {
    const s = settingsData?.settings;
    if (!s) return { metrics: DEFAULT_METRICS, charts: DEFAULT_CHARTS, labels: DEFAULT_LABELS };
    return {
      metrics: { ...DEFAULT_METRICS, ...(s.metrics || {}) },
      charts: { ...DEFAULT_CHARTS, ...(s.charts || {}) },
      labels: Object.fromEntries(LABEL_FIELDS.map(([k]) => [k, s.labels?.[k] || ""])),
    };
  }, [settingsData]);

  /*
   * Keyed on the *content* of the saved settings, not the object identity.
   * react-query hands back a fresh object on every background refetch (window
   * focus, for one), and an identity-keyed effect would reset the controls
   * underneath someone mid-edit even though nothing on the server had changed.
   */
  const savedSignature = useMemo(() => JSON.stringify(savedValues), [savedValues]);

  const applySaved = () => {
    setMetrics(savedValues.metrics);
    setCharts(savedValues.charts);
    setLabels(savedValues.labels);
  };

  useEffect(() => {
    const saved = JSON.parse(savedSignature);
    setMetrics(saved.metrics);
    setCharts(saved.charts);
    setLabels(saved.labels);
  }, [savedSignature]);

  const resetToDefaults = () => {
    setMetrics(DEFAULT_METRICS);
    setCharts(DEFAULT_CHARTS);
    setLabels(DEFAULT_LABELS);
  };

  const saveMutation = useMutation({
    mutationFn: async (data) => (await api.post("/api/dashboard/settings", { ...data, categoryId: selectedCategoryId })).data,
    onSuccess: () => {
      const cat = categories.find(c => c._id === selectedCategoryId);
      toast.success(`Settings saved for ${cat?.category || "this voice agent"}`);
      queryClient.invalidateQueries(["dashboard-settings"]);
      queryClient.invalidateQueries(["advanced-analytics"]);
      refetch();
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Could not save your settings"),
  });

  const handleSave = () => {
    if (!selectedCategoryId) { toast.error("Select a voice agent first"); return; }
    saveMutation.mutate({
      metrics,
      labels: Object.fromEntries(Object.entries(labels).filter(([, v]) => v.trim() !== "")),
      charts,
    });
  };

  const selectedCategory = categories.find(c => c._id === selectedCategoryId);

  // Same key order as savedValues, so the two serializations are comparable.
  const isDirty = useMemo(
    () => JSON.stringify({ metrics, charts, labels }) !== savedSignature,
    [metrics, charts, labels, savedSignature]
  );

  const visibleMetrics = METRIC_FIELDS.filter(([k]) => metrics[k]).length;
  const visibleCharts = CHART_FIELDS.filter(([k]) => charts[k]).length;
  const renamedCount = LABEL_FIELDS.filter(([k]) => labels[k]?.trim()).length;

  if (!isAllowed) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <p className="text-sm font-semibold text-foreground">Not authorized</p>
          <p className="text-xs text-muted-foreground mt-1">
            Dashboard settings can only be managed by the platform admin or the workspace owner.
          </p>
        </div>
      </div>
    );
  }

  if (isLoading && !settingsData) return <SettingsSkeleton />;

  return (
    <div className="p-6 pb-28 max-w-6xl mx-auto">

      {/* Header */}
      <div className="flex items-center gap-3 mb-6 animate-fadeInUp">
        <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <BarChart3 className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Dashboard Settings</h1>
          <p className="text-sm text-muted-foreground">
            Which numbers and charts your dashboard shows, per voice agent.
          </p>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[190px_minmax(0,1fr)]">

        <aside className="hidden lg:block">
          <div className="sticky top-20"><SettingsNav sections={SECTIONS} /></div>
        </aside>

        <div className="min-w-0 space-y-8">

          {/* Scope picker — everything below applies to this agent only */}
          <div className="rounded-xl border border-border bg-card p-4 ring-card animate-fadeInUp">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Layers className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-foreground">Voice Agent</p>
                  <p className="text-xs text-muted-foreground">
                    These settings apply to the selected voice agent only.
                  </p>
                </div>
              </div>
              <Select
                value={selectedCategoryId}
                onValueChange={setSelectedCategoryId}
                disabled={!categories.length}
              >
                <SelectTrigger className="w-56 h-9">
                  <SelectValue placeholder={categories.length ? "Select voice agent" : "No voice agents"} />
                </SelectTrigger>
                <SelectContent>
                  {categories.map(c => (
                    <SelectItem key={c._id} value={c._id}>{c.category}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!categories.length ? (
            <div className="rounded-xl border border-border bg-card ring-card text-center py-16 px-6 animate-fadeInUp">
              <Layers className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
              <p className="text-sm font-medium text-foreground">No voice agents yet</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">
                Dashboard settings are configured per voice agent. Create one first and its
                metrics, charts and labels can be tailored here.
              </p>
            </div>
          ) : !selectedCategoryId ? (
            <div className="rounded-xl border border-border bg-card ring-card text-center py-16 px-6 animate-fadeInUp">
              <Layers className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
              <p className="text-sm font-medium text-foreground">Select a voice agent</p>
              <p className="text-xs text-muted-foreground mt-1">
                Choose one above to see and edit its dashboard.
              </p>
            </div>
          ) : (
            <>
              {/* Live summary of what the dashboard will show */}
              <SummaryStrip className="animate-fadeInUp">
                <SummaryFact
                  label="Voice agent"
                  value={selectedCategory?.category || "—"}
                />
                <SummaryFact
                  label="Metrics shown"
                  value={`${visibleMetrics} of ${METRIC_FIELDS.length}`}
                  hint={visibleMetrics === 0 ? "dashboard will be empty" : undefined}
                />
                <SummaryFact
                  label="Charts shown"
                  value={`${visibleCharts} of ${CHART_FIELDS.length}`}
                />
                <SummaryFact
                  label="Renamed"
                  value={renamedCount === 0 ? "None" : `${renamedCount} ${renamedCount === 1 ? "label" : "labels"}`}
                  hint={renamedCount === 0 ? "using default names" : undefined}
                />
              </SummaryStrip>

              {/* ── Metrics ─────────────────────────────────── */}
              <SettingsSection
                id="metrics"
                title="Metrics"
                description="The number tiles across the top of the dashboard."
                className="animate-fadeInUp"
                action={
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 text-xs"
                    onClick={() => setMetrics(DEFAULT_METRICS)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Show all
                  </Button>
                }
              >
                {visibleMetrics === 0 && (
                  <div className="px-5 py-4 border-b border-hairline">
                    <Callout tone="warning" icon={AlertTriangle}>
                      Every metric is hidden — the top of the dashboard will be blank.
                    </Callout>
                  </div>
                )}
                {METRIC_FIELDS.map(([key, label, description]) => (
                  <SettingRow
                    key={key}
                    label={label}
                    description={description}
                    control={
                      <Switch
                        checked={!!metrics[key]}
                        onCheckedChange={v => setMetrics(m => ({ ...m, [key]: v }))}
                        aria-label={`Show ${label}`}
                      />
                    }
                  />
                ))}
              </SettingsSection>

              {/* ── Charts ──────────────────────────────────── */}
              <SettingsSection
                id="charts"
                title="Charts"
                description="The graphs below the metric tiles."
                className="animate-fadeInUp"
                action={
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 text-xs"
                    onClick={() => setCharts(DEFAULT_CHARTS)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Show all
                  </Button>
                }
              >
                {CHART_FIELDS.map(([key, label, description]) => (
                  <SettingRow
                    key={key}
                    label={label}
                    description={description}
                    control={
                      <Switch
                        checked={!!charts[key]}
                        onCheckedChange={v => setCharts(c => ({ ...c, [key]: v }))}
                        aria-label={`Show ${label}`}
                      />
                    }
                  />
                ))}
              </SettingsSection>

              {/* ── Custom labels ───────────────────────────── */}
              <SettingsSection
                id="labels"
                title="Custom labels"
                description="Rename a metric to the word your team actually uses. Leave a field empty to keep the default name."
                className="animate-fadeInUp"
              >
                {LABEL_FIELDS.map(([key, label, placeholder]) => (
                  <SettingRow
                    key={key}
                    label={label}
                    description={
                      labels[key]?.trim()
                        ? <>Shows as <span className="font-medium text-foreground">{labels[key]}</span> on the dashboard.</>
                        : "Currently using the default name."
                    }
                    htmlFor={`label-${key}`}
                    control={
                      <div className="flex items-center gap-2">
                        {!labels[key]?.trim() && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0">Default</Badge>
                        )}
                        <Input
                          id={`label-${key}`}
                          value={labels[key]}
                          onChange={e => setLabels(l => ({ ...l, [key]: e.target.value }))}
                          placeholder={placeholder}
                          className="w-56"
                        />
                      </div>
                    }
                  />
                ))}
                <div className="px-5 py-4">
                  <Callout icon={Info}>
                    Renaming changes the wording on the dashboard only. Reports and exports keep
                    their original field names.
                  </Callout>
                </div>
              </SettingsSection>

              <div className="flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 text-xs text-muted-foreground"
                  onClick={resetToDefaults}
                  disabled={saveMutation.isPending}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Reset everything to defaults
                </Button>
              </div>
            </>
          )}
        </div>
      </div>

      {/*
        Sticky save bar, matching /dashboard/configurations: shown only when
        there is something to save. Previously Save sat in the header and was
        always enabled, so there was no way to tell edited from saved.
      */}
      {isDirty && selectedCategoryId && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border glass">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
            <p className="text-xs text-muted-foreground">
              Unsaved changes to{" "}
              <span className="font-medium text-foreground">{selectedCategory?.category || "this voice agent"}</span>.
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                type="button"
                size="sm"
                onClick={applySaved}
                disabled={saveMutation.isPending}
                className="gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Discard
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSave}
                disabled={saveMutation.isPending || isFetching}
                className="gap-1.5"
              >
                {saveMutation.isPending
                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  : <Save className="h-3.5 w-3.5" />}
                {saveMutation.isPending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
