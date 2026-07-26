"use client";
import React, { useState, useEffect } from "react";
import { format, isToday, isYesterday, startOfWeek, isThisWeek, isThisMonth, startOfMonth } from "date-fns";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { RefreshCw, Search, Filter, X } from "lucide-react";
import ActivityCard from "./ActivityCard";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useQuery } from "@tanstack/react-query";

const ActivityTimeline = ({ leadId, onActivityClick, onRefresh, activeUserId, activeAgencyId }) => {
  const api = useApi();
  const [filteredActivities, setFilteredActivities] = useState([]);
  const [groupedActivities, setGroupedActivities] = useState({});
  const [expandedActivities, setExpandedActivities] = useState(new Set());
  const [filters, setFilters] = useState({
    category: "all",
    type: "all",
    search: "",
  });

  // Fetch activities using React Query
  const fetchActivities = async () => {
    try {
      const response = await api.get(`/lead/get-activity-logs/${leadId}`);
      return response.data.activityLogs || [];
    } catch (error) {
      console.error("Error fetching activities:", error);
      return [];
    }
  };

  const {
    data: activities = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["activityLogs", leadId, activeUserId, activeAgencyId],
    queryFn: fetchActivities,
    enabled: !!leadId,
    refetchInterval: 30000, // Auto-refresh every 30 seconds
  });

  // Manual refresh handler
  const handleRefresh = () => {
    refetch();
    onRefresh?.();
  };

  // Filter activities
  useEffect(() => {
    let filtered = [...activities];

    // Filter by category
    if (filters.category !== "all") {
      filtered = filtered.filter(
        (activity) => activity.activityCategory === filters.category
      );
    }

    // Filter by type
    if (filters.type !== "all") {
      filtered = filtered.filter(
        (activity) => activity.activitySubType === filters.type
      );
    }

    // Filter by search
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      filtered = filtered.filter(
        (activity) =>
          activity.activityTitle?.toLowerCase().includes(searchLower) ||
          activity.description?.toLowerCase().includes(searchLower) ||
          activity.authorName?.toLowerCase().includes(searchLower)
      );
    }

    // Sort by date (newest first)
    filtered.sort((a, b) => {
      const dateA = new Date(a.createdAt);
      const dateB = new Date(b.createdAt);
      return dateB - dateA;
    });

    setFilteredActivities(filtered);
  }, [activities, filters]);

  // Group activities by date
  useEffect(() => {
    const grouped = {};
    
    filteredActivities.forEach((activity) => {
      const date = new Date(activity.createdAt);
      let groupKey;

      if (isToday(date)) {
        groupKey = "Today";
      } else if (isYesterday(date)) {
        groupKey = "Yesterday";
      } else if (isThisWeek(date)) {
        groupKey = "This Week";
      } else if (isThisMonth(date)) {
        groupKey = "This Month";
      } else {
        groupKey = format(date, "MMMM yyyy");
      }

      if (!grouped[groupKey]) {
        grouped[groupKey] = [];
      }
      grouped[groupKey].push(activity);
    });

    setGroupedActivities(grouped);
  }, [filteredActivities]);

  // Toggle expand
  const toggleExpand = (activityId) => {
    const newExpanded = new Set(expandedActivities);
    if (newExpanded.has(activityId)) {
      newExpanded.delete(activityId);
    } else {
      newExpanded.add(activityId);
    }
    setExpandedActivities(newExpanded);
  };

  // Handle activity actions
  const handleAction = (action, activity) => {
    if (action === "view") {
      onActivityClick?.(activity);
    } else if (action === "resend") {
      // Handle resend
      console.log("Resend activity:", activity);
    } else if (action === "delete") {
      // Handle delete
      console.log("Delete activity:", activity);
    }
  };

  // Get activity type options based on category
  const getTypeOptions = () => {
    const typeMap = {
      communication: [
        { value: "all", label: "All Types" },
        { value: "email_sent", label: "Email Sent" },
        { value: "email_received", label: "Email Received" },
        { value: "whatsapp_sent", label: "WhatsApp Sent" },
        { value: "whatsapp_received", label: "WhatsApp Received" },
        { value: "sms_sent", label: "SMS Sent" },
        { value: "sms_received", label: "SMS Received" },
        { value: "call_made", label: "Call Made" },
        { value: "call_received", label: "Call Received" },
      ],
      system: [
        { value: "all", label: "All Types" },
        { value: "lead_created", label: "Lead Created" },
        { value: "lead_updated", label: "Lead Updated" },
        { value: "stage_changed", label: "Stage Changed" },
        { value: "field_updated", label: "Field Updated" },
        { value: "outcome_set", label: "Outcome Set" },
      ],
      workflow: [
        { value: "all", label: "All Types" },
        { value: "workflow_triggered", label: "Workflow Triggered" },
        { value: "workflow_action_executed", label: "Action Executed" },
        { value: "workflow_completed", label: "Workflow Completed" },
        { value: "workflow_failed", label: "Workflow Failed" },
      ],
      manual: [
        { value: "all", label: "All Types" },
        { value: "manual_note", label: "Note" },
        { value: "manual_email", label: "Email" },
        { value: "manual_call", label: "Call" },
        { value: "manual_whatsapp", label: "WhatsApp" },
        { value: "manual_meeting", label: "Meeting" },
      ],
    };

    return typeMap[filters.category] || [{ value: "all", label: "All Types" }];
  };

  // Group order for display
  const groupOrder = ["Today", "Yesterday", "This Week", "This Month"];

  return (
    <div className="space-y-4">
      {/* Header with Filters */}
      <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold">Activity Timeline</h3>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleRefresh}
                disabled={isLoading}
              >
                <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-2">
          {/* Category Filter */}
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <select
              value={filters.category}
              onChange={(e) => setFilters({ ...filters, category: e.target.value, type: "all" })}
              className="h-9 w-[150px] rounded-md border border-input bg-background px-3 py-1 text-sm"
            >
              <option value="all">All Categories</option>
              <option value="communication">Communication</option>
              <option value="system">System</option>
              <option value="workflow">Workflow</option>
              <option value="manual">Manual</option>
            </select>
          </div>

          {/* Type Filter */}
          {filters.category !== "all" && (
            <select
              value={filters.type}
              onChange={(e) => setFilters({ ...filters, type: e.target.value })}
              className="h-9 w-[180px] rounded-md border border-input bg-background px-3 py-1 text-sm"
            >
              {getTypeOptions().map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search activities..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              className="pl-8"
            />
            {filters.search && (
              <Button
                variant="ghost"
                size="sm"
                className="absolute right-1 top-1/2 transform -translate-y-1/2 h-6 w-6 p-0"
                onClick={() => setFilters({ ...filters, search: "" })}
              >
                <X className="h-3 w-3" />
              </Button>
            )}
          </div>
        </div>

        {/* Active Filters */}
        {(filters.category !== "all" || filters.type !== "all" || filters.search) && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm text-muted-foreground">Active filters:</span>
            {filters.category !== "all" && (
              <Badge variant="secondary" className="gap-1">
                {filters.category}
                <X
                  className="h-3 w-3 cursor-pointer"
                  onClick={() => setFilters({ ...filters, category: "all", type: "all" })}
                />
              </Badge>
            )}
            {filters.type !== "all" && (
              <Badge variant="secondary" className="gap-1">
                {filters.type}
                <X
                  className="h-3 w-3 cursor-pointer"
                  onClick={() => setFilters({ ...filters, type: "all" })}
                />
              </Badge>
            )}
            {filters.search && (
              <Badge variant="secondary" className="gap-1">
                Search: {filters.search}
                <X
                  className="h-3 w-3 cursor-pointer"
                  onClick={() => setFilters({ ...filters, search: "" })}
                />
              </Badge>
            )}
          </div>
        )}
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-4">
              <div className="flex items-start gap-3">
                <Skeleton className="h-10 w-10 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && filteredActivities.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <p>No activities found</p>
          {activities.length > 0 && (
            <p className="text-sm mt-2">Try adjusting your filters</p>
          )}
        </div>
      )}

      {/* Activity Timeline */}
      {!isLoading && filteredActivities.length > 0 && (
        <div className="space-y-6">
          {Object.keys(groupedActivities)
            .sort((a, b) => {
              // Sort groups by date order
              const orderA = groupOrder.indexOf(a);
              const orderB = groupOrder.indexOf(b);
              if (orderA !== -1 && orderB !== -1) return orderA - orderB;
              if (orderA !== -1) return -1;
              if (orderB !== -1) return 1;
              return b.localeCompare(a); // For month names, reverse alphabetical
            })
            .map((groupKey) => (
              <div key={groupKey} className="space-y-3">
                {/* Date Group Header */}
                <div className="sticky top-0 bg-background z-10 py-2 border-b">
                  <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                    {groupKey}
                  </h4>
                </div>

                {/* Activities in Group */}
                <div className="space-y-3">
                  {groupedActivities[groupKey].map((activity) => (
                    <ActivityCard
                      key={activity._id || activity.id}
                      activity={activity}
                      isExpanded={expandedActivities.has(activity._id || activity.id)}
                      onExpand={() => toggleExpand(activity._id || activity.id)}
                      onAction={handleAction}
                    />
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
};

export default ActivityTimeline;
