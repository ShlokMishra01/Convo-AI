"use client";
import React, { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

// Components
import LeadHeader from "@/components/leads/LeadHeader";
import LeadActivityFeed from "@/components/leads/LeadActivityFeed";
import ActivityDetailModal from "@/components/leads/ActivityDetailModal";
import { OutcomeBadge } from "@/components/ui/outcome-badge";
import CustomFieldsDisplay from "@/components/leads/CustomFieldsDisplay";
import { format } from "date-fns";

import {
  Phone, Mail, Calendar, Clock, Tag, List, Target, AlertCircle,
  User, ExternalLink, MapPin, CalendarClock, Hash, BarChart2, Ban,
} from "lucide-react";

/* ─── state token maps ────────────────────────────────────────────────────── */
// Stage and queue status are functional state — mapped onto the state tokens.
// Each pill also renders its label, so state is never conveyed by color alone.
const STAGE_TOKENS = {
  new:        "info",
  assigned:   "muted-foreground",
  processing: "warning",
  completed:  "success",
  dnd:        "destructive",
};
const QUEUE_TOKENS = {
  pending:    "warning",
  processing: "info",
  completed:  "success",
  failed:     "destructive",
};

function pillStyle(map, key) {
  const token = map[key?.toLowerCase()] || "muted-foreground";
  return {
    backgroundColor: `hsl(var(--${token}) / 0.10)`,
    borderColor: `hsl(var(--${token}) / 0.35)`,
    color: `hsl(var(--${token}))`,
  };
}

/* ─── sub-components ─────────────────────────────────────────────────────── */

function SectionCard({ children, className = "", delay = 0 }) {
  return (
    <div
      className={`rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

function SectionHeader({ icon: Icon, title }) {
  return (
    <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
      <div className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 bg-muted">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
      <p className="text-sm font-semibold text-foreground">{title}</p>
    </div>
  );
}

/** One label/value line. The sidebar is a list of these, so they set the rhythm. */
function InfoRow({ icon: Icon, label, children }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0">
        {Icon ? <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : null}
        <span className="text-sm text-muted-foreground truncate">{label}</span>
      </div>
      <div className="shrink-0 text-right">{children}</div>
    </div>
  );
}

/** Small caps divider inside a card — groups fields without adding another box. */
function GroupLabel({ children }) {
  return (
    <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
      {children}
    </p>
  );
}

/* ─── Loading skeleton ────────────────────────────────────────────────────── */
function LeadDetailSkeleton() {
  return (
    <div className="min-h-screen bg-muted/20">
      <div className="border-b bg-card sticky top-0 z-10 px-6 py-3">
        <Skeleton className="h-8 w-64" />
      </div>
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-5">
        <div className="grid grid-cols-12 gap-5">
          <div className="col-span-12 lg:col-span-4 xl:col-span-3 space-y-4">
            <Skeleton className="h-52 rounded-xl" />
            <Skeleton className="h-60 rounded-xl" />
          </div>
          <div className="col-span-12 lg:col-span-8 xl:col-span-9">
            <Skeleton className="h-[500px] rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Main page ───────────────────────────────────────────────────────────── */
const LeadDetailsPage = () => {
  const params        = useParams();
  const router        = useRouter();
  const { user, activeUserId, activeAgencyId } = useAuthStore();
  const api           = useApi();
  const queryClient   = useQueryClient();

  const [selectedActivity,      setSelectedActivity]      = useState(null);
  const [isActivityModalOpen,   setIsActivityModalOpen]   = useState(false);

  /* ── Queries ─────────────────────────────────────────────────────────── */

  const { data: leadDataResponse, isLoading, error, refetch } = useQuery({
    queryKey: ["leadDetails", params.id, activeUserId, activeAgencyId],
    queryFn: async () => {
      try {
        const res = await api.get(`/lead/get-leadDetails/${params.id}`);
        return { data: res.data.data, categoryMap: res.data.categoryMap || {} };
      } catch (err) {
        toast.error("Failed to fetch lead details");
        throw err;
      }
    },
    enabled: !!params.id && !!user?.email,
  });

  const leadData   = leadDataResponse?.data;
  const categoryMap = leadDataResponse?.categoryMap || {};
  const categoryId  = leadData?.category;

  const { data: outcomesData } = useQuery({
    queryKey: ["outcomes", categoryId],
    queryFn: async () => {
      try { return (await api.get(`/api/outcomes/category/${categoryId}`)).data; } catch { return null; }
    },
    enabled: !!categoryId,
    staleTime: 5 * 60 * 1000,
  });
  const outcomes = outcomesData?.outcomes || [];

  const { data: fieldSchemaData } = useQuery({
    queryKey: ["fieldSchema", categoryId],
    queryFn: async () => {
      try { return (await api.get(`/api/field-schema/category/${categoryId}`)).data; } catch { return null; }
    },
    enabled: !!categoryId,
    staleTime: 5 * 60 * 1000,
  });
  const fieldSchema = fieldSchemaData?.fieldConfigurations || fieldSchemaData?.data?.fieldConfigurations || [];

  /* ── States ─────────────────────────────────────────────────────────── */

  if (isLoading) return <LeadDetailSkeleton />;

  if (error) return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="h-6 w-6 text-destructive" />
        </div>
        <h2 className="text-xl font-bold tracking-tight text-foreground mb-2">Error Loading Lead</h2>
        <p className="text-sm text-muted-foreground mb-4">{error.message || "Failed to load lead details"}</p>
        <Button size="sm" onClick={() => refetch()}>Try Again</Button>
      </div>
    </div>
  );

  if (!leadData) return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
          <User className="h-6 w-6 text-muted-foreground" />
        </div>
        <h2 className="text-xl font-bold tracking-tight text-foreground mb-2">Lead Not Found</h2>
        <p className="text-sm text-muted-foreground mb-4">
          This lead doesn't exist or you don't have access to it.
        </p>
        <Button size="sm" onClick={() => router.push("/dashboard/leads")}>Back to Leads</Button>
      </div>
    </div>
  );

  /* ── BANT helpers ────────────────────────────────────────────────────── */
  const bantEntries = leadData.bantScore && typeof leadData.bantScore === "object"
    ? Object.entries({
        Budget:    leadData.bantScore.budget    || leadData.bantScore.Budget    || 0,
        Authority: leadData.bantScore.authority || leadData.bantScore.Authority || 0,
        Need:      leadData.bantScore.need      || leadData.bantScore.Need      || 0,
        Timeline:  leadData.bantScore.timeline  || leadData.bantScore.Timeline  || 0,
      })
    : null;

  const bantAvg = bantEntries
    ? Math.round(bantEntries.reduce((s, [, v]) => s + (v || 0), 0) / bantEntries.length)
    : null;

  function bantBarColor(score) {
    if (score >= 75) return "hsl(var(--success))";
    if (score >= 50) return "hsl(var(--warning))";
    if (score >= 25) return "hsl(var(--warning) / 0.6)";
    return "hsl(var(--destructive))";
  }

  return (
    <div className="min-h-screen bg-muted/20">
      {/* Sticky page header */}
      <LeadHeader
        leadData={leadData}
        categoryMap={categoryMap}
        outcomes={outcomes}
        onUpdate={() => {
          refetch();
          queryClient.invalidateQueries(["activityLogs", params.id, activeUserId, activeAgencyId]);
        }}
      />

      {/* Content */}
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-5">
        <div className="grid grid-cols-12 gap-5">

          {/* ── Left sidebar ─────────────────────────────────────────────── */}
          <div className="col-span-12 lg:col-span-4 xl:col-span-3 space-y-4">

            {/* ── Contact Information ── */}
            <SectionCard delay={50}>
              <SectionHeader icon={Phone} title="Contact Information" />
              <div className="p-5 space-y-3.5">
                {leadData.phone && (
                  <InfoRow icon={Phone} label="Phone">
                    <div className="flex items-center gap-1.5">
                      {/* Monospace + tabular figures, matching the leads table. */}
                      <span className="text-sm font-mono tabular-nums text-foreground">{leadData.phone}</span>
                      <Button variant="ghost" size="icon" className="h-7 w-7"
                        aria-label={`Call ${leadData.phone}`}
                        onClick={() => window.open(`tel:${leadData.phone}`, "_self")}>
                        <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  </InfoRow>
                )}

                {leadData.email && (
                  <InfoRow icon={Mail} label="Email">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm text-foreground truncate max-w-[140px]" title={leadData.email}>
                        {leadData.email}
                      </span>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0"
                        aria-label={`Email ${leadData.email}`}
                        onClick={() => window.open(`mailto:${leadData.email}`, "_self")}>
                        <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  </InfoRow>
                )}

                {(leadData.city || leadData.country) && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="text-sm text-foreground">
                      {[leadData.city, leadData.country].filter(Boolean).join(", ")}
                    </span>
                  </div>
                )}

                {leadData.leadSource && (
                  <InfoRow icon={ExternalLink} label="Source">
                    <Badge variant="outline" className="text-xs capitalize">{leadData.leadSource}</Badge>
                  </InfoRow>
                )}

                {(leadData.createdAt || leadData.updatedAt) && (
                  <div className="pt-3.5 border-t border-hairline space-y-2.5">
                    <GroupLabel>History</GroupLabel>
                    {leadData.createdAt && (
                      <InfoRow label="Created">
                        <span className="text-xs font-medium text-foreground tabular-nums">
                          {format(new Date(leadData.createdAt), "d MMM yyyy")}
                        </span>
                      </InfoRow>
                    )}
                    {leadData.updatedAt && (
                      <InfoRow label="Updated">
                        <span className="text-xs font-medium text-foreground tabular-nums">
                          {format(new Date(leadData.updatedAt), "d MMM yyyy")}
                        </span>
                      </InfoRow>
                    )}
                  </div>
                )}
              </div>
            </SectionCard>

            {/* ── Pipeline ──
                Three groups behind one header — where the lead sits, what
                calling has happened, and the record's own identifiers — so the
                card reads as three short answers rather than one long list. */}
            <SectionCard delay={100}>
              <SectionHeader icon={List} title="Pipeline" />
              <div className="p-5 space-y-3">

                {leadData.category && (
                  <InfoRow icon={Tag} label="Voice Agent">
                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full border border-border/60 bg-muted/40 text-foreground">
                      {categoryMap?.[leadData.category] || "Unknown"}
                    </span>
                  </InfoRow>
                )}

                <InfoRow icon={List} label="Stage">
                  {leadData.leadStage
                    ? <span className="text-[11px] font-semibold rounded-full px-2.5 py-0.5 border whitespace-nowrap"
                        style={pillStyle(STAGE_TOKENS, leadData.leadStage)}>
                        {leadData.leadStage}
                      </span>
                    : <span className="text-xs text-muted-foreground">—</span>
                  }
                </InfoRow>

                <InfoRow icon={Clock} label="Queue">
                  {leadData.queueStatus
                    ? <span className="text-[11px] font-semibold rounded-full px-2.5 py-0.5 border capitalize whitespace-nowrap"
                        style={pillStyle(QUEUE_TOKENS, leadData.queueStatus)}>
                        {leadData.queueStatus}
                      </span>
                    : <span className="text-xs text-muted-foreground">—</span>
                  }
                </InfoRow>

                <InfoRow icon={Target} label="Outcome">
                  {leadData.finalOutcome
                    ? <OutcomeBadge value={leadData.finalOutcome} outcomes={outcomes} />
                    : <span className="text-xs text-muted-foreground">Not set yet</span>
                  }
                </InfoRow>

                {/* Flags that change what happens next, so they sit apart. */}
                {leadData.finalOutcome && outcomes.find(o =>
                  (o.displayName === leadData.finalOutcome || o.internalName === leadData.finalOutcome) && o.requiresFollowUp
                ) && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-warning/10 border-warning/30">
                    <CalendarClock className="h-3.5 w-3.5 shrink-0 text-warning" />
                    <span className="text-xs font-semibold text-warning">Follow-up required</span>
                  </div>
                )}

                {leadData.isDnd && (
                  <div className="flex items-start gap-2 px-3 py-2 rounded-lg border bg-destructive/10 border-destructive/25">
                    <Ban className="h-3.5 w-3.5 shrink-0 mt-px text-destructive" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-destructive">Do Not Call</p>
                      <p className="text-[11px] text-destructive/80 leading-relaxed">
                        Campaigns and workflows will skip this number.
                      </p>
                    </div>
                  </div>
                )}

                {/* ── Calling activity ── */}
                {(leadData.totalAttempts > 0 || leadData.lastAttemptTime || leadData.nextCallTime) && (
                  <div className="pt-3.5 border-t border-hairline space-y-2.5">
                    <GroupLabel>Calling activity</GroupLabel>
                    {leadData.totalAttempts > 0 && (
                      <InfoRow label="Attempts">
                        <span className="text-sm font-semibold text-foreground tabular-nums">
                          {leadData.totalAttempts}
                        </span>
                      </InfoRow>
                    )}
                    {leadData.lastAttemptTime && (
                      <InfoRow label="Last attempt">
                        <span className="text-xs font-medium text-foreground tabular-nums">
                          {format(new Date(leadData.lastAttemptTime), "d MMM, h:mm a")}
                        </span>
                      </InfoRow>
                    )}
                    {leadData.nextCallTime && (
                      <InfoRow label="Next call">
                        <span className="text-xs font-medium text-foreground tabular-nums">
                          {format(new Date(leadData.nextCallTime), "d MMM, h:mm a")}
                        </span>
                      </InfoRow>
                    )}
                  </div>
                )}

                {/* ── Record ── */}
                {leadData.leadId && (
                  <div className="pt-3.5 border-t border-hairline space-y-2.5">
                    <GroupLabel>Record</GroupLabel>
                    <InfoRow icon={Hash} label="Lead ID">
                      <span className="text-[11px] font-mono text-muted-foreground">{leadData.leadId}</span>
                    </InfoRow>
                  </div>
                )}
              </div>
            </SectionCard>

            {/* ── Booking Details ── */}
            {leadData.lastBookingDetails && (
              <SectionCard delay={150}>
                <SectionHeader icon={Calendar} title="Booking Details" />
                <div className="p-5 space-y-3">
                  {leadData.lastBookingDetails.eventDateTime && (
                    <div className="rounded-lg border border-border/50 bg-muted/20 px-4 py-3">
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">
                        Event Date & Time
                      </p>
                      <p className="text-sm font-semibold text-foreground">
                        {format(new Date(leadData.lastBookingDetails.eventDateTime), "d MMM yyyy")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {format(new Date(leadData.lastBookingDetails.eventDateTime), "h:mm a")}
                      </p>
                    </div>
                  )}

                  {leadData.lastBookingDetails.outcomeInternalName && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Outcome</span>
                      <OutcomeBadge value={leadData.lastBookingDetails.outcomeInternalName} outcomes={outcomes} />
                    </div>
                  )}

                  {leadData.lastBookingDetails.structuredData &&
                   Object.keys(leadData.lastBookingDetails.structuredData).length > 0 && (
                    <div className="pt-3 border-t border-border/50 space-y-2">
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                        Booking Info
                      </p>
                      {Object.entries(leadData.lastBookingDetails.structuredData)
                        .filter(([, v]) => v != null && v !== "")
                        .map(([key, value]) => {
                          let displayValue = value;
                          if (/datetime|date|time/i.test(key)) {
                            try {
                              const d = new Date(value);
                              if (!isNaN(d)) displayValue = format(d, "d MMM yyyy, h:mm a");
                            } catch (_) {}
                          }
                          const label = key.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
                          return (
                            <div key={key} className="flex items-start justify-between gap-2 text-xs">
                              <span className="text-muted-foreground shrink-0">{label}</span>
                              <span className="text-foreground font-medium text-right break-words max-w-[55%]">
                                {String(displayValue)}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  )}

                  {leadData.lastBookingDetails.eventId && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5 mt-1"
                      onClick={() => router.push("/dashboard/calendar")}
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      View in Calendar
                    </Button>
                  )}
                </div>
              </SectionCard>
            )}

            {/* ── BANT Score ── */}
            {bantEntries && (
              <SectionCard delay={200}>
                <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 bg-muted">
                      <BarChart2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <p className="text-sm font-semibold text-foreground">BANT Score</p>
                  </div>
                  {bantAvg != null && (
                    <span className="text-lg font-bold tabular-nums" style={{ color: bantBarColor(bantAvg) }}>
                      {bantAvg}%
                    </span>
                  )}
                </div>

                <div className="p-5 space-y-3.5">
                  {bantEntries.map(([key, value]) => (
                    <div key={key} className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-foreground">{key}</span>
                        <span className="text-xs font-semibold text-muted-foreground">{value || 0}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${value || 0}%`, backgroundColor: bantBarColor(value || 0) }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}

            {/* ── Custom Fields ── */}
            <div className="animate-fadeInUp" style={{ animationDelay: "250ms" }}>
              <CustomFieldsDisplay leadData={leadData} fieldSchema={fieldSchema} />
            </div>
          </div>

          {/* ── Right: Activity feed ─────────────────────────────────────── */}
          <div className="col-span-12 lg:col-span-8 xl:col-span-9">
            <LeadActivityFeed
              leadId={params.id}
              leadData={leadData}
              outcomes={outcomes}
              onRefresh={() => queryClient.invalidateQueries(["activityLogs", params.id, activeUserId, activeAgencyId])}
              activeUserId={activeUserId}
              activeAgencyId={activeAgencyId}
            />
          </div>
        </div>
      </div>

      <ActivityDetailModal
        activity={selectedActivity}
        isOpen={isActivityModalOpen}
        onClose={() => { setIsActivityModalOpen(false); setSelectedActivity(null); }}
        onResend={async () => {
          toast.success("Activity resent successfully");
          setIsActivityModalOpen(false);
          queryClient.invalidateQueries(["activityLogs", params.id, activeUserId, activeAgencyId]);
        }}
      />
    </div>
  );
};

export default LeadDetailsPage;
