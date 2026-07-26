"use client";
import React, { useState, useEffect, useCallback } from "react";
import { useApi } from "@/app/allutils/hooks/useApi";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Loader2, Search, ArrowRight, Plus, Trash2, Filter, Eye, Check, ChevronsUpDown } from "lucide-react";


/** Searchable combobox for selecting a HubSpot field */
function FieldCombobox({ value, onValueChange, options = [], placeholder = "Select field..." }) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const selected = options.find((o) => o.name === value);

  const filtered = search
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(search.toLowerCase()) ||
          o.name.toLowerCase().includes(search.toLowerCase())
      )
    : options;

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSearch(""); }}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="flex-1 h-8 justify-between text-sm font-normal"
        >
          <span className="truncate">
            {selected ? selected.label : <span className="text-muted-foreground">{placeholder}</span>}
          </span>
          <ChevronsUpDown className="ml-1 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-0" align="start" onWheel={(e) => e.stopPropagation()}>
        <div className="flex items-center border-b px-3">
          <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
          <input
            className="flex h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            placeholder="Search fields..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>
        <div className="max-h-[200px] overflow-y-auto overscroll-contain p-1" onWheel={(e) => e.stopPropagation()}>
          <button
            className="relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
            onClick={() => { onValueChange("__none__"); setOpen(false); setSearch(""); }}
          >
            <span className="text-muted-foreground">-- None --</span>
          </button>
          {filtered.map((opt) => (
            <button
              key={opt.name}
              className="relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
              onClick={() => { onValueChange(opt.name); setOpen(false); setSearch(""); }}
            >
              <Check className={`mr-2 h-3.5 w-3.5 shrink-0 ${value === opt.name ? "opacity-100" : "opacity-0"}`} />
              {opt.label}
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">No field found.</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const STEPS = [
  { id: 1, label: "Source & Preview" },
  { id: 2, label: "Voice Agent" },
  { id: 3, label: "Field Mapping" },
  { id: 4, label: "Settings" },
];

// Fields that are system-managed and shouldn't be mapped from HubSpot
const UNMAPPABLE_FIELDS = new Set([
  "currentStatus", "finalOutcome", "leadStage", "attempt",
]);

export default function SyncConfigDialog({
  open,
  onOpenChange,
  onSave,
  editConfig = null,
  categories = [],
  hubspotLists = [],
  listsLoading = false,
  saving = false,
}) {
  const api = useApi();
  const [step, setStep] = useState(1);
  const [listSearch, setListSearch] = useState("");
  const [columnSearch, setColumnSearch] = useState("");

  // Preview state
  const [previewData, setPreviewData] = useState(null); // { columns, rows }
  const [previewLoading, setPreviewLoading] = useState(false);
  const [selectedColumns, setSelectedColumns] = useState(new Set());

  // Category field schema
  const [categorySchema, setCategorySchema] = useState(null); // [{ fieldName, displayName, fieldType, isRequired }]
  const [schemaLoading, setSchemaLoading] = useState(false);

  // Config state
  const [config, setConfig] = useState({
    name: "",
    sourceType: "list",
    externalSourceId: "",
    externalSourceName: "",
    categoryId: "",
    fieldMapping: {
      field_map: {},
    },
    filters: [], // { field, operator, value }
    syncMode: "manual",
    pollingInterval: 15,
    skipDuplicates: true,
    autoAddToQueue: true,
    onlyNewContacts: false,
    pushBackConfig: { enabled: false },
  });

  // Initialize from editConfig
  useEffect(() => {
    if (!open) return;
    if (editConfig) {
      setConfig({
        name: editConfig.name || "",
        sourceType: editConfig.sourceType || "list",
        externalSourceId: editConfig.externalSourceId || "",
        externalSourceName: editConfig.externalSourceName || "",
        categoryId: editConfig.categoryId || "",
        fieldMapping: editConfig.fieldMapping || {
          field_map: {},
        },
        filters: editConfig.filters || [],
        syncMode: editConfig.syncMode || "manual",
        pollingInterval: editConfig.pollingInterval || 15,
        skipDuplicates: editConfig.skipDuplicates !== false,
        autoAddToQueue: editConfig.autoAddToQueue !== false,
        onlyNewContacts: editConfig.onlyNewContacts || false,
        pushBackConfig: editConfig.pushBackConfig || { enabled: false },
      });
      // Restore selected columns from saved config
      if (editConfig.selectedColumns?.length > 0) {
        setSelectedColumns(new Set(editConfig.selectedColumns));
      } else if (editConfig.fieldMapping?.field_map) {
        // Fallback: derive from field mapping
        const cols = new Set();
        Object.values(editConfig.fieldMapping.field_map).forEach((v) => v && cols.add(v));
        setSelectedColumns(cols);
      }
      setStep(1);
      setPreviewData(null);
      setCategorySchema(null);
    } else {
      setConfig({
        name: "",
        sourceType: "list",
        externalSourceId: "",
        externalSourceName: "",
        categoryId: "",
        fieldMapping: {
          field_map: {},
        },
        filters: [],
        syncMode: "manual",
        pollingInterval: 15,
        skipDuplicates: true,
        autoAddToQueue: true,
        onlyNewContacts: false,
        pushBackConfig: { enabled: false },
      });
      setSelectedColumns(new Set());
      setStep(1);
      setPreviewData(null);
      setCategorySchema(null);
    }
    setListSearch("");
    setColumnSearch("");
  }, [editConfig, open]);

  // Auto-load preview when editing an existing config
  useEffect(() => {
    if (!open || !editConfig || previewData) return;
    const hasSource = editConfig.sourceType === "all_contacts" || editConfig.externalSourceId;
    if (hasSource) {
      fetchPreview({ preserveColumns: true });
    }
  }, [open, editConfig]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (field, value) => setConfig((c) => ({ ...c, [field]: value }));

  // Fetch category field schema when category changes
  useEffect(() => {
    if (!config.categoryId) {
      setCategorySchema(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setSchemaLoading(true);
      try {
        const res = await api.get(`/api/field-schema/category/${config.categoryId}`);
        if (!cancelled) {
          const fields = res.data?.schema || [];
          setCategorySchema(fields);
        }
      } catch (err) {
        console.error("Failed to fetch category schema:", err);
        if (!cancelled) setCategorySchema(null);
      } finally {
        if (!cancelled) setSchemaLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [config.categoryId, api]);

  // Fetch preview when source is selected
  const fetchPreview = useCallback(async ({ preserveColumns = false } = {}) => {
    setPreviewLoading(true);
    try {
      const params = new URLSearchParams();
      if (config.sourceType === "list" && config.externalSourceId) {
        params.set("sourceType", "list");
        params.set("sourceId", config.externalSourceId);
      } else if (config.sourceType === "all_contacts") {
        params.set("sourceType", "all_contacts");
      }
      const res = await api.get(`/api/lead-sources/hubspot/preview?${params}`);
      const data = res.data;
      setPreviewData(data);
      // Auto-select columns only for new configs (not when editing with saved columns)
      if (data?.columns && !preserveColumns) {
        const autoSelect = new Set();
        const priorityNames = ["firstname", "lastname", "email", "phone", "city", "country", "company", "hs_lead_status", "lifecyclestage"];
        data.columns.forEach((col) => {
          if (priorityNames.includes(col.name)) autoSelect.add(col.name);
          else if (col.hasData) autoSelect.add(col.name);
        });
        setSelectedColumns(autoSelect);
      }
    } catch (err) {
      console.error("Preview fetch failed:", err);
      setPreviewData(null);
    } finally {
      setPreviewLoading(false);
    }
  }, [config.sourceType, config.externalSourceId, api]);

  // Auto-build field mapping from selected columns + category schema when moving to step 3
  const buildFieldMapping = useCallback(() => {
    if (!categorySchema) return;

    const mappableFields = categorySchema.filter(
      (f) => !UNMAPPABLE_FIELDS.has(f.fieldName)
    );
    const fieldMap = {}; // { categoryFieldName: hubspotColumnName }

    // Match against all available columns (dropdown shows all, not just selected)
    const selectedCols = previewData?.columns || [];

    for (const schemaField of mappableFields) {
      const fn = schemaField.fieldName.toLowerCase();
      const dn = schemaField.displayName?.toLowerCase() || "";

      // Try exact match on HubSpot column name
      const exactMatch = selectedCols.find(
        (c) => c.name.toLowerCase() === fn || c.name.toLowerCase() === dn
      );
      if (exactMatch) {
        fieldMap[schemaField.fieldName] = exactMatch.name;
        continue;
      }

      // Try label match
      const labelMatch = selectedCols.find(
        (c) => c.label?.toLowerCase() === dn || c.label?.toLowerCase() === fn
      );
      if (labelMatch) {
        fieldMap[schemaField.fieldName] = labelMatch.name;
      }
    }

    setConfig((c) => ({
      ...c,
      fieldMapping: { ...c.fieldMapping, field_map: fieldMap },
    }));
  }, [selectedColumns, previewData, categorySchema]);

  const filteredLists = hubspotLists.filter((l) =>
    l.name?.toLowerCase().includes(listSearch.toLowerCase())
  );

  const canProceed = () => {
    if (step === 1) {
      const hasSource = config.sourceType === "all_contacts" || config.externalSourceId;
      const hasPreview = !!previewData;
      const hasSelection = selectedColumns.size > 0;
      return hasSource && hasPreview && hasSelection;
    }
    if (step === 2) return config.categoryId;
    if (step === 3) {
      const fm = config.fieldMapping?.field_map || {};
      // Phone is always required for leads
      return !!fm.phone;
    }
    return true;
  };

  const handleNext = () => {
    const nextStep = step + 1;
    if (nextStep === 3) buildFieldMapping();
    setStep(nextStep);
  };

  const handleSave = async () => {
    await onSave({
      ...config,
      selectedColumns: Array.from(selectedColumns),
    });
  };

  // Toggle column selection
  const toggleColumn = (colName) => {
    setSelectedColumns((prev) => {
      const next = new Set(prev);
      if (next.has(colName)) next.delete(colName);
      else next.add(colName);
      return next;
    });
  };

  const toggleAllColumns = () => {
    if (!previewData?.columns) return;
    const allNames = previewData.columns.map((c) => c.name);
    if (selectedColumns.size === allNames.length) {
      setSelectedColumns(new Set());
    } else {
      setSelectedColumns(new Set(allNames));
    }
  };

  // Selected columns for preview table display
  const visibleColumns = previewData?.columns?.filter((c) => selectedColumns.has(c.name)) || [];

  // --- Filter helpers ---
  const addFilter = () => {
    update("filters", [...config.filters, { field: "", operator: "is_not_empty", value: "" }]);
  };
  const updateFilter = (idx, key, val) => {
    const newFilters = [...config.filters];
    newFilters[idx] = { ...newFilters[idx], [key]: val };
    update("filters", newFilters);
  };
  const removeFilter = (idx) => {
    update("filters", config.filters.filter((_, i) => i !== idx));
  };

  // All columns for field mapping dropdowns (show everything, not just selected)
  const allColumnOptions = previewData?.columns || [];
  // Selected columns for filter dropdowns (only selected)
  const selectedColumnOptions = previewData?.columns?.filter((c) => selectedColumns.has(c.name)) || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>
            {editConfig ? "Edit Sync Configuration" : "Add Sync Configuration"}
          </DialogTitle>
        </DialogHeader>

        {/* Step Indicator */}
        <div className="flex items-center gap-1 mb-2">
          {STEPS.map((s, i) => {
            const canClick = editConfig ? s.id !== step : s.id < step;
            return (
            <React.Fragment key={s.id}>
              <button
                onClick={() => {
                  if (canClick) {
                    if (s.id === 3) buildFieldMapping();
                    setStep(s.id);
                  }
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                  step === s.id
                    ? "bg-primary text-primary-foreground"
                    : canClick
                    ? "bg-primary/10 text-primary cursor-pointer"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-current/20 flex items-center justify-center text-[10px]">
                  {s.id}
                </span>
                {s.label}
              </button>
              {i < STEPS.length - 1 && (
                <div className="flex-1 h-px bg-border" />
              )}
            </React.Fragment>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto pr-1" style={{ minHeight: 0 }}>
          {/* ====== Step 1: Source & Preview ====== */}
          {step === 1 && (
            <div className="space-y-4 py-2">
              {/* Source Type Selection */}
              <div>
                <Label className="text-sm font-medium">Source Type</Label>
                <div className="flex gap-2 mt-2">
                  <Button
                    type="button"
                    variant={config.sourceType === "list" ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      update("sourceType", "list");
                      setPreviewData(null);
                    }}
                  >
                    Contact List
                  </Button>
                  <Button
                    type="button"
                    variant={config.sourceType === "all_contacts" ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      update("sourceType", "all_contacts");
                      update("externalSourceId", "");
                      update("externalSourceName", "All Contacts");
                      setPreviewData(null);
                    }}
                  >
                    All Contacts
                  </Button>
                </div>
              </div>

              {/* List Selection */}
              {config.sourceType === "list" && (
                <div>
                  <Label className="text-sm font-medium">Select HubSpot List</Label>
                  <div className="relative mt-2 mb-2">
                    <Search className="absolute left-2.5 top-2 w-4 h-4 text-muted-foreground" />
                    <Input
                      className="pl-8 h-8 text-sm"
                      placeholder="Search lists..."
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                    />
                  </div>
                  {listsLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : (
                    <div className="border rounded-lg max-h-[160px] overflow-y-auto">
                      {filteredLists.length === 0 ? (
                        <p className="text-sm text-muted-foreground p-4 text-center">
                          {hubspotLists.length === 0 ? "No lists found" : "No lists match your search"}
                        </p>
                      ) : (
                        filteredLists.map((list) => (
                          <button
                            key={list.listId}
                            className={`w-full text-left px-3 py-2 text-sm border-b last:border-b-0 hover:bg-muted/50 transition-colors flex items-center justify-between ${
                              config.externalSourceId === list.listId
                                ? "bg-primary/5 border-l-2 border-l-primary"
                                : ""
                            }`}
                            onClick={() => {
                              update("externalSourceId", list.listId);
                              update("externalSourceName", list.name);
                              setPreviewData(null);
                            }}
                          >
                            <span>{list.name}</span>
                            {list.size != null && (
                              <Badge variant="secondary" className="text-xs">
                                {list.size}
                              </Badge>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Load Preview Button */}
              {(config.sourceType === "all_contacts" || config.externalSourceId) && !previewData && (
                <Button
                  onClick={fetchPreview}
                  disabled={previewLoading}
                  className="w-full"
                  variant="outline"
                >
                  {previewLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Loading preview...
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4 mr-2" />
                      Load Preview
                    </>
                  )}
                </Button>
              )}

              {/* Preview & Column Selection */}
              {previewData && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-sm font-medium">
                        Select columns to import
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {selectedColumns.size} of {previewData.columns.length} columns selected
                        {" · "}
                        {previewData.totalContacts} contacts previewed
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-xs"
                      onClick={toggleAllColumns}
                    >
                      {selectedColumns.size === previewData.columns.length
                        ? "Deselect All"
                        : "Select All"}
                    </Button>
                  </div>

                  {/* Two-panel: Column checkboxes + Preview table */}
                  <div className="flex gap-3" style={{ minHeight: "280px", maxHeight: "380px" }}>
                    {/* Left: Column checklist */}
                    <div className="w-[220px] shrink-0 border rounded-lg overflow-hidden flex flex-col">
                      <div className="px-2 py-2 bg-muted/50 border-b space-y-1.5">
                        <span className="text-xs font-medium text-muted-foreground px-1">Columns</span>
                        <div className="relative">
                          <Search className="absolute left-2 top-1.5 w-3.5 h-3.5 text-muted-foreground" />
                          <Input
                            className="h-7 pl-7 text-xs"
                            placeholder="Search columns..."
                            value={columnSearch}
                            onChange={(e) => setColumnSearch(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="overflow-y-auto flex-1 p-1">
                        {previewData.columns
                          .filter((col) =>
                            !columnSearch ||
                            col.label.toLowerCase().includes(columnSearch.toLowerCase()) ||
                            col.name.toLowerCase().includes(columnSearch.toLowerCase())
                          )
                          .map((col) => {
                          const isSelected = selectedColumns.has(col.name);
                          return (
                            <button
                              key={col.name}
                              onClick={() => toggleColumn(col.name)}
                              className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded transition-colors ${
                                isSelected
                                  ? "bg-primary/5 text-foreground"
                                  : "text-muted-foreground hover:bg-muted/50"
                              }`}
                            >
                              <div
                                className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? "bg-primary border-primary"
                                    : "border-border"
                                }`}
                              >
                                {isSelected && (
                                  <svg className="w-2.5 h-2.5 text-primary-foreground" viewBox="0 0 12 12" fill="none">
                                    <path d="M2 6l3 3 5-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                                  </svg>
                                )}
                              </div>
                              <span className="truncate">{col.label}</span>
                              {!col.hasData && (
                                <span className="ml-auto text-[9px] text-muted-foreground/60 shrink-0">empty</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Right: Preview table */}
                    <div className="flex-1 border rounded-lg overflow-hidden flex flex-col min-w-0">
                      <div className="overflow-auto flex-1">
                        {visibleColumns.length > 0 ? (
                          <Table>
                            <TableHeader className="sticky top-0 z-10">
                              <TableRow>
                                {visibleColumns.map((col) => (
                                  <TableHead
                                    key={col.name}
                                    className="text-xs whitespace-nowrap px-3 py-2 bg-muted"
                                  >
                                    {col.label}
                                  </TableHead>
                                ))}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {previewData.rows.slice(0, 10).map((row, i) => (
                                <TableRow key={row.id || i}>
                                  {visibleColumns.map((col) => (
                                    <TableCell
                                      key={col.name}
                                      className="text-xs whitespace-nowrap px-3 py-1.5 max-w-[160px] truncate"
                                      title={row[col.name] || ""}
                                    >
                                      {row[col.name] || "—"}
                                    </TableCell>
                                  ))}
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        ) : (
                          <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
                            Select columns to see preview
                          </div>
                        )}
                      </div>
                      <div className="px-3 py-1.5 text-xs text-muted-foreground bg-muted/30 border-t shrink-0">
                        Showing {Math.min(10, previewData.rows.length)} of {previewData.totalContacts} contacts
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ====== Step 2: Category ====== */}
          {step === 2 && (
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-sm font-medium">Assign to Voice Agent</Label>
                <p className="text-xs text-muted-foreground mb-2">
                  Imported leads will be placed in this category and processed by its AI agent.
                </p>
                <Select
                  value={config.categoryId}
                  onValueChange={(val) => update("categoryId", val)}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select a voice agent" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat._id} value={cat._id}>
                        {cat.category || cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-sm font-medium">Config Name</Label>
                <Input
                  className="h-9 mt-1"
                  placeholder="e.g. Insurance HubSpot Sync"
                  value={config.name}
                  onChange={(e) => update("name", e.target.value)}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  A name to identify this sync configuration.
                </p>
              </div>
            </div>
          )}

          {/* ====== Step 3: Field Mapping ====== */}
          {step === 3 && (
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-sm font-medium mb-1 block">
                  Map HubSpot Fields → Voice Agent Fields
                </Label>
                <p className="text-xs text-muted-foreground mb-3">
                  Map your selected HubSpot columns to the category's lead fields. Phone is required.
                </p>
              </div>

              {schemaLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                  <span className="ml-2 text-sm text-muted-foreground">Loading field schema...</span>
                </div>
              ) : !categorySchema || categorySchema.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No field schema found for this category. Please configure the category's field schema first.
                </p>
              ) : (
                <div className="space-y-2">
                  {categorySchema
                    .filter((f) => !UNMAPPABLE_FIELDS.has(f.fieldName))
                    .sort((a, b) => (a.order || 0) - (b.order || 0))
                    .map((schemaField) => {
                      const fieldMap = config.fieldMapping?.field_map || {};
                      const currentValue = fieldMap[schemaField.fieldName] || "";
                      const isPhone = schemaField.fieldName === "phone";
                      return (
                        <div key={schemaField.fieldName} className="flex items-center gap-2">
                          <div className="w-[160px] text-sm flex items-center gap-1 shrink-0">
                            <span className="truncate">{schemaField.displayName || schemaField.fieldName}</span>
                            {(schemaField.isRequired || isPhone) && (
                              <span className="text-destructive">*</span>
                            )}
                            <Badge variant="outline" className="text-[9px] px-1 py-0 ml-1 shrink-0">
                              {schemaField.fieldType}
                            </Badge>
                          </div>
                          <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
                          <FieldCombobox
                            value={currentValue}
                            onValueChange={(val) => {
                              const newMap = { ...(config.fieldMapping?.field_map || {}) };
                              if (val === "__none__") delete newMap[schemaField.fieldName];
                              else newMap[schemaField.fieldName] = val;
                              setConfig((c) => ({
                                ...c,
                                fieldMapping: { ...c.fieldMapping, field_map: newMap },
                              }));
                            }}
                            options={selectedColumnOptions}
                            placeholder="Select HubSpot field"
                          />
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* ====== Step 4: Settings ====== */}
          {step === 4 && (
            <div className="space-y-5 py-2">
              {/* Sync Settings */}
              <div className="space-y-3">
                <Label className="text-sm font-medium">Sync Settings</Label>

                <div>
                  <Label className="text-xs">Sync Mode</Label>
                  <div className="flex gap-2 mt-1">
                    <Button
                      type="button"
                      variant={config.syncMode === "manual" ? "default" : "outline"}
                      size="sm"
                      onClick={() => update("syncMode", "manual")}
                    >
                      Manual
                    </Button>
                    <Button
                      type="button"
                      variant={config.syncMode === "polling" ? "default" : "outline"}
                      size="sm"
                      onClick={() => update("syncMode", "polling")}
                    >
                      Auto-Polling
                    </Button>
                  </div>
                </div>

                {config.syncMode === "polling" && (
                  <div>
                    <Label className="text-xs">Polling Interval (minutes)</Label>
                    <Input
                      type="number"
                      className="h-8 w-32 mt-1"
                      min={5}
                      max={1440}
                      value={config.pollingInterval}
                      onChange={(e) => update("pollingInterval", parseInt(e.target.value) || 15)}
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Skip duplicate phone numbers</Label>
                    <Switch
                      checked={config.skipDuplicates}
                      onCheckedChange={(val) => update("skipDuplicates", val)}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Auto-add to calling queue</Label>
                    <Switch
                      checked={config.autoAddToQueue}
                      onCheckedChange={(val) => update("autoAddToQueue", val)}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    First sync imports all contacts. Subsequent syncs only fetch new or modified contacts automatically.
                  </p>
                </div>
              </div>

              <Separator />

              {/* Filters (Optional) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-sm font-medium flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5" /> Contact Filters
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Optional: only sync contacts matching these conditions
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addFilter}
                    className="h-7 text-xs"
                  >
                    <Plus className="w-3 h-3 mr-1" /> Add Filter
                  </Button>
                </div>

                {config.filters.map((filter, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Select
                      value={filter.field}
                      onValueChange={(val) => updateFilter(idx, "field", val)}
                    >
                      <SelectTrigger className="w-[160px] h-8 text-sm">
                        <SelectValue placeholder="Field" />
                      </SelectTrigger>
                      <SelectContent>
                        {selectedColumnOptions.map((col) => (
                          <SelectItem key={col.name} value={col.name}>
                            {col.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={filter.operator}
                      onValueChange={(val) => updateFilter(idx, "operator", val)}
                    >
                      <SelectTrigger className="w-[140px] h-8 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="is_not_empty">is not empty</SelectItem>
                        <SelectItem value="is_empty">is empty</SelectItem>
                        <SelectItem value="equals">equals</SelectItem>
                        <SelectItem value="not_equals">not equals</SelectItem>
                        <SelectItem value="contains">contains</SelectItem>
                      </SelectContent>
                    </Select>

                    {!["is_not_empty", "is_empty"].includes(filter.operator) && (
                      <Input
                        className="flex-1 h-8 text-sm"
                        placeholder="Value"
                        value={filter.value}
                        onChange={(e) => updateFilter(idx, "value", e.target.value)}
                      />
                    )}

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeFilter(idx)}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}

                {config.filters.length === 0 && (
                  <p className="text-xs text-muted-foreground italic">
                    No filters — all contacts from the source will be synced.
                  </p>
                )}
              </div>

              <Separator />

              {/* Push-Back Config — Coming Soon */}
              <div className="space-y-2 opacity-60">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-sm font-medium">Enable Push-Back</Label>
                    <p className="text-xs text-muted-foreground">
                      Push call results back to HubSpot (outcomes, call logs, deals)
                    </p>
                  </div>
                  <Badge variant="secondary" className="text-xs">Coming Soon</Badge>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t">
          <Button
            variant="outline"
            size="sm"
            onClick={() => (step > 1 ? setStep(step - 1) : onOpenChange(false))}
          >
            {step > 1 ? "Back" : "Cancel"}
          </Button>
          <div className="flex gap-2">
            {step < 4 ? (
              <Button size="sm" disabled={!canProceed()} onClick={handleNext}>
                Next
              </Button>
            ) : (
              <Button size="sm" disabled={saving} onClick={handleSave}>
                {saving && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                {editConfig ? "Save Changes" : "Save & Start Sync"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
