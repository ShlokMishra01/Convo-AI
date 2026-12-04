"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import api from "@/app/allutils/lib/api";
import { Button } from "@/components/ui/button";
import { SmartEmailComposer } from "@/components/SmartEmailComposer";
import { toast } from "sonner";
import { Contact, ExternalLink, Loader2, Mail, MessageSquareText, Plus, Search, UserPlus } from "lucide-react";

export default function ContactsPage() {
  const client = useQueryClient();
  const [tab, setTab] = useState("recent");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", company: "", notes: "" });

  const { data: contacts = [], isLoading, error } = useQuery({
    queryKey: ["agent-contacts", tab, search],
    queryFn: async () => (await api.get("/api/conversations/contacts", {
      params: {
        ...(tab === "recent" ? { recentlyContacted: "true" } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      },
    })).data.data,
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ["agent-contact-detail", selectedId],
    enabled: Boolean(selectedId),
    queryFn: async () => (await api.get(`/api/conversations/contacts/${selectedId}`)).data.data,
  });

  const createMutation = useMutation({
    mutationFn: async () => (await api.post("/api/conversations/contacts", form)).data.data,
    onSuccess: (created) => {
      client.invalidateQueries({ queryKey: ["agent-contacts"] });
      setForm({ fullName: "", email: "", phone: "", company: "", notes: "" });
      setShowAddForm(false);
      setTab("all");
      setSelectedId(created._id);
      toast.success("Contact added");
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Could not create contact"),
  });

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-5 lg:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Contact className="h-5 w-5 text-primary" />
          <div>
            <h1 className="text-2xl font-semibold">Contacts &amp; Recently Contacted</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage prospects, inspect full conversation history, and draft personalized follow-up emails.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setShowComposer((v) => !v)}>
            <Mail className="mr-2 h-4 w-4" />{showComposer ? "Close Email Composer" : "Draft an Email"}
          </Button>
          <Button onClick={() => setShowAddForm((v) => !v)}>
            <UserPlus className="mr-2 h-4 w-4" />Add Contact
          </Button>
        </div>
      </header>

      {showComposer && (
        <SmartEmailComposer
          initialContactId={selectedId || ""}
          onSaved={() => selectedId && client.invalidateQueries({ queryKey: ["agent-contact-detail", selectedId] })}
        />
      )}

      {showAddForm && (
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">Add a new contact</h2>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <label className="space-y-1 text-xs">
              <span className="font-medium">Full name *</span>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Maya Patel" className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium">Company</span>
              <input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="Northwind Studio" className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium">Email (email or phone required)</span>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="maya@northwind.io" className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium">Phone number</span>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+1 555 234 5678" className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="font-medium">Additional notes</span>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Context or source notes…" className="w-full rounded-md border bg-background p-2.5 text-sm" />
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                Save contact
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowAddForm(false)}>Cancel</Button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button size="sm" variant={tab === "recent" ? "default" : "outline"} onClick={() => setTab("recent")}>Recently Contacted</Button>
          <Button size="sm" variant={tab === "all" ? "default" : "outline"} onClick={() => setTab("all")}>All Contacts</Button>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, company, email, phone…"
            className="w-full rounded-md border bg-background py-2 pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,0.9fr)]">
        <section>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading contacts…</p>
          ) : error ? (
            <p className="text-sm text-destructive">Could not load contacts.</p>
          ) : contacts.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {contacts.map((contact) => {
                const fullName = [contact.firstName, contact.lastName].filter(Boolean).join(" ") || "Unnamed contact";
                const latest = contact.latestConversation;
                return (
                  <article
                    key={contact._id}
                    onClick={() => setSelectedId(contact._id)}
                    className={`cursor-pointer rounded-xl border bg-card p-4 transition hover:border-primary/50 ${selectedId === contact._id ? "ring-2 ring-primary" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-medium">{fullName}</h2>
                        <p className="text-xs text-muted-foreground">{contact.company || "Company not provided"}</p>
                      </div>
                      {latest?.disposition && latest.disposition !== "unknown" && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase">{latest.disposition}</span>
                      )}
                    </div>
                    <div className="mt-2.5 space-y-0.5 text-xs text-muted-foreground">
                      {contact.email && <p>{contact.email}</p>}
                      {contact.phone && <p>{contact.phone}</p>}
                    </div>
                    {latest ? (
                      <div className="mt-3 space-y-1 border-t pt-2.5 text-xs text-muted-foreground">
                        <p>
                          <MessageSquareText className="mr-1 inline h-3.5 w-3.5" />
                          {new Date(latest.date).toLocaleDateString()} · {latest.outcome || "Processed"}
                          {latest.interestScore != null ? ` · Interest ${latest.interestScore}/100` : ""}
                        </p>
                        <p>Open follow-ups: {contact.openActionsCount || 0}</p>
                        <Link href={`/dashboard/conversations?id=${latest._id}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-primary underline">
                          Open latest conversation <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    ) : (
                      <p className="mt-3 border-t pt-2.5 text-xs text-muted-foreground">No linked conversations yet.</p>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl border p-8 text-center text-sm text-muted-foreground">
              {tab === "recent"
                ? "No recently contacted prospects yet. Process a conversation with an identified participant to see them here."
                : "No contacts found."}
            </p>
          )}
        </section>

        <aside className="rounded-xl border bg-card p-5">
          {!selectedId ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Select a contact to view their full profile, conversation history, commitments, tasks, and email drafts.</p>
          ) : detailLoading ? (
            <p className="text-sm text-muted-foreground">Loading contact profile…</p>
          ) : detail ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-lg font-semibold">{[detail.contact.firstName, detail.contact.lastName].filter(Boolean).join(" ") || "Unnamed contact"}</h2>
                  <p className="text-xs text-muted-foreground">{detail.contact.company || "Company not provided"}</p>
                  <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                    {detail.contact.email && <p>{detail.contact.email}</p>}
                    {detail.contact.phone && <p>{detail.contact.phone}</p>}
                    {detail.contact.notes && <p className="italic">Note: {detail.contact.notes}</p>}
                  </div>
                </div>
                <Button size="sm" onClick={() => setShowComposer(true)}>
                  <Mail className="mr-1.5 h-3.5 w-3.5" />Draft an Email
                </Button>
              </div>

              {detail.latestRecommendedNextAction && (
                <div className="rounded-lg bg-primary/5 p-3 text-xs">
                  <p className="font-semibold text-primary">Latest recommended next action</p>
                  <p className="mt-1">{detail.latestRecommendedNextAction.action || detail.latestRecommendedNextAction.nextAction || JSON.stringify(detail.latestRecommendedNextAction)}</p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Conversation history ({detail.conversations.length})</h3>
                {detail.conversations.length ? (
                  <ul className="mt-2 space-y-2">
                    {detail.conversations.map((c) => (
                      <li key={c._id} className="rounded-md border p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <Link href={`/dashboard/conversations?id=${c._id}`} className="font-medium text-primary underline">{c.title}</Link>
                          <span className="text-muted-foreground">{new Date(c.startedAt || c.createdAt).toLocaleDateString()}</span>
                        </div>
                        <p className="mt-1 text-muted-foreground">{c.analysis?.summary || c.processingStatus}</p>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1 text-xs text-muted-foreground">No conversations yet.</p>}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Commitments ({detail.commitments.length})</h3>
                {detail.commitments.length ? (
                  <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                    {detail.commitments.map((cm, idx) => <li key={idx}><strong>{cm.who}:</strong> {cm.what}</li>)}
                  </ul>
                ) : <p className="mt-1 text-xs text-muted-foreground">None recorded.</p>}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tasks ({detail.tasks.length}) &amp; Email drafts ({detail.emailDrafts.length})</h3>
                <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                  {[...detail.tasks, ...detail.emailDrafts].slice(0, 8).map((a) => (
                    <li key={a._id}>[{a.type}] {a.title} — <span className="capitalize">{a.status.replaceAll("_", " ")}</span></li>
                  ))}
                  {detail.tasks.length === 0 && detail.emailDrafts.length === 0 && <li>No tasks or drafts yet.</li>}
                </ul>
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </main>
  );
}
