"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Sparkles, Save, PhoneCall } from "lucide-react";

export default function CallIntelligencePage() {
  const api = useApi();
  const [leadId, setLeadId] = useState("");
  const [transcript, setTranscript] = useState("");
  const [proposal, setProposal] = useState(null);
  const [callId, setCallId] = useState("");
  const [approvedFields, setApprovedFields] = useState([]);
  const { data, isLoading } = useQuery({
    queryKey: ["manual-call-leads"],
    queryFn: async () => (await api.get("/lead/get-leads", { params: { page: 1, limit: 100 } })).data,
  });
  const leads = useMemo(() => data?.leads || [], [data]);
  const analyze = useMutation({
    mutationFn: async () => (await api.post("/calls/manual/analyze", { leadId, transcript })).data,
    onSuccess: (result) => { setProposal(result.proposal); setApprovedFields([]); setCallId(globalThis.crypto.randomUUID()); },
    onError: (e) => toast.error(e?.response?.data?.message || "Call analysis failed"),
  });
  const transcribe = useMutation({
    mutationFn: async (file) => {
      const form = new FormData();
      form.append("audio", file);
      return (await api.post("/calls/manual/transcribe", form, { headers: { "Content-Type": "multipart/form-data" } })).data;
    },
    onSuccess: (result) => { setTranscript(result.transcript); toast.success("Audio transcribed with Groq"); },
    onError: (e) => toast.error(e?.response?.data?.message || "Audio transcription failed"),
  });
  const save = useMutation({
    mutationFn: async () => (await api.post("/calls/manual/save", {
      leadId, callId, transcript, proposal, approvedFields,
    })).data,
    onSuccess: (result) => { toast.success(result.message); setProposal(null); setTranscript(""); setCallId(""); },
    onError: (e) => toast.error(e?.response?.data?.message || "Could not save this interaction"),
  });
  const identity = proposal?.structuredData?.identity || {};
  const displayName = (lead) => [lead.firstName, lead.lastName].filter(Boolean).join(" ") || lead.phone || lead.email || "Unnamed client";
  const toggleField = (field) => setApprovedFields((current) => current.includes(field) ? current.filter((x) => x !== field) : [...current, field]);

  return <main className="mx-auto max-w-5xl space-y-6 p-6">
    <header><div className="flex items-center gap-2"><PhoneCall className="h-5 w-5 text-primary"/><h1 className="text-2xl font-semibold">Call Intelligence</h1></div>
      <p className="mt-2 text-sm text-muted-foreground">Analyze a transcript for an existing client, review suggested profile changes, and save the interaction to its history.</p></header>
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <label className="block space-y-2"><span className="text-sm font-medium">Client</span>
        <Select value={leadId} onValueChange={(value) => { setLeadId(value); setProposal(null); }}>
          <SelectTrigger><SelectValue placeholder={isLoading ? "Loading clients…" : "Choose a client"}/></SelectTrigger>
          <SelectContent>{leads.map((lead) => <SelectItem key={lead._id} value={lead._id}>{displayName(lead)} · {lead.phone || lead.email || "No contact"}</SelectItem>)}</SelectContent>
        </Select>
      </label>
      <label className="block space-y-2"><span className="text-sm font-medium">Call transcript</span>
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed p-3">
          <input type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.oga,.webm,.mp4,.flac,.mpga,.mpeg" disabled={transcribe.isPending}
            onChange={(e) => { const file = e.target.files?.[0]; if (file) transcribe.mutate(file); e.target.value = ""; }} />
          {transcribe.isPending && <span className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin"/>Transcribing with Groq Whisper…</span>}
        </div>
        <textarea value={transcript} onChange={(e) => setTranscript(e.target.value)} rows={12} maxLength={80000}
          placeholder={'Agent: Thanks for speaking with us…\nClient: I am looking for…'}
          className="w-full rounded-md border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-ring"/>
        <span className="text-xs text-muted-foreground">{transcript.length.toLocaleString()} / 80,000 characters</span>
      </label>
      <Button onClick={() => analyze.mutate()} disabled={!leadId || transcript.trim().length < 20 || analyze.isPending}>
        {analyze.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Sparkles className="mr-2 h-4 w-4"/>} Analyze with Groq / Gemini
      </Button>
    </section>
    {proposal && <section className="space-y-5 rounded-xl border bg-card p-5">
      <div><h2 className="text-lg font-semibold">Review analysis</h2><p className="text-xs text-muted-foreground">Provider: {proposal.provider || "AI"}. Profile changes are only applied when checked and saved.</p></div>
      <div><h3 className="mb-1 text-sm font-semibold">Summary</h3><p className="whitespace-pre-wrap text-sm">{proposal.summary || "No summary returned."}</p></div>
      <div className="grid gap-2 sm:grid-cols-2">
        {["firstName", "lastName", "email", "phone", "company", "location"].map((field) => identity[field] && <label key={field} className="flex items-start gap-2 rounded-md border p-3 text-sm">
          <input type="checkbox" checked={approvedFields.includes(field)} onChange={() => toggleField(field)} className="mt-1"/>
          <span><span className="font-medium">Update {field}</span><br/>{identity[field]}</span>
        </label>)}
      </div>
      <div><h3 className="mb-1 text-sm font-semibold">Requirements and follow-up</h3><pre className="overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify({ requirements: proposal.structuredData?.requirements, followUp: proposal.structuredData?.followUp, analysis: proposal.analysis }, null, 2)}</pre></div>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>
        {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4"/>} Save interaction and approved updates
      </Button>
    </section>}
  </main>;
}
