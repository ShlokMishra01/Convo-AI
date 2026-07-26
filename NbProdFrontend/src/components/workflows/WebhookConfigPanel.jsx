"use client"
import React, { useState, useRef, useCallback } from "react"
import { useQuery } from "@tanstack/react-query"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import {
  Plus, Trash2, ChevronDown, ChevronRight, Copy, Check,
  Loader2, FlaskConical, CheckCircle2, AlertTriangle, Clock,
  Eye, EyeOff, Braces, Lock, Key, User, Zap,
  Phone, FileText, Database, RefreshCw,
} from "lucide-react"
import { useApi } from "@/app/allutils/hooks/useApi"
import { toast } from "sonner"

// ── Constants ──────────────────────────────────────────────────────────────
const HTTP_METHODS = ["POST", "GET", "PUT", "PATCH", "DELETE"]

// Methods are identified by their text label; only DELETE carries destructive intent.
const METHOD_STYLE = {
  POST:   { bg: "bg-muted text-foreground border-border",                              dot: "bg-muted-foreground" },
  GET:    { bg: "bg-muted text-foreground border-border",                              dot: "bg-muted-foreground" },
  PUT:    { bg: "bg-muted text-foreground border-border",                              dot: "bg-muted-foreground" },
  PATCH:  { bg: "bg-muted text-foreground border-border",                              dot: "bg-muted-foreground" },
  DELETE: { bg: "bg-destructive/10 text-destructive border-destructive/30",            dot: "bg-destructive" },
}

// ── Variable groups ────────────────────────────────────────────────────────
function buildVarGroups(leadFields = [], structuredFields = []) {
  return [
    {
      id: "lead",
      label: "Lead Fields",
      icon: User,
      color: "text-chart-1",
      vars: [
        { label: "ID",            syntax: "{{lead._id}}" },
        { label: "First Name",    syntax: "{{lead.firstName}}" },
        { label: "Last Name",     syntax: "{{lead.lastName}}" },
        { label: "Email",         syntax: "{{lead.email}}" },
        { label: "Phone",         syntax: "{{lead.phone}}" },
        { label: "Lead Stage",    syntax: "{{lead.leadStage}}" },
        { label: "Final Outcome", syntax: "{{lead.finalOutcome}}" },
        ...leadFields
          .filter(f => !["_id","firstName","lastName","email","phone","leadStage","finalOutcome"].includes(f.value))
          .map(f => ({ label: f.label, syntax: `{{lead.${f.value}}}` })),
      ],
    },
    {
      id: "call",
      label: "Call Data",
      icon: Phone,
      color: "text-chart-2",
      vars: [
        { label: "Call ID",         syntax: "{{context.callId}}" },
        { label: "Duration (sec)",  syntax: "{{context.callDuration}}" },
        { label: "Call Status",     syntax: "{{context.callStatus}}" },
        { label: "AI Outcome",      syntax: "{{context.aiOutcome}}" },
        { label: "Outcome Label",   syntax: "{{context.displayName}}" },
        { label: "BANT Score",      syntax: "{{context.bantScore}}" },
        { label: "Next Action",     syntax: "{{context.nextAction}}" },
        { label: "Next Action Time",syntax: "{{context.nextActionTime}}" },
      ],
    },
    {
      id: "callstats",
      label: "Call Stats",
      icon: FileText,
      color: "text-chart-3",
      vars: [
        { label: "Summary",         syntax: "{{context.callStats.summary}}" },
        { label: "Transcript",      syntax: "{{context.callStats.transcript}}" },
        { label: "Recording URL",   syntax: "{{context.callStats.recordingUrl}}" },
        { label: "Ended Reason",    syntax: "{{context.callStats.endedReason}}" },
        { label: "Started At",      syntax: "{{context.callStats.startedAt}}" },
        { label: "Ended At",        syntax: "{{context.callStats.endedAt}}" },
        { label: "Success Eval",    syntax: "{{context.callStats.successEvaluation}}" },
      ],
    },
    {
      id: "structured",
      label: "Structured Output",
      icon: Database,
      color: "text-chart-4",
      vars: structuredFields.length > 0
        ? structuredFields.map(f => ({
            label: f.displayName || f.fieldName,
            syntax: `{{context.structuredData.${f.fieldName}}}`,
          }))
        : [
            { label: "Callback Date/Time",  syntax: "{{context.structuredData.call_later_datetime}}" },
            { label: "Callback Expression", syntax: "{{context.structuredData.call_later_time_expression}}" },
            { label: "Callback Seconds",    syntax: "{{context.structuredData.call_later_time}}" },
            { label: "Custom Field…",       syntax: "{{context.structuredData.your_field}}", note: "Replace 'your_field'" },
          ],
    },
    {
      id: "transform",
      label: "Transformations",
      icon: RefreshCw,
      color: "text-chart-5",
      vars: [
        { label: "Uppercase",           syntax: "{{uppercase(lead.firstName)}}" },
        { label: "Lowercase",           syntax: "{{lowercase(lead.email)}}" },
        { label: "Capitalize",          syntax: "{{capitalize(lead.firstName)}}" },
        { label: "Format Phone",        syntax: "{{formatphone(lead.phone)}}" },
        { label: "Format Date",         syntax: "{{formatdate(lead.createdAt)}}" },
        { label: "With Default",        syntax: "{{lead.firstName | 'Friend'}}" },
      ],
    },
  ]
}

// ── Quick body templates ───────────────────────────────────────────────────
const QUICK_TEMPLATES = [
  {
    label: "Lead Info",
    icon: User,
    fields: {
      lead_id:    "{{lead._id}}",
      first_name: "{{lead.firstName}}",
      last_name:  "{{lead.lastName}}",
      email:      "{{lead.email}}",
      phone:      "{{lead.phone}}",
    },
  },
  {
    label: "Call Result",
    icon: Phone,
    fields: {
      call_id:    "{{context.callId}}",
      outcome:    "{{context.displayName}}",
      duration:   "{{context.callDuration}}",
      summary:    "{{context.callStats.summary}}",
    },
  },
  {
    label: "Structured Output",
    icon: Database,
    fields: {
      call_id:      "{{context.callId}}",
      lead_id:      "{{lead._id}}",
      outcome:      "{{context.displayName}}",
      callback_at:  "{{context.structuredData.call_later_datetime}}",
      structured:   "{{context.structuredData}}",
    },
  },
  {
    label: "Full Payload",
    icon: Zap,
    fields: {
      lead_id:       "{{lead._id}}",
      name:          "{{lead.firstName}} {{lead.lastName}}",
      email:         "{{lead.email}}",
      phone:         "{{lead.phone}}",
      lead_stage:    "{{lead.leadStage}}",
      call_id:       "{{context.callId}}",
      outcome:       "{{context.displayName}}",
      duration_sec:  "{{context.callDuration}}",
      summary:       "{{context.callStats.summary}}",
      recording_url: "{{context.callStats.recordingUrl}}",
    },
  },
]

// ── Variable Picker ───────────────────────────────────────────────────────
function VariablePicker({ leadFields, structuredFields = [], onInsert, compact = false }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [activeGroup, setActiveGroup] = useState("lead")
  const groups = buildVarGroups(leadFields, structuredFields)

  const searchLower = search.toLowerCase()
  const filteredGroups = groups.map(g => ({
    ...g,
    vars: g.vars.filter(v =>
      !search || v.label.toLowerCase().includes(searchLower) || v.syntax.toLowerCase().includes(searchLower)
    ),
  })).filter(g => g.vars.length > 0)

  const activeGroupData = (search ? filteredGroups : groups).find(g => g.id === activeGroup) || (search ? filteredGroups[0] : groups[0])

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSearch("") }}>
      <PopoverTrigger asChild>
        <button type="button"
          className={cn(
            "flex items-center gap-1.5 rounded-lg border border-border/60 bg-card text-muted-foreground hover:text-foreground hover:border-border hover:bg-accent transition-all",
            compact ? "h-6 px-1.5 text-[10px]" : "h-7 px-2 text-xs"
          )}>
          <Braces className={cn(compact ? "h-2.5 w-2.5" : "h-3 w-3")} />
          {!compact && <span className="font-mono font-medium">{"{ }"}</span>}
          <ChevronDown className={cn(compact ? "h-2 w-2" : "h-3 w-3")} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={6}
        className="w-[480px] p-0 rounded-xl overflow-hidden shadow-xl"
        style={{ maxHeight: 400 }}
      >
        <div className="flex flex-col" style={{ maxHeight: 400 }}>
          {/* Search */}
          <div className="p-2 border-b border-border/50 shrink-0">
            <Input placeholder="Search variables…" value={search}
              onChange={e => setSearch(e.target.value)}
              className="h-7 text-xs" autoFocus />
          </div>

          <div className="flex flex-1 min-h-0 overflow-hidden">
            {/* Group nav */}
            {!search && (
              <div className="w-36 shrink-0 border-r border-border/50 overflow-y-auto bg-muted/20">
                {groups.map(g => {
                  const Icon = g.icon
                  return (
                    <button key={g.id} type="button"
                      onClick={() => setActiveGroup(g.id)}
                      className={cn(
                        "w-full flex items-center gap-1.5 px-2.5 py-2 text-left transition-colors",
                        activeGroup === g.id
                          ? "bg-accent text-foreground font-medium"
                          : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                      )}>
                      <Icon className={cn("h-3 w-3 shrink-0", g.color)} />
                      <span className="text-[11px] leading-tight">{g.label}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {/* Variable list */}
            <div className="flex-1 overflow-y-auto">
              {(search ? filteredGroups : (activeGroupData ? [activeGroupData] : [])).map(group => (
                <div key={group.id}>
                  {search && (
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60 bg-muted/30 sticky top-0">
                      {group.label}
                    </div>
                  )}
                  {group.vars.map(v => (
                    <button key={v.syntax} type="button"
                      onClick={() => { onInsert(v.syntax); setOpen(false); setSearch("") }}
                      className="w-full flex items-start gap-2 px-3 py-2 text-left hover:bg-accent transition-colors group">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-foreground font-medium leading-tight">{v.label}</p>
                        {v.note && <p className="text-[10px] text-warning mt-0.5">{v.note}</p>}
                      </div>
                      <code className="text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded shrink-0 max-w-[160px] truncate group-hover:bg-muted/80">
                        {v.syntax}
                      </code>
                    </button>
                  ))}
                </div>
              ))}
              {search && filteredGroups.length === 0 && (
                <div className="px-3 py-5 text-xs text-muted-foreground text-center">No variables found</div>
              )}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

// ── Body Builder ──────────────────────────────────────────────────────────
function BodyBuilder({ body, onChange, leadFields, structuredFields = [] }) {
  const toRows = (b) => {
    if (b && typeof b === "object") return Object.entries(b).map(([k, v]) => ({ key: k, value: String(v) }))
    return [{ key: "", value: "" }]
  }
  const toObj = (rows) => rows.filter(r => r.key).reduce((a, r) => ({ ...a, [r.key]: r.value }), {})

  const [mode, setMode] = useState("visual")
  const [rows, setRows] = useState(() => toRows(body))
  const [rawText, setRawText] = useState(() =>
    typeof body === "object" ? JSON.stringify(body || {}, null, 2) : (body || "")
  )
  const [rawError, setRawError] = useState(null)
  const valueRefs = useRef([])

  const switchMode = (m) => {
    if (m === "raw") {
      setRawText(JSON.stringify(toObj(rows), null, 2))
      setRawError(null)
    } else {
      try {
        setRows(toRows(JSON.parse(rawText)))
        setRawError(null)
      } catch {
        setRawError("Fix JSON before switching")
        return
      }
    }
    setMode(m)
  }

  const updateRow = (i, field, val) => {
    const next = rows.map((r, idx) => idx === i ? { ...r, [field]: val } : r)
    setRows(next)
    onChange(toObj(next))
  }

  const addRow = (key = "", value = "") => {
    setRows(r => [...r, { key, value }])
  }

  const removeRow = (i) => {
    const next = rows.filter((_, idx) => idx !== i)
    const final = next.length ? next : [{ key: "", value: "" }]
    setRows(final)
    onChange(toObj(final))
  }

  // Derive a key name from a variable syntax like {{context.structuredData.reject_reason}} → "reject_reason"
  const deriveKey = (syntax) => {
    const inner = syntax.replace(/^\{\{|\}\}$/g, "").trim()
    const last = inner.split(".").pop() || ""
    return last.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase()
  }

  const insertVar = (i, syntax) => {
    const row = rows[i]
    const el = valueRefs.current[i]
    const cur = row.value
    const newValue = el
      ? cur.slice(0, el.selectionStart ?? cur.length) + syntax + cur.slice(el.selectionEnd ?? cur.length)
      : cur + syntax

    // If the key is empty, auto-populate it from the variable name
    if (!row.key) {
      const next = rows.map((r, idx) => idx === i ? { ...r, key: deriveKey(syntax), value: newValue } : r)
      setRows(next)
      onChange(toObj(next))
    } else {
      updateRow(i, "value", newValue)
    }

    if (el) {
      const p = (el.selectionStart ?? cur.length) + syntax.length
      setTimeout(() => { el.focus(); el.setSelectionRange(p, p) }, 0)
    }
  }

  const insertRawVar = (syntax) => {
    const ta = document.getElementById("wh-raw-body")
    if (ta) {
      const s = ta.selectionStart ?? rawText.length
      const e = ta.selectionEnd   ?? rawText.length
      const next = rawText.slice(0, s) + syntax + rawText.slice(e)
      setRawText(next)
      try { onChange(JSON.parse(next)) } catch { onChange(next) }
      setTimeout(() => { ta.focus(); const p = s + syntax.length; ta.setSelectionRange(p, p) }, 0)
    }
  }

  const applyTemplate = (tpl) => {
    const newRows = Object.entries(tpl.fields).map(([k, v]) => ({ key: k, value: v }))
    setRows(newRows)
    onChange(toObj(newRows))
    if (mode === "raw") setRawText(JSON.stringify(toObj(newRows), null, 2))
  }

  const handleRawChange = (val) => {
    setRawText(val)
    try { onChange(JSON.parse(val)); setRawError(null) }
    catch { onChange(val); setRawError("Invalid JSON") }
  }

  const rowCount = rows.filter(r => r.key).length

  return (
    <div className="space-y-3">

      {/* Quick templates */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Quick Templates</p>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_TEMPLATES.map(tpl => {
            const Icon = tpl.icon
            return (
              <button key={tpl.label} type="button" onClick={() => applyTemplate(tpl)}
                className="flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-border/60 bg-card text-xs text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-primary/5 transition-all">
                <Icon className="h-3 w-3" />
                {tpl.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Mode toggle + var picker */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-0.5 bg-muted p-0.5 rounded-lg">
          {["visual", "raw"].map(m => (
            <button key={m} type="button" onClick={() => switchMode(m)}
              className={cn(
                "h-6 px-2.5 text-[11px] font-medium rounded-md transition-all",
                mode === m ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
              )}>
              {m === "visual" ? "Visual" : "Raw JSON"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {rowCount > 0 && (
            <span className="text-[11px] text-muted-foreground/60">{rowCount} field{rowCount !== 1 ? "s" : ""}</span>
          )}
          <VariablePicker leadFields={leadFields} structuredFields={structuredFields} onInsert={mode === "raw" ? insertRawVar : (s) => {
            // insert into last focused row or last row
            const lastIdx = rows.length - 1
            insertVar(lastIdx, s)
          }} />
        </div>
      </div>

      {rawError && mode === "raw" && (
        <div className="flex items-center gap-1.5 text-xs text-destructive">
          <AlertTriangle className="h-3 w-3 shrink-0" />{rawError}
        </div>
      )}

      {/* Visual rows */}
      {mode === "visual" && (
        <div className="rounded-xl border border-border/60 overflow-hidden">
          {rows.length > 0 && (
            <div className="grid items-center gap-2 px-3 py-1.5 bg-muted/30 border-b border-border/40"
              style={{ gridTemplateColumns: "1fr 1fr auto auto" }}>
              <span className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wider">Key</span>
              <span className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wider">Value / Variable</span>
              <span />
              <span />
            </div>
          )}
          <div className="divide-y divide-border/30">
            {rows.map((row, i) => (
              <div key={i} className="grid items-center gap-2 px-3 py-1.5 group hover:bg-accent/30 transition-colors"
                style={{ gridTemplateColumns: "1fr 1fr auto auto" }}>
                <Input value={row.key ?? ""} onChange={e => updateRow(i, "key", e.target.value)}
                  placeholder="field_name" className="h-7 text-xs font-mono border-0 bg-transparent focus:bg-background focus:border focus:border-border p-1 rounded transition-all" />
                <Input ref={el => valueRefs.current[i] = el} value={row.value ?? ""}
                  onChange={e => updateRow(i, "value", e.target.value)}
                  placeholder="value or {{variable}}"
                  className={cn(
                    "h-7 text-xs border-0 bg-transparent focus:bg-background focus:border focus:border-border p-1 rounded transition-all",
                    row.value.includes("{{") ? "font-mono text-primary" : ""
                  )} />
                <VariablePicker leadFields={leadFields} structuredFields={structuredFields} onInsert={s => insertVar(i, s)} compact />
                <button type="button" onClick={() => removeRow(i)}
                  className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground/40 opacity-0 group-hover:opacity-100 hover:text-destructive hover:bg-destructive/10 transition-all">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="px-3 py-2 border-t border-border/40 bg-muted/20">
            <button type="button" onClick={() => addRow()}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <Plus className="h-3 w-3" />Add field
            </button>
          </div>
        </div>
      )}

      {/* Raw JSON */}
      {mode === "raw" && (
        <div className="rounded-xl border border-border/60 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-1.5 bg-muted/30 border-b border-border/40">
            <span className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wider font-mono">JSON</span>
            {rawError && <span className="text-[10px] text-destructive">{rawError}</span>}
          </div>
          <Textarea id="wh-raw-body" value={rawText} onChange={e => handleRawChange(e.target.value)}
            className={cn("font-mono text-xs resize-none rounded-none border-0 focus-visible:ring-0 bg-muted/10", rawError ? "text-destructive" : "")}
            rows={8}
            placeholder={'{\n  "lead_id": "{{lead._id}}",\n  "name": "{{lead.firstName}}",\n  "outcome": "{{context.displayName}}"\n}'} />
        </div>
      )}
    </div>
  )
}

// ── Headers Editor ────────────────────────────────────────────────────────
function HeadersEditor({ headers, onChange }) {
  const [key, setKey] = useState("")
  const [val, setVal] = useState("")

  const add = () => {
    if (!key.trim()) return
    onChange({ ...headers, [key.trim()]: val })
    setKey(""); setVal("")
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2 items-center">
        <Input value={key} onChange={e => setKey(e.target.value)} placeholder="X-Header-Name"
          className="h-8 text-xs font-mono flex-1" onKeyDown={e => e.key === "Enter" && add()} />
        <Input value={val} onChange={e => setVal(e.target.value)} placeholder="value"
          className="h-8 text-xs flex-1" onKeyDown={e => e.key === "Enter" && add()} />
        <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0 shrink-0" onClick={add}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>

      {Object.keys(headers || {}).length > 0 ? (
        <div className="rounded-xl border border-border/60 overflow-hidden divide-y divide-border/30">
          {Object.entries(headers).map(([k, v]) => (
            <div key={k} className="flex items-center gap-3 px-3 py-2 bg-card group hover:bg-accent/30 transition-colors">
              <code className="text-xs font-mono font-medium text-foreground w-40 truncate shrink-0">{k}</code>
              <span className="text-muted-foreground/40 text-xs shrink-0">:</span>
              <span className="text-xs text-muted-foreground flex-1 truncate">{v}</span>
              <button type="button" onClick={() => { const h = { ...headers }; delete h[k]; onChange(h) }}
                className="opacity-0 group-hover:opacity-100 h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:text-destructive transition-all shrink-0">
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border/50 py-4 text-center">
          <p className="text-xs text-muted-foreground/50">No custom headers</p>
          <p className="text-[11px] text-muted-foreground/40 mt-0.5"><code className="bg-muted px-1 rounded text-[10px]">Content-Type: application/json</code> is always sent</p>
        </div>
      )}
    </div>
  )
}

// ── Auth Editor ───────────────────────────────────────────────────────────
function AuthEditor({ auth, onChange }) {
  const [show, setShow] = useState(false)
  const type = auth?.type || "none"
  const creds = auth?.credentials || {}

  const setType = t => onChange({ type: t, credentials: {} })
  const setCred = (k, v) => onChange({ ...auth, credentials: { ...creds, [k]: v } })

  const AUTH_TYPES = [
    { id: "none",    label: "None" },
    { id: "bearer",  label: "Bearer Token", icon: Key },
    { id: "basic",   label: "Basic Auth",   icon: User },
    { id: "api_key", label: "API Key",       icon: Lock },
  ]

  return (
    <div className="space-y-4">
      {/* Type selector */}
      <div className="grid grid-cols-4 gap-1.5">
        {AUTH_TYPES.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setType(id)}
            className={cn(
              "flex flex-col items-center gap-1 py-2 px-1 rounded-xl border text-center transition-all",
              type === id
                ? "border-primary bg-primary/8 text-primary shadow-sm"
                : "border-border bg-card text-muted-foreground hover:border-border/80 hover:text-foreground"
            )}>
            {Icon && <Icon className="h-3.5 w-3.5" />}
            <span className="text-[11px] font-medium leading-tight">{label}</span>
          </button>
        ))}
      </div>

      {type === "none" && (
        <div className="rounded-xl border border-dashed border-border/50 py-4 text-center">
          <p className="text-xs text-muted-foreground/50">No authentication</p>
        </div>
      )}

      {type === "bearer" && (
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Token</Label>
          <div className="relative">
            <Input type={show ? "text" : "password"} value={creds.token || ""}
              onChange={e => setCred("token", e.target.value)}
              placeholder="your-token-here" className="h-9 text-xs pr-10 font-mono" />
            <button type="button" onClick={() => setShow(s => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground/60">Sent as: <code className="bg-muted px-1 rounded text-[10px]">Authorization: Bearer …</code></p>
        </div>
      )}

      {type === "basic" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Username</Label>
            <Input value={creds.username || ""} onChange={e => setCred("username", e.target.value)}
              placeholder="username" className="h-9 text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Password</Label>
            <div className="relative">
              <Input type={show ? "text" : "password"} value={creds.password || ""}
                onChange={e => setCred("password", e.target.value)}
                placeholder="password" className="h-9 text-xs pr-10" />
              <button type="button" onClick={() => setShow(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {type === "api_key" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Header Name</Label>
            <Input value={creds.headerName || ""} onChange={e => setCred("headerName", e.target.value)}
              placeholder="X-API-Key" className="h-9 text-xs font-mono" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">API Key</Label>
            <div className="relative">
              <Input type={show ? "text" : "password"} value={creds.key || ""}
                onChange={e => setCred("key", e.target.value)}
                placeholder="your-key" className="h-9 text-xs pr-10 font-mono" />
              <button type="button" onClick={() => setShow(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Test Result ───────────────────────────────────────────────────────────
function TestResult({ result, onClose }) {
  const [showPayload, setShowPayload] = useState(false)
  const [copied, setCopied] = useState(null)

  const copy = (key, text) => {
    navigator.clipboard.writeText(typeof text === "object" ? JSON.stringify(text, null, 2) : String(text))
    setCopied(key); setTimeout(() => setCopied(null), 1500)
  }

  const statusOk = result.success
  const statusClass = statusOk
    ? "border-success/30 bg-success/5"
    : "border-destructive/30 bg-destructive/5"
  const code = result.statusCode

  return (
    <div className={cn("rounded-xl border overflow-hidden", statusClass)}>
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          {statusOk
            ? <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
            : <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />}
          <span className={cn("text-sm font-semibold", statusOk ? "text-success" : "text-destructive")}>
            {statusOk ? "Success" : "Failed"}
          </span>
          {code && (
            <span className={cn(
              "text-xs font-mono px-2 py-0.5 rounded-full font-semibold border",
              code >= 200 && code < 300 ? "bg-success/10 text-success border-success/30"
              : code >= 400 ? "bg-destructive/10 text-destructive border-destructive/30"
              : "bg-muted text-foreground border-border"
            )}>{code} {result.statusText}</span>
          )}
          {result.durationMs && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" />{result.durationMs}ms
            </span>
          )}
          {result.usedSampleData && <Badge variant="outline" className="text-[10px]">Sample Data</Badge>}
        </div>
        <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground text-sm leading-none">✕</button>
      </div>

      {/* Error */}
      {result.error && (
        <div className="mx-4 mb-3 px-3 py-2 rounded-lg bg-destructive/10 border border-destructive/20">
          <code className="text-xs text-destructive font-mono">{result.error}</code>
        </div>
      )}

      {/* Response */}
      {result.response !== undefined && (
        <div className="px-4 pb-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Response</span>
            <button type="button" onClick={() => copy("resp", result.response)}
              className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
              {copied === "resp" ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
              {copied === "resp" ? "Copied" : "Copy"}
            </button>
          </div>
          <pre className="text-xs bg-background/60 rounded-lg p-3 overflow-x-auto max-h-28 font-mono text-foreground border border-border/40">
            {typeof result.response === "object" ? JSON.stringify(result.response, null, 2) : String(result.response)}
          </pre>
        </div>
      )}

      {/* Payload sent (collapsible) */}
      {result.resolvedBody !== undefined && (
        <div className="px-4 pb-3">
          <button type="button" onClick={() => setShowPayload(s => !s)}
            className="flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground mb-1.5">
            {showPayload ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            Payload sent (variables resolved)
          </button>
          {showPayload && (
            <pre className="text-xs bg-background/60 rounded-lg p-3 overflow-x-auto max-h-28 font-mono text-foreground border border-border/40">
              {typeof result.resolvedBody === "object"
                ? JSON.stringify(result.resolvedBody, null, 2)
                : String(result.resolvedBody)}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// Main component
// ══════════════════════════════════════════════════════════════════════════
export default function WebhookConfigPanel({ config, onChange, leadFields = [], categoryId }) {
  const api = useApi()
  const { activeUserId, activeAgencyId } = useAuthStore()
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)

  const { data: structuredSchemaData } = useQuery({
    queryKey: ["structuredDataSchema", categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      const res = await api.get(`/api/structured-data-schema/category/${categoryId}`)
      return res.data
    },
    enabled: !!categoryId,
  })
  const structuredFields = structuredSchemaData?.schema?.fields || []

  const wh = config.webhookConfig || {
    url: "", method: "POST", headers: {}, body: {},
    authentication: { type: "none", credentials: {} }
  }

  const update = useCallback((patch) => {
    onChange({ ...config, webhookConfig: { ...wh, ...patch } })
  }, [config, wh, onChange])

  const handleTest = async () => {
    if (!wh.url) { toast.error("Enter a URL first"); return }
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.post("/api/workflows/test-webhook", { webhookConfig: wh })
      setTestResult(res.data)
    } catch (err) {
      setTestResult({ success: false, error: err.response?.data?.message || err.message })
    } finally {
      setTesting(false)
    }
  }

  const method = wh.method || "POST"
  const methodStyle = METHOD_STYLE[method] || METHOD_STYLE.POST
  const hasAuth = wh.authentication?.type && wh.authentication.type !== "none"
  const headerCount = Object.keys(wh.headers || {}).length
  const bodyCount = wh.body && typeof wh.body === "object" ? Object.keys(wh.body).length : (wh.body ? 1 : 0)

  return (
    <TooltipProvider>
    <div className="space-y-4">

      {/* ── URL row ── */}
      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">Endpoint URL</Label>
        <div className="flex gap-2 items-stretch">

          {/* Method badge */}
          <Select value={method} onValueChange={v => update({ method: v })}>
            <SelectTrigger className={cn("h-9 w-[90px] shrink-0 font-mono text-xs font-bold border rounded-lg", methodStyle.bg)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HTTP_METHODS.map(m => (
                <SelectItem key={m} value={m}>
                  <span className={cn("font-mono font-bold text-xs", METHOD_STYLE[m]?.bg.split(" ")[1])}>{m}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* URL */}
          <Input value={wh.url ?? ""} onChange={e => update({ url: e.target.value })}
            placeholder="https://api.example.com/webhook"
            className="h-9 text-sm flex-1 font-mono" />

          {/* Test button */}
          <Button type="button" variant="outline" size="sm"
            onClick={handleTest} disabled={testing || !wh.url}
            className="h-9 px-3 gap-1.5 shrink-0 min-w-[76px]">
            {testing
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Testing</>
              : <><FlaskConical className="h-3.5 w-3.5" />Test</>}
          </Button>
        </div>

        {/* Test result */}
        {testResult && (
          <div className="mt-2">
            <TestResult result={testResult} onClose={() => setTestResult(null)} />
          </div>
        )}
      </div>

      {/* ── Tabs ── */}
      <Tabs defaultValue="body">
        <TabsList className="w-full h-9 rounded-xl border border-border/60 bg-muted/30 p-0.5">
          <TabsTrigger value="body" className="flex-1 h-full rounded-lg text-xs gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
            Body
            {bodyCount > 0 && (
              <span className="h-4 min-w-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-semibold">
                {bodyCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="headers" className="flex-1 h-full rounded-lg text-xs gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
            Headers
            {headerCount > 0 && (
              <span className="h-4 min-w-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-semibold">
                {headerCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="auth" className="flex-1 h-full rounded-lg text-xs gap-1.5 data-[state=active]:bg-background data-[state=active]:shadow-sm">
            Auth
            {hasAuth && <span className="h-2 w-2 rounded-full bg-primary" />}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="body" className="mt-3">
          {method === "GET" ? (
            <div className="rounded-xl border border-dashed border-border/50 py-6 text-center">
              <p className="text-xs text-muted-foreground/50">GET requests don't have a body</p>
            </div>
          ) : (
            <BodyBuilder body={wh.body} onChange={body => update({ body })} leadFields={leadFields} structuredFields={structuredFields} />
          )}
        </TabsContent>

        <TabsContent value="headers" className="mt-3">
          <HeadersEditor headers={wh.headers || {}} onChange={headers => update({ headers })} />
        </TabsContent>

        <TabsContent value="auth" className="mt-3">
          <AuthEditor
            auth={wh.authentication || { type: "none", credentials: {} }}
            onChange={authentication => update({ authentication })} />
        </TabsContent>
      </Tabs>

    </div>
    </TooltipProvider>
  )
}
