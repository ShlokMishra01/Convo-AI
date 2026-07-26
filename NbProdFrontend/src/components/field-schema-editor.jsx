"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors,
} from "@dnd-kit/core"
import {
  SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy,
  useSortable, arrayMove,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  Plus, Trash2, Save, Loader2, GripVertical, Layers,
  Star, Eye, Phone, RotateCcw,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

const FIELD_TYPES = [
  { value: "text",        label: "Text" },
  { value: "email",       label: "Email" },
  { value: "phone",       label: "Phone" },
  { value: "number",      label: "Number" },
  { value: "date",        label: "Date" },
  { value: "datetime",    label: "Date & Time" },
  { value: "select",      label: "Select" },
  { value: "multiselect", label: "Multi-Select" },
  { value: "textarea",    label: "Textarea" },
  { value: "boolean",     label: "Boolean" },
  { value: "greet",       label: "Greet" },
]

const EMPTY_FIELD = {
  fieldName: "", displayName: "", fieldType: "text",
  isRequired: false, isVisible: true, callVariable: false, order: 1,
}

function getItemId(field) {
  return field._id || field.fieldName || String(field.order)
}

export function FieldSchemaEditor({ fieldConfigurations: initialFields, onSave, saving }) {
  const [fields, setFields] = useState(initialFields || [])
  const [isDirty, setIsDirty] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [draft, setDraft] = useState(null)

  useEffect(() => {
    if (initialFields && initialFields.length > 0) {
      setFields(initialFields)
      setIsDirty(false)
    }
  }, [initialFields])

  const markDirty = () => setIsDirty(true)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return
    setFields(prev => {
      const oldIndex = prev.findIndex(f => getItemId(f) === active.id)
      const newIndex = prev.findIndex(f => getItemId(f) === over.id)
      const reordered = arrayMove(prev, oldIndex, newIndex)
      return reordered.map((f, i) => ({ ...f, order: i + 1 }))
    })
    markDirty()
  }

  const openAddDialog = () => {
    setDraft({ ...EMPTY_FIELD, order: fields.length + 1, _id: `temp-${Date.now()}` })
    setDialogOpen(true)
  }

  const handleDraftChange = (key, value) =>
    setDraft(prev => ({ ...prev, [key]: value }))

  const handleConfirmAdd = () => {
    if (!draft.fieldName || !draft.displayName) {
      toast.error("Field name and display name are required")
      return
    }
    setFields(prev => [...prev, draft])
    setDialogOpen(false)
    setDraft(null)
    markDirty()
  }

  const handleRemove = (index) => {
    setFields(fields.filter((_, i) => i !== index))
    markDirty()
  }

  const handleChange = (index, key, value) => {
    const next = [...fields]
    next[index] = { ...next[index], [key]: key === "order" ? (parseInt(value) || index + 1) : value }
    setFields(next)
    markDirty()
  }

  const handleDiscard = () => {
    setFields(initialFields || [])
    setIsDirty(false)
  }

  const handleSave = () => {
    for (let i = 0; i < fields.length; i++) {
      if (!fields[i].fieldName || !fields[i].displayName) {
        toast.error(`Field ${i + 1} is missing a name`)
        return
      }
    }
    const sorted = [...fields]
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map(({ _id, ...f }) => (_id?.startsWith("temp-") ? f : { _id, ...f }))
    onSave(sorted)
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col">

        {/* Sticky toolbar */}
        <div className="sticky top-0 z-10 -mx-5 -mt-5 px-5 pt-4 pb-3 bg-card border-b border-border/60 mb-4 flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground hidden sm:block">
            Default lead fields for all categories unless overridden.
          </p>
          <Button onClick={openAddDialog} size="sm" variant="outline" className="ml-auto">
            <Plus className="h-3.5 w-3.5 mr-1.5" />Add Field
          </Button>
        </div>

        {/* Column headers */}
        {fields.length > 0 && (
          <div className="grid items-center gap-2 px-2 pb-1.5 text-xs text-muted-foreground/60 font-medium select-none"
            style={{ gridTemplateColumns: "16px 1fr 150px 120px 84px 48px 28px" }}>
            <span />
            <span>Display Name</span>
            <span>Field Name</span>
            <span>Type</span>
            <span className="text-center">Flags</span>
            <span className="text-center">Order</span>
            <span />
          </div>
        )}

        {/* Sortable rows */}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={fields.map(getItemId)} strategy={verticalListSortingStrategy}>
            <div className="space-y-1.5">
              {fields.map((field, index) => (
                <SortableFieldRow
                  key={getItemId(field)}
                  id={getItemId(field)}
                  field={field}
                  index={index}
                  onChange={handleChange}
                  onRemove={handleRemove}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>

        {/* Empty state */}
        {fields.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-16 rounded-xl border-2 border-dashed border-border text-center">
            <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center">
              <Layers className="h-5 w-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">No fields yet</p>
              <p className="text-xs text-muted-foreground mt-0.5">Add fields to define the lead data structure.</p>
            </div>
            <Button onClick={openAddDialog} variant="outline" size="sm">
              <Plus className="h-3.5 w-3.5 mr-1.5" />Add First Field
            </Button>
          </div>
        )}
      </div>

      {/* Floating save bar */}
      {isDirty && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-2.5 rounded-full border border-border bg-card shadow-float animate-scaleIn whitespace-nowrap">
          <div className="h-1.5 w-1.5 rounded-full bg-warning animate-pulse shrink-0" />
          <span className="text-sm text-muted-foreground">Unsaved changes</span>
          <div className="w-px h-4 bg-border mx-1" />
          <Button variant="ghost" size="sm" onClick={handleDiscard}
            className="h-7 text-xs gap-1.5 text-muted-foreground hover:text-foreground">
            <RotateCcw className="h-3 w-3" />Discard
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving}
            className="h-7 text-xs rounded-full px-4">
            {saving
              ? <><Loader2 className="h-3 w-3 mr-1.5 animate-spin" />Saving...</>
              : <><Save className="h-3 w-3 mr-1.5" />Save changes</>
            }
          </Button>
        </div>
      )}

      {/* Add Field Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add Field</DialogTitle></DialogHeader>
          {draft && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Display Name <span className="text-destructive">*</span></Label>
                  <Input value={draft.displayName}
                    onChange={(e) => handleDraftChange("displayName", e.target.value)}
                    placeholder="e.g., First Name" className="h-8 text-sm" autoFocus />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Field Name <span className="text-destructive">*</span></Label>
                  <Input value={draft.fieldName}
                    onChange={(e) => handleDraftChange("fieldName", e.target.value)}
                    placeholder="e.g., firstName" className="h-8 text-sm font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Field Type</Label>
                  <Select value={draft.fieldType} onValueChange={(v) => handleDraftChange("fieldType", v)}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FIELD_TYPES.map(t => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Order</Label>
                  <Input type="number" value={draft.order}
                    onChange={(e) => handleDraftChange("order", parseInt(e.target.value) || 1)}
                    className="h-8 text-sm" />
                </div>
              </div>
              <div className="space-y-2.5 pt-1">
                <Label className="text-xs text-muted-foreground">Options</Label>
                <div className="flex flex-col gap-2.5">
                  {[
                    { key: "isRequired",    label: "Required" },
                    { key: "isVisible",     label: "Visible" },
                    { key: "callVariable",  label: "Call Variable" },
                  ].map(({ key, label }) => (
                    <label key={key} className="flex items-center gap-2 cursor-pointer">
                      <Switch
                        checked={key === "isVisible" ? draft.isVisible !== false : draft[key]}
                        onCheckedChange={(v) => handleDraftChange(key, v)}
                        className="scale-90"
                      />
                      <span className={cn("text-xs",
                        (key === "isVisible" ? draft.isVisible !== false : draft[key])
                          ? "text-foreground" : "text-muted-foreground")}>
                        {label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              {draft.callVariable && (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    Custom Value <span className="text-muted-foreground/50">(optional)</span>
                  </Label>
                  <Input value={draft.customValue || ""}
                    onChange={(e) => handleDraftChange("customValue", e.target.value)}
                    placeholder="Leave empty to use field value" className="h-8 text-sm" />
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button variant="outline" size="sm">Cancel</Button>
            </DialogClose>
            <Button size="sm" onClick={handleConfirmAdd}>
              <Plus className="h-3.5 w-3.5 mr-1.5" />Add Field
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  )
}

function SortableFieldRow({ id, field, index, onChange, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 20 : undefined,
    gridTemplateColumns: "16px 1fr 150px 120px 84px 48px 28px",
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "grid items-center gap-2 px-2 py-1.5 rounded-lg border border-border/60 bg-card hover:bg-muted/20 hover:border-border transition-colors group",
        isDragging && "shadow-elevated border-border"
      )}
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="flex items-center justify-center h-full cursor-grab active:cursor-grabbing text-muted-foreground/30 hover:text-muted-foreground/60 transition-colors touch-none"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>

      {/* Display name */}
      <Input value={field.displayName}
        onChange={(e) => onChange(index, "displayName", e.target.value)}
        placeholder="Display name"
        className="h-8 text-sm font-medium border-transparent bg-transparent hover:border-border/60 focus:border-border focus:bg-background transition-colors" />

      {/* Field name */}
      <Input value={field.fieldName}
        onChange={(e) => onChange(index, "fieldName", e.target.value)}
        placeholder="field_name"
        className="h-8 text-xs font-mono text-muted-foreground border-transparent bg-transparent hover:border-border/60 focus:border-border focus:bg-background transition-colors" />

      {/* Field type */}
      <Select value={field.fieldType} onValueChange={(v) => onChange(index, "fieldType", v)}>
        <SelectTrigger className="h-8 text-xs border-transparent bg-transparent hover:border-border/60 focus:border-border">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {FIELD_TYPES.map(t => (
            <SelectItem key={t.value} value={t.value} className="text-xs">{t.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Flags */}
      <div className="flex items-center justify-center gap-0.5">
        <FlagBtn icon={Star}  label="Required"      checked={field.isRequired || false}    onChange={(v) => onChange(index, "isRequired", v)} />
        <FlagBtn icon={Eye}   label="Visible"       checked={field.isVisible !== false}    onChange={(v) => onChange(index, "isVisible", v)} />
        <FlagBtn icon={Phone} label="Call Variable" checked={field.callVariable || false}  onChange={(v) => onChange(index, "callVariable", v)} />
      </div>

      {/* Order */}
      <Input type="number" value={field.order || index + 1}
        onChange={(e) => onChange(index, "order", e.target.value)}
        className="h-8 text-xs text-center border-transparent bg-transparent hover:border-border/60 focus:border-border focus:bg-background transition-colors" />

      {/* Delete */}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon"
            className="h-7 w-7 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all"
            onClick={() => onRemove(index)}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Remove field</TooltipContent>
      </Tooltip>
    </div>
  )
}

function FlagBtn({ icon: Icon, label, checked, onChange }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={() => onChange(!checked)}
          className={cn(
            "h-7 w-7 rounded-md flex items-center justify-center transition-all",
            checked
              ? "bg-primary/10 text-primary"
              : "text-muted-foreground/30 hover:text-muted-foreground hover:bg-muted"
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
