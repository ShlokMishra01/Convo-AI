"use client";
import React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Phone, Mail, MapPin, Calendar, Clock, ExternalLink } from "lucide-react";
import { format } from "date-fns";

const LeadContactInfo = ({ leadData, categoryMap }) => {
  if (!leadData) return null;

  return (
    <div
      className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp"
      style={{ animationDelay: "50ms" }}
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
        <div className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 bg-muted">
          <Phone className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
        <p className="text-sm font-semibold text-foreground">Contact Information</p>
      </div>

      {/* Body */}
      <div className="p-5 space-y-3.5">
        {/* Phone */}
        {leadData.phone && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Phone</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-foreground">{leadData.phone}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => window.open(`tel:${leadData.phone}`, "_self")}
              >
                <Phone className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </div>
          </div>
        )}

        {/* Email */}
        {leadData.email && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 shrink-0">
              <Mail className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Email</span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-medium text-foreground truncate max-w-[150px]">{leadData.email}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                onClick={() => window.open(`mailto:${leadData.email}`, "_self")}
              >
                <Mail className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </div>
          </div>
        )}

        {/* Location */}
        {(leadData.city || leadData.country) && (
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span className="text-sm text-foreground">
              {[leadData.city, leadData.country].filter(Boolean).join(", ")}
            </span>
          </div>
        )}

        {/* Lead Source */}
        {leadData.leadSource && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Source</span>
            </div>
            <Badge variant="outline" className="text-xs capitalize">
              {leadData.leadSource}
            </Badge>
          </div>
        )}

        {/* Dates */}
        <div className="pt-3 border-t border-border/50 space-y-2.5">
          {leadData.createdAt && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Created</span>
              </div>
              <span className="text-xs font-medium text-foreground">
                {format(new Date(leadData.createdAt), "d MMM yyyy")}
              </span>
            </div>
          )}
          {leadData.updatedAt && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Updated</span>
              </div>
              <span className="text-xs font-medium text-foreground">
                {format(new Date(leadData.updatedAt), "d MMM yyyy")}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LeadContactInfo;
