"use client";
import React, { useState, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { GripVertical, Eye, EyeOff, RotateCcw } from "lucide-react";

/**
 * ColumnEditorDialog
 * Lets the user toggle visibility and reorder columns for the leads table.
 * Persists preferences to localStorage keyed by categoryId.
 *
 * Props:
 *  open        — boolean
 *  onClose     — () => void
 *  columns     — [{ key, label, alwaysOn? }]  full list in default order
 *  prefs       — [{ key, visible }]           current saved prefs (ordered)
 *  onSave      — (prefs: [{ key, visible }]) => void
 */
export default function ColumnEditorDialog({ open, onClose, columns, prefs, onSave }) {
  // Build local editable state from prefs (or defaults)
  const buildLocal = () => {
    if (prefs && prefs.length > 0) {
      // Merge: start with saved order, then append any new columns not yet in prefs
      const savedKeys = new Set(prefs.map((p) => p.key));
      const merged = [...prefs];
      columns.forEach((col) => {
        if (!savedKeys.has(col.key)) {
          merged.push({ key: col.key, visible: col.alwaysOn !== false });
        }
      });
      return merged;
    }
    // Default: use columns in default order, all visible
    return columns.map((col) => ({ key: col.key, visible: true }));
  };

  const [local, setLocal] = useState(buildLocal);

  // Rebuild when dialog opens with fresh prefs
  React.useEffect(() => {
    if (open) setLocal(buildLocal());
  }, [open, prefs, columns]);

  // ── Drag and drop ──────────────────────────────────────────────
  const dragIndex = useRef(null);
  const dragOverIndex = useRef(null);

  const handleDragStart = (e, idx) => {
    dragIndex.current = idx;
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e, idx) => {
    e.preventDefault();
    dragOverIndex.current = idx;
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const from = dragIndex.current;
    const to = dragOverIndex.current;
    if (from === null || to === null || from === to) return;

    setLocal((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    dragIndex.current = null;
    dragOverIndex.current = null;
  };

  // ── Visibility toggle ──────────────────────────────────────────
  const toggleVisible = (key) => {
    const col = columns.find((c) => c.key === key);
    if (col?.alwaysOn) return; // cannot hide always-on columns
    setLocal((prev) =>
      prev.map((p) => (p.key === key ? { ...p, visible: !p.visible } : p))
    );
  };

  // ── Reset to defaults ──────────────────────────────────────────
  const handleReset = () => {
    setLocal(columns.map((col) => ({ key: col.key, visible: true })));
  };

  const handleSave = () => {
    onSave(local);
    onClose();
  };

  // Lookup label by key
  const labelFor = (key) => columns.find((c) => c.key === key)?.label || key;
  const isAlwaysOn = (key) => !!columns.find((c) => c.key === key)?.alwaysOn;

  const visibleCount = local.filter((p) => p.visible).length;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md max-h-[80vh] flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border shrink-0">
          <DialogTitle className="text-base font-semibold">Edit Columns</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground mt-0.5">
            Drag to reorder · toggle to show/hide · changes are saved per category
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable column list */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1">
          {local.map((pref, idx) => {
            const label = labelFor(pref.key);
            const alwaysOn = isAlwaysOn(pref.key);
            return (
              <div
                key={pref.key}
                draggable
                onDragStart={(e) => handleDragStart(e, idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDrop={handleDrop}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border transition-colors cursor-grab active:cursor-grabbing select-none
                  ${pref.visible
                    ? "bg-background border-border hover:bg-muted/50"
                    : "bg-muted/30 border-border/50 opacity-60 hover:opacity-80"
                  }`}
              >
                {/* Drag handle */}
                <GripVertical className="h-4 w-4 text-muted-foreground/50 shrink-0" />

                {/* Visibility checkbox */}
                <Checkbox
                  checked={pref.visible}
                  onCheckedChange={() => toggleVisible(pref.key)}
                  disabled={alwaysOn}
                  className="border-primary/30 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground shrink-0"
                />

                {/* Label */}
                <span className={`flex-1 text-sm font-medium ${pref.visible ? "text-foreground" : "text-muted-foreground"}`}>
                  {label}
                </span>

                {/* Always-on badge / eye icon */}
                {alwaysOn ? (
                  <span className="text-[10px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded uppercase tracking-wide shrink-0">
                    always
                  </span>
                ) : (
                  <button
                    onClick={() => toggleVisible(pref.key)}
                    className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
                    title={pref.visible ? "Hide column" : "Show column"}
                  >
                    {pref.visible
                      ? <Eye className="h-3.5 w-3.5" />
                      : <EyeOff className="h-3.5 w-3.5" />
                    }
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-border shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={handleReset} className="text-muted-foreground hover:text-foreground gap-1.5 h-8">
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
            <span className="text-xs text-muted-foreground">
              {visibleCount} of {local.length} visible
            </span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose} className="h-8">Cancel</Button>
            <Button size="sm" onClick={handleSave} className="h-8 bg-primary text-primary-foreground hover:bg-primary/90">
              Apply
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
