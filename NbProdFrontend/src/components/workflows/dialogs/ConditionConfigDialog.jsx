"use client";
import React, { useState, useEffect, useMemo } from "react";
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
import { Plus, Trash2, Loader2 } from "lucide-react";

const OPERATORS = [
  { value: "equals", label: "Equals (=)" },
  { value: "not_equals", label: "Not Equals (≠)" },
  { value: "contains", label: "Contains" },
  { value: "not_contains", label: "Not Contains" },
  { value: "greater_than", label: "Greater Than (>)" },
  { value: "less_than", label: "Less Than (<)" },
  { value: "is_empty", label: "Is Empty" },
  { value: "is_not_empty", label: "Is Not Empty" },
  { value: "in", label: "In (comma separated)" },
  { value: "not_in", label: "Not In" },
];

// Fallback fields if API doesn't return any
const FALLBACK_LEAD_FIELDS = [
  { value: "firstName", label: "First Name" },
  { value: "lastName", label: "Last Name" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "leadStage", label: "Lead Stage" },
  { value: "finalOutcome", label: "Final Outcome" },
  { value: "productName", label: "Product Name" },
  { value: "isDnd", label: "Do Not Call" },
  { value: "totalAttempts", label: "Total Attempts" },
  { value: "subStage", label: "Sub-status" },
];

const ConditionConfigDialog = ({ open, onOpenChange, node, onSave, categoryId }) => {
  const api = useApi();
  const { activeUserId, activeAgencyId } = useAuthStore();

  const [conditions, setConditions] = useState([]);

  // Fetch dynamic field schema for the category
  const { data: fieldSchemaData, isLoading: fieldsLoading } = useQuery({
    queryKey: ["categoryFieldSchema", categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      const res = await api.get(`/api/field-schema/category/${categoryId}`);
      return res.data;
    },
    enabled: !!categoryId && open,
  });

  // Fetch dynamic outcomes for the category (for finalOutcome field)
  const { data: outcomesData } = useQuery({
    queryKey: ["categoryOutcomes", categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      const res = await api.get(`/api/outcomes/category/${categoryId}`);
      return res.data;
    },
    enabled: !!categoryId && open,
  });

  // Build lead fields from schema or fallback
  const leadFields = useMemo(() => {
    if (fieldSchemaData?.schema?.length > 0) {
      return fieldSchemaData.schema.map((f) => ({
        value: f.fieldName,
        label: f.displayName || f.fieldName,
        fieldType: f.fieldType,
        options: f.options || [],
      }));
    }
    return FALLBACK_LEAD_FIELDS;
  }, [fieldSchemaData]);

  // Get options for a specific field (e.g., leadStage options, finalOutcome options)
  const getFieldOptions = (fieldName) => {
    const field = leadFields.find((f) => f.value === fieldName);
    if (field?.options?.length > 0) return field.options;

    // For finalOutcome, use outcome definitions
    if (fieldName === "finalOutcome" && outcomesData?.outcomes?.length > 0) {
      return outcomesData.outcomes.map((o) => o.displayName || o.internalName);
    }

    return [];
  };

  useEffect(() => {
    if (node?.data?.conditions) {
      setConditions(
        node.data.conditions.length > 0
          ? node.data.conditions
          : [{ field: "", operator: "equals", value: "", logicOperator: "AND" }]
      );
    } else {
      setConditions([{ field: "", operator: "equals", value: "", logicOperator: "AND" }]);
    }
  }, [node]);

  const addCondition = () => {
    setConditions([
      ...conditions,
      { field: "", operator: "equals", value: "", logicOperator: "AND" },
    ]);
  };

  const removeCondition = (index) => {
    if (conditions.length <= 1) return;
    setConditions(conditions.filter((_, i) => i !== index));
  };

  const updateCondition = (index, field, value) => {
    const updated = [...conditions];
    updated[index] = { ...updated[index], [field]: value };
    setConditions(updated);
  };

  const handleSave = () => {
    const validConditions = conditions.filter((c) => c.field);
    onSave?.(node.id, { conditions: validConditions });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configure Conditions</DialogTitle>
          <DialogDescription>
            Set conditions that must be met for the workflow to continue
            {fieldSchemaData?.useDefault === false && (
              <Badge variant="outline" className="ml-2 text-xs">
                Custom Schema
              </Badge>
            )}
          </DialogDescription>
        </DialogHeader>

        {fieldsLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            <span className="ml-2 text-sm text-muted-foreground">Loading fields...</span>
          </div>
        ) : (
          <div className="space-y-4 py-4">
            {conditions.map((condition, idx) => (
              <div key={idx} className="space-y-3">
                {idx > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-px bg-border" />
                    <Select
                      value={condition.logicOperator}
                      onValueChange={(val) => updateCondition(idx, "logicOperator", val)}
                    >
                      <SelectTrigger className="w-[80px] h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AND">AND</SelectItem>
                        <SelectItem value="OR">OR</SelectItem>
                      </SelectContent>
                    </Select>
                    <div className="flex-1 h-px bg-border" />
                  </div>
                )}

                <div className="border rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Label className="text-xs">Field</Label>
                      <Select
                        value={condition.field}
                        onValueChange={(val) => updateCondition(idx, "field", val)}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue placeholder="Select field" />
                        </SelectTrigger>
                        <SelectContent>
                          {leadFields.map((f) => (
                            <SelectItem key={f.value} value={f.value}>
                              {f.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex-1">
                      <Label className="text-xs">Operator</Label>
                      <Select
                        value={condition.operator}
                        onValueChange={(val) => updateCondition(idx, "operator", val)}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {OPERATORS.map((op) => (
                            <SelectItem key={op.value} value={op.value}>
                              {op.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="mt-5 h-9 w-9 shrink-0"
                      onClick={() => removeCondition(idx)}
                      disabled={conditions.length <= 1}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>

                  {!["is_empty", "is_not_empty"].includes(condition.operator) && (
                    <div>
                      <Label className="text-xs">Value</Label>
                      {/* If field has predefined options (select/multiselect), show dropdown */}
                      {condition.field && getFieldOptions(condition.field).length > 0 ? (
                        <Select
                          value={condition.value || ""}
                          onValueChange={(val) => updateCondition(idx, "value", val)}
                        >
                          <SelectTrigger className="h-9">
                            <SelectValue placeholder="Select value" />
                          </SelectTrigger>
                          <SelectContent>
                            {getFieldOptions(condition.field).map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          value={condition.value || ""}
                          onChange={(e) => updateCondition(idx, "value", e.target.value)}
                          placeholder={
                            condition.operator === "in" || condition.operator === "not_in"
                              ? "value1, value2, value3"
                              : "Enter value"
                          }
                          className="h-9"
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            <Button variant="outline" size="sm" onClick={addCondition} className="w-full">
              <Plus className="h-4 w-4 mr-2" />
              Add Condition
            </Button>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save Conditions</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ConditionConfigDialog;
