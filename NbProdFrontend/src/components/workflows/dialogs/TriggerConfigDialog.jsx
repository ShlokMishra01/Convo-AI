"use client";
import React, { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { X, Plus, Phone, ArrowRight, Pencil, Clock, Zap, Loader2 } from "lucide-react";

const TRIGGER_TYPES = [
  { value: "call_outcome", label: "Call Outcome", icon: Phone },
  { value: "lead_stage", label: "Lead Stage Change", icon: ArrowRight },
  { value: "lead_created", label: "Lead Created", icon: Plus },
  { value: "lead_updated", label: "Lead Updated", icon: Pencil },
  { value: "time_based", label: "Time Based", icon: Clock },
  { value: "manual", label: "Manual", icon: Zap },
];

// Fallback outcomes if API doesn't return any
const FALLBACK_OUTCOMES = [
  "Meeting Booked",
  "Call back later",
  "Not Interested",
  "Qualified",
  "Rejected",
  "Already Purchased",
  "Junk Lead",
  "DND",
  "Tried Reaching",
  "Other",
];

const FALLBACK_LEAD_STAGES = ["New", "Assigned", "processing", "Completed", "DND"];

const DAYS_OF_WEEK = [
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
];

const TriggerConfigDialog = ({ open, onOpenChange, node, onSave, categoryId }) => {
  const api = useApi();
  const { activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();

  const [config, setConfig] = useState({
    triggerType: "manual",
    callOutcome: [],
    leadStage: [],
    leadSource: [],
    customField: { field: "", operator: "equals", value: "" },
    timeConfig: { delay: 0, specificTime: "", days: [], timezone: "Asia/Kolkata" },
  });

  // Fetch dynamic outcomes for the category
  const { data: outcomesData, isLoading: outcomesLoading } = useQuery({
    queryKey: ["categoryOutcomes", categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      const res = await api.get(`/api/outcomes/category/${categoryId}`);
      return res.data;
    },
    enabled: !!categoryId && open,
  });

  // Fetch dynamic field schema for lead stages
  const { data: fieldSchemaData } = useQuery({
    queryKey: ["categoryFieldSchema", categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      const res = await api.get(`/api/field-schema/category/${categoryId}`);
      return res.data;
    },
    enabled: !!categoryId && open,
  });

  // System outcomes that are always available (not part of custom outcome definitions)
  const SYSTEM_OUTCOMES = [
    { value: "dnp", label: "Did Not Pick (DNP)", color: "hsl(var(--warning))", isSystem: true },
    { value: "busy", label: "Customer Busy", color: "hsl(var(--warning))", isSystem: true },
  ];

  // Build outcomes list from API or fallback, then append system outcomes
  const callOutcomes = React.useMemo(() => {
    let outcomes = [];
    if (outcomesData?.outcomes?.length > 0) {
      outcomes = outcomesData.outcomes.map((o) => ({
        value: o.internalName || o.displayName, // Use internalName for matching (backend expects this)
        label: o.displayName || o.internalName, // Show displayName to user
        color: o.color,
        internalName: o.internalName,
      }));
    } else {
      // For fallback outcomes, convert to internalName format (lowercase with underscores)
      outcomes = FALLBACK_OUTCOMES.map((o) => ({ 
        value: o.toLowerCase().replace(/\s+/g, '_'), // Convert to internalName format
        label: o // Show original display name
      }));
    }
    // Append system outcomes (DNP, Busy) — these are always available
    return [...outcomes, ...SYSTEM_OUTCOMES];
  }, [outcomesData]);

  // Build lead stages from field schema or fallback
  const leadStages = React.useMemo(() => {
    if (fieldSchemaData?.schema?.length > 0) {
      const stageField = fieldSchemaData.schema.find(
        (f) => f.fieldName === "leadStage"
      );
      if (stageField?.options?.length > 0) {
        return stageField.options;
      }
    }
    return FALLBACK_LEAD_STAGES;
  }, [fieldSchemaData]);

  useEffect(() => {
    if (node?.data) {
      setConfig({
        triggerType: node.data.triggerType || "manual",
        callOutcome: node.data.callOutcome || [],
        leadStage: node.data.leadStage || [],
        leadSource: node.data.leadSource || [],
        customField: node.data.customField || { field: "", operator: "equals", value: "" },
        timeConfig: node.data.timeConfig || { delay: 0, specificTime: "", days: [], timezone: "Asia/Kolkata" },
      });
    }
  }, [node]);

  const toggleArrayItem = (field, value) => {
    setConfig((prev) => ({
      ...prev,
      [field]: prev[field].includes(value)
        ? prev[field].filter((v) => v !== value)
        : [...prev[field], value],
    }));
  };

  const toggleDay = (day) => {
    setConfig((prev) => ({
      ...prev,
      timeConfig: {
        ...prev.timeConfig,
        days: prev.timeConfig.days?.includes(day)
          ? prev.timeConfig.days.filter((d) => d !== day)
          : [...(prev.timeConfig.days || []), day],
      },
    }));
  };

  const handleSave = () => {
    onSave?.(node.id, config);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[550px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configure Trigger</DialogTitle>
          <DialogDescription>
            Set when this workflow should be triggered
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Trigger Type */}
          <div className="space-y-2">
            <Label>Trigger Type</Label>
            <Select
              value={config.triggerType}
              onValueChange={(val) =>
                setConfig({ ...config, triggerType: val })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Select trigger type" />
              </SelectTrigger>
              <SelectContent>
                {TRIGGER_TYPES.map((t) => {
                  const Icon = t.icon;
                  return (
                    <SelectItem key={t.value} value={t.value}>
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4" />
                        <span>{t.label}</span>
                      </div>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          {/* Call Outcome Configuration - Dynamic */}
          {config.triggerType === "call_outcome" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Select Call Outcomes</Label>
                {outcomesData?.useDefault && (
                  <Badge variant="outline" className="text-xs">
                    Using Defaults
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Workflow triggers when call ends with any of these outcomes
                {outcomesData?.category && (
                  <span className="font-medium"> (Voice Agent: {outcomesData.category})</span>
                )}
              </p>
              {outcomesLoading ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  <span className="ml-2 text-sm text-muted-foreground">Loading outcomes...</span>
                </div>
              ) : (
                <div className="max-h-[300px] overflow-y-auto space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {callOutcomes.filter(o => !o.isSystem).map((outcome) => (
                      <label
                        key={outcome.value}
                        className="flex items-center gap-2 p-2 rounded-lg border hover:bg-muted/50 cursor-pointer text-sm"
                      >
                        <Checkbox
                          checked={config.callOutcome.includes(outcome.value)}
                          onCheckedChange={() => toggleArrayItem("callOutcome", outcome.value)}
                        />
                        {outcome.color && (
                          <div
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: outcome.color }}
                          />
                        )}
                        <span className="truncate">{outcome.label}</span>
                      </label>
                    ))}
                  </div>
                  {/* System outcomes separator */}
                  <div className="flex items-center gap-2 pt-1">
                    <div className="h-px bg-border flex-1" />
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">System</span>
                    <div className="h-px bg-border flex-1" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {callOutcomes.filter(o => o.isSystem).map((outcome) => (
                      <label
                        key={outcome.value}
                        className="flex items-center gap-2 p-2 rounded-lg border border-warning/30 hover:bg-warning/10 cursor-pointer text-sm"
                      >
                        <Checkbox
                          checked={config.callOutcome.includes(outcome.value)}
                          onCheckedChange={() => toggleArrayItem("callOutcome", outcome.value)}
                        />
                        {outcome.color && (
                          <div
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: outcome.color }}
                          />
                        )}
                        <span className="truncate">{outcome.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {config.callOutcome.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-2">
                  {config.callOutcome.map((o) => (
                    <Badge
                      key={o}
                      variant="secondary"
                      className="text-xs cursor-pointer"
                      onClick={() => toggleArrayItem("callOutcome", o)}
                    >
                      {o}
                      <X className="h-3 w-3 ml-1" />
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Lead Stage Configuration - Dynamic */}
          {config.triggerType === "lead_stage" && (
            <div className="space-y-3">
              <Label>Select Lead Stages</Label>
              <p className="text-xs text-muted-foreground">
                Workflow triggers when lead moves to any of these stages
              </p>
              <div className="space-y-2">
                {leadStages.map((stage) => (
                  <label
                    key={stage}
                    className="flex items-center gap-2 p-2 rounded-lg border hover:bg-muted/50 cursor-pointer text-sm"
                  >
                    <Checkbox
                      checked={config.leadStage.includes(stage)}
                      onCheckedChange={() => toggleArrayItem("leadStage", stage)}
                    />
                    <span>{stage}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Lead Created Configuration */}
          {config.triggerType === "lead_created" && (
            <div className="space-y-3">
              <Label>Lead Source Filter (Optional)</Label>
              <p className="text-xs text-muted-foreground">
                Only trigger for leads from specific sources. Leave empty for all sources.
              </p>
              <div className="flex gap-2">
                <Input
                  placeholder="Enter source name..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.target.value.trim()) {
                      toggleArrayItem("leadSource", e.target.value.trim());
                      e.target.value = "";
                    }
                  }}
                />
              </div>
              {config.leadSource.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {config.leadSource.map((s) => (
                    <Badge
                      key={s}
                      variant="secondary"
                      className="text-xs cursor-pointer"
                      onClick={() => toggleArrayItem("leadSource", s)}
                    >
                      {s}
                      <X className="h-3 w-3 ml-1" />
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Time Based Configuration */}
          {config.triggerType === "time_based" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Delay (minutes after event)</Label>
                <Input
                  type="number"
                  min="0"
                  value={config.timeConfig.delay || ""}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      timeConfig: {
                        ...config.timeConfig,
                        delay: parseInt(e.target.value) || 0,
                      },
                    })
                  }
                  placeholder="0"
                />
              </div>
              <div className="space-y-2">
                <Label>Specific Time</Label>
                <Input
                  type="time"
                  value={config.timeConfig.specificTime || ""}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      timeConfig: {
                        ...config.timeConfig,
                        specificTime: e.target.value,
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Days of Week</Label>
                <div className="flex flex-wrap gap-2">
                  {DAYS_OF_WEEK.map((day) => (
                    <Button
                      key={day}
                      type="button"
                      variant={
                        config.timeConfig.days?.includes(day) ? "default" : "outline"
                      }
                      size="sm"
                      onClick={() => toggleDay(day)}
                      className="capitalize text-xs"
                    >
                      {day.slice(0, 3)}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Timezone</Label>
                <Select
                  value={config.timeConfig.timezone || "Asia/Kolkata"}
                  onValueChange={(val) =>
                    setConfig({
                      ...config,
                      timeConfig: { ...config.timeConfig, timezone: val },
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Asia/Kolkata">Asia/Kolkata (IST)</SelectItem>
                    <SelectItem value="America/New_York">America/New_York (EST)</SelectItem>
                    <SelectItem value="America/Los_Angeles">America/Los_Angeles (PST)</SelectItem>
                    <SelectItem value="Europe/London">Europe/London (GMT)</SelectItem>
                    <SelectItem value="UTC">UTC</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {/* Manual trigger note */}
          {config.triggerType === "manual" && (
            <div className="bg-muted/50 rounded-lg p-4 text-sm text-muted-foreground">
              <p>
                Manual triggers are started by clicking &quot;Run&quot; on the workflow
                or via the API. No automatic triggering.
              </p>
            </div>
          )}

          {/* Lead Updated note */}
          {config.triggerType === "lead_updated" && (
            <div className="bg-muted/50 rounded-lg p-4 text-sm text-muted-foreground">
              <p>
                This trigger fires whenever any field on a lead is updated.
                Use conditions to filter specific field changes.
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save Trigger</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default TriggerConfigDialog;
