"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/app/allutils/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Check, ClipboardCheck, ExternalLink, ShieldCheck } from "lucide-react";

function calendarDates(startAt, durationMinutes) {
  const start = new Date(startAt);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + (Number(durationMinutes) || 30) * 60_000);
  const fmt = (date) => date.toISOString().replaceAll("-", "").replaceAll(":", "").replace(/\.\d{3}Z$/, "Z");
  return `${fmt(start)}/${fmt(end)}`;
}

function calendarHref(action, payload) {
  const dates = calendarDates(payload.startAt, payload.durationMinutes);
  if (!dates) return "";
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: action.title,
    dates,
    details: `${action.description || ""}\n\nFrom conversation: ${action.evidence || ""}`,
    ctz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  });
  const attendees = Array.isArray(payload.attendees) ? payload.attendees.filter(Boolean) : [];
  if (attendees.length) query.set("add", attendees.join(","));
  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

function icsHref(action, payload) {
  const dates = calendarDates(payload.startAt, payload.durationMinutes);
  if (!dates) return "";
  const attendees = Array.isArray(payload.attendees) ? payload.attendees : [];
  const escapeIcs = (value) => String(value || "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Conversation Agent//Actions//EN", "BEGIN:VEVENT",
    `UID:${action._id}@conversation-agent`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}`,
    `DTSTART:${dates.split("/")[0]}`, `DTEND:${dates.split("/")[1]}`, `SUMMARY:${escapeIcs(action.title)}`,
    `DESCRIPTION:${escapeIcs(`${action.description || ""}\n${action.evidence || ""}`)}`,
    ...attendees.map((email) => `ATTENDEE:mailto:${email}`), "END:VEVENT", "END:VCALENDAR",
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(`${lines.join("\r\n")}\r\n`)}`;
}

function ActionCard({ item, capabilities, update }) {
  const [payload, setPayload] = useState(item.payload || {});
  const mailto = item.type === "draft_email" && payload.to
    ? `mailto:${payload.to}?subject=${encodeURIComponent(payload.subject || "")}&body=${encodeURIComponent(payload.text || "")}`
    : "";
  const calendar = item.type === "calendar_event" ? calendarHref(item, payload) : "";
  const ics = item.type === "calendar_event" ? icsHref(item, payload) : "";
  const fields = item.type === "draft_email" ? ["to", "subject", "text"] : item.type === "calendar_event" ? ["startAt", "durationMinutes", "attendees"] : [];
  const editable = item.requiresApproval && ["pending_approval", "approved"].includes(item.status);
  const save = () => update.mutate({ id: item._id, payload });

  return (
    <article className="space-y-3 p-4">
      <div className="flex gap-3">
        <span className="mt-0.5 rounded-md bg-muted p-2">{item.requiresApproval ? <ShieldCheck className="h-4 w-4"/> : <Check className="h-4 w-4"/>}</span>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-medium">{item.title}</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase">{item.status.replaceAll("_", " ")}</span>
            <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] uppercase">{item.type.replaceAll("_", " ")}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
          {item.evidence && <p className="mt-1 text-xs italic text-muted-foreground">Evidence: “{item.evidence}”</p>}
          {item.executionResult?.messageId && <p className="mt-2 text-xs">SMTP confirmed message ID: {item.executionResult.messageId}</p>}
          {item.executionResult?.eventId && <p className="mt-2 text-xs">Calendar confirmed event ID: {item.executionResult.eventId}</p>}
          {item.status === "awaiting_external_confirmation" && <p role="status" className="mt-2 text-xs text-amber-700">Opened in an external application; not marked complete until you confirm it.</p>}
          {item.status === "failed" && <p role="alert" className="mt-2 text-xs text-destructive">{item.errorMessage || "The provider did not confirm execution."}</p>}
        </div>
      </div>

      {editable && <div className="ml-12 grid gap-2 sm:grid-cols-2">
        {fields.map((field) => (
          <label key={field} className={`space-y-1 text-xs ${["text", "attendees"].includes(field) ? "sm:col-span-2" : ""}`}>
            <span className="font-medium">{field === "to" ? "Recipient email" : field === "startAt" ? "Meeting date and time" : field.replace(/[A-Z]/g, " $&")}</span>
            {["text", "attendees"].includes(field) ? (
              <textarea rows={field === "text" ? 4 : 1} value={Array.isArray(payload[field]) ? payload[field].join(", ") : payload[field] || ""}
                onChange={(e) => setPayload((current) => ({ ...current, [field]: field === "attendees" ? e.target.value.split(",").map((v) => v.trim()).filter(Boolean) : e.target.value }))}
                className="w-full rounded-md border bg-background px-2 py-1.5"/>
            ) : (
              <input type={field === "startAt" ? "datetime-local" : field === "durationMinutes" ? "number" : "email"}
                min={field === "durationMinutes" ? 5 : undefined} max={field === "durationMinutes" ? 480 : undefined}
                value={payload[field] || ""} onChange={(e) => setPayload((current) => ({ ...current, [field]: field === "durationMinutes" ? Number(e.target.value) : e.target.value }))}
                className="w-full rounded-md border bg-background px-2 py-1.5"/>
            )}
          </label>
        ))}
      </div>}

      <div className="flex flex-wrap gap-2 pl-12">
        {item.status === "open" && <Button size="sm" variant="outline" onClick={() => update.mutate({ id: item._id, status: "completed" })}>Complete task</Button>}
        {item.status === "pending_approval" && <>
          <Button size="sm" variant="outline" onClick={save}>Save edits</Button>
          <Button size="sm" onClick={() => update.mutate({ id: item._id, status: "approved" })}>Approve</Button>
          <Button size="sm" variant="outline" onClick={() => update.mutate({ id: item._id, status: "rejected" })}>Reject</Button>
        </>}
        {item.status === "approved" && <Button size="sm" variant="outline" onClick={save}>Save edits</Button>}
        {item.status === "approved" && item.type === "draft_email" && capabilities.emailSmtpConfigured && <Button size="sm" disabled={!payload.to} onClick={() => update.mutate({ id: item._id, status: "execute" })}>Send email via SMTP</Button>}
        {item.status === "approved" && item.type === "draft_email" && <a href={mailto || undefined} onClick={(e) => { if (!mailto) { e.preventDefault(); toast.error("Add a customer email address before opening the mail draft."); return; } update.mutate({ id: item._id, status: "external_handoff", handoffType: "mailto" }); }} className={`inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium ${mailto ? "" : "pointer-events-none opacity-50"}`}><ExternalLink className="mr-2 h-4 w-4"/>Open in Mail</a>}
        {item.status === "approved" && item.type === "calendar_event" && capabilities.calendarConnected && <Button size="sm" disabled={!payload.startAt} onClick={() => update.mutate({ id: item._id, status: "execute" })}>Create Google Calendar event</Button>}
        {item.status === "approved" && item.type === "calendar_event" && !capabilities.calendarConnected && <>
          <a href={calendar || undefined} target="_blank" rel="noreferrer" onClick={(e) => { if (!calendar) { e.preventDefault(); toast.error("Select the exact date and time before opening the calendar."); return; } update.mutate({ id: item._id, status: "external_handoff", handoffType: "google_calendar_link" }); }} className={`inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium ${calendar ? "" : "pointer-events-none opacity-50"}`}><ExternalLink className="mr-2 h-4 w-4"/>Open in Google Calendar</a>
          {ics && <a href={ics} download={`${item.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "meeting"}.ics`} onClick={() => update.mutate({ id: item._id, status: "external_handoff", handoffType: "google_calendar_link" })} className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium">Download .ics</a>}
        </>}
        {item.status === "awaiting_external_confirmation" && <Button size="sm" onClick={() => update.mutate({ id: item._id, status: "confirm_external" })}>{item.type === "draft_email" ? "Confirm I sent this email" : "Confirm I saved this event"}</Button>}
        {item.status === "approved" && item.type === "calendar_event" && !payload.startAt && <span className="self-center text-xs text-muted-foreground">Choose an exact date/time first; date-only suggestions do not invent a time.</span>}
        {item.status === "failed" && item.approvedAt && <Button size="sm" onClick={() => update.mutate({ id: item._id, status: "retry" })}>Retry approved action</Button>}
        {item.status === "executing" && <span role="status" className="self-center text-xs">Execution in progress…</span>}
      </div>
    </article>
  );
}

export default function ActionsPage() {
  const client = useQueryClient();
  const { data: response, isLoading, error } = useQuery({ queryKey: ["agent-actions"], queryFn: async () => (await api.get("/api/conversations/actions")).data });
  const data = response?.data || [];
  const capabilities = response?.capabilities || {};
  const update = useMutation({
    mutationFn: async ({ id, status, payload, handoffType }) => (await api.patch(`/api/conversations/actions/${id}`, { status, payload, handoffType })).data,
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ["agent-actions"] });
      client.invalidateQueries({ queryKey: ["agent-conversations"] });
      if (result.data.status === "awaiting_external_confirmation") toast.success("External handoff opened. Confirm completion here after you send or save it.");
      else if (result.data.status === "completed" && result.data.executionResult?.confirmation) toast.success("Completion recorded from your confirmation.");
      else if (result.data.status === "completed") toast.success("Action completed and saved.");
      else toast.success("Action updated and saved.");
    },
    onError: (e) => toast.error(e?.response?.data?.message || "Action could not be updated"),
  });
  const open = data.filter((item) => !["completed", "executed", "rejected"].includes(item.status));

  return <main className="mx-auto max-w-5xl space-y-5 p-5 lg:p-8">
    <header className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5 text-primary"/><div><h1 className="text-2xl font-semibold">Action center</h1><p className="mt-1 text-sm text-muted-foreground">Review evidence, edit proposals, and see provider-confirmed or user-confirmed execution results.</p></div></header>
    {isLoading ? <p className="text-sm text-muted-foreground">Loading actions…</p> : error ? <p className="text-sm text-destructive">Could not load actions.</p> : open.length ? <div className="divide-y rounded-xl border bg-card">{open.map((item) => <ActionCard key={item._id} item={item} capabilities={capabilities} update={update}/>)}</div> : <p className="rounded-xl border p-8 text-center text-sm text-muted-foreground">You’re all caught up. New suggested tasks and proposals will show here.</p>}
  </main>;
}
