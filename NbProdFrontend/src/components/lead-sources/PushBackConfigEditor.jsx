"use client";
import React, { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown, Plus, Trash2 } from "lucide-react";

/**
 * PushBackConfigEditor
 * Per-category push-back configuration for HubSpot.
 *
 * Props:
 * - pushBackConfig: object
 * - onChange: (newConfig) => void
 * - hubspotLists: [{ listId, name }] — for list management rules
 */
export default function PushBackConfigEditor({
  pushBackConfig = {},
  onChange,
  hubspotLists = [],
}) {
  const update = (path, value) => {
    const newConfig = structuredClone(pushBackConfig);
    const keys = path.split(".");
    let obj = newConfig;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!obj[keys[i]]) obj[keys[i]] = {};
      obj = obj[keys[i]];
    }
    obj[keys[keys.length - 1]] = value;
    onChange(newConfig);
  };

  const enabled = pushBackConfig.enabled || false;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Label className="text-sm font-medium">Enable Push-Back</Label>
          <p className="text-xs text-muted-foreground">
            Push call results back to HubSpot after AI calls
          </p>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={(val) => update("enabled", val)}
        />
      </div>

      {enabled && (
        <div className="space-y-3 pl-1">
          {/* Outcome Sync */}
          <Section
            title="Outcome Sync"
            description="Update a HubSpot contact property with call outcome"
            enabled={pushBackConfig.outcomeSync?.enabled}
            onToggle={(val) => update("outcomeSync.enabled", val)}
          >
            <div className="space-y-2">
              <div>
                <Label className="text-xs">HubSpot Property Name</Label>
                <Input
                  className="h-8 text-sm mt-1"
                  placeholder="call_outcome"
                  value={pushBackConfig.outcomeSync?.propertyName || ""}
                  onChange={(e) =>
                    update("outcomeSync.propertyName", e.target.value)
                  }
                />
              </div>
              <p className="text-xs text-muted-foreground">
                The outcome value will be written to this property on the
                HubSpot contact.
              </p>
            </div>
          </Section>

          {/* Lifecycle Sync */}
          <Section
            title="Lifecycle Stage Sync"
            description="Update HubSpot lifecycle stage based on outcome"
            enabled={pushBackConfig.lifecycleSync?.enabled}
            onToggle={(val) => update("lifecycleSync.enabled", val)}
          >
            <p className="text-xs text-muted-foreground">
              Map outcomes to HubSpot lifecycle stages (e.g., meeting_booked →
              opportunity). Configure mappings after saving.
            </p>
          </Section>

          {/* Activity Sync */}
          <Section
            title="Call Activity Sync"
            description="Log the AI call on HubSpot contact timeline"
            enabled={pushBackConfig.activitySync?.enabled}
            onToggle={(val) => update("activitySync.enabled", val)}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Include call summary</Label>
                <Switch
                  checked={pushBackConfig.activitySync?.includeSummary !== false}
                  onCheckedChange={(val) =>
                    update("activitySync.includeSummary", val)
                  }
                />
              </div>
              <div className="flex items-center justify-between">
                <Label className="text-xs">Include transcript</Label>
                <Switch
                  checked={pushBackConfig.activitySync?.includeTranscript || false}
                  onCheckedChange={(val) =>
                    update("activitySync.includeTranscript", val)
                  }
                />
              </div>
              <div className="flex items-center justify-between">
                <Label className="text-xs">Include recording URL</Label>
                <Switch
                  checked={pushBackConfig.activitySync?.includeRecording || false}
                  onCheckedChange={(val) =>
                    update("activitySync.includeRecording", val)
                  }
                />
              </div>
            </div>
          </Section>

          {/* Field Push Mapping */}
          <Section
            title="Field Push Mapping"
            description="Push structured data fields back to HubSpot properties"
            enabled={pushBackConfig.fieldPushMapping?.enabled}
            onToggle={(val) => update("fieldPushMapping.enabled", val)}
          >
            <p className="text-xs text-muted-foreground">
              Map CRM structured data fields → HubSpot contact properties.
              Configure after saving.
            </p>
          </Section>

          {/* Deal Creation */}
          <Section
            title="Deal Creation"
            description="Auto-create HubSpot deals on specific outcomes"
            enabled={pushBackConfig.dealCreation?.enabled}
            onToggle={(val) => update("dealCreation.enabled", val)}
          >
            <div className="space-y-2">
              <div>
                <Label className="text-xs">Trigger Outcomes (comma-separated)</Label>
                <Input
                  className="h-8 text-sm mt-1"
                  placeholder="meeting_booked, qualified"
                  value={
                    (pushBackConfig.dealCreation?.triggerOutcomes || []).join(
                      ", "
                    )
                  }
                  onChange={(e) =>
                    update(
                      "dealCreation.triggerOutcomes",
                      e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean)
                    )
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Pipeline</Label>
                <Input
                  className="h-8 text-sm mt-1"
                  placeholder="default"
                  value={pushBackConfig.dealCreation?.pipeline || ""}
                  onChange={(e) =>
                    update("dealCreation.pipeline", e.target.value)
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Deal Stage</Label>
                <Input
                  className="h-8 text-sm mt-1"
                  placeholder="appointmentscheduled"
                  value={pushBackConfig.dealCreation?.dealStage || ""}
                  onChange={(e) =>
                    update("dealCreation.dealStage", e.target.value)
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Deal Name Template</Label>
                <Input
                  className="h-8 text-sm mt-1"
                  placeholder="{{firstName}} {{lastName}} - {{categoryName}}"
                  value={pushBackConfig.dealCreation?.dealNameTemplate || ""}
                  onChange={(e) =>
                    update("dealCreation.dealNameTemplate", e.target.value)
                  }
                />
              </div>
            </div>
          </Section>

          {/* List Management */}
          <Section
            title="List Management"
            description="Add/remove contacts from HubSpot lists by outcome"
            enabled={pushBackConfig.listManagement?.enabled}
            onToggle={(val) => update("listManagement.enabled", val)}
          >
            <ListManagementRules
              rules={pushBackConfig.listManagement?.rules || []}
              onChange={(rules) => update("listManagement.rules", rules)}
              hubspotLists={hubspotLists}
            />
          </Section>
        </div>
      )}
    </div>
  );
}

function Section({ title, description, enabled, onToggle, children }) {
  return (
    <Collapsible>
      <div className="border rounded-lg p-3">
        <div className="flex items-center justify-between">
          <CollapsibleTrigger className="flex items-center gap-2 text-sm font-medium hover:underline">
            <ChevronDown className="w-4 h-4" />
            {title}
          </CollapsibleTrigger>
          <Switch checked={enabled || false} onCheckedChange={onToggle} />
        </div>
        <p className="text-xs text-muted-foreground mt-0.5 ml-6">
          {description}
        </p>
        {enabled && (
          <CollapsibleContent className="mt-3 ml-6">
            {children}
          </CollapsibleContent>
        )}
      </div>
    </Collapsible>
  );
}

function ListManagementRules({ rules, onChange, hubspotLists }) {
  const addRule = () => {
    onChange([...rules, { outcome: "", action: "add", listId: "", listName: "" }]);
  };

  const updateRule = (idx, field, value) => {
    const newRules = [...rules];
    newRules[idx] = { ...newRules[idx], [field]: value };
    if (field === "listId") {
      const list = hubspotLists.find((l) => l.listId === value);
      newRules[idx].listName = list?.name || "";
    }
    onChange(newRules);
  };

  const removeRule = (idx) => {
    onChange(rules.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-2">
      {rules.map((rule, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <Input
            className="h-8 text-xs w-[120px]"
            placeholder="outcome"
            value={rule.outcome}
            onChange={(e) => updateRule(idx, "outcome", e.target.value)}
          />
          <Select
            value={rule.action}
            onValueChange={(val) => updateRule(idx, "action", val)}
          >
            <SelectTrigger className="w-[80px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="add">Add</SelectItem>
              <SelectItem value="remove">Remove</SelectItem>
            </SelectContent>
          </Select>
          <Input
            className="h-8 text-xs flex-1"
            placeholder="List ID"
            value={rule.listId}
            onChange={(e) => updateRule(idx, "listId", e.target.value)}
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => removeRule(idx)}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={addRule}
        className="h-7 text-xs"
      >
        <Plus className="w-3 h-3 mr-1" />
        Add Rule
      </Button>
    </div>
  );
}
