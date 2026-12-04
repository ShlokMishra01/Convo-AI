"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/app/allutils/lib/api";
import { Button } from "@/components/ui/button";
import { ConversationIntelligenceWorkspace } from "@/components/ConversationIntelligenceWorkspace";
import { toast } from "sonner";
import { AudioLines, FileAudio, Loader2, MessageSquareText, ShieldCheck, Sparkles } from "lucide-react";

const MAX_AUDIO_MB = Number(process.env.NEXT_PUBLIC_MAX_AUDIO_MB) || 1024;
const MAX_AUDIO_BYTES = MAX_AUDIO_MB * 1024 * 1024;
const CHUNK_THRESHOLD_BYTES = 16 * 1024 * 1024;
const UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;

const demoTranscript = `Agent: Thanks for speaking with us today. What are you looking for?\nCustomer: I'm Maya Patel from Northwind Studio. We need a customer support platform for a team of twelve.\nAgent: When are you hoping to choose one?\nCustomer: Ideally by the end of next month. Please email me a short comparison and let's meet next Tuesday to review it.\nAgent: I will send the comparison and prepare a meeting invitation.`;

export default function ConversationsPage() {
  const client = useQueryClient();
  const [transcript, setTranscript] = useState("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [uploadPercent, setUploadPercent] = useState(null);
  const [uploadStatusText, setUploadStatusText] = useState("");
  const [activeUploadSessionId, setActiveUploadSessionId] = useState(null);
  const [uploadCancelled, setUploadCancelled] = useState(false);
  const [consent, setConsent] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const idParam = new URLSearchParams(window.location.search).get("id");
    if (idParam) setActiveId(idParam);
  }, []);

  const { data, isLoading, error } = useQuery({
    queryKey: ["agent-conversations"],
    queryFn: async () => (await api.get("/api/conversations")).data.data,
    refetchInterval: (query) => (query.state.data || []).some((item) => ["received", "processing"].includes(item.processingStatus)) ? 1500 : false,
  });
  const { data: active } = useQuery({
    queryKey: ["agent-conversation", activeId],
    enabled: !!activeId,
    queryFn: async () => (await api.get(`/api/conversations/${activeId}`)).data.data,
    refetchInterval: (query) => ["received", "processing"].includes(query.state.data?.processingStatus) ? 1200 : false,
  });
  const { data: audioBlob } = useQuery({
    queryKey: ["agent-conversation-audio", activeId],
    enabled: !!activeId && Number(active?.audio?.sizeBytes) > 0,
    queryFn: async () => (await api.get(`/api/conversations/${activeId}/audio`, { responseType: "blob" })).data,
  });
  const { data: workspaceAnalytics } = useQuery({
    queryKey: ["workspace-analytics", filter],
    queryFn: async () => (await api.get("/api/conversations/analytics")).data.data,
    refetchInterval: (query) => (data || []).some((item) => ["received", "processing"].includes(item.processingStatus)) ? 3000 : false,
  });

  const audioUrl = useMemo(() => (audioBlob ? URL.createObjectURL(audioBlob) : ""), [audioBlob]);
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  const importMutation = useMutation({
    mutationFn: async ({ demo = false } = {}) => {
      setUploadCancelled(false);
      if (file && !demo && file.size > CHUNK_THRESHOLD_BYTES) {
        setUploadPercent(0);
        setUploadStatusText("Initializing resumable upload…");
        const initRes = await api.post("/api/conversations/uploads/init", {
          originalName: file.name,
          mimeType: file.type,
          fileSize: file.size,
          chunkSize: UPLOAD_CHUNK_BYTES,
          title: title || file.name,
          source: "audio_upload",
          sourceLabel: "Audio upload",
          consentConfirmed: true,
        });
        if (initRes.data.duplicate && initRes.data.conversation) {
          return { data: initRes.data.conversation, duplicate: true };
        }
        const session = initRes.data.session;
        setActiveUploadSessionId(session._id);
        const receivedSet = new Set(session.receivedChunks || []);

        for (let i = 0; i < session.totalChunks; i += 1) {
          if (receivedSet.has(i)) continue;
          const start = i * session.chunkSize;
          const end = Math.min(file.size, start + session.chunkSize);
          const slice = file.slice(start, end);
          const form = new FormData();
          form.append("chunk", slice, `${file.name}.part${i}`);
          form.append("chunkIndex", String(i));

          let uploaded = false;
          for (let attempt = 1; attempt <= 3 && !uploaded; attempt += 1) {
            try {
              const chunkRes = await api.put(`/api/conversations/uploads/${session._id}/chunk`, form);
              setUploadPercent(chunkRes.data.data.progressPercent);
              setUploadStatusText(`Uploading chunk ${i + 1}/${session.totalChunks} (${(end / (1024 * 1024)).toFixed(1)} / ${(file.size / (1024 * 1024)).toFixed(1)} MB)`);
              uploaded = true;
            } catch (err) {
              if (attempt >= 3) throw err;
              await new Promise((r) => setTimeout(r, 1000 * attempt));
            }
          }
        }

        setUploadStatusText("Finalizing recording & starting transcription…");
        const completeRes = await api.post(`/api/conversations/uploads/${session._id}/complete`, {});
        setActiveUploadSessionId(null);
        return completeRes.data;
      }

      const body = new FormData();
      body.set("source", demo ? "demo" : file ? "audio_upload" : "transcript");
      body.set("sourceLabel", demo ? "Synthetic demo" : file ? "Audio upload" : "Transcript import");
      body.set("title", title || (demo ? "Sample discovery conversation" : "Imported conversation"));
      body.set("transcript", demo ? demoTranscript : transcript);
      body.set("consentConfirmed", "true");
      if (file && !demo) body.set("audio", file);
      setUploadPercent(file && !demo ? 0 : null);
      setUploadStatusText(file && !demo ? "Uploading audio…" : "Saving conversation…");
      const result = await api.post("/api/conversations", body, {
        onUploadProgress: file && !demo ? (event) => { if (event.total) setUploadPercent(Math.round((event.loaded * 100) / event.total)); } : undefined,
      });
      return result.data;
    },
    onSuccess: (result) => {
      setUploadPercent(null);
      setUploadStatusText("");
      setActiveUploadSessionId(null);
      client.invalidateQueries({ queryKey: ["agent-conversations"] });
      client.invalidateQueries({ queryKey: ["workspace-analytics"] });
      if (result.data?._id) {
        setActiveId(result.data._id);
        client.setQueryData(["agent-conversation", result.data._id], result.data);
      }
      setTranscript("");
      setFile(null);
      setConsent(false);
      setFileError("");
      toast.success(result.error ? "Conversation saved; processing failed. Review the error and retry." : result.processing ? "Upload received. Transcription and analysis started." : "Conversation analyzed");
    },
    onError: (e) => {
      setUploadPercent(null);
      setUploadStatusText("");
      if (!uploadCancelled) {
        const message = e?.response?.data?.message || "Conversation import failed";
        setFileError(message);
        toast.error(message);
      }
    },
  });

  const cancelActiveUpload = async () => {
    setUploadCancelled(true);
    if (activeUploadSessionId) {
      await api.delete(`/api/conversations/uploads/${activeUploadSessionId}`).catch(() => {});
      setActiveUploadSessionId(null);
    }
    setUploadPercent(null);
    setUploadStatusText("");
    toast.info("Upload cancelled");
  };

  const removeMutation = useMutation({
    mutationFn: async (id) => api.delete(`/api/conversations/${id}`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["agent-conversations"] });
      setActiveId(null);
      toast.success("Conversation and private audio deleted");
    },
  });

  const retryMutation = useMutation({
    mutationFn: async (id) => api.post(`/api/conversations/${id}/retry`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["agent-conversations"] });
      client.invalidateQueries({ queryKey: ["agent-conversation", activeId] });
      toast.success("Conversation processing retried");
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Retry failed"),
  });

  const conversations = data || [];
  const dispositionFor = (item) => item.analysis?.structuredData?.disposition?.value || "unknown";
  const visibleConversations = conversations.filter((item) =>
    filter === "all"
      ? true
      : filter === "processing"
        ? ["received", "processing"].includes(item.processingStatus)
        : filter === "failed"
          ? item.processingStatus === "failed"
          : filter === "no_answer"
            ? item.analysis?.structuredData?.connectionOutcome?.value === "no_answer"
            : dispositionFor(item) === filter
  );
  const wa = workspaceAnalytics || {};
  const dashboardStats = [
    { label: "Real conversations", value: wa.totalConversations ?? "—" },
    { label: "Interested", value: wa.interestedProspects ?? "—" },
    { label: "Exploring", value: wa.exploringProspects ?? "—" },
    { label: "Accepted", value: wa.acceptedOutcomes ?? "—" },
    { label: "Stalled", value: wa.stalledOpportunities ?? "—" },
    { label: "Rejected", value: wa.rejectedProspects ?? "—" },
    { label: "Follow-ups due", value: wa.followUpsDue ?? "—" },
    { label: "Overdue actions", value: wa.overdueActions ?? "—" },
  ];

  const formatDate = (value) => (value ? new Date(value).toLocaleString() : "Date not provided");

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-5 lg:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-primary" />
            <h1 className="text-2xl font-semibold">Conversations &amp; Intelligence</h1>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Upload recordings or transcripts to automatically transcribe, analyze customer intelligence, chat with context, and draft personalized follow-up emails.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => { setTranscript(demoTranscript); setTitle("Sample discovery conversation"); setConsent(true); importMutation.mutate({ demo: true }); }}
          disabled={importMutation.isPending}
        >
          <Sparkles className="mr-2 h-4 w-4" />Run sample
        </Button>
      </header>

      <section aria-label="Workspace analytics" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {dashboardStats.map((stat) => (
          <div key={stat.label} className="rounded-lg border bg-card p-3">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{stat.label}</p>
            <p className="mt-1 text-xl font-semibold">{stat.value}</p>
          </div>
        ))}
      </section>

      <div className="flex flex-wrap gap-2" aria-label="Conversation filters">
        {[["all", "All"], ["interested", "Interested"], ["accepted", "Accepted"], ["stalled", "Stalled"], ["rejected", "Rejected"], ["no_answer", "No answer"], ["processing", "Processing"], ["failed", "Failed"]].map(([value, label]) => (
          <Button key={value} size="sm" variant={filter === value ? "default" : "outline"} onClick={() => setFilter(value)}>{label}</Button>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.8fr)]">
        <section className="space-y-4 rounded-xl border bg-card p-5">
          <div>
            <h2 className="font-semibold">Import a conversation</h2>
            <p className="mt-1 text-xs text-muted-foreground">Groq transcribes audio, then Groq analyzes it with Gemini as a fallback.</p>
          </div>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Title (optional)</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={240} placeholder="Discovery call with a new prospect" className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed p-3 text-sm">
            <FileAudio className="h-4 w-4 text-muted-foreground" />
            <span className="flex-1">{file ? `${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)` : `Choose an audio file (30+ min supported, max ${MAX_AUDIO_MB >= 1024 ? `${(MAX_AUDIO_MB / 1024).toFixed(0)} GB` : `${MAX_AUDIO_MB} MB`})`}</span>
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.oga,.webm,.mp4,.flac,.mpga,.mpeg,.aac,.opus"
              className="max-w-44 text-xs"
              onChange={(e) => {
                const selected = e.target.files?.[0] || null;
                setFileError("");
                setFile(selected);
                if (!selected) return;
                const ext = selected.name.toLowerCase().split(".").pop();
                const allowed = ["flac", "mp3", "mp4", "mpeg", "mpga", "m4a", "ogg", "oga", "wav", "webm", "aac", "opus"];
                if (!allowed.includes(ext)) {
                  setFile(null);
                  setFileError("Choose a supported audio file (WAV, MP3, M4A, OGG/OGA, FLAC, MP4, WebM, AAC, or Opus).");
                  e.target.value = "";
                } else if (!selected.size) {
                  setFile(null);
                  setFileError("This audio file is empty.");
                  e.target.value = "";
                } else if (selected.size > MAX_AUDIO_BYTES) {
                  setFile(null);
                  setFileError(`Audio files must be ${MAX_AUDIO_MB} MB or smaller.`);
                  e.target.value = "";
                }
              }}
            />
          </label>
          {fileError && <p role="alert" className="text-xs text-destructive">{fileError}</p>}
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Or paste a transcript</span>
            <textarea value={transcript} onChange={(e) => setTranscript(e.target.value)} rows={6} maxLength={500000} placeholder="Paste the conversation, including speaker names when known…" className="w-full rounded-md border bg-background p-3 text-sm" />
          </label>
          <label className="flex items-start gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
            <span>I confirm I&apos;m authorized to submit and process this recording or transcript.</span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => importMutation.mutate({})} disabled={!consent || (!file && transcript.trim().length < 20) || Boolean(fileError) || importMutation.isPending}>
              {importMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <AudioLines className="mr-2 h-4 w-4" />}
              Import and analyze
            </Button>
            <span className="text-xs text-muted-foreground"><ShieldCheck className="mr-1 inline h-3.5 w-3.5" />Audio is private and retained for a configurable period.</span>
          </div>
          {(importMutation.isPending || uploadPercent !== null) && (
            <div role="status" aria-live="polite" className="space-y-1.5 text-xs text-muted-foreground">
              <div className="flex items-center justify-between gap-2">
                <p>{uploadStatusText || (uploadPercent !== null ? `Uploading audio · ${uploadPercent}%` : "Saving conversation…")}</p>
                {activeUploadSessionId && (
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={cancelActiveUpload}>Cancel upload</Button>
                )}
              </div>
              {uploadPercent !== null && <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${uploadPercent}%` }} /></div>}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="border-b p-4">
            <h2 className="font-semibold">Recent conversations</h2>
            <p className="mt-1 text-xs text-muted-foreground">{conversations.length} conversations</p>
          </div>
          {isLoading ? (
            <p className="p-5 text-sm text-muted-foreground">Loading conversations…</p>
          ) : error ? (
            <p className="p-5 text-sm text-destructive">Could not load conversations.</p>
          ) : visibleConversations.length ? (
            <div className="max-h-[480px] divide-y overflow-y-auto">
              {visibleConversations.map((item) => (
                <button
                  key={item._id}
                  type="button"
                  onClick={() => setActiveId(item._id)}
                  className={`w-full p-4 text-left hover:bg-muted/50 ${activeId === item._id ? "bg-muted" : ""}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{item.title}</span>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wide">
                      {item.processingStatus === "processed" && item.source === "demo" ? "synthetic demo" : item.processingStatus}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">{item.sourceLabel} · {formatDate(item.startedAt || item.createdAt)}</span>
                  <span className="mt-2 block truncate text-xs text-muted-foreground">{item.analysis?.summary || item.processingError || item.transcript?.slice(0, 140) || "No transcript yet"}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">{conversations.length ? "No conversations match this filter." : "No conversations yet. Paste a transcript or run the sample."}</p>
          )}
        </section>
      </div>

      {active && (
        <ConversationIntelligenceWorkspace
          active={active}
          audioUrl={audioUrl}
          onDelete={(id) => removeMutation.mutate(id)}
          onRetry={(id) => retryMutation.mutate(id)}
          retrying={retryMutation.isPending}
        />
      )}
    </main>
  );
}
