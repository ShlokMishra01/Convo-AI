"use client"

import React, { useMemo, useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogClose,
} from "@/components/ui/dialog"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Trash2, UserPlus, PencilLine, Loader2, ChevronDown, UserMinus } from "lucide-react"
import { useApi } from "@/app/allutils/hooks/useApi"

/*
 * Actions that apply to every selected lead.
 *
 * The selection state, checkboxes and this bar's container already existed; the
 * bar itself only ever offered Delete, so selecting fifty leads let you do
 * exactly one thing with them. Reassigning work or correcting a field across a
 * batch meant opening leads one at a time.
 *
 * Both mutations here are all-or-nothing from the caller's point of view but
 * partial on the server: ids outside the caller's workspace are silently not
 * matched. The server reports how many it actually touched and that number is
 * what gets shown — never the number requested.
 */

const TEXT_OPERATIONS = [
  { value: "set",   label: "Set to" },
  { value: "clear", label: "Clear value" },
]

const NUMBER_OPERATIONS = [
  { value: "set",       label: "Set to" },
  { value: "increment", label: "Increase by" },
  { value: "decrement", label: "Decrease by" },
  { value: "multiply",  label: "Multiply by" },
  { value: "clear",     label: "Clear value" },
]

/** System fields a bulk edit may touch. Mirrors the server's allow-list. */
const SYSTEM_EDITABLE = [
  { key: "leadStage",    label: "Lead Stage",     type: "text" },
  { key: "subStage",     label: "Current Status", type: "text" },
  { key: "finalOutcome", label: "Final Outcome",  type: "text" },
  { key: "productName",  label: "Product",        type: "text" },
]

const NUMERIC_TYPES = new Set(["number", "currency", "integer", "decimal"])

export default function BulkActionsBar({
  selectedLeads,
  onClear,
  onRequestDelete,
  fieldSchema,
  canAssign = true,
}) {
  const api = useApi()
  const queryClient = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)
  const [field, setField] = useState("")
  const [operation, setOperation] = useState("set")
  const [value, setValue] = useState("")

  const count = selectedLeads.length

  const { data: team = [] } = useQuery({
    queryKey: ["agencyUsers"],
    queryFn: async () => {
      try {
        return (await api.get("/api/agency/users")).data
      } catch {
        return []
      }
    },
    // Shared cache key with the Human Agents page, which stores the raw
    // { users: [...] } object. `select` normalises to an array per-consumer so
    // whichever query filled the cache first, this one still gets an array.
    select: (d) => (Array.isArray(d) ? d : d?.users || []),
    enabled: canAssign,
    staleTime: 60_000,
  })

  /*
   * Custom fields are declared per voice agent, so the editable list is built
   * from the same schema the table renders its columns from — a field you
   * cannot see is not a field you can bulk-edit.
   */
  const editableFields = useMemo(() => {
    const custom = (fieldSchema || [])
      .filter((f) => !SYSTEM_EDITABLE.some((s) => s.key === f.fieldName))
      // These four are maintained by the calling machinery, not by hand.
      .filter((f) => !["firstName", "lastName", "email", "phone", "attempt", "currentStatus"].includes(f.fieldName))
      .map((f) => ({
        key: f.fieldName,
        label: f.displayName || f.fieldName,
        type: NUMERIC_TYPES.has(f.fieldType) ? "number" : "text",
      }))
    return [...SYSTEM_EDITABLE, ...custom]
  }, [fieldSchema])

  const activeField = editableFields.find((f) => f.key === field)
  const operations = activeField?.type === "number" ? NUMBER_OPERATIONS : TEXT_OPERATIONS
  const needsValue = operation !== "clear"

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["leads"] })
    queryClient.invalidateQueries({ queryKey: ["Leads"] })
  }

  const assignMutation = useMutation({
    mutationFn: (assignTo) =>
      api.post("/lead/bulk-assign", { leadIds: selectedLeads, assignTo }).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || "Leads assigned")
      invalidate()
      onClear()
    },
    onError: (e) => toast.error(e.response?.data?.message || "Could not assign those leads"),
  })

  const updateMutation = useMutation({
    mutationFn: (payload) =>
      api.post("/lead/bulk-update", { leadIds: selectedLeads, ...payload }).then((r) => r.data),
    onSuccess: (data) => {
      /*
       * `modified` can be lower than the selection — Mongo does not count a
       * write that sets a field to the value it already held. Saying "12 of 20"
       * when 8 were already correct would read as a partial failure, so the
       * server's own sentence is used as-is.
       */
      toast.success(data?.message || "Leads updated")
      invalidate()
      setEditOpen(false)
      setValue("")
      onClear()
    },
    onError: (e) => toast.error(e.response?.data?.message || "Could not update those leads"),
  })

  const submitEdit = () => {
    if (!field) { toast.error("Select a field"); return }
    if (needsValue && value === "") { toast.error("Enter a value"); return }
    if (activeField?.type === "number" && needsValue && !Number.isFinite(Number(value))) {
      toast.error("Enter a number")
      return
    }
    updateMutation.mutate({
      field,
      operation,
      value: needsValue
        ? (activeField?.type === "number" ? Number(value) : value)
        : undefined,
    })
  }

  const memberName = (u) =>
    [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || "Unnamed"

  const busy = assignMutation.isPending || updateMutation.isPending

  return (
    <>
      <div className="px-5 py-2.5 border-b border-hairline bg-muted/40 flex items-center justify-between gap-4">
        <p className="text-xs text-muted-foreground">
          <strong className="text-foreground tabular-nums">{count}</strong>
          {count === 1 ? " lead" : " leads"} selected
        </p>

        <div className="flex items-center gap-2">
          {canAssign && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5" disabled={busy}>
                  {assignMutation.isPending
                    ? <Loader2 className="h-3 w-3 animate-spin" />
                    : <UserPlus className="h-3 w-3" />}
                  Assign to
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Assign to
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {team.length === 0 && (
                  <div className="px-2 py-3 text-xs text-muted-foreground">
                    No team members yet. Add one first.
                  </div>
                )}
                {team.map((u) => (
                  <DropdownMenuItem key={u._id} className="text-sm"
                    onClick={() => assignMutation.mutate(u._id)}>
                    {memberName(u)}
                  </DropdownMenuItem>
                ))}
                {team.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuItem className="text-sm text-muted-foreground"
                  onClick={() => assignMutation.mutate(null)}>
                  <UserMinus className="h-3.5 w-3.5 mr-2" />
                  Unassign
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5"
            disabled={busy} onClick={() => setEditOpen(true)}>
            <PencilLine className="h-3 w-3" />
            Edit field
          </Button>

          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={onClear}>
            Clear
          </Button>

          <Button variant="outline" size="sm"
            className="h-7 text-xs gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10"
            disabled={busy} onClick={onRequestDelete}>
            <Trash2 className="h-3 w-3" />
            Delete
          </Button>
        </div>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit {count} {count === 1 ? "lead" : "leads"}</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              This change applies to every selected lead and cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Field</Label>
              <Select
                value={field}
                onValueChange={(v) => {
                  setField(v)
                  // A text field has no "multiply", so an operation carried over
                  // from a numeric field would be silently rejected on submit.
                  const next = editableFields.find((f) => f.key === v)
                  const allowed = next?.type === "number" ? NUMBER_OPERATIONS : TEXT_OPERATIONS
                  if (!allowed.some((o) => o.value === operation)) setOperation("set")
                }}
              >
                <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select a field" /></SelectTrigger>
                <SelectContent>
                  {editableFields.map((f) => (
                    <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {field && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Operation</Label>
                <Select value={operation} onValueChange={setOperation}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {operations.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {activeField?.type === "number" && (
                  <p className="text-xs text-muted-foreground">
                    Arithmetic requires a numeric value already present on every selected lead.
                  </p>
                )}
              </div>
            )}

            {field && needsValue && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground" htmlFor="bulk-value">
                  {activeField?.type === "number" ? "Number" : "Value"}
                </Label>
                <Input
                  id="bulk-value"
                  type={activeField?.type === "number" ? "number" : "text"}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="h-9 text-sm"
                  placeholder={activeField?.type === "number" ? "e.g. 10" : "e.g. Follow up"}
                />
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <DialogClose asChild><Button variant="outline" size="sm">Cancel</Button></DialogClose>
            <Button size="sm" onClick={submitEdit} disabled={updateMutation.isPending}>
              {updateMutation.isPending
                ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Updating…</>
                : `Update ${count} ${count === 1 ? "lead" : "leads"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
