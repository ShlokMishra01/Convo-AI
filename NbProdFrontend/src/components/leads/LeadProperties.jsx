"use client";
import React from "react";
import { OutcomeBadge } from "@/components/ui/outcome-badge";
import { Tag, List, Clock, Target, AlertCircle, Calendar, User, Hash } from "lucide-react";
import { format } from "date-fns";

// Stage and queue status are functional state — mapped onto the state tokens.
// Each pill also renders its label, so state is never conveyed by color alone.
const STAGE_TOKENS = {
  new:        "info",
  assigned:   "muted-foreground",
  processing: "warning",
  completed:  "success",
  dnd:        "destructive",
};

const QUEUE_TOKENS = {
  pending:    "warning",
  processing: "info",
  completed:  "success",
  failed:     "destructive",
};

function pillStyle(map, key) {
  const token = map[key?.toLowerCase()] || "muted-foreground";
  return {
    backgroundColor: `hsl(var(--${token}) / 0.10)`,
    borderColor: `hsl(var(--${token}) / 0.35)`,
    color: `hsl(var(--${token}))`,
  };
}

const LeadProperties = ({ leadData, categoryMap, outcomes = [] }) => {
  if (!leadData) return null;

  return (
    <div
      className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp"
      style={{ animationDelay: "100ms" }}
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
        <div className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 bg-muted">
          <List className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
        <p className="text-sm font-semibold text-foreground">Lead Status</p>
      </div>

      {/* Body */}
      <div className="p-5 space-y-3">

        {/* Voice Agent */}
        {leadData.category && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Tag className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Voice Agent</span>
            </div>
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full border border-border bg-muted/50 text-foreground">
              {categoryMap?.[leadData.category] || "Unknown"}
            </span>
          </div>
        )}

        {/* Lead Stage */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <List className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Stage</span>
          </div>
          {leadData.leadStage ? (
            <span
              className="text-[11px] font-semibold rounded-full px-2.5 py-0.5 border whitespace-nowrap"
              style={pillStyle(STAGE_TOKENS, leadData.leadStage)}
            >
              {leadData.leadStage}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </div>

        {/* Queue Status */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Queue</span>
          </div>
          {leadData.queueStatus ? (
            <span
              className="text-[11px] font-semibold rounded-full px-2.5 py-0.5 border capitalize whitespace-nowrap"
              style={pillStyle(QUEUE_TOKENS, leadData.queueStatus)}
            >
              {leadData.queueStatus}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </div>

        {/* Final Outcome */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Outcome</span>
          </div>
          {leadData.finalOutcome
            ? <OutcomeBadge value={leadData.finalOutcome} outcomes={outcomes} />
            : <span className="text-xs text-muted-foreground">Not set yet</span>
          }
        </div>

        {/* Do Not Call alert row */}
        {leadData.isDnd && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-destructive/10 border-destructive/25">
            <AlertCircle className="h-3.5 w-3.5 text-destructive" />
            <span className="text-xs font-semibold text-destructive">Do Not Call</span>
          </div>
        )}

        {/* Call Stats */}
        {(leadData.totalAttempts > 0 || leadData.lastAttemptTime || leadData.nextCallTime) && (
          <div className="pt-3 border-t border-border/50 space-y-2.5">
            {leadData.totalAttempts > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Total Attempts</span>
                <span className="text-sm font-semibold text-foreground">{leadData.totalAttempts}</span>
              </div>
            )}
            {leadData.lastAttemptTime && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Last Attempt</span>
                <span className="text-xs font-medium text-foreground">
                  {format(new Date(leadData.lastAttemptTime), "d MMM, h:mm a")}
                </span>
              </div>
            )}
            {leadData.nextCallTime && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Next Call</span>
                <span className="text-xs font-medium text-foreground">
                  {format(new Date(leadData.nextCallTime), "d MMM, h:mm a")}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Lead ID */}
        {leadData.leadId && (
          <div className="pt-3 border-t border-border/50">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Hash className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Lead ID</span>
              </div>
              <span className="text-[10px] font-mono text-muted-foreground">{leadData.leadId}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LeadProperties;
