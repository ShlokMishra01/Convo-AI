"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import api from "@/app/allutils/lib/api";
import { Button } from "@/components/ui/button";
import { SmartEmailComposer } from "@/components/SmartEmailComposer";
import { formatSegmentTimestamp, getConversationSummaryView } from "@/app/dashboard/conversations/conversationDisplay";
import { toast } from "sonner";
import {
  BarChart,
  Bar,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bot,
  Check,
  Clock3,
  Copy,
  FileText,
  Loader2,
  Mail,
  MessageSquare,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";

const PIE_COLORS = {
  positive: "#16a34a",
  neutral: "#64748b",
  negative: "#dc2626",
};

export function ConversationIntelligenceWorkspace({
  active,
  audioUrl,
  onDelete,
  onRetry,
  retrying,
}) {
  const client = useQueryClient();
  const audioRef = useRef(null);
  const [tab, setTab] = useState("overview");
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [highlightedStartMs, setHighlightedStartMs] = useState(null);
  const [selectedSignalCategory, setSelectedSignalCategory] = useState(null);
  const [selectedDimensionKey, setSelectedDimensionKey] = useState(null);
  const [chatInput, setChatInput] = useState("");
  const [lastFailedQuestion, setLastFailedQuestion] = useState("");
  const [showEmailComposer, setShowEmailComposer] = useState(false);

  const summaryView = useMemo(() => getConversationSummaryView(active), [active]);
  const status = active?.processingStatus;
  const analysis = active?.analysis;
  const sd = analysis?.structuredData || {};

  const { data: chatMessages = [], isLoading: chatLoading } = useQuery({
    queryKey: ["conversation-chat", active?._id],
    enabled: Boolean(active?._id),
    queryFn: async () => (await api.get(`/api/conversations/${active._id}/chat`)).data.data,
  });

  const chatMutation = useMutation({
    mutationFn: async (question) => (await api.post(`/api/conversations/${active._id}/chat`, { question })).data.data,
    onSuccess: () => {
      setChatInput("");
      setLastFailedQuestion("");
      client.invalidateQueries({ queryKey: ["conversation-chat", active._id] });
    },
    onError: (e, question) => {
      setLastFailedQuestion(question);
      toast.error(e?.response?.data?.message || "Could not get AI chat response");
    },
  });

  const reanalyzeMutation = useMutation({
    mutationFn: async () => (await api.post(`/api/conversations/${active._id}/reanalyze`)).data.data,
    onSuccess: (updated) => {
      client.setQueryData(["agent-conversation", active._id], updated);
      client.invalidateQueries({ queryKey: ["agent-conversations"] });
      toast.success(`Reanalyzed (v${updated.analysisVersion || 1})`);
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Reanalysis failed"),
  });

  const jumpToTimestamp = (startMs) => {
    if (startMs == null) return;
    setHighlightedStartMs(startMs);
    if (audioRef.current) {
      audioRef.current.currentTime = Math.max(0, Number(startMs) / 1000);
      audioRef.current.play().catch(() => {});
    }
    setTab("transcript");
  };

  const signalDist = summaryView.dashboardAnalytics?.signalDistribution || { hasEnoughData: false, totalSignals: 0, distribution: [] };
  const dimensions = summaryView.dashboardAnalytics?.dimensions || [];
  const scoredDimensions = dimensions.filter((d) => d.score !== null);
  const selectedSignalSlice = signalDist.distribution.find((d) => d.category === selectedSignalCategory) || null;
  const selectedDimension = dimensions.find((d) => d.key === selectedDimensionKey) || dimensions[0] || null;

  const durationText = active?.durationSeconds != null
    ? `${Math.floor(active.durationSeconds / 60)}m ${active.durationSeconds % 60}s`
    : "Duration unknown";

  const tabs = [
    ["overview", "Overview"],
    ["analytics", "Analytics"],
    ["transcript", "Transcript"],
    ["report", "Report"],
    ["chat", `AI Chat (${chatMessages.length})`],
    ["actions", "Actions"],
  ];

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 print:border-0 print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{active.title}</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wide">{status}</span>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">v{summaryView.analysisVersion}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {summaryView.customerName}{summaryView.customerCompany ? ` · ${summaryView.customerCompany}` : ""} · {active.sourceLabel} · {active.startedAt || active.createdAt ? new Date(active.startedAt || active.createdAt).toLocaleString() : "Date unknown"} · {durationText} · {summaryView.providerUsed}{summaryView.modelUsed ? ` (${summaryView.modelUsed})` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 print:hidden">
          {analysis && (
            <>
              <Button variant="outline" size="sm" onClick={() => reanalyzeMutation.mutate()} disabled={reanalyzeMutation.isPending}>
                {reanalyzeMutation.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
                Reanalyze
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 h-3.5 w-3.5" />Print / PDF
              </Button>
              <Button size="sm" onClick={() => { setTab("actions"); setShowEmailComposer(true); }}>
                <Mail className="mr-1.5 h-3.5 w-3.5" />Draft an Email
              </Button>
            </>
          )}
          <Button variant="ghost" size="icon" aria-label="Delete conversation" onClick={() => onDelete(active._id)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {["received", "processing"].includes(status) && (
        <div role="status" className="space-y-2 rounded-lg border bg-muted/30 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">
              <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
              {{
                received: "Upload received",
                validating_audio: "Validating audio",
                preparing_recording: "Preparing recording (16 kHz mono FLAC)",
                transcribing: active.audio?.transcriptionProgress?.totalChunks
                  ? `Transcribing chunk ${active.audio.transcriptionProgress.completedChunks}/${active.audio.transcriptionProgress.totalChunks}`
                  : "Transcribing audio",
                merging_transcript: "Merging transcript & deduplicating overlaps",
                analyzing: "Understanding conversation",
                generating_report: "Generating report",
                updating_dashboard: "Updating dashboard",
                preparing_actions: "Preparing actions",
              }[active.processingStage] || "Processing conversation"}
            </span>
            {active.audio?.originalName && (
              <span className="text-muted-foreground">
                {active.audio.originalName}
                {active.audio.sizeBytes ? ` · ${(active.audio.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : ""}
                {active.audio.durationSeconds ? ` · ${Math.floor(active.audio.durationSeconds / 60)}m ${Math.round(active.audio.durationSeconds % 60)}s` : ""}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              ["validating_audio", "Validate"],
              ["preparing_recording", "Prepare"],
              ["transcribing", "Transcribe"],
              ["merging_transcript", "Merge"],
              ["analyzing", "Understand"],
              ["generating_report", "Report"],
              ["updating_dashboard", "Dashboard"],
              ["preparing_actions", "Actions"],
            ].map(([stageKey, stageTitle]) => {
              const order = ["received", "validating_audio", "preparing_recording", "transcribing", "merging_transcript", "analyzing", "generating_report", "updating_dashboard", "preparing_actions", "completed"];
              const curIdx = order.indexOf(active.processingStage || "received");
              const stIdx = order.indexOf(stageKey);
              const done = curIdx > stIdx;
              const current = curIdx === stIdx;
              return (
                <span key={stageKey} className={`rounded px-2 py-0.5 text-[10px] ${done ? "bg-primary/20 text-primary" : current ? "bg-primary text-primary-foreground font-semibold" : "bg-muted text-muted-foreground"}`}>
                  {stageTitle}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {status === "failed" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <span>{active.processingError}</span>
          <Button size="sm" variant="outline" disabled={retrying} onClick={() => onRetry(active._id)}>
            {retrying && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}Retry processing
          </Button>
        </div>
      )}

      {audioUrl && (
        <div className="rounded-lg border bg-muted/20 p-3 print:hidden">
          <p className="mb-2 text-xs font-medium">Source recording · {active.audio?.originalName || "Audio recording"}</p>
          <audio ref={audioRef} controls preload="metadata" src={audioUrl} className="w-full" />
        </div>
      )}

      <nav aria-label="Conversation workspace sections" className="flex flex-wrap gap-1.5 border-b pb-3 print:hidden">
        {tabs.map(([key, label]) => (
          <Button key={key} size="sm" variant={tab === key ? "default" : "ghost"} onClick={() => setTab(key)}>
            {label}
          </Button>
        ))}
      </nav>

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["Intent / Disposition", sd.disposition?.value || "unknown"],
              ["Interest", sd.interestAssessment?.score != null ? `${sd.interestAssessment.score}/100 (${sd.interestAssessment.label})` : sd.interestAssessment?.label || "unknown"],
              ["Sentiment", sd.sentiment?.label || "unknown"],
              ["Buying stage", summaryView.buyingStage || "unknown"],
              ["Outcome", summaryView.outcome || "unknown"],
              ["Next step", summaryView.nextStep?.action || "None recorded"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border bg-muted/30 p-3">
                <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
                <p className="mt-1 line-clamp-2 text-xs font-semibold capitalize">{value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="text-sm font-semibold">Executive summary</h3>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-muted-foreground">
              {summaryView.summary || active.processingError || "Analysis will appear here."}
            </p>
          </div>

          {analysis && (
            <div className="grid gap-3 md:grid-cols-2">
              {[
                ["Intent", summaryView.meetingPurpose && summaryView.meetingPurpose !== "unknown" ? summaryView.meetingPurpose : sd.disposition?.reason || "Unknown", sd.disposition?.evidence],
                ["Interest", sd.interestAssessment?.label && sd.interestAssessment.label !== "unknown" ? `${sd.interestAssessment.label}${sd.interestAssessment.score != null ? ` (${sd.interestAssessment.score}/100 · uncalibrated AI assessment)` : ""}` : "Unknown", sd.interestAssessment?.evidence],
                ["Mood & sentiment", sd.sentiment?.label || "Unknown", sd.sentiment?.evidence],
                ["Requirements", Object.entries(sd.requirements || {}).filter(([, v]) => Boolean(v)).map(([k, v]) => `${k}: ${v}`).join(" · ") || "None explicitly stated", null],
                ["Objections", summaryView.objections.map((o) => (typeof o === "string" ? o : o.objection)).join("; ") || "None identified", null],
                ["Opportunity", summaryView.opportunity && summaryView.opportunity !== "unknown" ? summaryView.opportunity : "Insufficient evidence", null],
                ["Risk", summaryView.risk && summaryView.risk !== "unknown" ? summaryView.risk : (summaryView.unresolvedMatters.map((u) => (typeof u === "string" ? u : u.item)).join("; ") || "None identified"), null],
                ["Recommended next step", summaryView.nextStep?.action || "None recorded", summaryView.nextStep?.evidence],
              ].map(([title, body, evidence]) => (
                <article key={title} className="rounded-lg border p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
                  <p className="mt-1 text-sm">{body}</p>
                  {evidence && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11px] text-primary">Supporting evidence</summary>
                      <p className="mt-1 text-xs italic text-muted-foreground">“{evidence}”</p>
                    </details>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "analytics" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <article className="space-y-3 rounded-lg border p-4">
              <div>
                <h3 className="text-sm font-semibold">Customer signal distribution</h3>
                <p className="text-xs text-muted-foreground">Derived from validated transcript signals (not conversion probability). Click a slice to inspect quotes.</p>
              </div>
              {signalDist.hasEnoughData ? (
                <>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={signalDist.distribution.filter((d) => d.count > 0)}
                          dataKey="count"
                          nameKey="label"
                          innerRadius={48}
                          outerRadius={82}
                          onClick={(entry) => setSelectedSignalCategory(entry.category)}
                        >
                          {signalDist.distribution.filter((d) => d.count > 0).map((entry) => (
                            <Cell key={entry.category} fill={PIE_COLORS[entry.category] || "#64748b"} className="cursor-pointer" />
                          ))}
                        </Pie>
                        <RechartsTooltip formatter={(value, name) => [`${value} signals`, name]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {signalDist.distribution.map((d) => (
                      <Button
                        key={d.category}
                        size="sm"
                        variant={selectedSignalCategory === d.category ? "default" : "outline"}
                        onClick={() => setSelectedSignalCategory(d.category)}
                      >
                        {d.label}: {d.count} ({d.percentage}%)
                      </Button>
                    ))}
                  </div>
                  {selectedSignalSlice && (
                    <div className="rounded-md bg-muted/40 p-3 text-xs">
                      <p className="font-semibold">{selectedSignalSlice.label} — {selectedSignalSlice.description}</p>
                      {selectedSignalSlice.items.length ? (
                        <ul className="mt-2 space-y-1.5">
                          {selectedSignalSlice.items.map((item, idx) => (
                            <li key={idx}>
                              {item.timestamp && <span className="mr-1.5 font-mono text-muted-foreground">[{item.timestamp}]</span>}
                              {item.speakerName && <strong className="mr-1">{item.speakerName}:</strong>}
                              “{item.statement}”
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-muted-foreground">No statements in this category.</p>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="rounded-md bg-muted/30 p-6 text-center text-xs text-muted-foreground">
                  Insufficient transcript evidence to plot signal distribution.
                </p>
              )}
            </article>

            <article className="space-y-3 rounded-lg border p-4">
              <div>
                <h3 className="text-sm font-semibold">Customer intelligence dimensions</h3>
                <p className="text-xs text-muted-foreground">AI-assessed evidence scores (unknown dimensions remain unrated rather than zero). Click a bar for details.</p>
              </div>
              {scoredDimensions.length > 0 ? (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={scoredDimensions} margin={{ left: 0, right: 12, top: 8, bottom: 8 }}>
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={50} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                      <RechartsTooltip />
                      <Bar dataKey="score" fill="#2563eb" radius={[4, 4, 0, 0]} className="cursor-pointer" onClick={(entry) => setSelectedDimensionKey(entry.key)} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="rounded-md bg-muted/30 p-6 text-center text-xs text-muted-foreground">
                  Insufficient evidence to score customer dimensions yet. Reanalyze a richer transcript to compute dimensions.
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {dimensions.map((d) => (
                  <Button
                    key={d.key}
                    size="sm"
                    variant={selectedDimension?.key === d.key ? "default" : "outline"}
                    onClick={() => setSelectedDimensionKey(d.key)}
                  >
                    {d.label}: {d.score !== null ? `${d.score}/100` : "Unknown"}
                  </Button>
                ))}
              </div>
              {selectedDimension && (
                <div className="rounded-md bg-muted/40 p-3 text-xs">
                  <p className="font-semibold">
                    {selectedDimension.label}: {selectedDimension.score !== null ? `${selectedDimension.score}/100` : "Unknown"}
                    {selectedDimension.confidence != null ? ` · Confidence: ${Math.round(selectedDimension.confidence * 100)}%` : ""}
                    {` · Evidence statements: ${selectedDimension.evidenceCoverage}`}
                  </p>
                  <p className="mt-1 text-muted-foreground">{selectedDimension.explanation}</p>
                  {selectedDimension.supportingStatements?.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {selectedDimension.supportingStatements.map((s, idx) => (
                        <li key={idx}>
                          {s.timestamp && <span className="mr-1 font-mono text-muted-foreground">[{s.timestamp}]</span>}
                          {s.speakerName && <strong className="mr-1">{s.speakerName}:</strong>}
                          “{s.quote}”
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </article>
          </div>

          <article className="space-y-3 rounded-lg border p-4">
            <h3 className="text-sm font-semibold">Interactive conversation timeline</h3>
            {Array.isArray(sd.engagementTimeline) && sd.engagementTimeline.length > 0 ? (
              <div className="space-y-2">
                {sd.engagementTimeline.map((item, idx) => (
                  <button
                    key={`${item.startMs}-${idx}`}
                    type="button"
                    onClick={() => jumpToTimestamp(item.startMs)}
                    className="block w-full rounded-md border-l-2 border-primary/50 bg-muted/20 p-2.5 text-left text-xs hover:bg-muted/50"
                  >
                    <span className="font-mono font-semibold text-primary">
                      {item.startMs != null ? formatSegmentTimestamp(item.startMs) : "--:--"}
                    </span>
                    <span className="mx-2 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase">{item.signal || "signal"}</span>
                    <span className="text-muted-foreground">“{item.evidence}”</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No timestamped timeline events were extracted for this conversation.</p>
            )}
          </article>
        </div>
      )}

      {tab === "transcript" && (
        <div className="space-y-3">
          <input
            type="search"
            aria-label="Search transcript"
            value={transcriptSearch}
            onChange={(e) => setTranscriptSearch(e.target.value)}
            placeholder="Search transcript…"
            className="w-full rounded-md border bg-background px-3 py-2 text-xs"
          />
          {active.segments?.length ? (
            <div className="max-h-[480px] space-y-1.5 overflow-y-auto rounded-md bg-muted/30 p-3">
              {active.segments
                .filter((segment) => !transcriptSearch || segment.text.toLowerCase().includes(transcriptSearch.toLowerCase()))
                .map((segment, index) => {
                  const isHighlighted = highlightedStartMs != null && segment.startMs === highlightedStartMs;
                  return (
                    <p
                      key={`${segment.startMs}-${index}`}
                      onClick={() => segment.startMs != null && jumpToTimestamp(segment.startMs)}
                      className={`cursor-pointer rounded px-2 py-1 text-xs ${isHighlighted ? "bg-primary/15 ring-1 ring-primary" : "hover:bg-muted/60"}`}
                    >
                      <span className="mr-2 font-mono text-muted-foreground">{formatSegmentTimestamp(segment.startMs)}</span>
                      {segment.speakerName && <strong className="mr-1">{segment.speakerName}:</strong>}
                      {segment.text}
                    </p>
                  );
                })}
            </div>
          ) : (
            <p className="max-h-[480px] overflow-y-auto whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-xs">
              {active.transcript
                ? active.transcript.split("\n").filter((line) => !transcriptSearch || line.toLowerCase().includes(transcriptSearch.toLowerCase())).join("\n")
                : "Transcript pending transcription."}
            </p>
          )}
        </div>
      )}

      {tab === "report" && (
        <div className="space-y-4">
          <div className="rounded-lg border p-4">
            <h3 className="text-sm font-semibold">Executive summary</h3>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-muted-foreground">{summaryView.summary || "No summary generated yet."}</p>
          </div>
          {summaryView.detailedSummary && (
            <details open className="rounded-lg border bg-muted/20 p-4">
              <summary className="cursor-pointer text-sm font-semibold">Detailed conversation report</summary>
              <div className="mt-3 space-y-3 text-sm text-muted-foreground">
                <p className="whitespace-pre-wrap">{summaryView.detailedSummary}</p>
                {summaryView.participantSummaries.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-foreground">Participants</p>
                    <ul className="mt-1 space-y-1 text-xs">
                      {summaryView.participantSummaries.map((p, idx) => (
                        <li key={idx}><strong>{p.participant}</strong>: {p.discussed}{p.wanted && p.wanted !== "unknown" ? ` · Wanted: ${p.wanted}` : ""}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>
          )}
          {summaryView.analysisHistory.length > 0 && (
            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer text-xs font-semibold">Previous analysis versions ({summaryView.analysisHistory.length})</summary>
              <div className="mt-2 space-y-2 text-xs text-muted-foreground">
                {summaryView.analysisHistory.map((h, idx) => (
                  <div key={idx} className="rounded bg-muted/30 p-2">
                    <p className="font-medium text-foreground">Version {h.version} · {h.providerUsed} {h.modelUsed ? `(${h.modelUsed})` : ""} · {h.analyzedAt ? new Date(h.analyzedAt).toLocaleString() : ""}</p>
                    <p className="mt-1">{h.analysis?.summary}</p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      {tab === "chat" && (
        <div className="space-y-3">
          <div className="rounded-md bg-muted/30 p-2.5 text-xs text-muted-foreground">
            <Bot className="mr-1.5 inline h-3.5 w-3.5 text-primary" />
            Ask any open-ended question about <strong>{active.title}</strong>. Answers are grounded in the full transcript, analysis, contact history, and actions.
          </div>
          <div className="max-h-96 space-y-3 overflow-y-auto rounded-lg border p-3">
            {chatLoading ? (
              <p className="text-xs text-muted-foreground">Loading chat history…</p>
            ) : chatMessages.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No questions yet. Ask about requirements, pricing, objections, commitments, or next steps.</p>
            ) : (
              chatMessages.map((msg, idx) => (
                <div key={msg._id || idx} className={`rounded-lg p-3 text-xs ${msg.role === "user" ? "ml-8 bg-primary/10" : "mr-4 border bg-muted/20"}`}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-semibold uppercase tracking-wide">{msg.role === "user" ? "You" : `Assistant (${msg.providerUsed || "ai"})`}</span>
                    {msg.role === "assistant" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => { navigator.clipboard.writeText(msg.content); toast.success("Copied response"); }}
                      >
                        <Copy className="mr-1 h-3 w-3" />Copy
                      </Button>
                    )}
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  {Array.isArray(msg.citations) && msg.citations.length > 0 && (
                    <div className="mt-2 space-y-1 border-t pt-2 text-[11px] text-muted-foreground">
                      <p className="font-medium text-foreground">Supporting quotes:</p>
                      {msg.citations.map((c, cIdx) => (
                        <p key={cIdx}>
                          {c.timestamp && <span className="mr-1 font-mono">[{c.timestamp}]</span>}
                          {c.speakerName && <strong className="mr-1">{c.speakerName}:</strong>}
                          “{c.quote}”
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          {lastFailedQuestion && (
            <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
              <span>Failed to get answer for: “{lastFailedQuestion}”</span>
              <Button size="sm" variant="outline" onClick={() => chatMutation.mutate(lastFailedQuestion)}>Retry</Button>
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim() || chatMutation.isPending) return;
              chatMutation.mutate(chatInput.trim());
            }}
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask anything about this conversation…"
              className="flex-1 rounded-md border bg-background px-3 py-2 text-xs"
            />
            <Button type="submit" size="sm" disabled={!chatInput.trim() || chatMutation.isPending}>
              {chatMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        </div>
      )}

      {tab === "actions" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Manage tasks, follow-ups, and personalized email drafts for this conversation.</p>
            <Button size="sm" variant={showEmailComposer ? "outline" : "default"} onClick={() => setShowEmailComposer((v) => !v)}>
              <Mail className="mr-1.5 h-3.5 w-3.5" />{showEmailComposer ? "Hide Email Composer" : "Draft an Email"}
            </Button>
          </div>
          {showEmailComposer && (
            <SmartEmailComposer
              initialContactId={active.contactId || ""}
              initialConversationId={active._id}
            />
          )}
          <ActionPanel conversationId={active._id} conversationStatus={status} />
        </div>
      )}
    </section>
  );
}

function ActionPanel({ conversationId, conversationStatus }) {
  const [editing, setEditing] = useState({});
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: ["agent-actions", conversationId],
    queryFn: async () => (await api.get("/api/conversations/actions")).data.data,
    refetchInterval: ["received", "processing"].includes(conversationStatus) ? 1200 : false,
  });
  const update = useMutation({
    mutationFn: async ({ id, status, payload }) => (await api.patch(`/api/conversations/actions/${id}`, { status, payload })).data,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["agent-actions"] });
      client.invalidateQueries({ queryKey: ["agent-conversations"] });
      toast.success("Action updated");
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Action could not be updated"),
  });
  const actions = (data || []).filter((item) => item.conversationId === conversationId);
  return (
    <article className="rounded-xl border bg-card">
      <div className="border-b p-4">
        <h3 className="font-semibold">Next actions</h3>
        <p className="mt-1 text-xs text-muted-foreground">Tasks stay internal. External actions use the Action Center for sending, calendar handoff, and confirmation.</p>
      </div>
      {actions.length ? (
        <div className="divide-y">
          {actions.map((item) => {
            const fields = item.type === "draft_email" ? ["to", "subject", "text"] : ["startAt", "durationMinutes", "attendees"];
            const draft = editing[item._id] || item.payload || {};
            return (
              <div key={item._id} className="space-y-2 p-4">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 rounded bg-muted p-1.5">{item.status === "pending_approval" ? <ShieldCheck className="h-4 w-4" /> : <Clock3 className="h-4 w-4" />}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium">{item.title}</p>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{item.status.replaceAll("_", " ")}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
                    {item.evidence && <p className="mt-1 text-xs italic text-muted-foreground">“{item.evidence}”</p>}
                  </div>
                </div>
                {item.requiresApproval && ["pending_approval", "approved"].includes(item.status) && (
                  <div className="ml-9 grid gap-2 sm:grid-cols-2">
                    {fields.map((field) => (
                      <label key={field} className={`space-y-1 text-xs ${["text", "attendees"].includes(field) ? "sm:col-span-2" : ""}`}>
                        <span className="font-medium capitalize">{field === "to" ? "Recipient email" : field.replace(/[A-Z]/g, " $&")}</span>
                        {["text", "attendees"].includes(field) ? (
                          <textarea
                            rows={field === "text" ? 3 : 1}
                            value={Array.isArray(draft[field]) ? draft[field].join(", ") : draft[field] || ""}
                            onChange={(e) => setEditing((current) => ({ ...current, [item._id]: { ...draft, [field]: field === "attendees" ? e.target.value.split(",").map((v) => v.trim()).filter(Boolean) : e.target.value } }))}
                            className="w-full rounded-md border bg-background px-2 py-1.5"
                          />
                        ) : (
                          <input
                            type={field === "startAt" ? "datetime-local" : field === "durationMinutes" ? "number" : "text"}
                            value={draft[field] || ""}
                            onChange={(e) => setEditing((current) => ({ ...current, [item._id]: { ...draft, [field]: field === "durationMinutes" ? Number(e.target.value) : e.target.value } }))}
                            className="w-full rounded-md border bg-background px-2 py-1.5"
                          />
                        )}
                      </label>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pl-9">
                  {item.status === "open" && <Button size="sm" variant="outline" onClick={() => update.mutate({ id: item._id, status: "completed" })}><Check className="mr-1 h-3 w-3" />Complete task</Button>}
                  {item.requiresApproval && ["pending_approval", "approved"].includes(item.status) && <Button size="sm" variant="outline" onClick={() => update.mutate({ id: item._id, payload: draft })}>Save proposal</Button>}
                  {item.status === "pending_approval" && (
                    <>
                      <Button size="sm" onClick={() => update.mutate({ id: item._id, status: "approved" })}>Approve</Button>
                      <Button size="sm" variant="outline" onClick={() => update.mutate({ id: item._id, status: "rejected" })}>Reject</Button>
                    </>
                  )}
                  {item.status === "approved" && ["draft_email", "calendar_event"].includes(item.type) && <Button asChild size="sm" variant="outline"><Link href="/dashboard/actions">Manage in Action Center</Link></Button>}
                  {item.status === "awaiting_external_confirmation" && <Button size="sm" onClick={() => update.mutate({ id: item._id, status: "confirm_external" })}>Confirm external completion</Button>}
                  {item.status === "failed" && item.approvedAt && ["draft_email", "calendar_event"].includes(item.type) && <Button size="sm" onClick={() => update.mutate({ id: item._id, status: "retry" })}>Retry approved action</Button>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="p-5 text-sm text-muted-foreground">No follow-up actions were detected.</p>
      )}
    </article>
  );
}
