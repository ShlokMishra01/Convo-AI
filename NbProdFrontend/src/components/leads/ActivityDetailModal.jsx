"use client";
import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { format } from "date-fns";
import { X, RefreshCw, Mail, Phone, MessageSquare, AlertCircle } from "lucide-react";

const ActivityDetailModal = ({ activity, isOpen, onClose, onResend }) => {
  if (!activity) return null;

  const formatDate = (date) => {
    if (!date) return "Unknown";
    try {
      const dateObj = typeof date === "string" ? new Date(date) : date;
      return format(dateObj, "PPpp"); // Full date and time
    } catch (error) {
      return "Invalid date";
    }
  };

  const canResend = () => {
    return (
      activity.activityCategory === "communication" &&
      (activity.activitySubType?.includes("email") ||
        activity.activitySubType?.includes("whatsapp") ||
        activity.activitySubType?.includes("sms")) &&
      activity.status !== "read"
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <DialogTitle>{activity.activityTitle}</DialogTitle>
              <Badge
                variant={
                  activity.status === "success" || activity.status === "delivered"
                    ? "default"
                    : activity.status === "failed"
                    ? "destructive"
                    : "secondary"
                }
              >
                {activity.status}
              </Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <DialogDescription>
            {formatDate(activity.createdAt)} • {activity.authorName || "System"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-4">
          {/* Description */}
          {activity.description && (
            <div>
              <h4 className="text-sm font-semibold mb-2">Description</h4>
              <p className="text-sm text-muted-foreground">{activity.description}</p>
            </div>
          )}

          {/* Metadata */}
          {activity.metadata && Object.keys(activity.metadata).length > 0 && (
            <div>
              <h4 className="text-sm font-semibold mb-2">Details</h4>
              <div className="space-y-2">
                {Object.entries(activity.metadata).map(([key, value]) => {
                  // Skip null/undefined values
                  if (value === null || value === undefined) return null;

                  // Format key for display
                  const displayKey = key
                    .replace(/([A-Z])/g, " $1")
                    .replace(/^./, (str) => str.toUpperCase())
                    .trim();

                  // Handle different value types
                  let displayValue = value;
                  if (typeof value === "object" && !Array.isArray(value)) {
                    displayValue = JSON.stringify(value, null, 2);
                  } else if (Array.isArray(value)) {
                    displayValue = value.join(", ");
                  }

                  return (
                    <div key={key} className="flex items-start gap-2 text-sm">
                      <span className="font-medium text-muted-foreground min-w-[120px]">
                        {displayKey}:
                      </span>
                      <span className="flex-1 break-words">
                        {typeof displayValue === "string" && displayValue.length > 100 ? (
                          <details>
                            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                              {displayValue.substring(0, 100)}...
                            </summary>
                            <pre className="mt-2 text-xs bg-muted p-2 rounded overflow-auto">
                              {displayValue}
                            </pre>
                          </details>
                        ) : (
                          displayValue
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Error Details */}
          {activity.error && (
            <div>
              <h4 className="text-sm font-semibold mb-2 flex items-center gap-2 text-destructive">
                <AlertCircle className="h-4 w-4" />
                Error
              </h4>
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3">
                <p className="text-sm text-destructive">{activity.error}</p>
                {activity.errorDetails && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                      View error details
                    </summary>
                    <pre className="mt-2 text-xs bg-background p-2 rounded overflow-auto">
                      {JSON.stringify(activity.errorDetails, null, 2)}
                    </pre>
                  </details>
                )}
              </div>
            </div>
          )}

          {/* Activity Info */}
          <Separator />
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="font-medium text-muted-foreground">Category:</span>
              <p className="mt-1 capitalize">{activity.activityCategory}</p>
            </div>
            <div>
              <span className="font-medium text-muted-foreground">Type:</span>
              <p className="mt-1">{activity.activitySubType}</p>
            </div>
            <div>
              <span className="font-medium text-muted-foreground">Created:</span>
              <p className="mt-1">{formatDate(activity.createdAt)}</p>
            </div>
            {activity.updatedAt && activity.updatedAt !== activity.createdAt && (
              <div>
                <span className="font-medium text-muted-foreground">Updated:</span>
                <p className="mt-1">{formatDate(activity.updatedAt)}</p>
              </div>
            )}
            <div>
              <span className="font-medium text-muted-foreground">System Generated:</span>
              <p className="mt-1">{activity.isSystemGenerated ? "Yes" : "No"}</p>
            </div>
          </div>

          {/* Actions */}
          {canResend() && (
            <>
              <Separator />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
                <Button onClick={() => onResend?.(activity)}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Resend
                </Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ActivityDetailModal;
