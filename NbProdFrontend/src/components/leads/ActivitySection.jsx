"use client";
import React, { useState, useEffect } from "react";
import { format, isToday, isYesterday, isThisWeek, isThisMonth } from "date-fns";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Mail,
  MessageSquare,
  MessageCircle,
  Phone,
  UserPlus,
  Edit,
  RefreshCw,
  CheckCircle,
  Zap,
  StickyNote,
  Calendar,
  Activity,
} from "lucide-react";
import ActivityDetailModal from "./ActivityDetailModal";

/**
 * Build human-readable activity description (HubSpot-style)
 * e.g. "Email sent to john@example.com because of workflow (Lead Created)"
 */
const getActivityDescription = (activity) => {
  const meta = activity.metadata || {};
  const subType = activity.activitySubType || "";

  // Email activities
  if (subType.includes("email")) {
    const to = meta.to || "contact";
    const subject = meta.subject ? `: "${meta.subject}"` : "";
    const workflow = meta.workflowName
      ? ` because of workflow (${meta.triggerType || "Workflow"})`
      : "";
    return `Email sent to ${to}${subject}${workflow}`;
  }

  // WhatsApp activities
  if (subType.includes("whatsapp")) {
    const to = meta.to || "contact";
    const template = meta.templateName ? ` using template "${meta.templateName}"` : "";
    const workflow = meta.workflowName
      ? ` because of workflow (${meta.triggerType || "Workflow"})`
      : "";
    return `WhatsApp sent to ${to}${template}${workflow}`;
  }

  // SMS activities
  if (subType.includes("sms")) {
    const to = meta.to || "contact";
    const workflow = meta.workflowName
      ? ` because of workflow (${meta.triggerType || "Workflow"})`
      : "";
    return `SMS sent to ${to}${workflow}`;
  }

  // Stage change
  if (subType === "stage_changed") {
    const from = meta.from || "—";
    const to = meta.to || "—";
    const reason = meta.reason ? ` — ${meta.reason}` : "";
    return `Stage changed from ${from} to ${to}${reason}`;
  }

  // Workflow activities
  if (subType.includes("workflow")) {
    const name = meta.workflowName || "Workflow";
    const trigger = meta.triggerType ? ` (${meta.triggerType})` : "";
    return `${name} triggered${trigger}`;
  }

  // Lead created
  if (subType === "lead_created") {
    return "Lead was created";
  }

  // Field updated
  if (subType === "field_updated") {
    const field = meta.field || "field";
    const oldVal = meta.oldValue ?? "—";
    const newVal = meta.newValue ?? "—";
    return `${field} updated from ${oldVal} to ${newVal}`;
  }

  // Manual note
  if (subType === "manual_note") {
    return activity.description || "Note added";
  }

  // Default: use activity title or description
  return activity.description || activity.activityTitle || "Activity";
};

const getActivityIcon = (activity) => {
  const iconMap = {
    mail: Mail,
    "message-square": MessageSquare,
    "message-circle": MessageCircle,
    phone: Phone,
    "user-plus": UserPlus,
    edit: Edit,
    "refresh-cw": RefreshCw,
    "check-circle": CheckCircle,
    zap: Zap,
    "sticky-note": StickyNote,
    calendar: Calendar,
  };
  return iconMap[activity.icon] || Zap;
};

const ActivitySection = ({
  activities = [],
  isLoading = false,
  onActivityClick,
  onRefresh,
  activeTab = "activity",
  onOpenComposer,
  leadData,
}) => {
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const filteredActivities = activities;

  const grouped = {};
  filteredActivities.forEach((a) => {
    const d = new Date(a.createdAt);
    let key;
    if (isToday(d)) key = "Today";
    else if (isYesterday(d)) key = "Yesterday";
    else if (isThisWeek(d)) key = "This Week";
    else if (isThisMonth(d)) key = "This Month";
    else key = format(d, "MMMM yyyy");
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(a);
  });

  const groupOrder = ["Today", "Yesterday", "This Week", "This Month"];

  const handleActivityClick = (activity) => {
    setSelectedActivity(activity);
    setIsModalOpen(true);
    onActivityClick?.(activity);
  };

  const getStatusVariant = (status) => {
    if (["success", "delivered", "read"].includes(status)) return "default";
    if (["failed", "bounced"].includes(status)) return "destructive";
    return "secondary";
  };

  // Tab-specific empty state
  const getEmptyState = () => {
    const configs = {
      notes: {
        icon: StickyNote,
        title: "No notes yet",
        description:
          "Take notes about this lead to keep track of important info. You can even @mention a teammate if you need to.",
        cta: "Create Note",
        action: () => onOpenComposer?.("note"),
      },
      emails: {
        icon: Mail,
        title: "No emails yet",
        description: "Emails sent to or from this lead (via workflows) will appear here.",
        cta: null,
        action: null,
      },
      sms: {
        icon: MessageCircle,
        title: "No SMS yet",
        description: "SMS messages sent to this lead (via workflows) will appear here.",
        cta: null,
        action: null,
      },
      whatsapp: {
        icon: MessageSquare,
        title: "No WhatsApp messages yet",
        description: "WhatsApp messages sent to this lead (via workflows) will appear here.",
        cta: null,
        action: null,
      },
      meetings: {
        icon: Calendar,
        title: "No meetings scheduled",
        description: "Meetings scheduled with this lead will appear here.",
        cta: null,
        action: null,
      },
      tasks: {
        icon: CheckCircle,
        title: "No tasks yet",
        description: "Tasks assigned for this lead will appear here.",
        cta: null,
        action: null,
      },
      activity: {
        icon: Activity,
        title: "No activities yet",
        description:
          "Emails, notes, calls, and other interactions will appear here.",
        cta: null,
        action: null,
      },
    };
    return configs[activeTab] || configs.activity;
  };

  const emptyState = getEmptyState();
  const EmptyIcon = emptyState.icon;

  return (
    <div className="space-y-3">
      {/* Loading */}
      {isLoading && (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-3">
              <Skeleton className="h-4 w-3/4 mb-2" />
              <Skeleton className="h-3 w-1/2" />
            </Card>
          ))}
        </div>
      )}

      {/* Empty */}
      {!isLoading && filteredActivities.length === 0 && (
        <div className="rounded-lg border border-dashed p-6 text-center">
          <EmptyIcon className="h-12 w-12 mx-auto mb-3 text-muted-foreground opacity-60" />
          <p className="font-medium text-foreground">{emptyState.title}</p>
          <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
            {emptyState.description}
          </p>
          {emptyState.cta && (
            <Button
              className="mt-4"
              size="sm"
              onClick={emptyState.action}
            >
              {emptyState.cta}
            </Button>
          )}
        </div>
      )}

      {/* Activity Timeline */}
      {!isLoading && filteredActivities.length > 0 && (
        <div className="space-y-4">
          {Object.keys(grouped)
            .sort((a, b) => {
              const ia = groupOrder.indexOf(a);
              const ib = groupOrder.indexOf(b);
              if (ia !== -1 && ib !== -1) return ia - ib;
              if (ia !== -1) return -1;
              if (ib !== -1) return 1;
              return b.localeCompare(a);
            })
            .map((groupKey) => (
              <div key={groupKey} className="space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide py-1">
                  {groupKey}
                </h4>
                <div className="space-y-1.5">
                  {grouped[groupKey].map((activity) => {
                    const Icon = getActivityIcon(activity);
                    const desc = getActivityDescription(activity);
                    return (
                      <div
                        key={activity._id}
                        className="flex items-start gap-2 p-2.5 rounded-lg border hover:bg-muted/50 transition-colors cursor-pointer"
                        onClick={() => handleActivityClick(activity)}
                      >
                        <div className="flex-shrink-0 p-1.5 rounded-md bg-muted text-muted-foreground">
                          <Icon className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium leading-snug">{desc}</p>
                          <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                            <span>
                              {format(
                                new Date(activity.createdAt),
                                "MMM d, yyyy 'at' h:mm a"
                              )}
                            </span>
                            {activity.authorName && (
                              <span>• {activity.authorName}</span>
                            )}
                            {activity.status && activity.status !== "success" && (
                              <Badge variant={getStatusVariant(activity.status)} className="text-xs">
                                {activity.status}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      )}

      <ActivityDetailModal
        activity={selectedActivity}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedActivity(null);
        }}
        onResend={() => {}}
      />
    </div>
  );
};

export default ActivitySection;
