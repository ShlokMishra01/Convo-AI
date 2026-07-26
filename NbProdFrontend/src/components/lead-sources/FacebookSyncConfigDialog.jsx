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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Loader2,
  Search,
  ArrowRight,
  Check,
  ChevronsUpDown,
  FileText,
  Users,
  Eye,
  ChevronRight,
} from "lucide-react";

// ─── Searchable field combobox ─────────────────────────────────────────────────

function FieldCombobox({ value, onValueChange, options = [], placeholder = "Select field..." }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = options.find((o) => o.name === value);

  const filtered = search
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(search.toLowerCase()) ||
          o.name.toLowerCase().includes(search.toLowerCase())
      )
    : options;

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="flex-1 h-8 justify-between text-sm font-normal"
        >
          <span className="truncate">
            {selected ? (
              selected.label
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
          </span>
          <ChevronsUpDown className="ml-1 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[280px] p-0"
        align="start"
        onWheel={(e) => e.stopPropagation()}
      >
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
        <div
          className="max-h-[200px] overflow-y-auto overscroll-contain p-1"
          onWheel={(e) => e.stopPropagation()}
        >
          <button
            className="relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
            onClick={() => {
              onValueChange("__none__");
              setOpen(false);
              setSearch("");
            }}
          >
            <span className="text-muted-foreground">-- None --</span>
          </button>
          {filtered.map((opt) => (
            <button
              key={opt.name}
              className="relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
              onClick={() => {
                onValueChange(opt.name);
                setOpen(false);
                setSearch("");
              }}
            >
              <Check
                className={`mr-2 h-3.5 w-3.5 shrink-0 ${
                  value === opt.name ? "opacity-100" : "opacity-0"
                }`}
              />
              <span className="truncate">{opt.label}</span>
              <span className="ml-auto text-xs text-muted-foreground truncate max-w-[80px]">
                {opt.name}
              </span>
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No field found.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ─── Constants ─────────────────────────────────────────────────────────────────

const STEPS = [
  { id: 1, label: "Source" },
  { id: 2, label: "Voice Agent" },
  { id: 3, label: "Field Mapping" },
  { id: 4, label: "Settings" },
];

// Fields that shouldn't be mapped from Facebook
const UNMAPPABLE_FIELDS = new Set([
  "currentStatus", "finalOutcome", "leadStage", "attempt",
]);

// CRM field name → possible Facebook form field keys for auto-matching.
// Keys are CRM schema fieldNames; values are Facebook question keys to try in order.
const FB_AUTO_MATCH = {
  firstName:   ["first_name", "full_name"],
  lastName:    ["last_name", "full_name"],
  email:       ["email", "email_address"],
  phone:       ["phone_number", "phone"],
  city:        ["city"],
  state:       ["state"],
  zipCode:     ["zip_code", "postal_code"],
  pincode:     ["zip_code", "postal_code"],
  country:     ["country"],
  company:     ["company_name", "organization"],
  companyName: ["company_name", "organization"],
};

// ─── Main Component ────────────────────────────────────────────────────────────

export default function FacebookSyncConfigDialog({
  open,
  onOpenChange,
  onSave,
  editConfig = null,
  categories = [],
  pages = [],
  saving = false,
}) {
  const api = useApi();
  const [step, setStep] = useState(1);

  // Step 1 — Source
  const [selectedPageId, setSelectedPageId] = useState("");
  const [forms, setForms] = useState([]);
  const [formsLoading, setFormsLoading] = useState(false);
  const [selectedFormId, setSelectedFormId] = useState("");
  const [selectedFormName, setSelectedFormName] = useState("");
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [selectedColumns, setSelectedColumns] = useState(new Set());

  // Step 2 — Category
  const [categoryId, setCategoryId] = useState("");
  const [categorySchema, setCategorySchema] = useState([]);
  const [schemaLoading, setSchemaLoading] = useState(false);

  // Step 3 — Field mapping
  const [fieldMap, setFieldMap] = useState({}); // { crmFieldName: fbFieldKey }

  // Step 4 — Settings
  const [configName, setConfigName] = useState("");
  const [syncMode, setSyncMode] = useState("manual");
  const [pollingInterval, setPollingInterval] = useState(15);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [autoAddToQueue, setAutoAddToQueue] = useState(true);

  // ── Reset when dialog opens/closes ──────────────────────────────────────────

  useEffect(() => {
    if (!open) return;

    if (editConfig) {
      // Populate from editConfig
      setSelectedPageId(editConfig.fieldMapping?.pageId || "");
      setSelectedFormId(editConfig.externalSourceId || "");
      setSelectedFormName(editConfig.externalSourceName || "");
      setFieldMap(editConfig.fieldMapping?.field_map || {});
      setCategoryId(editConfig.categoryId || "");
      setConfigName(editConfig.name || "");
      setSyncMode(editConfig.syncMode || "manual");
      setPollingInterval(editConfig.pollingInterval || 15);
      setSkipDuplicates(editConfig.skipDuplicates !== false);
      setAutoAddToQueue(editConfig.autoAddToQueue !== false);
      setSelectedColumns(new Set(editConfig.selectedColumns || []));
      setStep(1);
    } else {
      // Reset all
      setStep(1);
      setSelectedPageId("");
      setForms([]);
      setSelectedFormId("");
      setSelectedFormName("");
      setPreviewData(null);
      setSelectedColumns(new Set());
      setCategoryId("");
      setCategorySchema([]);
      setFieldMap({});
      setConfigName("");
      setSyncMode("manual");
      setPollingInterval(15);
      setSkipDuplicates(true);
      setAutoAddToQueue(true);
    }
  }, [open, editConfig]);

  // ── Step 1: Fetch forms when page is selected ────────────────────────────────

  useEffect(() => {
    if (!selectedPageId) {
      setForms([]);
      setSelectedFormId("");
      setPreviewData(null);
      return;
    }

    setFormsLoading(true);
    api
      .get(`/api/lead-sources/facebook/pages/${selectedPageId}/forms`)
      .then((res) => setForms(res.data.forms || []))
      .catch((err) => console.error("Failed to fetch forms:", err))
      .finally(() => setFormsLoading(false));
  }, [selectedPageId]);

  // ── Step 1: Fetch preview when form is selected ──────────────────────────────

  const fetchPreview = useCallback(
    async (formId, pageId) => {
      if (!formId || !pageId) return;
      setPreviewLoading(true);
      setPreviewData(null);
      try {
        const res = await api.get(
          `/api/lead-sources/facebook/preview?formId=${formId}&pageId=${pageId}`
        );
        const data = res.data;
        setPreviewData(data);

        // Auto-select columns that have data + always include id/created_time
        const auto = new Set(["id", "created_time"]);
        for (const col of data.columns || []) {
          if (col.hasData) auto.add(col.key);
        }
        setSelectedColumns(auto);
      } catch (err) {
        console.error("Failed to fetch preview:", err);
      } finally {
        setPreviewLoading(false);
      }
    },
    [api]
  );

  const handleFormSelect = (form) => {
    setSelectedFormId(form.id);
    setSelectedFormName(form.name);
    fetchPreview(form.id, selectedPageId);
  };

  // ── Step 2: Load category schema when category changes ───────────────────────

  useEffect(() => {
    if (!categoryId) {
      setCategorySchema([]);
      return;
    }

    setSchemaLoading(true);
    api
      .get(`/api/field-schema/category/${categoryId}`)
      .then((res) => {
        const schema = res.data?.schema || res.data?.fieldConfigurations || [];
        setCategorySchema(schema.filter((f) => !UNMAPPABLE_FIELDS.has(f.fieldName)));
      })
      .catch((err) => console.error("Failed to load category schema:", err))
      .finally(() => setSchemaLoading(false));
  }, [categoryId]);

  // ── Auto-fill config name when form + category are both set ─────────────────

  useEffect(() => {
    if (editConfig || configName) return; // don't override a name already set
    if (!selectedFormName || !categoryId) return;
    const catName = categories.find((c) => c._id === categoryId)?.category ||
                    categories.find((c) => c._id === categoryId)?.name || "";
    if (catName) {
      setConfigName(`${selectedFormName} → ${catName}`);
    }
  }, [selectedFormName, categoryId]);

  // ── Step 3: Auto-build field map when entering step 3 ───────────────────────

  useEffect(() => {
    if (step !== 3 || !previewData || !categorySchema.length) return;
    if (Object.keys(fieldMap).length > 0 && editConfig) return; // Don't override edit

    const fbFields = previewData.formFields || [];
    const fbKeys = fbFields.map((f) => f.key);

    const autoMap = {};
    for (const schemaField of categorySchema) {
      const crmName = schemaField.fieldName;
      if (UNMAPPABLE_FIELDS.has(crmName)) continue;

      // 1. Direct match by fieldName
      if (fbKeys.includes(crmName)) {
        autoMap[crmName] = crmName;
        continue;
      }

      // 2. Auto-match hints
      const hints = FB_AUTO_MATCH[crmName] || FB_AUTO_MATCH[crmName.toLowerCase()] || [];
      const hintMatch = hints.find((h) => fbKeys.includes(h));
      if (hintMatch) {
        autoMap[crmName] = hintMatch;
        continue;
      }

      // 3. Fuzzy match by display name
      const displayName = (schemaField.displayName || "").toLowerCase();
      const fuzzy = fbKeys.find(
        (k) =>
          k.toLowerCase().replace(/_/g, " ") === displayName ||
          displayName.includes(k.replace(/_/g, " "))
      );
      if (fuzzy) {
        autoMap[crmName] = fuzzy;
      }
    }

    setFieldMap(autoMap);
  }, [step, previewData, categorySchema]);

  // ── Navigation guard ─────────────────────────────────────────────────────────

  const canProceed = () => {
    switch (step) {
      case 1:
        return selectedPageId && selectedFormId && previewData;
      case 2:
        return !!categoryId;
      case 3:
        // Phone mapping is required
        return !!fieldMap.phone;
      case 4:
        return configName.trim().length > 0;
      default:
        return false;
    }
  };

  // ── Handle save ──────────────────────────────────────────────────────────────

  const handleSave = () => {
    const payload = {
      name: configName.trim(),
      formId: selectedFormId,
      formName: selectedFormName,
      pageId: selectedPageId,
      categoryId,
      fieldMapping: {
        field_map: fieldMap,
        pageId: selectedPageId,
      },
      selectedColumns: Array.from(selectedColumns),
      syncMode,
      pollingInterval: parseInt(pollingInterval) || 15,
      skipDuplicates,
      autoAddToQueue,
    };
    onSave(payload);
  };

  // ── Derived data ─────────────────────────────────────────────────────────────

  const selectedPage = pages.find((p) => p.id === selectedPageId);

  const fbFieldOptions = (previewData?.formFields || []).map((f) => ({
    name: f.key,
    label: f.label || f.key,
  }));

  const mappableSchemaFields = categorySchema.filter(
    (f) => !UNMAPPABLE_FIELDS.has(f.fieldName)
  );

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editConfig ? "Edit Sync Config" : "New Sync Config"}
          </DialogTitle>
        </DialogHeader>

        {/* Step indicator */}
        <div className="flex items-center gap-1 mb-4">
          {STEPS.map((s, i) => (
            <React.Fragment key={s.id}>
              <div
                className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-full ${
                  step === s.id
                    ? "bg-primary text-primary-foreground font-medium"
                    : step > s.id
                    ? "bg-success/10 text-success"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {step > s.id ? <Check className="w-3 h-3" /> : null}
                {s.label}
              </div>
              {i < STEPS.length - 1 && (
                <ChevronRight className="w-3 h-3 text-muted-foreground" />
              )}
            </React.Fragment>
          ))}
        </div>

        <Separator className="mb-4" />

        {/* ── STEP 1: Source & Preview ── */}
        {step === 1 && (
          <div className="space-y-4">
            {/* Page selector */}
            <div className="space-y-2">
              <Label>Facebook Page</Label>
              <Select value={selectedPageId} onValueChange={setSelectedPageId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a page..." />
                </SelectTrigger>
                <SelectContent>
                  {pages.map((page) => (
                    <SelectItem key={page.id} value={page.id}>
                      <div className="flex items-center gap-2">
                        {page.picture?.data?.url && (
                          <img
                            src={page.picture.data.url}
                            className="w-4 h-4 rounded-full"
                            alt=""
                          />
                        )}
                        {page.name}
                        <span className="text-xs text-muted-foreground">
                          {page.category}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                  {pages.length === 0 && (
                    <SelectItem value="none" disabled>
                      No pages found
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Forms list */}
            {selectedPageId && (
              <div className="space-y-2">
                <Label>Lead Gen Form</Label>
                {formsLoading ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading forms...
                  </div>
                ) : forms.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4">
                    No lead gen forms found on this page.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {forms.map((form) => (
                      <button
                        key={form.id}
                        className={`w-full text-left px-3 py-2.5 rounded-lg border text-sm transition-colors ${
                          selectedFormId === form.id
                            ? "border-primary bg-primary/5"
                            : "border-border hover:border-primary/50 hover:bg-muted/50"
                        }`}
                        onClick={() => handleFormSelect(form)}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-muted-foreground" />
                            <span className="font-medium">{form.name}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={form.status === "ACTIVE" ? "default" : "secondary"}
                              className="text-xs"
                            >
                              {form.status || "UNKNOWN"}
                            </Badge>
                            {form.leads_count !== undefined && (
                              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Users className="w-3 h-3" />
                                {form.leads_count?.toLocaleString()} leads
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Preview */}
            {selectedFormId && (
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Eye className="w-4 h-4" />
                  Lead Preview
                  {previewLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                </Label>

                {previewLoading && (
                  <div className="text-sm text-muted-foreground py-4">
                    Fetching sample leads...
                  </div>
                )}

                {previewData && !previewLoading && (
                  <>
                    {previewData.rows.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-2">
                        No leads found in this form yet. You can still set up the mapping.
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Showing {previewData.rows.length} sample lead(s). Select the fields you want to import:
                      </p>
                    )}

                    {/* Column selection */}
                    {previewData.columns.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                        {previewData.columns
                          .filter((col) => !["id", "created_time"].includes(col.key))
                          .map((col) => (
                            <label
                              key={col.key}
                              className="flex items-center gap-2 text-sm cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                className="rounded"
                                checked={selectedColumns.has(col.key)}
                                onChange={(e) => {
                                  const next = new Set(selectedColumns);
                                  if (e.target.checked) next.add(col.key);
                                  else next.delete(col.key);
                                  setSelectedColumns(next);
                                }}
                              />
                              <span className={col.hasData ? "" : "text-muted-foreground"}>
                                {col.label}
                              </span>
                              {!col.hasData && (
                                <span className="text-xs text-muted-foreground">(empty)</span>
                              )}
                            </label>
                          ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── STEP 2: Category ── */}
        {step === 2 && (
          <div className="space-y-3">
            <Label>Target Voice Agent</Label>
            <p className="text-sm text-muted-foreground">
              Leads from this form will be imported into the selected category.
            </p>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {categories.map((cat) => (
                <button
                  key={cat._id}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border text-sm transition-colors ${
                    categoryId === cat._id
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/50 hover:bg-muted/50"
                  }`}
                  onClick={() => setCategoryId(cat._id)}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{cat.category || cat.name}</span>
                    {categoryId === cat._id && (
                      <Check className="w-4 h-4 text-primary" />
                    )}
                  </div>
                </button>
              ))}
              {categories.length === 0 && (
                <p className="text-sm text-muted-foreground py-4">
                  No categories found. Create a category first.
                </p>
              )}
            </div>
            {schemaLoading && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Loading category fields...
              </div>
            )}
          </div>
        )}

        {/* ── STEP 3: Field Mapping ── */}
        {step === 3 && (
          <div className="space-y-3">
            <div>
              <Label>Map Facebook Fields → CRM Fields</Label>
              <p className="text-sm text-muted-foreground mt-1">
                Left: your CRM field. Right: the Facebook form question to map from.
                Phone is required.
              </p>
            </div>

            {mappableSchemaFields.length === 0 && !schemaLoading ? (
              <p className="text-sm text-muted-foreground py-4">
                No mappable fields found in the selected category.
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {mappableSchemaFields.map((schemaField) => {
                  const crmFieldName = schemaField.fieldName;
                  const isRequired = crmFieldName === "phone";
                  const currentVal = fieldMap[crmFieldName];

                  return (
                    <div
                      key={crmFieldName}
                      className="flex items-center gap-2"
                    >
                      <div className="w-40 flex-shrink-0">
                        <span className="text-sm font-medium">
                          {schemaField.displayName || crmFieldName}
                        </span>
                        {isRequired && (
                          <span className="text-destructive text-xs ml-1">*</span>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {crmFieldName}
                        </p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                      <FieldCombobox
                        value={currentVal}
                        onValueChange={(val) => {
                          const next = { ...fieldMap };
                          if (val === "__none__") delete next[crmFieldName];
                          else next[crmFieldName] = val;
                          setFieldMap(next);
                        }}
                        options={fbFieldOptions}
                        placeholder="Select Facebook field..."
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {!fieldMap.phone && (
              <p className="text-xs text-destructive">
                Phone field mapping is required to proceed.
              </p>
            )}
          </div>
        )}

        {/* ── STEP 4: Settings ── */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Config Name</Label>
              <Input
                value={configName}
                onChange={(e) => setConfigName(e.target.value)}
                placeholder={`${selectedFormName || "Form"} → ${
                  categories.find((c) => c._id === categoryId)?.category || "Voice Agent"
                }`}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Sync Mode</Label>
              <Select value={syncMode} onValueChange={setSyncMode}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manual — sync only when I click</SelectItem>
                  <SelectItem value="polling">Polling — sync automatically</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {syncMode === "polling" && (
              <div className="space-y-1.5">
                <Label>Polling Interval (minutes)</Label>
                <Input
                  type="number"
                  min={5}
                  max={1440}
                  value={pollingInterval}
                  onChange={(e) => setPollingInterval(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Minimum 5 minutes recommended.
                </p>
              </div>
            )}

            <Separator />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Skip Duplicates</p>
                  <p className="text-xs text-muted-foreground">
                    Skip leads with a phone number already in this category
                  </p>
                </div>
                <Switch
                  checked={skipDuplicates}
                  onCheckedChange={setSkipDuplicates}
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Auto-add to Call Queue</p>
                  <p className="text-xs text-muted-foreground">
                    New leads are automatically queued for AI calls
                  </p>
                </div>
                <Switch
                  checked={autoAddToQueue}
                  onCheckedChange={setAutoAddToQueue}
                />
              </div>
            </div>
          </div>
        )}

        {/* ── Footer navigation ── */}
        <Separator className="mt-4" />
        <div className="flex justify-between pt-2">
          <Button
            variant="outline"
            onClick={() => {
              if (step === 1) onOpenChange(false);
              else setStep((s) => s - 1);
            }}
          >
            {step === 1 ? "Cancel" : "Back"}
          </Button>
          <div className="flex gap-2">
            {step < 4 ? (
              <Button
                onClick={() => setStep((s) => s + 1)}
                disabled={!canProceed()}
              >
                Next
                <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            ) : (
              <Button onClick={handleSave} disabled={!canProceed() || saving}>
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : editConfig ? (
                  "Update Config"
                ) : (
                  "Create Config"
                )}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
