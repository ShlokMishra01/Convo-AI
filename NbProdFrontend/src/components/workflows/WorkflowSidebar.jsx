"use client";
import React from "react";
import {
  Zap,
  Phone,
  ArrowRight,
  Plus,
  Pencil,
  Clock,
  Mail,
  MessageSquare,
  Globe,
  Tag,
  Timer,
  GitBranch,
  GripVertical,
  CalendarDays,
} from "lucide-react";

const TRIGGER_ITEMS = [
  { type: "trigger", triggerType: "call_outcome", label: "Call Outcome", icon: Phone, description: "When a call ends with a specific outcome" },
  { type: "trigger", triggerType: "lead_stage", label: "Lead Stage Change", icon: ArrowRight, description: "When a lead moves to a new stage" },
  { type: "trigger", triggerType: "lead_created", label: "Lead Created", icon: Plus, description: "When a new lead is created" },
  { type: "trigger", triggerType: "lead_updated", label: "Lead Updated", icon: Pencil, description: "When a lead is updated" },
  { type: "trigger", triggerType: "time_based", label: "Time Based", icon: Clock, description: "Run on a schedule" },
  { type: "trigger", triggerType: "manual", label: "Manual", icon: Zap, description: "Triggered manually by user" },
];

const ACTION_ITEMS = [
  { type: "action", actionType: "send_email", label: "Send Email", icon: Mail, description: "Send an email using a template" },
  { type: "action", actionType: "send_sms", label: "Send SMS", icon: MessageSquare, description: "Send an SMS message" },
  { type: "action", actionType: "send_whatsapp", label: "Send WhatsApp", icon: Phone, description: "Send a WhatsApp message" },
  { type: "action", actionType: "create_calendar_event", label: "Create Calendar Event", icon: CalendarDays, description: "Book a meeting in Google Calendar" },
  { type: "action", actionType: "update_lead", label: "Update Lead", icon: Pencil, description: "Update a lead field" },
  { type: "action", actionType: "webhook", label: "Webhook", icon: Globe, description: "Call an external API" },
  { type: "action", actionType: "add_tag", label: "Add Tag", icon: Tag, description: "Add a tag to the lead" },
];

const LOGIC_ITEMS = [
  { type: "condition", label: "Condition", icon: GitBranch, description: "Add conditional logic" },
  { type: "wait", label: "Wait / Delay", icon: Timer, description: "Wait before next step" },
];

const DraggableItem = ({ item, onDragStart }) => {
  const Icon = item.icon;

  return (
    <div
      className="flex items-center gap-3 p-3 rounded-lg border border-border bg-card hover:bg-accent hover:shadow-xs cursor-grab active:cursor-grabbing transition-all group"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/reactflow", JSON.stringify(item));
        e.dataTransfer.effectAllowed = "move";
        onDragStart?.(e, item);
      }}
    >
      <div className="text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
        <GripVertical className="h-4 w-4" />
      </div>
      <div className={`p-2 rounded-lg ${
        item.type === "trigger"
          ? "bg-chart-1/15 text-chart-1"
          : item.type === "action"
          ? "bg-chart-2/15 text-chart-2"
          : item.type === "condition"
          ? "bg-chart-3/15 text-chart-3"
          : "bg-chart-4/15 text-chart-4"
      }`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{item.label}</p>
        <p className="text-xs text-muted-foreground truncate">
          {item.description}
        </p>
      </div>
    </div>
  );
};

const WorkflowSidebar = ({ hasTrigger = false }) => {
  return (
    <div className="w-72 border-r border-border bg-muted/30 flex flex-col h-full overflow-hidden">
      <div className="p-4 border-b border-border">
        <h3 className="font-semibold text-sm">Node Palette</h3>
        <p className="text-xs text-muted-foreground mt-1">
          Drag nodes to the canvas
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Triggers */}
        {!hasTrigger && (
          <div>
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Triggers
            </h4>
            <div className="space-y-2">
              {TRIGGER_ITEMS.map((item) => (
                <DraggableItem key={item.triggerType} item={item} />
              ))}
            </div>
          </div>
        )}

        {/* Actions */}
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
            Actions
          </h4>
          <div className="space-y-2">
            {ACTION_ITEMS.map((item) => (
              <DraggableItem key={item.actionType} item={item} />
            ))}
          </div>
        </div>

        {/* Logic */}
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
            Logic
          </h4>
          <div className="space-y-2">
            {LOGIC_ITEMS.map((item) => (
              <DraggableItem key={item.type} item={item} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default WorkflowSidebar;
