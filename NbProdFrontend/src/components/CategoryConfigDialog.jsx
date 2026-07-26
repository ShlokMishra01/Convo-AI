"use client"
import React, { useState, useEffect, useMemo } from "react"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader,
  DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { OutcomeBadge } from "@/components/ui/outcome-badge"
import {
  Plus, Trash2, Save, Loader2, Lock, CheckCircle2, PhoneOff, CalendarClock,
  Star, Pencil, ChevronUp, ChevronDown, ListChecks, ClipboardList, Sparkles,
} from "lucide-react"
import { useApi } from "@/app/allutils/hooks/useApi"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

/*
 * Configuration for one voice agent: the lead fields it works with, the details
 * it collects on a call, and how its calls are scored.
 *
 * This screen previously exposed the data model directly — tabs named "Field
 * Schema" and "Structured Data", a required "internal name" the user had to
 * invent, and four unlabelled dots per row carrying the settings that actually
 * change behaviour. Everything here is a presentation change: the payloads sent
 * to the API are byte-for-byte what they were.
 *
 * Three rules hold the redesign together:
 *   1. Nothing is named after its storage. Tabs, columns and toggles say what
 *      the thing does for the business.
 *   2. Identifiers are derived, not asked for. `meeting_booked` comes from
 *      "Meeting Booked" automatically and lives under Advanced.
 *   3. State is spelled out. Every setting that is on says so in words.
 */

// Plain-language type names. The values are the stored ones and must not change.
const FIELD_TYPES = [
  { value: "text",        label: "Text" },
  { value: "email",       label: "Email address" },
  { value: "phone",       label: "Phone number" },
  { value: "number",      label: "Number" },
  { value: "date",        label: "Date" },
  { value: "datetime",    label: "Date & time" },
  { value: "select",      label: "Dropdown (single select)" },
  { value: "multiselect", label: "Dropdown (multi-select)" },
  { value: "textarea",    label: "Multi-line text" },
  { value: "boolean",     label: "Yes/No" },
  { value: "greet",       label: "Greeting" },
]

const COLLECTED_TYPES = [
  { value: "text",     label: "Text" },
  { value: "number",   label: "Number" },
  { value: "date",     label: "Date" },
  { value: "datetime", label: "Date & time" },
  { value: "time",     label: "Time" },
  { value: "boolean",  label: "Yes/No" },
  { value: "select",   label: "Predefined list" },
]

/*
 * What each outcome toggle actually does downstream. Written as consequences —
 * "Stops calling this lead" rather than "marksAsCompleted" — because that is the
 * only thing the person choosing it needs to predict.
 */
const OUTCOME_EFFECTS = [
  {
    key: "marksAsCompleted",
    label: "Mark lead as complete",
    help: "No further attempts, even if retries remain.",
    chip: "Completes lead",
    icon: CheckCircle2,
    tone: "text-success",
  },
  {
    key: "marksAsDND",
    label: "Add to Do Not Call",
    help: "Suppresses this number across every voice agent.",
    chip: "Do Not Call",
    icon: PhoneOff,
    tone: "text-destructive",
  },
  {
    key: "requiresFollowUp",
    label: "Schedule a callback",
    help: "Books a further attempt using the captured call-back time.",
    chip: "Schedules callback",
    icon: CalendarClock,
    tone: "text-warning",
  },
  {
    key: "countsAsQualified",
    label: "Count as qualified",
    help: "Counted in the qualified-leads metric on your dashboard.",
    chip: "Qualified",
    icon: Star,
    tone: "text-info",
  },
]

const FIELD_EFFECTS = [
  {
    key: "isRequired",
    label: "Required",
    help: "Leads cannot be saved or imported without a value.",
    chip: "Required",
  },
  {
    key: "isVisible",
    label: "Show in leads table",
    help: "Turn off to store the value without showing it as a column.",
    chip: "Hidden",
    invert: true, // the chip appears when this is OFF
  },
  {
    key: "callVariable",
    label: "Available to the AI on calls",
    help: "The AI can reference this during the call, such as a first name or booking reference.",
    chip: "Used by AI",
  },
]

const EMPTY_OUTCOME = {
  internalName: "", displayName: "", description: "",
  isSystemOutcome: false, marksAsCompleted: false, marksAsDND: false,
  requiresFollowUp: false, countsAsQualified: false,
  color: "#00785C", order: 1, rescheduleTimeFields: [],
}

const EMPTY_FIELD = {
  fieldName: "", displayName: "", fieldType: "text",
  isRequired: false, isVisible: true, callVariable: false, customValue: null, order: 1,
}

/* Identifiers are derived from what the user typed, so they never have to invent one. */
const toSnake = (s) => (s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
const toCamel = (s) => {
  const parts = toSnake(s).split("_").filter(Boolean)
  if (!parts.length) return ""
  return parts[0] + parts.slice(1).map((w) => w[0].toUpperCase() + w.slice(1)).join("")
}
/* Sort by stored order, then let array position be the order from here on. */
const byOrder = (a, b) => (a?.order ?? 0) - (b?.order ?? 0)
/* Array position is the truth on save — no more hand-typed order numbers. */
const renumber = (list) => list.map((item, i) => ({ ...item, order: i + 1 }))

export default function CategoryConfigDialog({ isOpen, onClose, category }) {
  const api = useApi()
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState("fields")

  // ── Queries ────────────────────────────────────────────────────────────────
  const { data: fieldSchemaData }          = useQuery({ queryKey: ["fieldSchema", category?._id],          queryFn: async () => { try { return (await api.get(`/api/field-schema/category/${category._id}`)).data } catch { return null } }, enabled: isOpen && !!category?._id })
  const { data: outcomesData }             = useQuery({ queryKey: ["outcomes", category?._id],             queryFn: async () => { try { return (await api.get(`/api/outcomes/category/${category._id}`)).data }       catch { return null } }, enabled: isOpen && !!category?._id })
  const { data: defaultFields }            = useQuery({ queryKey: ["defaultFieldSchema"],                  queryFn: async () => { try { return (await api.get("/api/field-schema/default")).data }                   catch { return null } } })
  const { data: defaultOutcomes }          = useQuery({ queryKey: ["defaultOutcomes"],                     queryFn: async () => { try { return (await api.get("/api/outcomes/default")).data }                        catch { return null } } })
  const { data: structuredDataSchemaData } = useQuery({ queryKey: ["structuredDataSchema", category?._id], queryFn: async () => { try { return (await api.get(`/api/structured-data-schema/category/${category._id}`)).data } catch { return null } }, enabled: isOpen && !!category?._id })

  // ── Local state ────────────────────────────────────────────────────────────
  const [useDefaultSchema,               setUseDefaultSchema]               = useState(true)
  const [useDefaultOutcomes,             setUseDefaultOutcomes]             = useState(true)
  const [useDefaultStructuredDataSchema, setUseDefaultStructuredDataSchema] = useState(true)
  const [fieldConfigurations,            setFieldConfigurations]            = useState([])
  const [outcomes,                       setOutcomes]                       = useState([])
  const [structuredDataFields,           setStructuredDataFields]           = useState([])

  const [outcomeDialog, setOutcomeDialog] = useState({ open: false, index: null, draft: null })
  const [fieldDialog,   setFieldDialog]   = useState({ open: false, index: null, draft: null })

  // ── Init from fetched data ─────────────────────────────────────────────────
  useEffect(() => {
    if (fieldSchemaData) {
      setUseDefaultSchema(fieldSchemaData.useDefault || false)
      setFieldConfigurations([...(fieldSchemaData.schema || [])].sort(byOrder))
    } else if (defaultFields) {
      setFieldConfigurations([...(defaultFields.schema || [])].sort(byOrder))
    }
  }, [fieldSchemaData, defaultFields])

  useEffect(() => {
    if (outcomesData) {
      setUseDefaultOutcomes(outcomesData.useDefault || false)
      setOutcomes([...(outcomesData.outcomes || [])].sort(byOrder))
    } else if (defaultOutcomes) {
      setOutcomes([...(defaultOutcomes.outcomes || [])].sort(byOrder))
    }
  }, [outcomesData, defaultOutcomes])

  useEffect(() => {
    if (structuredDataSchemaData) {
      setUseDefaultStructuredDataSchema(structuredDataSchemaData.useDefault || false)
      setStructuredDataFields([...(structuredDataSchemaData.schema?.fields || [])].sort(byOrder))
    } else {
      setStructuredDataFields([])
    }
  }, [structuredDataSchemaData])

  // ── Mutations ──────────────────────────────────────────────────────────────
  const saveFieldSchemaMutation = useMutation({
    mutationFn: (data) => api.post(`/api/field-schema/category/${category._id}`, data).then(r => r.data),
    onSuccess: () => { toast.success("Lead fields saved"); queryClient.invalidateQueries(["fieldSchema", category?._id]) },
    onError:   (e) => toast.error(e.response?.data?.message || "Could not save the lead fields"),
  })

  const saveOutcomesMutation = useMutation({
    mutationFn: (data) => api.post(`/api/outcomes/category/${category._id}`, data).then(r => r?.data || r),
    onSuccess: (d) => { toast.success(d?.message || "Call outcomes saved"); queryClient.invalidateQueries(["outcomes", category?._id]) },
    onError:   (e) => toast.error(e.response?.data?.message || e.message || "Could not save the call outcomes"),
  })

  const saveStructuredDataSchemaMutation = useMutation({
    mutationFn: (data) => api.post(`/api/structured-data-schema/category/${category._id}`, data).then(r => r.data),
    onSuccess: () => { toast.success("Call details saved"); queryClient.invalidateQueries(["structuredDataSchema", category?._id]) },
    onError:   (e) => toast.error(e.response?.data?.message || "Could not save the call details"),
  })

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleSaveFieldSchema = () =>
    saveFieldSchemaMutation.mutate({
      fieldConfigurations: useDefaultSchema ? [] : renumber(fieldConfigurations),
      useDefaultSchema,
    })

  const handleSaveOutcomes = () => {
    if (!useDefaultOutcomes && (!outcomes || outcomes.length === 0)) {
      toast.error("Add at least one outcome, or switch back to the standard set")
      return
    }
    if (!useDefaultOutcomes) {
      for (let i = 0; i < outcomes.length; i++) {
        if (!outcomes[i].internalName || !outcomes[i].displayName) {
          toast.error(`Outcome ${i + 1} still needs a name`)
          return
        }
      }
    }
    saveOutcomesMutation.mutate({ outcomes: useDefaultOutcomes ? [] : renumber(outcomes), useDefaultOutcomes })
  }

  const handleSaveStructuredDataSchema = () => {
    if (!useDefaultStructuredDataSchema) {
      for (let i = 0; i < structuredDataFields.length; i++) {
        const f = structuredDataFields[i]
        if (!f.fieldName || !f.displayName || !f.dataType) {
          toast.error(`Detail ${i + 1} still needs a name`)
          return
        }
        if (f.dataType === "select" && (!f.options || f.options.length === 0)) {
          toast.error(`"${f.displayName}" needs at least one choice`)
          return
        }
      }
    }
    saveStructuredDataSchemaMutation.mutate({
      fields: useDefaultStructuredDataSchema ? [] : renumber(structuredDataFields),
      useDefaultSchema: useDefaultStructuredDataSchema,
    })
  }

  // Fields the product depends on — renaming or deleting them breaks calling.
  const MANDATORY_FIELDS = ["currentstatus", "finaloutcome", "leadstage", "attempt"]
  const isMandatory = (name) => MANDATORY_FIELDS.includes((name || "").toLowerCase())

  const openAddField  = () => setFieldDialog({ open: true, index: null, draft: { ...EMPTY_FIELD } })
  const openEditField = (index) => setFieldDialog({ open: true, index, draft: { ...fieldConfigurations[index] } })

  /*
   * Typing a label fills the identifier in behind the scenes. It stops
   * auto-filling the moment the user edits the identifier themselves, which is
   * detected by comparing against what the previous label would have produced.
   */
  const handleFieldDraftChange = (key, val) => setFieldDialog(d => {
    const draft = { ...d.draft, [key]: val }
    if (key === "displayName" && !isMandatory(d.draft.fieldName)) {
      const untouched = !d.draft.fieldName || d.draft.fieldName === toCamel(d.draft.displayName)
      if (untouched) draft.fieldName = toCamel(val)
    }
    return { ...d, draft }
  })

  const confirmField = () => {
    const { index, draft } = fieldDialog
    const next = { ...draft, fieldName: draft.fieldName || toCamel(draft.displayName) }
    if (!next.displayName) { toast.error("Give the field a name") ; return }
    if (!next.fieldName)   { toast.error("That name needs at least one letter or number"); return }
    const clash = fieldConfigurations.some((f, i) => i !== index && f.fieldName === next.fieldName)
    if (clash) { toast.error(`Another field already uses the ID "${next.fieldName}"`); return }
    setFieldConfigurations(prev => index === null ? [...prev, next] : prev.map((f, i) => i === index ? next : f))
    setFieldDialog({ open: false, index: null, draft: null })
  }

  const removeField = (index) => {
    if (isMandatory(fieldConfigurations[index]?.fieldName)) { toast.error("This field is needed for calling and cannot be removed"); return }
    setFieldConfigurations(prev => prev.filter((_, i) => i !== index))
  }

  const openAddOutcome  = () => setOutcomeDialog({ open: true, index: null, draft: { ...EMPTY_OUTCOME } })
  const openEditOutcome = (index) => setOutcomeDialog({ open: true, index, draft: { ...outcomes[index] } })

  const handleOutcomeDraftChange = (key, val) => setOutcomeDialog(d => {
    const draft = { ...d.draft, [key]: val }
    if (key === "displayName") {
      const untouched = !d.draft.internalName || d.draft.internalName === toSnake(d.draft.displayName)
      if (untouched) draft.internalName = toSnake(val)
    }
    return { ...d, draft }
  })

  const confirmOutcome = () => {
    const { index, draft } = outcomeDialog
    const next = { ...draft, internalName: draft.internalName || toSnake(draft.displayName) }
    if (!next.displayName) { toast.error("Give the outcome a name"); return }
    if (!next.internalName) { toast.error("That name needs at least one letter or number"); return }
    const clash = outcomes.some((o, i) => i !== index && o.internalName === next.internalName)
    if (clash) { toast.error(`Another outcome already uses the ID "${next.internalName}"`); return }
    setOutcomes(prev => index === null ? [...prev, next] : prev.map((o, i) => i === index ? next : o))
    setOutcomeDialog({ open: false, index: null, draft: null })
  }

  const removeOutcome = (index) => setOutcomes(prev => prev.filter((_, i) => i !== index))
  const handleOutcomeInlineChange = (index, key, val) => setOutcomes(prev => prev.map((o, i) => i === index ? { ...o, [key]: val } : o))

  // Collected details
  const handleAddStructuredDataField = () =>
    setStructuredDataFields(prev => [...prev, { fieldName:"",displayName:"",dataType:"text",description:"",required:false,order:prev.length+1,options:[],validation:{} }])

  const removeStructuredDataField = (index) => {
    if (isDefaultRescheduleField(structuredDataFields[index]?.fieldName)) { toast.error("Call-back timing details are built in and cannot be removed"); return }
    setStructuredDataFields(prev => prev.filter((_, i) => i !== index))
  }

  const handleStructuredDataFieldChange = (index, key, val) => {
    setStructuredDataFields(prev => prev.map((f, i) => {
      if (i !== index) return f
      const next = { ...f, [key]: val, ...(key === "dataType" && val !== "select" ? { options: [] } : {}) }
      // Same derive-the-identifier behaviour as the other two tabs.
      if (key === "displayName" && !isDefaultRescheduleField(f.fieldName)) {
        const untouched = !f.fieldName || f.fieldName === toSnake(f.displayName)
        if (untouched) next.fieldName = toSnake(val)
      }
      return next
    }))
  }

  const handleAddStructuredDataOption    = (fi) => setStructuredDataFields(prev => prev.map((f,i) => i===fi ? {...f, options:[...(f.options||[]),""]} : f))
  const handleRemoveStructuredDataOption = (fi, oi) => setStructuredDataFields(prev => prev.map((f,i) => i===fi ? {...f, options:f.options.filter((_,j)=>j!==oi)} : f))
  const handleStructuredDataOptionChange = (fi, oi, val) => setStructuredDataFields(prev => prev.map((f,i) => i===fi ? {...f, options:f.options.map((o,j)=>j===oi?val:o)} : f))

  const parseCommaList  = (s) => (s||"").split(",").map(x=>x.trim()).filter(Boolean)
  const formatCommaList = (a) => Array.isArray(a) ? a.join(", ") : ""

  const isDefaultRescheduleField = (n) => ["call_later_datetime","call_later_time_expression","call_later_time"].includes(n)

  /* Generic move-up / move-down, shared by all three lists. */
  const move = (setter) => (index, delta) => setter(prev => {
    const target = index + delta
    if (target < 0 || target >= prev.length) return prev
    const next = [...prev]
    ;[next[index], next[target]] = [next[target], next[index]]
    return next
  })
  const moveField    = move(setFieldConfigurations)
  const moveOutcome  = move(setOutcomes)
  const moveDetail   = move(setStructuredDataFields)

  const availableSchemaFields = useMemo(() => {
    if (!structuredDataSchemaData || structuredDataSchemaData.useDefault || !structuredDataSchemaData.schema?.fields) {
      return [
        { value: "call_later_datetime",         label: "An exact date and time",      dataType: "datetime" },
        { value: "call_later_time_expression",  label: "A phrase like \"after lunch\"", dataType: "text" },
        { value: "call_later_time",             label: "A number of seconds from now", dataType: "number" },
      ]
    }
    return structuredDataSchemaData.schema.fields.map(f => ({ value: f.fieldName, label: f.displayName || f.fieldName, dataType: f.dataType }))
  }, [structuredDataSchemaData])

  const dateTimeSchemaFields = useMemo(() => availableSchemaFields.filter(f => ["datetime","date","time"].includes(f.dataType)), [availableSchemaFields])

  if (!category) return null

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <TooltipProvider>
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[92vh] p-0 flex flex-col">

        <DialogHeader className="px-6 pt-5 pb-4 border-b border-border flex-shrink-0">
          <DialogTitle className="text-lg font-bold">{category.category} settings</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            The lead fields this voice agent works with, the data it captures on calls,
            and the results it can assign.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col overflow-hidden">

            <div className="px-6 pt-3 pb-3 border-b border-border flex-shrink-0">
              <TabsList className="w-full grid grid-cols-3">
                <TabsTrigger value="fields">Lead fields</TabsTrigger>
                <TabsTrigger value="structuredData">Call data</TabsTrigger>
                <TabsTrigger value="outcomes">Call outcomes</TabsTrigger>
              </TabsList>
            </div>

            {/* ── Lead fields ──────────────────────────────────────────────── */}
            <TabsContent value="fields" className="flex-1 flex flex-col overflow-hidden mt-0">
              <TabIntro>
                The information stored against every lead. These are the columns in the
                leads table and the fields on the Add Lead form.
              </TabIntro>

              <SetupChoice
                usingStandard={useDefaultSchema}
                onChange={setUseDefaultSchema}
                standardLabel="Standard lead fields"
                standardHelp="Name, contact details and call-tracking fields. Suits most teams."
                customLabel="Your own lead fields"
                customHelp="Start from the standard set and add your own fields."
                addLabel="Add field"
                onAdd={openAddField}
              />

              <div className="flex-1 overflow-y-auto px-6 py-4">
                {useDefaultSchema ? (
                  <StandardPreview
                    items={(defaultFields?.schema || []).map(f => f.displayName || f.fieldName)}
                    fallback={["First Name","Last Name","Email","Mobile Number","Lead Stage","Current Status","Final Outcome","Attempt"]}
                  />
                ) : (
                  <div className="space-y-2">
                    {fieldConfigurations.map((field, index) => {
                      const locked = isMandatory(field.fieldName)
                      return (
                        <RowShell key={field.fieldName || index} locked={locked}
                          index={index} total={fieldConfigurations.length} onMove={moveField}>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {locked && (
                                <Tooltip><TooltipTrigger asChild>
                                  <Lock className="h-3 w-3 text-muted-foreground shrink-0" />
                                </TooltipTrigger><TooltipContent>Built in — calling depends on this field</TooltipContent></Tooltip>
                              )}
                              <span className="text-sm font-medium truncate">
                                {field.displayName || <span className="italic text-muted-foreground font-normal">Unnamed</span>}
                              </span>
                              <span className="text-xs text-muted-foreground shrink-0">
                                · {FIELD_TYPES.find(t => t.value === field.fieldType)?.label || field.fieldType}
                              </span>
                            </div>
                            <ChipRow effects={FIELD_EFFECTS} item={field} />
                          </div>
                          <RowActions
                            onEdit={() => openEditField(index)}
                            onRemove={locked ? null : () => removeField(index)}
                            lockedReason="Built in — cannot be removed"
                          />
                        </RowShell>
                      )
                    })}
                    {fieldConfigurations.length === 0 && (
                      <EmptyState icon={<ClipboardList className="h-5 w-5" />}
                        label="No lead fields yet"
                        sub="Add the details you want stored against every lead."
                        onAdd={openAddField} addLabel="Add the first field" />
                    )}
                  </div>
                )}
              </div>

              <SaveBar onSave={handleSaveFieldSchema} pending={saveFieldSchemaMutation.isPending} label="Save lead fields" />
            </TabsContent>

            {/* ── Collected on the call ────────────────────────────────────── */}
            <TabsContent value="structuredData" className="flex-1 flex flex-col overflow-hidden mt-0">
              <TabIntro>
                Values the AI extracts from the conversation — a party size, a policy
                number, a call-back time. Describe each one and the AI captures it
                from what the customer says.
              </TabIntro>

              <SetupChoice
                usingStandard={useDefaultStructuredDataSchema}
                onChange={setUseDefaultStructuredDataSchema}
                standardLabel="Call-back timing only"
                standardHelp="The AI captures when to call back. Nothing else is stored."
                customLabel="Custom call data"
                customHelp="Capture values specific to your business alongside call-back timing."
                addLabel="Add field"
                onAdd={handleAddStructuredDataField}
              />

              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                {useDefaultStructuredDataSchema ? (
                  <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                    <p className="text-sm font-medium text-foreground">
                      The AI captures the call-back time in whichever form the customer gives it:
                    </p>
                    <ul className="space-y-1.5 text-sm text-muted-foreground">
                      <li>· An exact date and time — “Tuesday at 3pm”</li>
                      <li>· A rough phrase — “sometime after lunch”</li>
                      <li>· A delay — “give me two hours”</li>
                    </ul>
                    <p className="text-xs text-muted-foreground">
                      Switch to “Custom call data” to also capture values such as a customer
                      name or party size.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {structuredDataFields.map((field, index) => {
                      const isSystem = isDefaultRescheduleField(field.fieldName)
                      return (
                        <div key={index} className={cn("rounded-xl border bg-card p-4 space-y-3", isSystem ? "border-border" : "border-border/60")}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {isSystem && <Lock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                              <span className="text-sm font-semibold truncate">{field.displayName || `Detail ${index + 1}`}</span>
                              {isSystem && <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border shrink-0">Built in</span>}
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <MoveButtons index={index} total={structuredDataFields.length} onMove={moveDetail} />
                              <Button variant="ghost" size="icon" disabled={isSystem}
                                className={cn("h-7 w-7", isSystem ? "text-muted-foreground/30" : "text-muted-foreground hover:text-destructive hover:bg-destructive/10")}
                                onClick={() => removeStructuredDataField(index)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                              <Label className="text-xs text-muted-foreground">Field label <Req /></Label>
                              <Input value={field.displayName} disabled={isSystem}
                                onChange={e => handleStructuredDataFieldChange(index,"displayName",e.target.value)}
                                placeholder="e.g. Party size" className="h-8 text-sm" />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs text-muted-foreground">Data type <Req /></Label>
                              <Select value={field.dataType} disabled={isSystem} onValueChange={v => handleStructuredDataFieldChange(index,"dataType",v)}>
                                <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Pick one" /></SelectTrigger>
                                <SelectContent>
                                  {COLLECTED_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-1.5 col-span-2">
                              <Label className="text-xs text-muted-foreground">Description for the AI</Label>
                              <Textarea value={field.description||""} rows={2} className="text-sm resize-none"
                                onChange={e => handleStructuredDataFieldChange(index,"description",e.target.value)}
                                placeholder="e.g. How many people the booking is for, as a number" />
                              <p className="text-xs text-muted-foreground">
                                Read by the AI, not shown to your team. The more precise it is, the more reliably the value is captured.
                              </p>
                            </div>

                            {field.dataType === "select" && (
                              <div className="col-span-2 space-y-2">
                                <div className="flex items-center justify-between">
                                  <Label className="text-xs text-muted-foreground">Allowed values <Req /></Label>
                                  <Button variant="outline" size="sm" className="h-6 text-xs" onClick={() => handleAddStructuredDataOption(index)}>
                                    <Plus className="h-3 w-3 mr-1" />Add
                                  </Button>
                                </div>
                                <div className="space-y-1.5">
                                  {(field.options||[]).map((opt, oi) => (
                                    <div key={oi} className="flex gap-2">
                                      <Input value={opt} className="h-7 text-xs" placeholder={`Value ${oi+1}`}
                                        onChange={e => handleStructuredDataOptionChange(index,oi,e.target.value)} />
                                      <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => handleRemoveStructuredDataOption(index,oi)}>
                                        <Trash2 className="h-3 w-3" />
                                      </Button>
                                    </div>
                                  ))}
                                  {(!field.options||field.options.length===0) && <p className="text-xs text-muted-foreground">Add at least one allowed value.</p>}
                                </div>
                              </div>
                            )}

                            <label className="flex items-start gap-2 cursor-pointer col-span-2">
                              <Switch checked={field.required||false} className="scale-90 mt-0.5"
                                onCheckedChange={v => handleStructuredDataFieldChange(index,"required",v)} />
                              <span className="text-xs">
                                <span className="text-foreground">Required</span>
                                <span className="block text-muted-foreground">The AI will keep asking until it gets an answer.</span>
                              </span>
                            </label>

                            <AdvancedId
                              className="col-span-2"
                              value={field.fieldName}
                              disabled={isSystem}
                              onChange={v => handleStructuredDataFieldChange(index,"fieldName",toSnake(v))}
                            />
                          </div>
                        </div>
                      )
                    })}
                    {structuredDataFields.length === 0 && (
                      <EmptyState icon={<Sparkles className="h-5 w-5" />}
                        label="No call data configured"
                        sub="Add a value for the AI to capture during calls."
                        onAdd={handleAddStructuredDataField} addLabel="Add the first detail" />
                    )}
                  </div>
                )}
              </div>

              <SaveBar onSave={handleSaveStructuredDataSchema} pending={saveStructuredDataSchemaMutation.isPending} label="Save collected details" />
            </TabsContent>

            {/* ── Call outcomes ────────────────────────────────────────────── */}
            <TabsContent value="outcomes" className="flex-1 flex flex-col overflow-hidden mt-0">
              <TabIntro>
                The result assigned to every finished call. The AI selects one from this
                list, and the result determines what happens next — stop calling,
                schedule a call back, or suppress the number.
              </TabIntro>

              <SetupChoice
                usingStandard={useDefaultOutcomes}
                onChange={setUseDefaultOutcomes}
                standardLabel="Standard outcomes"
                standardHelp="Meeting booked, not interested, call back later and more. Covers most sales calls."
                customLabel="Your own outcomes"
                customHelp="Define your own results and what each one triggers."
                addLabel="Add outcome"
                onAdd={openAddOutcome}
              />

              <div className="flex-1 overflow-y-auto px-6 py-4">
                {useDefaultOutcomes ? (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">Every call is assigned one of these results:</p>
                    <div className="flex flex-wrap gap-2">
                      {defaultOutcomes?.outcomes?.map((o) => (
                        <OutcomeBadge key={o.internalName} value={o.displayName} color={o.color} />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {outcomes.map((outcome, index) => (
                      <RowShell key={outcome.internalName || index}
                        index={index} total={outcomes.length} onMove={moveOutcome}>
                        <div className="relative flex items-center justify-center shrink-0">
                          <Tooltip><TooltipTrigger asChild>
                            <div className="h-4 w-4 rounded-full ring-1 ring-border cursor-pointer hover:scale-110 transition-transform"
                              style={{ backgroundColor: outcome.color || "#00785C" }} />
                          </TooltipTrigger><TooltipContent>Click to change the colour</TooltipContent></Tooltip>
                          <input type="color" value={outcome.color||"#00785C"} aria-label={`Colour for ${outcome.displayName || "this outcome"}`}
                            onChange={e => handleOutcomeInlineChange(index,"color",e.target.value)}
                            className="absolute inset-0 opacity-0 w-full h-full cursor-pointer rounded-full" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-medium truncate block">
                            {outcome.displayName || <span className="italic text-muted-foreground font-normal">Unnamed</span>}
                          </span>
                          <ChipRow effects={OUTCOME_EFFECTS} item={outcome} emptyLabel="Recorded only" />
                        </div>

                        <RowActions onEdit={() => openEditOutcome(index)} onRemove={() => removeOutcome(index)} />
                      </RowShell>
                    ))}
                    {outcomes.length === 0 && (
                      <EmptyState icon={<ListChecks className="h-5 w-5" />}
                        label="No outcomes yet"
                        sub="Add the results your team uses for finished calls."
                        onAdd={openAddOutcome} addLabel="Add the first outcome" />
                    )}
                  </div>
                )}
              </div>

              <SaveBar onSave={handleSaveOutcomes} pending={saveOutcomesMutation.isPending} label="Save call outcomes" />
            </TabsContent>

          </Tabs>
        </div>
      </DialogContent>
    </Dialog>

    {/* ── Add / edit a lead field ────────────────────────────────────────────── */}
    <Dialog open={fieldDialog.open} onOpenChange={open => !open && setFieldDialog(d=>({...d,open:false}))}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{fieldDialog.index===null ? "Add a lead field" : "Edit lead field"}</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            A detail stored against every lead.
          </DialogDescription>
        </DialogHeader>
        {fieldDialog.draft && (() => {
          const d = fieldDialog.draft
          const locked = isMandatory(d.fieldName) && fieldDialog.index !== null
          return (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Field label <Req /></Label>
                <Input value={d.displayName} disabled={locked}
                  onChange={e => handleFieldDraftChange("displayName",e.target.value)}
                  placeholder="e.g. Company name" className="h-8 text-sm" autoFocus={fieldDialog.index===null} />
                <p className="text-xs text-muted-foreground">Shown as the column heading in the leads table.</p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Field type</Label>
                <Select value={d.fieldType} disabled={locked} onValueChange={v => handleFieldDraftChange("fieldType",v)}>
                  <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>{FIELD_TYPES.map(t=><SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <EffectToggles effects={FIELD_EFFECTS} item={d} onChange={handleFieldDraftChange} />

              {(d.callVariable || d.fieldType==="greet") && (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    Fixed value <span className="text-muted-foreground/50">(optional)</span>
                  </Label>
                  <Input value={d.customValue||""} className="h-8 text-sm"
                    onChange={e => handleFieldDraftChange("customValue",e.target.value)}
                    placeholder={d.fieldType==="greet" ? "Leave empty for a time-of-day greeting" : "Leave empty to use each lead's own value"} />
                </div>
              )}

              <AdvancedId
                value={d.fieldName}
                disabled={locked}
                onChange={v => handleFieldDraftChange("fieldName", toCamel(v))}
              />
            </div>
          )
        })()}
        <DialogFooter className="gap-2">
          <DialogClose asChild><Button variant="outline" size="sm">Cancel</Button></DialogClose>
          <Button size="sm" onClick={confirmField}>
            {fieldDialog.index===null ? <><Plus className="h-3.5 w-3.5 mr-1.5"/>Add field</> : <><Save className="h-3.5 w-3.5 mr-1.5"/>Save changes</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* ── Add / edit an outcome ──────────────────────────────────────────────── */}
    <Dialog open={outcomeDialog.open} onOpenChange={open => !open && setOutcomeDialog(d=>({...d,open:false}))}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{outcomeDialog.index===null ? "Add a call outcome" : "Edit call outcome"}</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            A result the AI can assign to a finished call, and what it triggers.
          </DialogDescription>
        </DialogHeader>
        {outcomeDialog.draft && (() => {
          const d = outcomeDialog.draft
          return (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Outcome name <Req /></Label>
                <div className="flex items-center gap-2">
                  <div className="relative h-8 w-8 shrink-0 rounded-md overflow-hidden border border-border cursor-pointer">
                    <input type="color" value={d.color||"#00785C"} aria-label="Outcome colour"
                      onChange={e=>handleOutcomeDraftChange("color",e.target.value)}
                      className="absolute inset-0 w-full h-full cursor-pointer opacity-0" />
                    <div className="w-full h-full" style={{backgroundColor:d.color||"#00785C"}} />
                  </div>
                  <Input value={d.displayName} onChange={e=>handleOutcomeDraftChange("displayName",e.target.value)}
                    placeholder="e.g. Meeting Booked" className="h-8 text-sm" autoFocus={outcomeDialog.index===null} />
                </div>
                <p className="text-xs text-muted-foreground">
                  Shown as <OutcomeBadge value={d.displayName || "Meeting Booked"} color={d.color || "#00785C"} className="align-middle" /> on the call.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Description for the AI <Req /></Label>
                <Textarea value={d.description||""} rows={3} className="text-sm resize-none"
                  onChange={e=>handleOutcomeDraftChange("description",e.target.value)}
                  placeholder="e.g. The caller agreed to a demo and a date was fixed." />
                <p className="text-xs text-muted-foreground">
                  The AI reads this to decide which outcome applies. Describe the
                  situation as you would to a new team member.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <Label className="text-xs text-muted-foreground">Actions</Label>
                <p className="text-xs text-muted-foreground -mt-1">
                  With none selected, the outcome is recorded but nothing else happens.
                </p>
                <EffectToggles effects={OUTCOME_EFFECTS} item={d} onChange={handleOutcomeDraftChange} withIcons />
              </div>

              {d.requiresFollowUp && (
                <div className="space-y-2 pt-2 border-t border-border/50">
                  <Label className="text-xs text-muted-foreground">Call-back time source</Label>
                  <p className="text-xs text-muted-foreground -mt-1">
                    Select which captured values may supply the next call time.
                  </p>
                  {dateTimeSchemaFields.length > 0
                    ? dateTimeSchemaFields.map(f=>(
                        <label key={f.value} className="flex items-center gap-2 cursor-pointer">
                          <Switch className="scale-90"
                            checked={(d.rescheduleTimeFields||[]).includes(f.value)}
                            onCheckedChange={checked=>{
                              const cur = d.rescheduleTimeFields||[]
                              handleOutcomeDraftChange("rescheduleTimeFields", checked ? [...cur,f.value] : cur.filter(x=>x!==f.value))
                            }} />
                          <span className="text-xs text-muted-foreground">{f.label}</span>
                        </label>
                      ))
                    : <Input value={formatCommaList(d.rescheduleTimeFields)}
                        onChange={e=>handleOutcomeDraftChange("rescheduleTimeFields",parseCommaList(e.target.value))}
                        placeholder="call_later_datetime, call_later_time_expression" className="h-8 text-sm" />
                  }
                </div>
              )}

              <AdvancedId
                value={d.internalName}
                onChange={v => handleOutcomeDraftChange("internalName", toSnake(v))}
              />
            </div>
          )
        })()}
        <DialogFooter className="gap-2">
          <DialogClose asChild><Button variant="outline" size="sm">Cancel</Button></DialogClose>
          <Button size="sm" onClick={confirmOutcome}>
            {outcomeDialog.index===null ? <><Plus className="h-3.5 w-3.5 mr-1.5"/>Add outcome</> : <><Save className="h-3.5 w-3.5 mr-1.5"/>Save changes</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </TooltipProvider>
  )
}

// ── Building blocks ────────────────────────────────────────────────────────────

const Req = () => <span className="text-destructive">*</span>

function TabIntro({ children }) {
  return (
    <p className="px-6 pt-3 text-sm text-muted-foreground flex-shrink-0 max-w-2xl">{children}</p>
  )
}

/*
 * Replaces the bare "Use default X schema" switch.
 *
 * A switch states a fact about a checkbox; this states the two situations the
 * user is choosing between and what each one means for them — so the
 * consequence of flipping it is legible before they flip it.
 */
function SetupChoice({ usingStandard, onChange, standardLabel, standardHelp, customLabel, customHelp, addLabel, onAdd }) {
  return (
    <div className="px-6 pt-3 pb-3 flex-shrink-0">
      <div className="rounded-xl border border-border bg-muted/20 p-1 grid grid-cols-2 gap-1">
        <ChoiceCard selected={usingStandard}  onSelect={() => onChange(true)}  label={standardLabel} help={standardHelp} />
        <ChoiceCard selected={!usingStandard} onSelect={() => onChange(false)} label={customLabel}   help={customHelp} />
      </div>
      {!usingStandard && (
        <div className="flex justify-end pt-3">
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus className="h-3.5 w-3.5 mr-1.5" />{addLabel}
          </Button>
        </div>
      )}
    </div>
  )
}

function ChoiceCard({ selected, onSelect, label, help }) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected}
      className={cn(
        "text-left rounded-lg px-3.5 py-2.5 transition-colors border",
        selected ? "bg-card border-border shadow-sm" : "bg-transparent border-transparent hover:bg-card/60"
      )}>
      <span className="flex items-center gap-2">
        <span className={cn("h-3.5 w-3.5 rounded-full border-2 shrink-0 flex items-center justify-center",
          selected ? "border-primary" : "border-muted-foreground/40")}>
          {selected && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
        </span>
        <span className={cn("text-sm font-medium", selected ? "text-foreground" : "text-muted-foreground")}>{label}</span>
      </span>
      <span className="block text-xs text-muted-foreground mt-1 pl-[22px]">{help}</span>
    </button>
  )
}

/*
 * The settings that change behaviour, spelled out.
 *
 * These were three or four unlabelled coloured dots, so the difference between
 * an outcome that stops calling and one that blocks the number forever was a
 * hue. Now every active setting names itself.
 */
function ChipRow({ effects, item, emptyLabel }) {
  const active = effects.filter(e => e.invert ? item[e.key] === false : !!item[e.key])
  if (!active.length) {
    return emptyLabel ? <span className="text-xs text-muted-foreground">{emptyLabel}</span> : null
  }
  return (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {active.map(e => (
        <Tooltip key={e.key}><TooltipTrigger asChild>
          <span className={cn(
            "text-[11px] leading-none px-2 py-1 rounded-full border border-border bg-muted/50",
            e.tone || "text-muted-foreground"
          )}>{e.chip}</span>
        </TooltipTrigger><TooltipContent>{e.help}</TooltipContent></Tooltip>
      ))}
    </div>
  )
}

/* The same settings as switches, each with the sentence explaining what it does. */
function EffectToggles({ effects, item, onChange, withIcons = false }) {
  return (
    <div className="space-y-3">
      {effects.map(({ key, label, help, icon: Icon }) => {
        // isVisible defaults to on when absent, so an untouched field stays visible.
        const checked = key === "isVisible" ? item[key] !== false : !!item[key]
        return (
          <label key={key} className="flex items-start gap-2.5 cursor-pointer">
            <Switch className="scale-90 mt-0.5" checked={checked} onCheckedChange={v => onChange(key, v)} />
            <span className="text-xs">
              <span className={cn("flex items-center gap-1.5 font-medium", checked ? "text-foreground" : "text-muted-foreground")}>
                {withIcons && Icon && <Icon className="h-3.5 w-3.5" />}{label}
              </span>
              <span className="block text-muted-foreground mt-0.5">{help}</span>
            </span>
          </label>
        )
      })}
    </div>
  )
}

/*
 * The stored identifier, tucked away.
 *
 * It used to be a required field the user had to invent — the single biggest
 * source of confusion here, since nothing on screen explained what made a good
 * one. It is now derived from the label and only surfaced for the rare case
 * where it has to match something on the other side of an integration.
 */
function AdvancedId({ value, onChange, disabled = false, className }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={cn("pt-1", className)}>
      <button type="button" onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        Advanced
        {!open && value && <span className="font-mono text-muted-foreground/70">· {value}</span>}
      </button>
      {open && (
        <div className="space-y-1.5 pt-2">
          <Label className="text-xs text-muted-foreground">ID used by integrations</Label>
          <Input value={value || ""} disabled={disabled} onChange={e => onChange(e.target.value)}
            className="h-8 text-sm font-mono" />
          <p className="text-xs text-muted-foreground">
            {disabled
              ? "Built in — this one is fixed."
              : "Filled in from the name. Only change it if it has to match something in another system."}
          </p>
        </div>
      )}
    </div>
  )
}

function RowShell({ children, locked, index, total, onMove }) {
  return (
    <div className={cn(
      "flex items-center gap-2.5 px-2.5 py-2 rounded-lg border transition-colors group",
      locked ? "border-border bg-muted/30" : "border-border/60 bg-card hover:bg-muted/20 hover:border-border"
    )}>
      <MoveButtons index={index} total={total} onMove={onMove} />
      {children}
    </div>
  )
}

/*
 * Reordering by position rather than by typing numbers into a column — the old
 * "Order" inputs let two rows claim the same number with no indication of what
 * would happen.
 */
function MoveButtons({ index, total, onMove }) {
  return (
    <div className="flex flex-col shrink-0">
      <Button variant="ghost" size="icon" className="h-3.5 w-5 text-muted-foreground hover:text-foreground disabled:opacity-20"
        disabled={index === 0} onClick={() => onMove(index, -1)} aria-label="Move up">
        <ChevronUp className="h-3 w-3" />
      </Button>
      <Button variant="ghost" size="icon" className="h-3.5 w-5 text-muted-foreground hover:text-foreground disabled:opacity-20"
        disabled={index === total - 1} onClick={() => onMove(index, 1)} aria-label="Move down">
        <ChevronDown className="h-3 w-3" />
      </Button>
    </div>
  )
}

function RowActions({ onEdit, onRemove, lockedReason }) {
  return (
    <div className="flex items-center gap-0.5 shrink-0">
      <Tooltip><TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      </TooltipTrigger><TooltipContent>Edit</TooltipContent></Tooltip>
      {onRemove ? (
        <Tooltip><TooltipTrigger asChild>
          <Button variant="ghost" size="icon"
            className="h-7 w-7 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all"
            onClick={onRemove}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger><TooltipContent>Remove</TooltipContent></Tooltip>
      ) : (
        <Tooltip><TooltipTrigger asChild>
          <span className="h-7 w-7 flex items-center justify-center text-muted-foreground/30"><Lock className="h-3 w-3" /></span>
        </TooltipTrigger><TooltipContent>{lockedReason || "Built in"}</TooltipContent></Tooltip>
      )}
    </div>
  )
}

function StandardPreview({ items, fallback }) {
  const list = items && items.length ? items : fallback
  return (
    <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
      <p className="text-sm font-medium text-foreground">Every lead has these fields:</p>
      <div className="flex flex-wrap gap-1.5">
        {list.map((label) => (
          <span key={label} className="px-2.5 py-0.5 rounded-full text-xs font-medium border border-border bg-card text-muted-foreground">
            {label}
          </span>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Switch to “Your own lead fields” to add more.
      </p>
    </div>
  )
}

function SaveBar({ onSave, pending, label }) {
  return (
    <div className="px-6 py-3 border-t border-border flex-shrink-0 flex justify-end">
      <Button onClick={onSave} disabled={pending} size="sm">
        {pending
          ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin"/>Saving…</>
          : <><Save className="h-3.5 w-3.5 mr-1.5"/>{label}</>}
      </Button>
    </div>
  )
}

function EmptyState({ icon, label, sub, onAdd, addLabel }) {
  return (
    <div className="flex flex-col items-center gap-3 py-14 rounded-xl border-2 border-dashed border-border text-center">
      <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground">{icon}</div>
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
      <Button variant="outline" size="sm" onClick={onAdd}>
        <Plus className="h-3.5 w-3.5 mr-1.5" />{addLabel}
      </Button>
    </div>
  )
}
