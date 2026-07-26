"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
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
  Plus, Trash2, Save, Loader2, GripVertical,
  CheckCircle2, PhoneOff, CalendarClock, RotateCcw,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

const EMPTY_OUTCOME = {
  internalName: "", displayName: "", isSystemOutcome: true,
  marksAsCompleted: false, marksAsDND: false, requiresFollowUp: false,
  color: "#00785C", order: 1,
}

export function OutcomeEditor({ outcomes: initialOutcomes, onSave, saving }) {
  const [outcomes, setOutcomes] = useState(initialOutcomes || [])
  const [isDirty, setIsDirty] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [draft, setDraft] = useState(null)

  useEffect(() => {
    if (initialOutcomes && initialOutcomes.length > 0) {
      setOutcomes(initialOutcomes)
      setIsDirty(false)
    }
  }, [initialOutcomes])

  const markDirty = () => setIsDirty(true)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return
    setOutcomes(prev => {
      const oldIndex = prev.findIndex(o => getItemId(o) === active.id)
      const newIndex = prev.findIndex(o => getItemId(o) === over.id)
      const reordered = arrayMove(prev, oldIndex, newIndex)
      return reordered.map((o, i) => ({ ...o, order: i + 1 }))
    })
    markDirty()
  }

  const openAddDialog = () => {
    setDraft({ ...EMPTY_OUTCOME, order: outcomes.length + 1, _id: `temp-${Date.now()}` })
    setDialogOpen(true)
  }

  const handleDraftChange = (field, value) =>
    setDraft(prev => ({ ...prev, [field]: value }))

  const handleConfirmAdd = () => {
    if (!draft.internalName || !draft.displayName) {
      toast.error("Internal name and display name are required")
      return
    }
    setOutcomes(prev => [...prev, draft])
    setDialogOpen(false)
    setDraft(null)
    markDirty()
  }

  const handleRemove = (index) => {
    setOutcomes(outcomes.filter((_, i) => i !== index))
    markDirty()
  }

  const handleChange = (index, field, value) => {
    const next = [...outcomes]
    next[index] = { ...next[index], [field]: field === "order" ? (parseInt(value) || index + 1) : value }
    setOutcomes(next)
    markDirty()
  }

  const handleDiscard = () => {
    setOutcomes(initialOutcomes || [])
    setIsDirty(false)
  }

  const handleSave = () => {
    for (let i = 0; i < outcomes.length; i++) {
      if (!outcomes[i].internalName || !outcomes[i].displayName) {
        toast.error(`Outcome ${i + 1} is missing a name`)
        return
      }
    }
    const sorted = [...outcomes]
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map(({ _id, ...o }) => (_id?.startsWith("temp-") ? o : { _id, ...o }))
    onSave(sorted)
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col">

        {/* Sticky toolbar — Add only */}
        <div className="sticky top-0 z-10 -mx-5 -mt-5 px-5 pt-4 pb-3 bg-card border-b border-border/60 mb-4 flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground hidden sm:block">
            Default outcomes for all categories unless overridden.
          </p>
          <Button onClick={openAddDialog} size="sm" variant="outline" className="ml-auto">
            <Plus className="h-3.5 w-3.5 mr-1.5" />Add Outcome
          </Button>
        </div>

        {/* Column headers */}
        {outcomes.length > 0 && (
          <div className="grid items-center gap-2 px-2 pb-1.5 text-xs text-muted-foreground/60 font-medium select-none"
            style={{ gridTemplateColumns: "16px 20px 1fr 160px 88px 48px 28px" }}>
            <span /><span />
            <span>Display Name</span>
            <span>Internal Name</span>
            <span className="text-center">Flags</span>
            <span className="text-center">Order</span>
            <span />
          </div>
        )}

        {/* Sortable rows */}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={outcomes.map(getItemId)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-1.5">
              {outcomes.map((outcome, index) => (
                <SortableOutcomeRow
                  key={getItemId(outcome)}
                  id={getItemId(outcome)}
                  outcome={outcome}
                  index={index}
                  onChange={handleChange}
                  onRemove={handleRemove}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>

        {/* Empty state */}
        {outcomes.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-16 rounded-xl border-2 border-dashed border-border text-center">
            <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center">
              <CheckCircle2 className="h-5 w-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">No outcomes yet</p>
              <p className="text-xs text-muted-foreground mt-0.5">Add outcomes to configure how calls are categorized.</p>
            </div>
            <Button onClick={openAddDialog} variant="outline" size="sm">
              <Plus className="h-3.5 w-3.5 mr-1.5" />Add First Outcome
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

      {/* Add Outcome Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add Outcome</DialogTitle></DialogHeader>
          {draft && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Internal Name <span className="text-destructive">*</span></Label>
                  <Input value={draft.internalName}
                    onChange={(e) => handleDraftChange("internalName", e.target.value)}
                    placeholder="e.g., meeting_booked" className="h-8 text-sm" autoFocus />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Display Name <span className="text-destructive">*</span></Label>
                  <Input value={draft.displayName}
                    onChange={(e) => handleDraftChange("displayName", e.target.value)}
                    placeholder="e.g., Meeting Booked" className="h-8 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Color</Label>
                  <div className="flex items-center gap-2">
                    <div className="relative h-8 w-8 shrink-0 rounded-md overflow-hidden border border-border cursor-pointer">
                      <input type="color" value={draft.color}
                        onChange={(e) => handleDraftChange("color", e.target.value)}
                        className="absolute inset-0 w-full h-full cursor-pointer opacity-0" />
                      <div className="w-full h-full" style={{ backgroundColor: draft.color }} />
                    </div>
                    <Input value={draft.color}
                      onChange={(e) => handleDraftChange("color", e.target.value)}
                      className="h-8 text-sm font-mono" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Order</Label>
                  <Input type="number" value={draft.order}
                    onChange={(e) => handleDraftChange("order", parseInt(e.target.value) || 1)}
                    className="h-8 text-sm" />
                </div>
              </div>
              <div className="space-y-2.5 pt-1">
                <Label className="text-xs text-muted-foreground">Flags</Label>
                <div className="flex flex-col gap-2.5">
                  {[
                    { key: "marksAsCompleted", label: "Marks as Completed", icon: CheckCircle2 },
                    { key: "marksAsDND",        label: "Marks as Do Not Call", icon: PhoneOff },
                    { key: "requiresFollowUp",  label: "Requires Follow-up", icon: CalendarClock },
                  ].map(({ key, label, icon: Icon }) => (
                    <label key={key} className="flex items-center gap-2 cursor-pointer">
                      <Switch checked={draft[key]} onCheckedChange={(v) => handleDraftChange(key, v)} className="scale-90" />
                      <span className={cn("flex items-center gap-1.5 text-xs", draft[key] ? "text-foreground" : "text-muted-foreground")}>
                        <Icon className="h-3.5 w-3.5" />{label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button variant="outline" size="sm">Cancel</Button>
            </DialogClose>
            <Button size="sm" onClick={handleConfirmAdd}>
              <Plus className="h-3.5 w-3.5 mr-1.5" />Add Outcome
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  )
}

function getItemId(outcome) {
  return outcome._id || outcome.internalName || String(outcome.order)
}

function SortableOutcomeRow({ id, outcome, index, onChange, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 20 : undefined,
    gridTemplateColumns: "16px 20px 1fr 160px 88px 48px 28px",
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

      {/* Color dot */}
      <div className="relative flex items-center justify-center">
        <div
          className="h-4 w-4 rounded-full ring-1 ring-border cursor-pointer hover:scale-110 transition-transform"
          style={{ backgroundColor: outcome.color || "#00785C" }}
        />
        <input type="color" value={outcome.color || "#00785C"}
          onChange={(e) => onChange(index, "color", e.target.value)}
          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer rounded-full" />
      </div>

      {/* Display name */}
      <Input value={outcome.displayName}
        onChange={(e) => onChange(index, "displayName", e.target.value)}
        placeholder="Display name"
        className="h-8 text-sm font-medium border-transparent bg-transparent hover:border-border/60 focus:border-border focus:bg-background transition-colors" />

      {/* Internal name */}
      <Input value={outcome.internalName}
        onChange={(e) => onChange(index, "internalName", e.target.value)}
        placeholder="internal_name"
        className="h-8 text-xs font-mono text-muted-foreground border-transparent bg-transparent hover:border-border/60 focus:border-border focus:bg-background transition-colors" />

      {/* Flags */}
      <div className="flex items-center justify-center gap-0.5">
        <FlagBtn icon={CheckCircle2} label="Marks as Completed"
          checked={outcome.marksAsCompleted || false}
          onChange={(v) => onChange(index, "marksAsCompleted", v)} />
        <FlagBtn icon={PhoneOff} label="Marks as Do Not Call"
          checked={outcome.marksAsDND || false}
          onChange={(v) => onChange(index, "marksAsDND", v)} />
        <FlagBtn icon={CalendarClock} label="Requires Follow-up"
          checked={outcome.requiresFollowUp || false}
          onChange={(v) => onChange(index, "requiresFollowUp", v)} />
      </div>

      {/* Order */}
      <Input type="number" value={outcome.order || index + 1}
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
        <TooltipContent>Remove</TooltipContent>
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
