"use client";
import React, { useState, useRef, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { OutcomeBadge } from "@/components/ui/outcome-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Mail,
  Phone,
  MessageSquare,
  MessageCircle,
  UserPlus,
  Edit,
  RefreshCw,
  CheckCircle,
  XCircle,
  Zap,
  Play,
  StickyNote,
  Calendar,
  MoreVertical,
  Clock,
} from "lucide-react";
import { formatDistanceToNow, format } from "date-fns";

const ActivityCard = ({ activity, isExpanded, onExpand, onAction }) => {
  // Get icon based on activity type
  const getIcon = () => {
    const iconMap = {
      mail: Mail,
      phone: Phone,
      "message-square": MessageSquare,
      "message-circle": MessageCircle,
      "user-plus": UserPlus,
      edit: Edit,
      "refresh-cw": RefreshCw,
      "check-circle": CheckCircle,
      "x-circle": XCircle,
      zap: Zap,
      play: Play,
      "sticky-note": StickyNote,
      calendar: Calendar,
    };
    const IconComponent = iconMap[activity.icon] || Clock;
    return <IconComponent className="h-5 w-5" />;
  };

  // Get status badge variant
  const getStatusVariant = () => {
    switch (activity.status) {
      case "success":
      case "delivered":
      case "read":
        return "default";
      case "failed":
      case "bounced":
        return "destructive";
      case "pending":
        return "secondary";
      default:
        return "outline";
    }
  };

  // Format timestamp
  const formatTimestamp = (date) => {
    if (!date) return "Unknown";
    try {
      const dateObj = typeof date === "string" ? new Date(date) : date;
      const relative = formatDistanceToNow(dateObj, { addSuffix: true });
      const absolute = format(dateObj, "MMM d, yyyy 'at' h:mm a");
      return { relative, absolute };
    } catch (error) {
      return { relative: "Unknown", absolute: "Unknown" };
    }
  };

  const timestamp = formatTimestamp(activity.createdAt);

  // Get author initials
  const getAuthorInitials = (name) => {
    if (!name) return "S";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  // Render activity-specific details
  const renderActivityDetails = () => {
    if (!isExpanded) return null;

    const { metadata, activitySubType, description } = activity;

    // Email activities
    if (activitySubType?.includes("email")) {
      return (
        <div className="mt-3 pt-3 border-t space-y-2 text-sm">
          {metadata?.subject && (
            <div>
              <span className="font-medium text-muted-foreground">Subject:</span>{" "}
              {metadata.subject}
            </div>
          )}
          {metadata?.to && (
            <div>
              <span className="font-medium text-muted-foreground">To:</span> {metadata.to}
            </div>
          )}
          {metadata?.from && (
            <div>
              <span className="font-medium text-muted-foreground">From:</span> {metadata.from}
            </div>
          )}
          {metadata?.templateName && (
            <div>
              <span className="font-medium text-muted-foreground">Template:</span>{" "}
              {metadata.templateName}
            </div>
          )}
          {metadata?.providerName && (
            <div>
              <span className="font-medium text-muted-foreground">Provider:</span>{" "}
              {metadata.providerName}
            </div>
          )}
          {description && <div className="mt-2 text-muted-foreground">{description}</div>}
        </div>
      );
    }

    // WhatsApp activities
    if (activitySubType?.includes("whatsapp")) {
      return (
        <div className="mt-3 pt-3 border-t space-y-2 text-sm">
          {metadata?.to && (
            <div>
              <span className="font-medium text-muted-foreground">To:</span> {metadata.to}
            </div>
          )}
          {metadata?.templateName && (
            <div>
              <span className="font-medium text-muted-foreground">Template:</span>{" "}
              {metadata.templateName}
            </div>
          )}
          {metadata?.providerName && (
            <div>
              <span className="font-medium text-muted-foreground">Provider:</span>{" "}
              {metadata.providerName}
            </div>
          )}
          {description && <div className="mt-2 text-muted-foreground">{description}</div>}
        </div>
      );
    }

    // Call activities
    if (activitySubType?.includes("call")) {
      return (
        <div className="mt-3 pt-3 border-t space-y-2 text-sm">
          {metadata?.duration && (
            <div>
              <span className="font-medium text-muted-foreground">Duration:</span>{" "}
              {metadata.duration}s
            </div>
          )}
          {metadata?.outcome && (
            <div>
              <span className="font-medium text-muted-foreground">Outcome:</span>{" "}
              <OutcomeBadge value={metadata.outcome} outcomes={[]} size="sm" />
            </div>
          )}
          {metadata?.recordingUrl && (
            <div>
              <audio controls className="w-full h-8 mt-2">
                <source src={metadata.recordingUrl} type="audio/mpeg" />
                <source src={metadata.recordingUrl} type="audio/wav" />
              </audio>
            </div>
          )}
          {metadata?.transcript && (
            <div className="mt-2">
              <span className="font-medium text-muted-foreground">Transcript:</span>
              <p className="mt-1 text-muted-foreground text-xs whitespace-pre-wrap">
                {metadata.transcript}
              </p>
            </div>
          )}
        </div>
      );
    }

    // Stage change activities
    if (activitySubType === "stage_changed") {
      return (
        <div className="mt-3 pt-3 border-t space-y-2 text-sm">
          {metadata?.from && metadata?.to && (
            <div>
              <span className="font-medium text-muted-foreground">Stage:</span>{" "}
              <span className="line-through">{metadata.from}</span> →{" "}
              <span className="font-semibold">{metadata.to}</span>
            </div>
          )}
          {metadata?.reason && (
            <div>
              <span className="font-medium text-muted-foreground">Reason:</span> {metadata.reason}
            </div>
          )}
        </div>
      );
    }

    // Workflow activities
    if (activitySubType?.includes("workflow")) {
      return (
        <div className="mt-3 pt-3 border-t space-y-2 text-sm">
          {metadata?.workflowName && (
            <div>
              <span className="font-medium text-muted-foreground">Workflow:</span>{" "}
              {metadata.workflowName}
            </div>
          )}
          {metadata?.triggerType && (
            <div>
              <span className="font-medium text-muted-foreground">Trigger:</span>{" "}
              {metadata.triggerType}
            </div>
          )}
          {metadata?.actionCount !== undefined && (
            <div>
              <span className="font-medium text-muted-foreground">Actions:</span>{" "}
              {metadata.actionCount}
            </div>
          )}
          {description && <div className="mt-2 text-muted-foreground">{description}</div>}
        </div>
      );
    }

    // Generic details
    if (description || metadata) {
      return (
        <div className="mt-3 pt-3 border-t space-y-2 text-sm">
          {description && <div className="text-muted-foreground">{description}</div>}
          {metadata && Object.keys(metadata).length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                View metadata
              </summary>
              <pre className="mt-2 text-xs bg-muted p-2 rounded overflow-auto">
                {JSON.stringify(metadata, null, 2)}
              </pre>
            </details>
          )}
        </div>
      );
    }

    return null;
  };

  // Check if activity can be resent
  const canResend = () => {
    return (
      activity.activityCategory === "communication" &&
      (activity.activitySubType?.includes("email") ||
        activity.activitySubType?.includes("whatsapp") ||
        activity.activitySubType?.includes("sms")) &&
      activity.status !== "read"
    );
  };

  // Check if activity can be deleted (manual activities only)
  const canDelete = () => {
    return activity.activityCategory === "manual" && !activity.isSystemGenerated;
  };

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isMenuOpen]);

  return (
    <Card className="hover:shadow-md transition-shadow">
      <div className="p-4">
        {/* Header */}
        <div className="flex items-start gap-3">
          {/* Icon */}
          <div
            className="flex-shrink-0 p-2 rounded-lg"
            style={{ backgroundColor: `${activity.color}15`, color: activity.color }}
          >
            {getIcon()}
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h4 className="font-semibold text-sm">{activity.activityTitle}</h4>
                  <Badge variant={getStatusVariant()} className="text-xs">
                    {activity.status}
                  </Badge>
                </div>
                {activity.description && !isExpanded && (
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {activity.description}
                  </p>
                )}
                <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  <span title={timestamp.absolute}>{timestamp.relative}</span>
                </div>
              </div>

              {/* Actions */}
              <div className="relative flex items-center gap-1" ref={menuRef}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0"
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
                {isMenuOpen && (
                  <div className="absolute right-0 top-full mt-1 w-40 rounded-md border bg-popover shadow-lg z-50 py-1">
                    <button
                      className="w-full px-4 py-2 text-left text-sm hover:bg-accent"
                      onClick={() => { onExpand(); setIsMenuOpen(false); }}
                    >
                      {isExpanded ? "Collapse" : "Expand"}
                    </button>
                    {canResend() && (
                      <button
                        className="w-full px-4 py-2 text-left text-sm hover:bg-accent"
                        onClick={() => { onAction("resend", activity); setIsMenuOpen(false); }}
                      >
                        Resend
                      </button>
                    )}
                    <button
                      className="w-full px-4 py-2 text-left text-sm hover:bg-accent"
                      onClick={() => { onAction("view", activity); setIsMenuOpen(false); }}
                    >
                      View Details
                    </button>
                    {canDelete() && (
                      <button
                        className="w-full px-4 py-2 text-left text-sm hover:bg-accent text-destructive"
                        onClick={() => { onAction("delete", activity); setIsMenuOpen(false); }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Expanded Details */}
            {renderActivityDetails()}

            {/* Footer - Author */}
            <div className="flex items-center justify-between mt-3 pt-3 border-t">
              <div className="flex items-center gap-2">
                <Avatar className="h-6 w-6">
                  <AvatarFallback className="text-xs">
                    {getAuthorInitials(activity.authorName || "System")}
                  </AvatarFallback>
                </Avatar>
                <span className="text-xs text-muted-foreground">
                  {activity.authorName || "System"}
                </span>
                {activity.isSystemGenerated && (
                  <Badge variant="outline" className="text-xs">
                    System
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
};

export default ActivityCard;
