import React, { memo } from "react";
import { Handle, Position } from "reactflow";
import {
  Mail,
  MessageSquare,
  Phone,
  Pencil,
  Globe,
  Tag,
  ClipboardList,
  Zap,
  CalendarDays,
} from "lucide-react";

// Action subtypes are distinguished by icon + label, not by hue.
// The Action node type itself carries the chart-2 accent.
const ACTION_CONFIG = {
  send_email: { label: "Send Email", icon: Mail },
  send_sms: { label: "Send SMS", icon: MessageSquare },
  send_whatsapp: { label: "Send WhatsApp", icon: Phone },
  update_lead: { label: "Update Lead", icon: Pencil },
  webhook: { label: "Webhook", icon: Globe },
  add_tag: { label: "Add Tag", icon: Tag },
  create_calendar_event: { label: "Create Calendar Event", icon: CalendarDays },
  create_task: { label: "Create Task", icon: ClipboardList },
};

const DEFAULT_CONFIG = {
  label: "Action",
  icon: Zap,
};

const ActionNode = memo(({ data, selected }) => {
  const config = ACTION_CONFIG[data.actionType] || DEFAULT_CONFIG;
  const Icon = config.icon;
  const isConfigured = data.providerId || data.calendarConfig?.providerId || data.actionType === "update_lead" || data.actionType === "webhook" || data.actionType === "add_tag";

  return (
    <div
      className={`bg-card text-card-foreground rounded-xl shadow-medium border-2 min-w-[260px] transition-all ${
        selected ? "border-primary" : "border-border"
      }`}
    >
      {/* Target handle (top) */}
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-muted-foreground !border-2 !border-card"
      />

      {/* Header */}
      <div className="bg-muted border-b border-hairline px-4 py-3 rounded-t-lg flex items-center gap-2">
        <div className="p-1.5 bg-chart-2/15 text-chart-2 rounded-lg">
          <Icon className="h-4 w-4" />
        </div>
        <span className="font-semibold text-sm text-foreground">
          {config.label.toUpperCase()}
        </span>
      </div>

      {/* Body */}
      <div className="p-4 space-y-2">
        {/* Provider info */}
        {data.providerName && (
          <div className="text-xs bg-muted rounded-lg px-3 py-2">
            <span className="text-muted-foreground">Provider: </span>
            <span className="font-medium text-chart-2">
              {data.providerName}
            </span>
          </div>
        )}

        {/* Template info */}
        {data.templateName && (
          <div className="text-xs bg-muted rounded-lg px-3 py-2">
            <span className="text-muted-foreground">Template: </span>
            <span className="font-medium text-chart-2">
              {data.templateName}
            </span>
          </div>
        )}

        {/* Update lead info */}
        {data.actionType === "update_lead" && data.leadUpdate?.field && (
          <div className="text-xs bg-muted rounded-lg px-3 py-2">
            <span className="text-muted-foreground">
              {data.leadUpdate.operation || "set"}{" "}
            </span>
            <span className="font-medium text-chart-2">
              {data.leadUpdate.field}
            </span>
            <span className="text-muted-foreground"> = </span>
            <span className="font-medium text-chart-2">
              {String(data.leadUpdate.value)}
            </span>
          </div>
        )}

        {/* Calendar event info */}
        {data.actionType === "create_calendar_event" && data.calendarConfig?.providerId && (
          <div className="space-y-1">
            {data.calendarConfig.templateId && data.calendarTemplateName && (
              <div className="text-xs bg-muted rounded-lg px-3 py-1.5">
                <span className="text-muted-foreground">Template: </span>
                <span className="font-medium text-chart-2">
                  {data.calendarTemplateName}
                </span>
              </div>
            )}
            <div className="text-xs bg-muted rounded-lg px-3 py-1.5">
              <span className="font-medium text-chart-2">
                {data.calendarConfig.title || "Calendar Event"}
              </span>
              {data.calendarConfig.isInternalBooking && (
                <span className="text-muted-foreground ml-2">(Internal)</span>
              )}
              {data.calendarConfig.sendMeetingLink && !data.calendarConfig.isInternalBooking && (
                <span className="text-muted-foreground ml-2">(with link)</span>
              )}
            </div>
          </div>
        )}

        {/* Webhook info */}
        {data.actionType === "webhook" && data.webhookConfig?.url && (
          <div className="text-xs bg-muted rounded-lg px-3 py-2">
            <span className="font-medium text-chart-2">
              {data.webhookConfig.method || "POST"}
            </span>
            <span className="text-muted-foreground ml-1 truncate block">
              {data.webhookConfig.url}
            </span>
          </div>
        )}

        {/* Variable mapping count */}
        {data.variableMapping?.length > 0 && (
          <div className="text-xs text-muted-foreground">
            {data.variableMapping.length} variable{data.variableMapping.length !== 1 ? "s" : ""} mapped
          </div>
        )}

        {/* Delay info */}
        {data.delay > 0 && (
          <div className="text-xs text-muted-foreground">
            ⏱ Delay: {data.delay} min
          </div>
        )}

        {!isConfigured && !data.providerName && (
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

ActionNode.displayName = "ActionNode";
export default ActionNode;
