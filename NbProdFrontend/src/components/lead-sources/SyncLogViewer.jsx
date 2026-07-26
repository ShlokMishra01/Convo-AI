"use client";
import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Loader2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  ArrowDownUp,
  Filter,
  Users,
  Copy,
} from "lucide-react";

function formatDuration(ms) {
  if (!ms) return "—";
  if (ms < 1000) return `${ms}ms`;
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const remainSecs = secs % 60;
  return `${mins}m ${remainSecs}s`;
}

function formatTime(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const RUN_STATUS_CONFIG = {
  completed: { icon: CheckCircle2, color: "text-success", bg: "bg-success/10", label: "Completed" },
  failed: { icon: XCircle, color: "text-destructive", bg: "bg-destructive/10", label: "Failed" },
  running: { icon: RefreshCw, color: "text-info", bg: "bg-info/10", label: "Running" },
};

function RunStatusBadge({ status }) {
  const config = RUN_STATUS_CONFIG[status] || RUN_STATUS_CONFIG.completed;
  const Icon = config.icon;
  return (
    <Badge variant="secondary" className={`text-xs gap-1 ${config.bg} ${config.color}`}>
      <Icon className={`w-3 h-3 ${status === "running" ? "animate-spin" : ""}`} />
      {config.label}
    </Badge>
  );
}

function StatPill({ icon: Icon, label, value, color = "text-muted-foreground" }) {
  if (!value) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${color}`}>
      <Icon className="w-3 h-3" />
      {value} {label}
    </span>
  );
}

function RunRow({ run, expanded, onToggle }) {
  const hasNewLeads = run.synced > 0;
  const isNoOp = run.status === "completed" && run.synced === 0 && run.failed === 0;

  return (
    <div className="border rounded-lg overflow-hidden">
      <button
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
        onClick={onToggle}
      >
        <RunStatusBadge status={run.status} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium">
              {run.syncType === "incremental" ? "Incremental" : "Full"} sync
            </span>
            <span className="text-xs text-muted-foreground">
              via {run.trigger}
            </span>
            {isNoOp && (
              <span className="text-xs text-muted-foreground italic">— no changes</span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {formatTime(run.startedAt)}
            </span>
            {run.durationMs != null && (
              <span className="text-xs text-muted-foreground">
                {formatDuration(run.durationMs)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {hasNewLeads && (
            <StatPill icon={Users} label="synced" value={run.synced} color="text-success" />
          )}
          {run.duplicates > 0 && (
            <StatPill icon={Copy} label="dupes" value={run.duplicates} color="text-info" />
          )}
          {run.filtered > 0 && (
            <StatPill icon={Filter} label="filtered" value={run.filtered} color="text-warning" />
          )}
          {run.failed > 0 && (
            <StatPill icon={XCircle} label="failed" value={run.failed} color="text-destructive" />
          )}
          <span className="text-xs text-muted-foreground">
            {run.totalProcessed} processed
          </span>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t bg-muted/30 px-4 py-3">
          {run.errors && run.errors.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-destructive flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {run.errors.length} error{run.errors.length > 1 ? "s" : ""}
              </p>
              {run.errors.map((err, i) => (
                <div key={i} className="text-xs flex gap-2 pl-4">
                  <span className="font-mono text-muted-foreground shrink-0">
                    {err.contactId}
                  </span>
                  <span className="text-destructive truncate">{err.error}</span>
                </div>
              ))}
            </div>
          ) : run.errorMessage ? (
            <p className="text-xs text-destructive flex items-center gap-1">
              <AlertCircle className="w-3 h-3" />
              {run.errorMessage}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">No errors in this run.</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * SyncLogViewer
 * Shows sync run history with expandable error details.
 */
export default function SyncLogViewer({
  open,
  onOpenChange,
  runs = [],
  totalRuns = 0,
  page = 1,
  onPageChange,
  loading = false,
  configName = "Sync Config",
}) {
  const [expandedRun, setExpandedRun] = useState(null);
  const totalPages = Math.ceil(totalRuns / 20);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="flex items-center gap-2">
            <ArrowDownUp className="w-4 h-4" />
            Sync History — {configName}
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="flex-1 px-6 pb-4">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : runs.length === 0 ? (
            <div className="text-center py-16">
              <ArrowDownUp className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                No runs yet. Logs will appear here after the first sync or webhook request.
              </p>
            </div>
          ) : (
            <div className="space-y-2 pt-4">
              {runs.map((run) => (
                <RunRow
                  key={run._id}
                  run={run}
                  expanded={expandedRun === run._id}
                  onToggle={() =>
                    setExpandedRun(expandedRun === run._id ? null : run._id)
                  }
                />
              ))}
            </div>
          )}
        </ScrollArea>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-3 border-t">
            <span className="text-xs text-muted-foreground">
              {totalRuns} total runs
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="text-xs">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
