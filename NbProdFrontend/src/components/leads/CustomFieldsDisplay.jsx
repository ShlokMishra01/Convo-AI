"use client";
import React from "react";
import { Badge } from "@/components/ui/badge";
import { Layers } from "lucide-react";

const STANDARD_FIELDS = [
  "_id", "leadId", "user", "agencyId", "firstName", "lastName", "email",
  "phone", "normalizedPhone", "category", "creationTime", "leadStage",
  "queueStatus", "nextCallTime", "totalAttempts", "lastAttemptTime", "isDnd",
  "callHistory", "productId", "productName", "assistantId", "subStage",
  "finalOutcome", "finalOutcomeInternalName", "bantScore", "createdAt",
  "updatedAt", "__v", "city", "country", "leadSource",
];

/**
 * Displays custom/schema-defined fields from a lead.
 *
 * Props:
 *   leadData    — the lead object from the API
 *   fieldSchema — array of { fieldName, displayName, isVisible, fieldType, order }
 *                 When provided, only visible schema fields are shown (in schema order).
 *                 When omitted, falls back to showing all non-standard fields.
 */
const CustomFieldsDisplay = ({ leadData, fieldSchema }) => {
  if (!leadData) return null;

  let entries = [];

  if (fieldSchema && fieldSchema.length > 0) {
    // Schema-driven: show only visible, non-standard schema fields that have values
    entries = fieldSchema
      .filter(
        (f) =>
          !STANDARD_FIELDS.includes(f.fieldName) &&
          f.isVisible !== false &&
          leadData[f.fieldName] !== undefined &&
          leadData[f.fieldName] !== null &&
          leadData[f.fieldName] !== ""
      )
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((f) => ({
        key: f.fieldName,
        label: f.displayName || formatFieldName(f.fieldName),
        value: leadData[f.fieldName],
        fieldType: f.fieldType,
      }));
  } else {
    // Fallback: show all non-standard fields with values
    entries = Object.keys(leadData)
      .filter((key) => !STANDARD_FIELDS.includes(key))
      .filter((key) => {
        const v = leadData[key];
        return v !== null && v !== undefined && v !== "";
      })
      .map((key) => ({
        key,
        label: formatFieldName(key),
        value: leadData[key],
        fieldType: null,
      }));
  }

  if (entries.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "150ms" }}>
      <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
        <div className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 bg-muted">
          <Layers className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
        <p className="text-sm font-semibold text-foreground">Custom Fields</p>
      </div>
      <div className="p-5 space-y-3">
        {entries.map(({ key, label, value, fieldType }) => (
          <div key={key} className="flex items-start justify-between gap-2">
            <span className="text-xs text-muted-foreground shrink-0">{label}</span>
            <div className="flex-1 text-right">
              {renderValue(value, fieldType)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

function formatFieldName(key) {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}

function renderValue(value, fieldType) {
  if (typeof value === "boolean" || fieldType === "boolean") {
    return (
      <Badge variant={value ? "default" : "secondary"}>
        {value ? "Yes" : "No"}
      </Badge>
    );
  }
  if (Array.isArray(value)) {
    return (
      <div className="flex flex-wrap gap-1 justify-end">
        {value.map((item, idx) => (
          <Badge key={idx} variant="outline" className="text-xs">
            {String(item)}
          </Badge>
        ))}
      </div>
    );
  }
  // Date/datetime — try to format nicely
  if (fieldType === "date" || fieldType === "datetime") {
    try {
      const d = new Date(value);
      if (!isNaN(d.getTime())) {
        return (
          <span className="text-sm">
            {fieldType === "datetime"
              ? d.toLocaleString()
              : d.toLocaleDateString()}
          </span>
        );
      }
    } catch (_) {}
  }
  return <span className="text-sm break-words text-right">{String(value)}</span>;
}

export default CustomFieldsDisplay;
