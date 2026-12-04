"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/app/allutils/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { AlertCircle, Check, Copy, ExternalLink, Loader2, Mail, RefreshCw, Send, Sparkles } from "lucide-react";

export function SmartEmailComposer({ initialContactId = "", initialConversationId = "", onSaved }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [contactId, setContactId] = useState(initialContactId || "");
  const [conversationId, setConversationId] = useState(initialConversationId || "");
  const [instruction, setInstruction] = useState("Write a personalized follow-up email based on our conversation.");
  const [tone, setTone] = useState("professional");
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [rationale, setRationale] = useState("");
  const [missingFields, setMissingFields] = useState([]);
  const [savedAction, setSavedAction] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialContactId) setContactId(initialContactId);
  }, [initialContactId]);

  useEffect(() => {
    if (initialConversationId) setConversationId(initialConversationId);
  }, [initialConversationId]);

  const [selectedKey, setSelectedKey] = useState("");
  const { data: prospects = [] } = useQuery({
    queryKey: ["agent-prospect-search", search],
    queryFn: async () => (await api.get("/api/conversations/prospects/search", { params: search ? { q: search } : {} })).data.data,
  });

  const { data: actionMeta } = useQuery({
    queryKey: ["agent-actions"],
    queryFn: async () => (await api.get("/api/conversations/actions")).data,
  });

  const emailSmtpConfigured = Boolean(actionMeta?.capabilities?.emailSmtpConfigured);
  const selectedProspect = useMemo(
    () => prospects.find((p) => p.id === selectedKey || (contactId && p.contactId === contactId) || (conversationId && p.conversationId === conversationId)) || null,
    [prospects, selectedKey, contactId, conversationId]
  );

  useEffect(() => {
    if (selectedProspect?.email && !to) {
      setTo(selectedProspect.email);
    }
  }, [selectedProspect, to]);

  const generateMutation = useMutation({
    mutationFn: async ({ mode = "generate" } = {}) => {
      const res = await api.post("/api/conversations/email/draft", {
        contactId: contactId || undefined,
        conversationId: conversationId || undefined,
        instruction,
        tone,
        mode,
        existingSubject: subject,
        existingBody: text,
      });
      return res.data.data;
    },
    onSuccess: (draft) => {
      setTo(draft.to || "");
      setSubject(draft.subject || "");
      setText(draft.text || "");
      setRationale(draft.rationale || "");
      setMissingFields(Array.isArray(draft.missingFields) ? draft.missingFields : []);
      if (draft.contactId && !contactId) setContactId(draft.contactId);
      if (draft.conversationId && !conversationId) setConversationId(draft.conversationId);
      setSavedAction(null);
      toast.success("Personalized email draft generated from conversation history");
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Could not generate email draft"),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post("/api/conversations/email/save", {
        actionId: savedAction?._id,
        contactId: contactId || undefined,
        conversationId: conversationId || undefined,
        to,
        subject,
        text,
        rationale,
      });
      return res.data.data;
    },
    onSuccess: (action) => {
      setSavedAction(action);
      client.invalidateQueries({ queryKey: ["agent-actions"] });
      toast.success("Draft saved");
      if (onSaved) onSaved(action);
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Could not save draft"),
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      let target = savedAction;
      if (!target) {
        const savedRes = await api.post("/api/conversations/email/save", {
          contactId: contactId || undefined,
          conversationId: conversationId || undefined,
          to,
          subject,
          text,
          rationale,
        });
        target = savedRes.data.data;
        setSavedAction(target);
      }
      if (target.status === "pending_approval") {
        const approved = await api.patch(`/api/conversations/actions/${target._id}`, { status: "approved" });
        target = approved.data.data;
      }
      const executed = await api.patch(`/api/conversations/actions/${target._id}`, { status: "execute" });
      return executed.data.data;
    },
    onSuccess: (action) => {
      setSavedAction(action);
      client.invalidateQueries({ queryKey: ["agent-actions"] });
      toast.success("Email sent");
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Email send failed"),
  });

  const mailtoMutation = useMutation({
    mutationFn: async () => {
      let target = savedAction;
      if (!target) {
        const savedRes = await api.post("/api/conversations/email/save", {
          contactId: contactId || undefined,
          conversationId: conversationId || undefined,
          to,
          subject,
          text,
          rationale,
        });
        target = savedRes.data.data;
      }
      if (target.status === "pending_approval") {
        const approved = await api.patch(`/api/conversations/actions/${target._id}`, { status: "approved" });
        target = approved.data.data;
      }
      const handoff = await api.patch(`/api/conversations/actions/${target._id}`, { status: "external_handoff", handoffType: "mailto" });
      return handoff.data.data;
    },
    onSuccess: (action) => {
      setSavedAction(action);
      client.invalidateQueries({ queryKey: ["agent-actions"] });
      const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
      window.open(href, "_blank", "noopener,noreferrer");
      toast.success("Opened in Mail · Awaiting your confirmation after sending");
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Could not open Mail handoff"),
  });

  const confirmSentMutation = useMutation({
    mutationFn: async () => (await api.patch(`/api/conversations/actions/${savedAction._id}`, { status: "confirm_external" })).data.data,
    onSuccess: (action) => {
      setSavedAction(action);
      client.invalidateQueries({ queryKey: ["agent-actions"] });
      toast.success("Marked as sent");
    },
  });

  const copyEmail = async () => {
    await navigator.clipboard.writeText(`To: ${to}\nSubject: ${subject}\n\n${text}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    toast.success("Copied email to clipboard");
  };

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-semibold"><Mail className="h-4 w-4 text-primary" />Smart Prospect Email Composer</h3>
          <p className="text-xs text-muted-foreground">Drafts personalized emails grounded in the prospect&apos;s actual conversation history, requirements, and commitments.</p>
        </div>
        {savedAction && (
          <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide">
            State: {savedAction.status === "awaiting_external_confirmation" ? "Opened in Mail · Awaiting confirmation" : savedAction.status.replaceAll("_", " ")}
          </span>
        )}
      </div>

      {!initialContactId && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="font-medium">Search prospect</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, company, or email…"
              className="w-full rounded-md border bg-background px-3 py-2 text-xs"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium">Select prospect</span>
            <select
              value={selectedKey || (contactId ? `contact:${contactId}` : conversationId ? `conv:${conversationId}` : "")}
              onChange={(e) => {
                const key = e.target.value;
                setSelectedKey(key);
                const p = prospects.find((item) => item.id === key);
                if (p) {
                  setContactId(p.contactId || "");
                  setConversationId(p.conversationId || "");
                  setTo(p.email || "");
                } else {
                  setContactId("");
                  setConversationId("");
                  setTo("");
                }
              }}
              className="w-full rounded-md border bg-background px-3 py-2 text-xs"
            >
              <option value="">Choose a prospect…</option>
              {prospects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}{p.company ? ` · ${p.company}` : ""}{p.email ? ` (${p.email})` : p.phone ? ` (${p.phone})` : " (no email yet)"}{p.conversationTitle ? ` — ${p.conversationTitle}` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <label className="space-y-1 text-xs">
          <span className="font-medium">Instruction for AI</span>
          <input
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="e.g. Address their pricing objection and confirm Tuesday's demo…"
            className="w-full rounded-md border bg-background px-3 py-2 text-xs"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium">Tone</span>
          <select value={tone} onChange={(e) => setTone(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-xs">
            <option value="professional">Professional</option>
            <option value="warm">Warm &amp; consultative</option>
            <option value="concise">Concise</option>
            <option value="direct">Direct</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => generateMutation.mutate({ mode: "generate" })} disabled={generateMutation.isPending || (!contactId && !conversationId)}>
          {generateMutation.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
          {text ? "Regenerate" : "Generate email"}
        </Button>
        {text && (
          <>
            <Button size="sm" variant="outline" onClick={() => generateMutation.mutate({ mode: "shorten" })} disabled={generateMutation.isPending}>Shorten</Button>
            <Button size="sm" variant="outline" onClick={() => generateMutation.mutate({ mode: "expand" })} disabled={generateMutation.isPending}>Expand</Button>
          </>
        )}
      </div>

      {rationale && (
        <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          <strong className="text-foreground">Why this email is relevant:</strong> {rationale}
        </div>
      )}

      {missingFields.length > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>Unconfirmed in conversation record: {missingFields.join(", ")}</span>
        </div>
      )}

      <div className="space-y-3">
        <label className="block space-y-1 text-xs">
          <span className="font-medium">Recipient email</span>
          <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="prospect@company.com" className="w-full rounded-md border bg-background px-3 py-2 text-xs" />
          {!to.trim() && (
            <span className="block text-[11px] text-amber-600">Recipient email required before sending</span>
          )}
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium">Subject</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Email subject" className="w-full rounded-md border bg-background px-3 py-2 text-xs" />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-medium">Body</span>
          <textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="Generate or write your email…" className="w-full rounded-md border bg-background p-3 text-xs leading-relaxed" />
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => saveMutation.mutate()} disabled={!subject || !text || saveMutation.isPending}>
          {saveMutation.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Save draft
        </Button>
        <Button size="sm" variant="outline" onClick={copyEmail} disabled={!subject && !text}>
          {copied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}Copy
        </Button>
        {emailSmtpConfigured ? (
          <Button size="sm" onClick={() => sendMutation.mutate()} disabled={!to || !subject || !text || sendMutation.isPending}>
            {sendMutation.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}Approve &amp; Send
          </Button>
        ) : (
          <Button size="sm" onClick={() => mailtoMutation.mutate()} disabled={!to || !subject || !text || mailtoMutation.isPending}>
            <ExternalLink className="mr-1.5 h-3.5 w-3.5" />Open in Mail
          </Button>
        )}
        {savedAction?.status === "awaiting_external_confirmation" && (
          <Button size="sm" variant="secondary" onClick={() => confirmSentMutation.mutate()} disabled={confirmSentMutation.isPending}>
            <Check className="mr-1.5 h-3.5 w-3.5" />Confirm sent in Mail
          </Button>
        )}
      </div>
    </section>
  );
}
