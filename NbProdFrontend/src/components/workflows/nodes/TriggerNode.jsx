import React, { memo } from "react";
import { Handle, Position } from "reactflow";
import {
  Phone,
  ArrowRight,
  Plus,
  Pencil,
  Clock,
  Zap,
  Settings,
} from "lucide-react";

const TRIGGER_ICONS = {
  call_outcome: Phone,
  lead_stage: ArrowRight,
  lead_created: Plus,
  lead_updated: Pencil,
  time_based: Clock,
  manual: Zap,
  custom_field_change: Settings,
};

const TRIGGER_LABELS = {
  call_outcome: "Call Outcome",
  lead_stage: "Lead Stage Change",
  lead_created: "Lead Created",
  lead_updated: "Lead Updated",
  time_based: "Time Based",
  manual: "Manual Trigger",
  custom_field_change: "Custom Field Change",
};

const TriggerNode = memo(({ data, selected }) => {
  const Icon = TRIGGER_ICONS[data.triggerType] || Zap;
  const label = TRIGGER_LABELS[data.triggerType] || "Select Trigger";
  const isConfigured = data.triggerType && data.triggerType !== "manual";

  return (
    <div
      className={`bg-card text-card-foreground rounded-xl shadow-medium border-2 min-w-[260px] transition-all ${
        selected ? "border-primary" : "border-border"
      }`}
    >
      {/* Header */}
      <div className="bg-muted border-b border-hairline px-4 py-3 rounded-t-lg flex items-center gap-2">
        <div className="p-1.5 bg-chart-1/15 text-chart-1 rounded-lg">
          <Zap className="h-4 w-4" />
        </div>
        <span className="font-semibold text-sm text-foreground">TRIGGER</span>
      </div>

      {/* Body */}
      <div className="p-4 space-y-2">
        <div className="flex items-center gap-2">
          <Icon className="h-5 w-5 text-chart-1" />
          <span className="font-medium text-sm">{label}</span>
        </div>

        {/* Trigger details */}
        {data.triggerType === "call_outcome" && data.callOutcome?.length > 0 && (
          <div className="text-xs text-muted-foreground bg-muted rounded-lg px-3 py-2">
            Outcomes: {data.callOutcome.join(", ")}
          </div>
        )}
        {data.triggerType === "lead_stage" && data.leadStage?.length > 0 && (
          <div className="text-xs text-muted-foreground bg-muted rounded-lg px-3 py-2">
            Stages: {data.leadStage.join(", ")}
          </div>
        )}
        {data.triggerType === "lead_created" && data.leadSource?.length > 0 && (
          <div className="text-xs text-muted-foreground bg-muted rounded-lg px-3 py-2">
            Sources: {data.leadSource.join(", ")}
          </div>
        )}

        {!isConfigured && (
          <p className="text-xs text-muted-foreground italic">
            Double-click to configure
          </p>
        )}
      </div>

      {/* Source handle (bottom) */}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-muted-foreground !border-2 !border-card"
      />
    </div>
  );
});

TriggerNode.displayName = "TriggerNode";
export default TriggerNode;
