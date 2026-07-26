"use client";
import React from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowRight, Plus, Trash2 } from "lucide-react";

const CORE_FIELDS = [
  { key: "firstName", label: "First Name", required: true },
  { key: "lastName", label: "Last Name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone", required: true },
  { key: "city", label: "City" },
  { key: "country", label: "Country" },
];

/**
 * FieldMappingEditor
 * Maps external provider fields → CRM fields (core + custom).
 *
 * Props:
 * - fieldMapping: { core_fields: {}, custom_fields: {}, transformations: {} }
 * - onChange: (newFieldMapping) => void
 * - providerProperties: [{ name, label, type }] — available fields from the provider
 * - providerLabel: string — e.g. "HubSpot" for UI labels
 */
export default function FieldMappingEditor({
  fieldMapping = {},
  onChange,
  providerProperties = [],
  providerLabel = "Provider",
}) {
  const coreFields = fieldMapping.core_fields || {};
  const customFields = fieldMapping.custom_fields || {};

  // Group properties by groupName for organized dropdowns
  const GROUP_LABELS = {
    contactinformation: "Contact Information",
    companyinformation: "Company Information",
    personal: "Personal",
    address: "Address",
  };

  const groupedProperties = providerProperties.reduce((acc, p) => {
    const group = p.groupName || "other";
    if (!acc[group]) acc[group] = [];
    acc[group].push({ value: p.name, label: p.label || p.name });
    return acc;
  }, {});

  // Order: known groups first, then rest
  const groupOrder = ["contactinformation", "address", "companyinformation", "personal"];
  const sortedGroups = [
    ...groupOrder.filter((g) => groupedProperties[g]),
    ...Object.keys(groupedProperties).filter((g) => !groupOrder.includes(g)).sort(),
  ];

  const renderPropertyOptions = () =>
    sortedGroups.map((group) => (
      <SelectGroup key={group}>
        <SelectLabel className="text-xs font-semibold text-muted-foreground">
          {GROUP_LABELS[group] || group.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (s) => s.toUpperCase())}
        </SelectLabel>
        {groupedProperties[group].map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectGroup>
    ));

  const updateCoreField = (crmField, providerField) => {
    onChange({
      ...fieldMapping,
      core_fields: { ...coreFields, [crmField]: providerField },
    });
  };

  const updateCustomField = (oldCrmField, newCrmField, providerField) => {
    const newCustom = { ...customFields };
    if (oldCrmField !== newCrmField) {
      delete newCustom[oldCrmField];
    }
    newCustom[newCrmField] = providerField;
    onChange({ ...fieldMapping, custom_fields: newCustom });
  };

  const addCustomField = () => {
    const newCustom = { ...customFields };
    const key = `custom_field_${Object.keys(newCustom).length + 1}`;
    newCustom[key] = "";
    onChange({ ...fieldMapping, custom_fields: newCustom });
  };

  const removeCustomField = (crmField) => {
    const newCustom = { ...customFields };
    delete newCustom[crmField];
    onChange({ ...fieldMapping, custom_fields: newCustom });
  };

  return (
    <div className="space-y-4">
      {/* Core Fields */}
      <div>
        <Label className="text-sm font-medium mb-2 block">Core Field Mapping</Label>
        <div className="space-y-2">
          {CORE_FIELDS.map((field) => (
            <div key={field.key} className="flex items-center gap-2">
              <div className="w-[160px] text-sm flex items-center gap-1">
                {field.label}
                {field.required && <span className="text-destructive">*</span>}
              </div>
              <ArrowRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <Select
                value={coreFields[field.key] || ""}
                onValueChange={(val) => updateCoreField(field.key, val)}
              >
                <SelectTrigger className="flex-1 h-8 text-sm">
                  <SelectValue placeholder={`Select ${providerLabel} field`} />
                </SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  <SelectItem value="__none__">-- None --</SelectItem>
                  {renderPropertyOptions()}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      </div>

      {/* Custom Fields */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <Label className="text-sm font-medium">Custom Field Mapping</Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addCustomField}
            className="h-7 text-xs"
          >
            <Plus className="w-3 h-3 mr-1" />
            Add Field
          </Button>
        </div>
        <div className="space-y-2">
          {Object.entries(customFields).map(([crmField, providerField]) => (
            <div key={crmField} className="flex items-center gap-2">
              <Input
                className="w-[160px] h-8 text-sm"
                placeholder="CRM field name"
                value={crmField.startsWith("custom_field_") ? "" : crmField}
                onChange={(e) =>
                  updateCustomField(crmField, e.target.value || crmField, providerField)
                }
              />
              <ArrowRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <Select
                value={providerField || ""}
                onValueChange={(val) => updateCustomField(crmField, crmField, val)}
              >
                <SelectTrigger className="flex-1 h-8 text-sm">
                  <SelectValue placeholder={`Select ${providerLabel} field`} />
                </SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  {renderPropertyOptions()}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => removeCustomField(crmField)}
                className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))}
          {Object.keys(customFields).length === 0 && (
            <p className="text-xs text-muted-foreground">
              No custom field mappings. Click "Add Field" to map additional fields.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
