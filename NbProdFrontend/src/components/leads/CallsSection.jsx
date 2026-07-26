"use client";
import React, { useState, useMemo } from "react";
import { OutcomeBadge } from "@/components/ui/outcome-badge";
import {
  PhoneCall,
  ChevronDown,
  ChevronUp,
  Clock,
  Mic,
  FileText,
  MessageSquare,
  BarChart3,
  Database,
  Play,
  Volume2,
  TrendingUp,
  TrendingDown,
  Minus,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  CalendarClock,
  Bot,
  User,
} from "lucide-react";
import { format } from "date-fns";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useQuery } from "@tanstack/react-query";

/* ─── tab definitions ───────────────────────────────────────────────────── */
const CALL_TABS = [
  { id: "recording", label: "Recording", icon: Mic },
  { id: "summary",   label: "Summary",   icon: FileText },
  { id: "transcript",label: "Transcript",icon: MessageSquare },
  { id: "structuredData", label: "Structured Data", icon: Database },
  { id: "analysis",  label: "AI Analysis", icon: BarChart3 },
];

/* ─── sentiment / intent configs ───────────────────────────────────────── */
// Sentiment and intent are functional state — driven off the state tokens.
// Both always render their label, so state is never conveyed by color alone.
const SENTIMENT = {
  positive: { label: "Positive", Icon: TrendingUp,  token: "success" },
  neutral:  { label: "Neutral",  Icon: Minus,       token: "muted-foreground" },
  negative: { label: "Negative", Icon: TrendingDown, token: "destructive" },
};
const INTENT = {
  high:   { label: "High",   pct: 100, token: "success" },
  medium: { label: "Medium", pct: 60,  token: "warning" },
  low:    { label: "Low",    pct: 28,  token: "destructive" },
};

/* ─── helpers ───────────────────────────────────────────────────────────── */
function fmtDuration(s) {
  if (!s) return null;
  const m = Math.floor(s / 60), sec = Math.round(s % 60);
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}

function fmtStructValue(key, value) {
  if (value == null || value === "") return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString();
  if (/datetime|date|time/i.test(key)) {
    try { const d = new Date(value); if (!isNaN(d)) return format(d, "d MMM yyyy, h:mm a"); } catch (_) {}
  }
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

/* ─── RECORDING TAB ─────────────────────────────────────────────────────── */
function RecordingTab({ call, recordingUrls, loadingRecordings, fetchRecording }) {
  const url = recordingUrls[call.callId] || call.recordingUrl;
  const loading = loadingRecordings[call.callId];

  if (url) return (
    <div className="py-5">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5">
        <Volume2 className="h-3 w-3" /> Call Recording
      </p>
      <audio controls className="w-full rounded-xl" preload="none" style={{ height: 44 }}>
        <source src={url} type="audio/mpeg" />
        <source src={url} type="audio/wav" />
      </audio>
    </div>
  );

  if (loading) return (
    <div className="py-10 flex flex-col items-center gap-3">
      <div className="w-10 h-10 rounded-full bg-primary/8 flex items-center justify-center">
        <Loader2 className="h-5 w-5 text-primary animate-spin" />
      </div>
      <p className="text-sm text-muted-foreground">Loading recording…</p>
    </div>
  );

  return (
    <div className="py-10 flex flex-col items-center gap-4">
      <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center">
        <Mic className="h-6 w-6 text-muted-foreground" />
      </div>
      {call.callId ? (
        <button
          onClick={() => fetchRecording(call.callId)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold
                     bg-primary text-primary-foreground hover:bg-primary/90 transition-all
                     shadow-sm hover:shadow-md active:scale-95"
        >
          <Play className="h-4 w-4" /> Load Recording
        </button>
      ) : (
        <p className="text-sm text-muted-foreground">No recording available.</p>
      )}
    </div>
  );
}

/* ─── SUMMARY TAB ───────────────────────────────────────────────────────── */
function SummaryTab({ call }) {
  const summary = call.summary;
  if (!summary) return (
    <EmptyState icon={FileText} title="No summary yet" sub="Generated automatically after call analysis completes." />
  );

  return (
    <div className="py-5 space-y-3">
      <SectionLabel icon={Sparkles} label="AI-Generated Summary" />
      <div className="relative rounded-2xl border border-border bg-gradient-to-br from-background to-muted/30 p-4">
        <div className="absolute top-3 left-3 w-1 h-[calc(100%-24px)] rounded-full bg-primary/30" />
        <p className="pl-4 text-sm text-foreground leading-relaxed">{summary}</p>
      </div>
    </div>
  );
}

/* ─── TRANSCRIPT TAB ─────────────────────────────────────────────────────── */
function TranscriptTab({ call }) {
  const raw = call.transcript;
  if (!raw) return (
    <EmptyState icon={MessageSquare} title="No transcript" sub="Transcript is recorded for connected calls." />
  );

  const lines = Array.isArray(raw)
    ? raw.map(l => ({ role: (l.role || "").toLowerCase(), text: l.text || l.message || "" }))
    : typeof raw === "string"
    ? raw.split(/\n/).map(l => {
        const m = l.match(/^(assistant|user|bot):\s*(.*)/i);
        return m ? { role: m[1].toLowerCase(), text: m[2] } : { role: "unknown", text: l };
      }).filter(l => l.text.trim())
    : [];

  if (!lines.length) return (
    <EmptyState icon={MessageSquare} title="No transcript" sub="Transcript is recorded for connected calls." />
  );

  return (
    <div className="py-4">
      <SectionLabel icon={MessageSquare} label="Conversation" />
      <div className="mt-3 space-y-3 max-h-72 overflow-y-auto pr-1">
        {lines.map((line, i) => {
          const isBot  = line.role === "assistant" || line.role === "bot";
          const isUser = line.role === "user";
          return (
            <div key={i} className={`flex gap-2.5 ${isUser ? "flex-row-reverse" : ""}`}>
              {/* Avatar */}
              <div className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold mt-0.5
                ${isBot  ? "bg-primary/15 text-primary" : ""}
                ${isUser ? "bg-secondary text-secondary-foreground" : ""}
                ${!isBot && !isUser ? "bg-muted text-muted-foreground" : ""}
              `}>
                {isBot  ? <Bot  className="h-3.5 w-3.5" /> : null}
                {isUser ? <User className="h-3.5 w-3.5" /> : null}
                {!isBot && !isUser ? "?" : null}
              </div>

              {/* Bubble */}
              <div className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed
                ${isBot  ? "bg-muted/60 text-foreground rounded-tl-md" : ""}
                ${isUser ? "bg-primary/10 text-foreground rounded-tr-md" : ""}
                ${!isBot && !isUser ? "bg-muted text-muted-foreground" : ""}
              `}>
                {line.text}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── STRUCTURED DATA TAB ────────────────────────────────────────────────── */
function StructuredDataTab({ call, fieldDisplayMap }) {
  const raw = call.callStats?.structuredData || call.data?.structuredData || null;
  const entries = raw ? Object.entries(raw).filter(([, v]) => v != null && v !== "") : [];

  if (!entries.length) return (
    <EmptyState icon={Database}
      title="No structured data collected"
      sub="Configure a Structured Data Schema on this voice agent to collect information during calls." />
  );

  return (
    <div className="py-4">
      <SectionLabel icon={Database} label={`${entries.length} field${entries.length !== 1 ? "s" : ""} collected`} />
      <div className="mt-3 grid gap-2">
        {entries.map(([key, value]) => {
          const formatted = fmtStructValue(key, value);
          if (!formatted) return null;
          const label = fieldDisplayMap[key] || key.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
          const isLong = typeof formatted === "string" && formatted.length > 80;

          return (
            <div key={key} className="grid grid-cols-[140px_1fr] gap-3 items-start
                                      rounded-xl border border-border/60 bg-muted/20 px-4 py-3
                                      hover:bg-muted/40 transition-colors">
              <div>
                <p className="text-xs font-semibold text-foreground">{label}</p>
                <p className="text-[10px] font-mono text-muted-foreground mt-0.5">{key}</p>
              </div>
              <div className="min-w-0">
                {isLong ? (
                  <details className="group">
                    <summary className="text-sm text-foreground list-none cursor-pointer line-clamp-2">
                      {formatted.substring(0, 80)}…
                      <span className="ml-1 text-primary text-xs group-open:hidden">more</span>
                    </summary>
                    <pre className="mt-2 text-xs bg-card rounded-lg border border-border p-2.5 overflow-auto max-h-32 whitespace-pre-wrap">
                      {formatted}
                    </pre>
                  </details>
                ) : (
                  <p className="text-sm text-foreground break-words">{formatted}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── AI ANALYSIS TAB ────────────────────────────────────────────────────── */
function AnalysisTab({ call }) {
  const analysis = call.analysis || call.callStats?.analysis;
  const isEmpty = !analysis || !Object.keys(analysis).length;

  if (isEmpty) return (
    <EmptyState icon={BarChart3}
      title="No AI analysis yet"
      sub="Analysis is generated after a connected call is processed." />
  );

  const sentKey = (analysis.sentiment || "neutral").toLowerCase();
  const intentKey = (analysis.buyerIntent || "medium").toLowerCase();
  const sent   = SENTIMENT[sentKey]  || SENTIMENT.neutral;
  const intent = INTENT[intentKey]   || INTENT.medium;
  const SentIcon = sent.Icon;

  const keyPoints = Array.isArray(analysis.keyPoints) ? analysis.keyPoints : [];
  const concerns  = Array.isArray(analysis.concerns)  ? analysis.concerns  : [];
  const nextSteps = analysis.nextSteps || "";

  return (
    <div className="py-4 space-y-5">

      {/* ── Metric cards ── */}
      <div className="grid grid-cols-2 gap-3">
        {/* Sentiment */}
        <div className="rounded-2xl border p-4 transition-all hover:shadow-sm"
          style={{ background: `hsl(var(--${sent.token}) / 0.08)`, borderColor: `hsl(var(--${sent.token}) / 0.35)` }}>
          <p className="text-[10px] font-semibold uppercase tracking-widest mb-2"
            style={{ color: `hsl(var(--${sent.token}))`, opacity: 0.7 }}>
            Sentiment
          </p>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: `hsl(var(--${sent.token}) / 0.15)` }}>
              <SentIcon className="h-4 w-4" style={{ color: `hsl(var(--${sent.token}))` }} />
            </div>
            <span className="text-base font-bold" style={{ color: `hsl(var(--${sent.token}))` }}>{sent.label}</span>
          </div>
        </div>

        {/* Buyer Intent */}
        <div className="rounded-2xl border p-4 transition-all hover:shadow-sm"
          style={{ background: `hsl(var(--${intent.token}) / 0.08)`, borderColor: `hsl(var(--${intent.token}) / 0.35)` }}>
          <p className="text-[10px] font-semibold uppercase tracking-widest mb-2"
            style={{ color: `hsl(var(--${intent.token}))`, opacity: 0.7 }}>
            Buyer Intent
          </p>
          <p className="text-base font-bold mb-2" style={{ color: `hsl(var(--${intent.token}))` }}>{intent.label}</p>
          <div className="h-2 rounded-full overflow-hidden bg-muted">
            <div className="h-full rounded-full transition-all duration-700"
              style={{ width: `${intent.pct}%`, background: `hsl(var(--${intent.token}))` }} />
          </div>
        </div>
      </div>

      {/* ── Key Points ── */}
      {keyPoints.length > 0 && (
        <div className="space-y-2.5">
          <SectionLabel icon={CheckCircle2} label="Key Points" iconClass="text-success" />
          <div className="space-y-2">
            {keyPoints.map((pt, i) => (
              <div key={i}
                className="flex items-start gap-3 rounded-xl border border-border/50 bg-card px-4 py-3
                           hover:bg-muted/30 transition-colors">
                <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary/15 text-primary
                                 text-[10px] font-bold flex items-center justify-center mt-0.5">
                  {i + 1}
                </span>
                <p className="text-sm text-foreground leading-relaxed">{pt}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Concerns ── */}
      {concerns.length > 0 && (
        <div className="space-y-2.5">
          <SectionLabel icon={AlertCircle} label="Concerns / Objections" iconClass="text-warning" />
          <div className="space-y-2">
            {concerns.map((c, i) => (
              <div key={i}
                className="flex items-start gap-3 rounded-xl border border-warning/35 bg-warning/10 px-4 py-3">
                <AlertCircle className="flex-shrink-0 h-4 w-4 text-warning mt-0.5" />
                <p className="text-sm text-foreground leading-relaxed">{c}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Next Steps ── */}
      {nextSteps && (
        <div className="space-y-2.5">
          <SectionLabel icon={ArrowRight} label="Recommended Next Step" iconClass="text-primary" />
          <div className="flex items-start gap-3 rounded-2xl border border-primary/20
                          bg-gradient-to-br from-primary/5 to-primary/10 px-4 py-3.5">
            <CalendarClock className="flex-shrink-0 h-4 w-4 text-primary mt-0.5" />
            <p className="text-sm text-foreground leading-relaxed">{nextSteps}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Shared micro-components ────────────────────────────────────────────── */
function EmptyState({ icon: Icon, title, sub }) {
  return (
    <div className="py-10 flex flex-col items-center gap-2 text-center">
      <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center mb-1">
        <Icon className="h-5 w-5 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium text-foreground/70">{title}</p>
      {sub && <p className="text-xs text-muted-foreground max-w-[240px] leading-relaxed">{sub}</p>}
    </div>
  );
}

function SectionLabel({ icon: Icon, label, iconClass = "text-muted-foreground" }) {
  return (
    <div className="flex items-center gap-1.5">
      <Icon className={`h-3.5 w-3.5 ${iconClass}`} />
      <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</p>
    </div>
  );
}

/* ─── MAIN COMPONENT ─────────────────────────────────────────────────────── */
const CallsSection = ({ leadId, calls = [], onRefresh, activeUserId, activeAgencyId, leadData, outcomes = [] }) => {
  const api = useApi();
  const [expandedCallId, setExpandedCallId]     = useState(null);
  const [activeCallTab, setActiveCallTab]        = useState("recording");
  const [recordingUrls, setRecordingUrls]        = useState({});
  const [loadingRecordings, setLoadingRecordings]= useState({});

  const categoryId = leadData?.category?._id || leadData?.category;
  const { data: structuredDataSchema } = useQuery({
    queryKey: ["structuredDataSchema", categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      if (!categoryId) return null;
      try { return (await api.get(`/api/structured-data-schema/category/${categoryId}`)).data; }
      catch { return null; }
    },
    enabled: !!categoryId,
  });

  const fieldDisplayMap = useMemo(() => {
    const map = {};
    (structuredDataSchema?.schema?.fields || []).forEach(f => { map[f.fieldName] = f.displayName; });
    map["call_later_datetime"]        = "Call Back Date & Time";
    map["call_later_time_expression"] = "Call Back Time Expression";
    map["call_later_time"]            = "Call Back Time (s)";
    return map;
  }, [structuredDataSchema]);

  const fetchRecording = async (callId) => {
    if (recordingUrls[callId] || loadingRecordings[callId]) return;
    try {
      setLoadingRecordings(p => ({ ...p, [callId]: true }));
      const res = await api.get(`/calls/${callId}/recording`);
      const url = res.data?.recording_url || res.data?.recordingUrl;
      if (url) setRecordingUrls(p => ({ ...p, [callId]: url }));
    } catch { /* silent */ }
    finally { setLoadingRecordings(p => ({ ...p, [callId]: false })); }
  };

  /* ── Empty state ── */
  if (!calls?.length) return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">Voice Agent Calls</h3>
      <div className="rounded-2xl border-2 border-dashed border-border/60 py-14 px-6 text-center bg-muted/10">
        <div className="w-16 h-16 rounded-2xl bg-muted border border-border/50 flex items-center justify-center mx-auto mb-4 shadow-inner">
          <PhoneCall className="h-7 w-7 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-semibold text-foreground/60 mb-1">No calls yet</p>
        <p className="text-xs text-muted-foreground">Outbound AI calls will appear here once processed.</p>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Section header */}
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold flex items-center gap-2">
          Voice Agent Calls
        </h3>
        <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full
                         bg-primary/10 text-primary font-semibold border border-primary/20">
          <PhoneCall className="h-3 w-3" />
          {calls.length}
        </span>
      </div>

      {/* Call cards */}
      <div className="space-y-2">
        {calls.map((call, index) => {
          const isExpanded = expandedCallId === call._id;
          const duration   = fmtDuration(call.duration);

          return (
            <div key={call._id}
              className="rounded-2xl border border-border/70 bg-card overflow-hidden
                         transition-all duration-200 hover:border-border hover:shadow-sm
                         data-[expanded=true]:shadow-md data-[expanded=true]:border-primary/30"
              data-expanded={isExpanded}
            >
              {/* ── Header button ── */}
              <button
                className="w-full text-left px-4 py-3.5 hover:bg-muted/20 transition-colors"
                onClick={() => {
                  setExpandedCallId(isExpanded ? null : call._id);
                  if (!isExpanded) setActiveCallTab("recording");
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">

                    {/* Phone icon bubble */}
                    <div className="flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center
                                    bg-primary/10 border border-primary/20">
                      <PhoneCall className="h-4.5 w-4.5 text-primary" style={{ width: 18, height: 18 }} />
                    </div>

                    {/* Meta */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-foreground">
                          {calls.length > 1 ? `Call #${calls.length - index}` : "AI Call"}
                        </span>

                        {call.outcome
                          ? <OutcomeBadge value={call.outcome} outcomes={outcomes} size="sm" />
                          : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold
                                             rounded-full px-2.5 py-0.5 bg-warning/10 text-warning
                                             border border-warning/35">
                              <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse" />
                              In Progress
                            </span>
                          )}

                        {call.nextAction && call.nextAction !== "complete" && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-muted
                                           text-muted-foreground border border-border/60 font-medium">
                            {call.nextAction}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 mt-0.5">
                        {duration && (
                          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Clock className="h-3 w-3" />{duration}
                          </span>
                        )}
                        {call.timestamp && (
                          <span className="text-[11px] text-muted-foreground">
                            {format(new Date(call.timestamp), "d MMM, h:mm a")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Chevron */}
                  <div className={`flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center
                                   transition-colors ${isExpanded ? "bg-primary/10" : "bg-muted/60"}`}>
                    {isExpanded
                      ? <ChevronUp   className="h-4 w-4 text-primary" />
                      : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                  </div>
                </div>
              </button>

              {/* ── Expanded panel ── */}
              {isExpanded && (
                <div className="border-t border-border/50 animate-fadeIn">

                  {/* Tab bar */}
                  <nav className="flex border-b border-border/50 bg-muted/20 px-2 gap-0.5 overflow-x-auto">
                    {CALL_TABS.map(tab => {
                      const Icon   = tab.icon;
                      const active = activeCallTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          onClick={e => { e.stopPropagation(); setActiveCallTab(tab.id); }}
                          className={`flex-shrink-0 flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold
                                      border-b-2 -mb-px transition-all rounded-t-lg
                                      ${active
                                        ? "border-primary text-primary bg-primary/5"
                                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                                      }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {tab.label}
                        </button>
                      );
                    })}
                  </nav>

                  {/* Tab content */}
                  <div className="px-4 pb-2 min-h-[110px]">
                    {activeCallTab === "recording"      && <RecordingTab      call={call} recordingUrls={recordingUrls} loadingRecordings={loadingRecordings} fetchRecording={fetchRecording} />}
                    {activeCallTab === "summary"        && <SummaryTab        call={call} />}
                    {activeCallTab === "transcript"     && <TranscriptTab     call={call} />}
                    {activeCallTab === "structuredData" && <StructuredDataTab call={call} fieldDisplayMap={fieldDisplayMap} />}
                    {activeCallTab === "analysis"       && <AnalysisTab       call={call} />}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CallsSection;
