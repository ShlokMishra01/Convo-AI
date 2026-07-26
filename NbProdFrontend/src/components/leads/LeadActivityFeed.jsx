"use client";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Activity,
  StickyNote,
  Mail,
  MessageCircle,
  MessageSquare,
  Calendar,
  CheckSquare,
  Search,
  RefreshCw,
  Plus,
  PhoneCall,
} from "lucide-react";
import CallsSection from "./CallsSection";
import ActivitySection from "./ActivitySection";
import NoteComposer from "./NoteComposer";
import LogCallComposer from "./LogCallComposer";

const HIDDEN_ACTIVITY_TYPES = [
  "workflow_triggered",
  "workflow_completed",
  "workflow_failed",
  "workflow_action_executed",
];

const TABS = [
  { id: "activity",  label: "Activity",  icon: Activity },
  { id: "notes",     label: "Notes",     icon: StickyNote },
  { id: "emails",    label: "Emails",    icon: Mail },
  { id: "sms",       label: "SMS",       icon: MessageCircle },
  { id: "whatsapp",  label: "WhatsApp",  icon: MessageSquare },
  { id: "meetings",  label: "Meetings",  icon: Calendar },
  { id: "tasks",     label: "Tasks",     icon: CheckSquare },
];

const LeadActivityFeed = ({ leadId, leadData, onRefresh, activeUserId, activeAgencyId, outcomes = [] }) => {
  const api = useApi();

  const [activeTab,    setActiveTab]    = useState("activity");
  const [search,       setSearch]       = useState("");
  const [openComposer, setOpenComposer] = useState(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["activityLogs", leadId, activeUserId, activeAgencyId],
    queryFn: async () => {
      const res = await api.get(`/lead/get-activity-logs/${leadId}`);
      return {
        calls:      res.data.calls      || [],
        activities: res.data.activities || res.data.activityLogs || [],
      };
    },
    enabled: !!leadId,
    refetchInterval: 30000,
  });

  const handleRefresh = () => { refetch(); onRefresh?.(); };

  const calls              = data?.calls      || [];
  const allActivities      = data?.activities || [];
  const userActivities     = allActivities.filter(a => !HIDDEN_ACTIVITY_TYPES.includes(a.activitySubType || ""));

  const filterByTab = (list, tab) => {
    switch (tab) {
      case "notes":    return list.filter(a => a.activitySubType === "manual_note" || a.activityCategory === "manual");
      case "emails":   return list.filter(a => (a.activitySubType || "").includes("email"));
      case "sms":      return list.filter(a => (a.activitySubType || "").includes("sms"));
      case "whatsapp": return list.filter(a => (a.activitySubType || "").includes("whatsapp"));
      case "meetings": return list.filter(a => a.activitySubType === "manual_meeting" || (a.activitySubType || "").includes("meeting"));
      case "tasks":    return list.filter(a => (a.activitySubType || "").includes("task") || a.activityType === "TASK");
      default:         return list;
    }
  };

  let filtered = filterByTab(userActivities, activeTab);
  if (search.trim()) {
    const q = search.toLowerCase();
    filtered = filtered.filter(a => {
      const m = a.metadata || {};
      return (a.description || a.activityTitle || "").toLowerCase().includes(q)
        || (a.authorName || "").toLowerCase().includes(q)
        || (m.to || "").toLowerCase().includes(q)
        || (m.subject || "").toLowerCase().includes(q);
    });
  }

  const tabCount = (id) => filterByTab(userActivities, id).length;
  const cta = activeTab === "notes" ? { label: "Add Note", action: () => setOpenComposer("note") } : null;

  return (
    <div className="space-y-4">
      {/* Calls */}
      <CallsSection
        leadId={leadId}
        calls={calls}
        onRefresh={handleRefresh}
        activeUserId={activeUserId}
        activeAgencyId={activeAgencyId}
        leadData={leadData}
        outcomes={outcomes}
      />

      {/* Activity card */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "200ms" }}>

        {/* Toolbar */}
        <div className="px-4 py-3 border-b border-border/50 bg-muted/20">
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search activities…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9 h-9 text-sm"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={handleRefresh}>
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5"
                onClick={() => setOpenComposer("call")}>
                <PhoneCall className="h-3.5 w-3.5" />
                Log a call
              </Button>
              {cta && (
                <Button size="sm" className="gap-1.5" onClick={cta.action}>
                  <Plus className="h-3.5 w-3.5" />
                  {cta.label}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Tab bar */}
        <nav className="flex border-b border-border/50 bg-background overflow-x-auto">
          {TABS.map(tab => {
            const Icon   = tab.icon;
            const active = activeTab === tab.id;
            const count  = tabCount(tab.id);
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 -mb-px transition-all shrink-0",
                  active
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tab.label}
                {count > 0 && (
                  <span className={cn(
                    "ml-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold",
                    active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                  )}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Content */}
        <div className="p-4 max-h-[440px] overflow-y-auto">
          <ActivitySection
            activities={filtered}
            isLoading={isLoading}
            onRefresh={handleRefresh}
            onActivityClick={() => {}}
            activeTab={activeTab}
            onOpenComposer={setOpenComposer}
            leadData={leadData}
          />
        </div>
      </div>

      {openComposer === "call" && (
        <LogCallComposer
          leadData={leadData}
          outcomes={outcomes}
          isOpen={true}
          onClose={() => { setOpenComposer(null); handleRefresh(); }}
          onSend={() => { setOpenComposer(null); handleRefresh(); }}
        />
      )}

      {openComposer === "note" && (
        <NoteComposer
          leadData={leadData}
          isOpen={true}
          onClose={() => { setOpenComposer(null); handleRefresh(); }}
          onSend={() => { setOpenComposer(null); handleRefresh(); }}
        />
      )}
    </div>
  );
};

export default LeadActivityFeed;
