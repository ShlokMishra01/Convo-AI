"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import api from "@/app/allutils/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { AlertCircle, CalendarDays, CheckCircle2, Chrome, CloudDownload, Loader2, MessageCircle, Phone, Video } from "lucide-react";

export default function ConnectionsPage() {
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [googleConsent, setGoogleConsent] = useState(false);
  const [result, setResult] = useState(null);

  const { data: meetStatus, isLoading: statusLoading, refetch: refetchStatus } = useQuery({
    queryKey: ["google-meet-status"],
    queryFn: async () => (await api.get("/api/integrations/google-meet/status")).data.data,
  });

  const connectGoogle = async () => {
    setConnecting(true);
    try {
      const { data } = await api.post("/api/integrations/calendar/google/authorize", {});
      if (!data.authUrl) throw new Error("Google authorization URL was not returned");
      window.location.assign(data.authUrl);
    } catch (error) {
      toast.error(error?.response?.data?.message || error.message || "Google connection could not start");
      setConnecting(false);
    }
  };

  const syncGoogle = async () => {
    setSyncing(true);
    setResult(null);
    try {
      const { data } = await api.post("/api/integrations/google-meet/sync", { days: 30, consentConfirmed: googleConsent });
      setResult(data.data);
      toast.success(`Imported ${data.data.imported} conversations`);
      refetchStatus();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Google Meet sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const googleBadge = statusLoading
    ? "Checking authorization…"
    : !meetStatus?.oauthConfigured
      ? "Google OAuth not configured"
      : meetStatus?.meetScopeGranted
        ? "Connected · Meet scope verified"
        : meetStatus?.needsReauth
          ? "Connected · Missing Meet scope (reauthorize)"
          : "Not connected";

  const cards = [
    {
      title: "Google Meet",
      icon: Video,
      summary: "Authorize Google Meet read access (meetings.space.readonly) to sync completed meeting transcripts and participant records.",
      status: googleBadge,
      action: (
        <div className="space-y-3">
          {meetStatus && (
            <div className="rounded-md bg-muted/40 p-2.5 text-xs text-muted-foreground">
              {meetStatus.meetScopeGranted ? (
                <span className="flex items-center gap-1.5 text-foreground"><CheckCircle2 className="h-3.5 w-3.5 text-green-600" />Google Meet read-only scope is authorized.</span>
              ) : (
                <span className="flex items-center gap-1.5"><AlertCircle className="h-3.5 w-3.5 text-amber-500" />{meetStatus.needsReauth ? "Reauthorize Google to grant the Meet read-only permission." : "Connect your Google account before syncing Meet transcripts."}</span>
              )}
              <p className="mt-1">Audio transcription (Groq): {meetStatus.aiTranscriptionReady ? "Ready" : "Groq key not configured"} · AI analysis: {meetStatus.aiAnalysisReady ? "Ready" : "No AI key configured"}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={connectGoogle} disabled={connecting || meetStatus?.oauthConfigured === false}>
              {connecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {meetStatus?.googleConnected ? "Reauthorize Google" : "Connect Google"}
            </Button>
            <Button variant="outline" onClick={syncGoogle} disabled={syncing || !googleConsent || !meetStatus?.meetScopeGranted}>
              {syncing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CloudDownload className="mr-2 h-4 w-4" />}
              Sync last 30 days
            </Button>
          </div>
          <label className="flex items-start gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={googleConsent} onChange={(e) => setGoogleConsent(e.target.checked)} className="mt-0.5" />
            <span>I am authorized to import and process the recordings/transcripts available for meetings in this account.</span>
          </label>
        </div>
      ),
    },
    {
      title: "Google Meet Companion Overlay",
      icon: Chrome,
      summary: "User-initiated Chrome extension overlay for meet.google.com. Captures tab audio in 30-second batches after explicit consent and stops immediately on Stop or tab close.",
      status: meetStatus?.aiTranscriptionReady ? "Extension ready (Groq configured)" : "Requires Groq key for audio",
      action: (
        <div className="space-y-2 text-xs text-muted-foreground">
          <ol className="list-decimal space-y-1 pl-4">
            <li>Open <code className="rounded bg-muted px-1">chrome://extensions</code>, enable <strong>Developer mode</strong>, and click <strong>Load unpacked</strong>.</li>
            <li>Select <code className="rounded bg-muted px-1">NbProdExtension/meet-companion</code> from this repository.</li>
            <li>Open the extension popup, enter your Backend API URL and workspace Bearer token, and click <strong>Save &amp; Verify</strong>.</li>
            <li>In a Google Meet call, confirm participant consent in the overlay and click <strong>Start capture</strong>.</li>
          </ol>
          <p>If live tab capture is unavailable, use <strong>Sync last 30 days</strong> above or <Link href="/dashboard/conversations" className="underline">import an authorized recording/transcript</Link>.</p>
        </div>
      ),
    },
    {
      title: "Zoom",
      icon: CalendarDays,
      summary: "Zoom transcript and recording ingestion is not connected in this build. It requires a Zoom OAuth app, recording scopes, event subscription URL, and signed-webhook adapter.",
      status: "Needs provider setup",
      action: <p className="text-xs text-muted-foreground">Import an authorized Zoom transcript or audio file from <Link href="/dashboard/conversations" className="underline">Conversations</Link> while the adapter is unavailable.</p>,
    },
    {
      title: "WhatsApp Business Calling",
      icon: MessageCircle,
      summary: "The official Calling API provides live call signaling/media negotiation. This app does not yet consume its real-time media stream or produce call recordings.",
      status: "Audio import available",
      action: <p className="text-xs text-muted-foreground">No personal WhatsApp capture is used. Import an authorized recording/transcript when your calling stack provides one.</p>,
    },
    {
      title: "Phone and PBX",
      icon: Phone,
      summary: "Provider-neutral recordings are supported through the universal audio/transcript import. Signed provider webhook adapters are not connected yet.",
      status: "Universal import",
      action: <p className="text-xs text-muted-foreground">Use <Link href="/dashboard/conversations" className="underline">Conversations</Link> to upload recordings or paste a transcript. Webhook ingestion is a remaining integration task.</p>,
    },
  ];

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-5 lg:p-8">
      <header>
        <h1 className="text-2xl font-semibold">Integrations</h1>
        <p className="mt-2 text-sm text-muted-foreground">Connect communication sources and see which capabilities are actually authorized and available in this deployment.</p>
      </header>
      {result && (
        <div className="rounded-lg border bg-muted/40 p-4 text-sm">
          <CheckCircle2 className="mr-2 inline h-4 w-4 text-green-600" />
          Scanned {result.scanned}; imported {result.imported}; duplicates {result.duplicates}; no transcript {result.withoutTranscript}; failed {result.failed}.
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {cards.map(({ title, icon: Icon, summary, status, action }) => (
          <section key={title} className="space-y-4 rounded-xl border bg-card p-5">
            <div className="flex items-start gap-3">
              <span className="rounded-lg bg-primary/10 p-2 text-primary"><Icon className="h-5 w-5" /></span>
              <div>
                <h2 className="font-semibold">{title}</h2>
                <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wide">{status}</span>
              </div>
            </div>
            <p className="min-h-14 text-sm text-muted-foreground">{summary}</p>
            {action}
          </section>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Google Meet transcript sync requires a connected Google account with the Meetings read-only scope. Transcripts can be unavailable if the meeting host did not enable transcription or the account lacks access.</p>
    </main>
  );
}
