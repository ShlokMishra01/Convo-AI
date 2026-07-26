"use client";
import React, { useState, useEffect, useMemo, useRef } from "react";
import WebhookConfigPanel from "@/components/workflows/WebhookConfigPanel";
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
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Mail,
  MessageSquare,
  Phone,
  Pencil,
  Globe,
  Tag,
  ChevronRight,
  Search,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  CalendarDays,
} from "lucide-react";

const ACTION_TYPES = {
  send_email: { label: "Send Email", icon: Mail, providerType: "email" },
  send_sms: { label: "Send SMS", icon: MessageSquare, providerType: "sms" },
  send_whatsapp: { label: "Send WhatsApp", icon: Phone, providerType: "whatsapp" },
  create_calendar_event: { label: "Create Calendar Event", icon: CalendarDays, providerType: "calendar" },
  update_lead: { label: "Update Lead", icon: Pencil, providerType: null },
  webhook: { label: "Webhook", icon: Globe, providerType: null },
  add_tag: { label: "Add Tag", icon: Tag, providerType: null },
};

// Fallback fields if API doesn't return any
const FALLBACK_LEAD_FIELDS = [
  { value: "firstName", label: "First Name" },
  { value: "lastName", label: "Last Name" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "leadStage", label: "Lead Stage" },
  { value: "finalOutcome", label: "Final Outcome" },
  { value: "productName", label: "Product Name" },
  { value: "productId", label: "Product ID" },
  { value: "subStage", label: "Sub-status" },
  { value: "totalAttempts", label: "Total Attempts" },
  { value: "isDnd", label: "Do Not Call" },
];

const LEAD_UPDATE_OPERATIONS = [
  { value: "set", label: "Set Value" },
  { value: "append", label: "Append" },
  { value: "increment", label: "Increment" },
];

const ActionConfigDialog = ({ open, onOpenChange, node, onSave, categoryId }) => {
  const api = useApi();
  const { activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();

  const [step, setStep] = useState(1);
  const [config, setConfig] = useState({
    actionType: "",
    providerId: "",
    providerName: "",
    templateId: "",
    templateName: "",
    calendarTemplateName: "",
    variableMapping: [],
    emailConfig: { to: "lead.email", customEmail: "", cc: [], bcc: [], replyTo: "" },
    phoneConfig: { to: "lead.phone", customPhone: "" },
    leadUpdate: { field: "", value: "", operation: "set" },
    webhookConfig: { url: "", method: "POST", headers: {}, body: {} },
    calendarConfig: { providerId: "", templateId: "", title: "", description: "", startTime: "", endTime: "", durationMinutes: 60, attendeeEmail: "", useIntegrationDefaults: false, sendMeetingLink: undefined, isInternalBooking: undefined },
  });
  const [mediaFile, setMediaFile] = useState(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [templateSearch, setTemplateSearch] = useState("");
  const [webhookHeaderKey, setWebhookHeaderKey] = useState("");
  const [webhookHeaderValue, setWebhookHeaderValue] = useState("");

  // Always keep a ref to the latest config so the auto-save on close can use it
  // without being listed in the effect's dependency array.
  const configRef = useRef(config);
  useEffect(() => { configRef.current = config; }, [config]);

  // Auto-save to node whenever the dialog closes (X, ESC, backdrop, or Save Action).
  // This ensures edits aren't lost if the user closes without clicking "Save Action".
  useEffect(() => {
    if (!open && node) {
      onSave?.(node.id, configRef.current);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (node?.data) {
      setConfig({
        actionType: node.data.actionType || "",
        providerId: node.data.providerId || "",
        providerName: node.data.providerName || "",
        templateId: node.data.templateId || "",
        templateName: node.data.templateName || "",
        calendarTemplateName: node.data.calendarTemplateName || "",
        variableMapping: node.data.variableMapping || [],
        emailConfig: node.data.emailConfig || { to: "lead.email", customEmail: "", cc: [], bcc: [], replyTo: "" },
        phoneConfig: node.data.phoneConfig || { to: "lead.phone", customPhone: "" },
        leadUpdate: node.data.leadUpdate || { field: "", value: "", operation: "set" },
        webhookConfig: node.data.webhookConfig || { url: "", method: "POST", headers: {}, body: {} },
        calendarConfig: node.data.calendarConfig || { providerId: "", templateId: "", title: "", description: "", startTime: "", endTime: "", durationMinutes: 60, attendeeEmail: "", useIntegrationDefaults: false, sendMeetingLink: undefined, isInternalBooking: undefined },
      });
      // Determine starting step
      if (node.data.providerId || node.data.calendarConfig?.providerId || node.data.actionType === "update_lead" || node.data.actionType === "webhook" || node.data.actionType === "add_tag") {
        setStep(node.data.templateId ? 3 : 2);
      } else {
        setStep(1);
      }
    }
  }, [node]);

  const actionInfo = ACTION_TYPES[config.actionType] || {};
  
  // Determine if this is a calendar action (needed early for useQuery hooks)
  const isCalendarAction = config.actionType === "create_calendar_event";

  // Fetch dynamic field schema for the category
  const { data: fieldSchemaData, isLoading: fieldsLoading } = useQuery({
    queryKey: ["categoryFieldSchema", categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      const res = await api.get(`/api/field-schema/category/${categoryId}`);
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

  // Fetch connected providers
  const { data: providersData } = useQuery({
    queryKey: ["integrations", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: async () => {
      const res = await api.get("/api/integrations");
      return res.data;
    },
    enabled: open,
  });

  const providers = (providersData?.data || []).filter(
    (p) => p.type === actionInfo.providerType && p.connectionStatus === "connected"
  );

  // Fetch templates for selected provider
  const { data: templatesData } = useQuery({
    queryKey: ["templates", config.providerId],
    queryFn: async () => {
      const res = await api.get(`/api/integrations/templates`, {
        params: { providerId: config.providerId }
      });
      return res.data;
    },
    enabled: !!config.providerId && open,
  });

  const templates = templatesData?.data || [];
  const filteredTemplates = templates.filter((t) =>
    !templateSearch || t.templateName?.toLowerCase().includes(templateSearch.toLowerCase())
  );

  const selectedTemplate = templates.find(
    (t) => t._id === config.templateId || t.externalTemplateId === config.templateId
  );

  // Fetch calendar templates for the category
  const { data: calendarTemplatesData } = useQuery({
    queryKey: ["calendarTemplates", categoryId, config.calendarConfig?.providerId, activeUserId, activeAgencyId],
    queryFn: async () => {
      if (!categoryId || !config.calendarConfig?.providerId) return { data: [] };
      const res = await api.get(`/api/calendar-templates/category/${categoryId}`);
      return res.data;
    },
    enabled: isCalendarAction && !!categoryId && !!config.calendarConfig?.providerId && open,
  });

  const calendarTemplates = (calendarTemplatesData?.data || []).filter(
    (t) => t.providerId?._id === config.calendarConfig?.providerId || t.providerId === config.calendarConfig?.providerId
  );

  const handleProviderSelect = (providerId) => {
    const provider = providers.find((p) => p._id === providerId);
    if (isCalendarAction) {
      setConfig({
        ...config,
        calendarConfig: { ...config.calendarConfig, providerId },
        providerName: provider?.displayName || provider?.provider || "",
      });
    } else {
      setConfig({
        ...config,
        providerId,
        providerName: provider?.displayName || provider?.provider || "",
        templateId: "",
        templateName: "",
        variableMapping: [],
      });
    }
    setStep(2);
  };

  const handleTemplateSelect = (template) => {
    const mapping = (template.variables || []).map((v) => ({
      templateVariable: v.name || v,
      leadField: "",
      defaultValue: "",
      transform: "none",
    }));
    setConfig({
      ...config,
      templateId: template._id,
      templateName: template.templateName,
      variableMapping: mapping,
    });
    setStep(3);
  };

  const updateVariableMapping = (index, field, value) => {
    const updated = [...config.variableMapping];
    updated[index] = { ...updated[index], [field]: value };
    setConfig({ ...config, variableMapping: updated });
  };

  const handleSave = () => {
    // For calendar actions, include template name if template is selected
    const saveConfig = { ...config };
    if (isCalendarAction && config.calendarConfig?.templateId) {
      const selectedTemplate = calendarTemplates.find(t => t._id === config.calendarConfig.templateId);
      if (selectedTemplate) {
        saveConfig.calendarTemplateName = selectedTemplate.templateName;
      }
    }
    onSave?.(node.id, saveConfig);
    onOpenChange(false);
  };

  const needsProvider = ["send_email", "send_sms", "send_whatsapp", "create_calendar_event"].includes(config.actionType);

  const renderStep1 = () => (
    <div className="space-y-4">
      {/* Provider Selection */}
      {needsProvider && (
        <div className="space-y-3">
          <Label className="text-sm font-semibold">Select Provider</Label>
          <p className="text-xs text-muted-foreground">
            Choose a connected {actionInfo.providerType} provider
          </p>
          {providers.length === 0 ? (
            <div className="bg-warning/10 border border-warning/30 rounded-lg p-4 text-sm">
              <div className="flex items-center gap-2 text-warning">
                <AlertCircle className="h-4 w-4" />
                <span>
                  No connected {actionInfo.providerType} providers found.
                  Go to Integrations to connect one.
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {providers.map((provider) => (
                <button
                  key={provider._id}
                  className={`w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-all hover:bg-muted/50 ${
                    (isCalendarAction ? config.calendarConfig?.providerId : config.providerId) === provider._id
                      ? "border-primary bg-primary/5"
                      : ""
                  }`}
                  onClick={() => handleProviderSelect(provider._id)}
                >
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <Mail className="h-4 w-4 text-primary" />
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-sm">
                      {provider.displayName || provider.provider}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {provider.provider}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    <CheckCircle2 className="h-3 w-3 mr-1 text-success" />
                    Connected
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Update Lead Config - Dynamic Fields */}
      {config.actionType === "update_lead" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-semibold">Update Lead Field</Label>
            {fieldSchemaData?.useDefault === false && (
              <Badge variant="outline" className="text-xs">
                Custom Schema
              </Badge>
            )}
          </div>
          {fieldsLoading ? (
            <div className="flex items-center gap-2 py-4">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-sm text-muted-foreground">Loading fields...</span>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <Label>Field to Update</Label>
                <Select
                  value={config.leadUpdate.field}
                  onValueChange={(val) =>
                    setConfig({
                      ...config,
                      leadUpdate: { ...config.leadUpdate, field: val },
                    })
                  }
                >
                  <SelectTrigger>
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
              <div className="space-y-2">
                <Label>Operation</Label>
                <Select
                  value={config.leadUpdate.operation}
                  onValueChange={(val) =>
                    setConfig({
                      ...config,
                      leadUpdate: { ...config.leadUpdate, operation: val },
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LEAD_UPDATE_OPERATIONS.map((op) => (
                      <SelectItem key={op.value} value={op.value}>
                        {op.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Value</Label>
                {/* If the selected field has options, show dropdown */}
                {config.leadUpdate.field && (() => {
                  const fieldDef = leadFields.find((f) => f.value === config.leadUpdate.field);
                  if (fieldDef?.options?.length > 0 && config.leadUpdate.operation === "set") {
                    return (
                      <Select
                        value={config.leadUpdate.value || ""}
                        onValueChange={(val) =>
                          setConfig({
                            ...config,
                            leadUpdate: { ...config.leadUpdate, value: val },
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select value" />
                        </SelectTrigger>
                        <SelectContent>
                          {fieldDef.options.map((opt) => (
                            <SelectItem key={opt} value={opt}>
                              {opt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    );
                  }
                  return (
                    <Input
                      value={config.leadUpdate.value}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          leadUpdate: { ...config.leadUpdate, value: e.target.value },
                        })
                      }
                      placeholder="Enter value or {{lead.fieldName}}"
                    />
                  );
                })()}
                {!config.leadUpdate.field && (
                  <Input
                    value={config.leadUpdate.value}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        leadUpdate: { ...config.leadUpdate, value: e.target.value },
                      })
                    }
                    placeholder="Enter value or {{lead.fieldName}}"
                  />
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Webhook Config */}
      {config.actionType === "webhook" && (
        <WebhookConfigPanel
          config={config}
          onChange={setConfig}
          leadFields={leadFields}
          categoryId={categoryId}
        />
      )}

      {/* Add Tag Config */}
      {config.actionType === "add_tag" && (
        <div className="space-y-2">
          <Label>Tag Name</Label>
          <Input
            value={config.leadUpdate.value || ""}
            onChange={(e) =>
              setConfig({
                ...config,
                leadUpdate: { ...config.leadUpdate, field: "tags", operation: "append", value: e.target.value },
              })
            }
            placeholder="e.g., follow-up, hot-lead"
          />
        </div>
      )}
    </div>
  );

  const handleCalendarTemplateSelect = (template) => {
    if (!template) {
      return;
    }

    // Load template values directly into config (no manual overrides)
    setConfig({
      ...config,
      calendarConfig: {
        ...config.calendarConfig,
        templateId: template._id,
        title: template.title,
        description: template.eventDescription,
        startTime: template.startTimeTemplate || `{{context.structuredData.${template.startTimeField}}}`,
        durationMinutes: template.durationMinutes,
        attendeeEmail: template.attendeeEmailSource,
        sendMeetingLink: template.sendMeetingLink,
        isInternalBooking: template.isInternalBooking,
      },
    });
  };

  const renderStep2 = () => {
    if (isCalendarAction) {
      const selectedCalendarTemplate = calendarTemplates.find(
        (t) => t._id === config.calendarConfig?.templateId
      );

      // Show message if no provider selected
      if (!config.calendarConfig?.providerId) {
        return (
          <div className="text-center py-8 text-muted-foreground">
            <p>Please select a calendar provider first.</p>
          </div>
        );
      }

      // Show message if no templates available
      if (calendarTemplates.length === 0) {
        return (
          <div className="text-center py-8 space-y-4">
            <div className="text-muted-foreground">
              <p className="font-medium mb-2">No templates available</p>
              <p className="text-sm">Create calendar templates in the Google Calendar integration page first.</p>
            </div>
          </div>
        );
      }

      return (
        <div className="space-y-5">
          {/* Template Selection - Required */}
          <Card className="border-2">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="h-4 w-4" />
                Select Template *
              </CardTitle>
              <CardDescription className="text-xs">
                Choose a pre-configured template from your Google Calendar integration
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Select
                value={config.calendarConfig?.templateId || ""}
                onValueChange={(value) => {
                  const template = calendarTemplates.find((t) => t._id === value);
                  if (template) {
                    handleCalendarTemplateSelect(template);
                  }
                }}
              >
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Select a template (required)" />
                </SelectTrigger>
                <SelectContent>
                  {calendarTemplates.map((template) => (
                    <SelectItem key={template._id} value={template._id}>
                      {template.templateName}
                      {template.description && ` - ${template.description}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedCalendarTemplate && (
                <div className="p-4 bg-primary/5 border border-primary/20 rounded-lg space-y-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    <span className="text-sm font-semibold text-primary">
                      Template Selected: {selectedCalendarTemplate.templateName}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs text-muted-foreground pl-6">
                    <div>
                      <span className="font-medium">Title:</span> {selectedCalendarTemplate.title}
                    </div>
                    <div>
                      <span className="font-medium">Duration:</span> {selectedCalendarTemplate.durationMinutes} min
                    </div>
                    <div>
                      <span className="font-medium">Start Time:</span> {selectedCalendarTemplate.startTimeTemplate || `{{context.structuredData.${selectedCalendarTemplate.startTimeField}}}`}
                    </div>
                    <div>
                      <span className="font-medium">Type:</span>{" "}
                      {selectedCalendarTemplate.isInternalBooking ? "Internal" : "External"}
                      {selectedCalendarTemplate.sendMeetingLink && !selectedCalendarTemplate.isInternalBooking && " (with link)"}
                    </div>
                    {selectedCalendarTemplate.eventDescription && (
                      <div className="col-span-2">
                        <span className="font-medium">Description:</span> {selectedCalendarTemplate.eventDescription}
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground pl-6 italic">
                    This template will be used to create calendar events. All settings are configured in the template.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      );
    }
    return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label className="text-sm font-semibold">Select Template</Label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={templateSearch}
            onChange={(e) => setTemplateSearch(e.target.value)}
            placeholder="Search templates..."
            className="pl-10"
          />
        </div>
      </div>

      {filteredTemplates.length === 0 ? (
        <div className="bg-muted/50 rounded-lg p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {templates.length === 0
              ? "No templates found. Sync templates from the Integrations page first."
              : "No templates match your search."}
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[350px] overflow-y-auto">
          {filteredTemplates.map((template) => (
            <button
              key={template._id}
              className={`w-full text-left p-3 rounded-lg border transition-all hover:bg-muted/50 ${
                config.templateId === template._id
                  ? "border-primary bg-primary/5"
                  : ""
              }`}
              onClick={() => handleTemplateSelect(template)}
            >
              <div className="flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm truncate">
                    {template.templateName}
                  </p>
                  {template.subject && (
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">
                      Subject: {template.subject}
                    </p>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    <Badge variant="outline" className="text-xs capitalize">
                      {template.status}
                    </Badge>
                    {template.variables?.length > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        {template.variables.length} variable{template.variables.length !== 1 ? "s" : ""}
                      </Badge>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground mt-1 shrink-0" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
  };

  const renderStep3 = () => (
    <div className="space-y-6">
      {/* Variable Mapping - Dynamic Lead Fields */}
      {config.variableMapping.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-semibold">Map Variables</Label>
            {fieldSchemaData?.useDefault === false && (
              <Badge variant="outline" className="text-xs">
                Custom Schema
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Map template variables to lead fields
          </p>
          {fieldsLoading ? (
            <div className="flex items-center gap-2 py-4">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-sm text-muted-foreground">Loading fields...</span>
            </div>
          ) : (
            <div className="space-y-3">
              {config.variableMapping.map((mapping, idx) => (
                <div key={idx} className="border rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">
                      {mapping.templateVariable}
                    </Badge>
                    <ArrowRight className="h-3 w-3 text-muted-foreground" />
                    <Select
                      value={mapping.leadField}
                      onValueChange={(val) => updateVariableMapping(idx, "leadField", val)}
                    >
                      <SelectTrigger className="flex-1 h-8">
                        <SelectValue placeholder="Select lead field" />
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
                  <div className="flex items-center gap-2">
                    <Input
                      value={mapping.defaultValue || ""}
                      onChange={(e) => updateVariableMapping(idx, "defaultValue", e.target.value)}
                      placeholder="Default value (if field is empty)"
                      className="h-8 text-xs"
                    />
                    <Select
                      value={mapping.transform || "none"}
                      onValueChange={(val) => updateVariableMapping(idx, "transform", val)}
                    >
                      <SelectTrigger className="w-[130px] h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No transform</SelectItem>
                        <SelectItem value="uppercase">UPPERCASE</SelectItem>
                        <SelectItem value="lowercase">lowercase</SelectItem>
                        <SelectItem value="capitalize">Capitalize</SelectItem>
                        <SelectItem value="date_format">Date Format</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Email Config */}
      {config.actionType === "send_email" && (
        <div className="space-y-3">
          <Label className="text-sm font-semibold">Email Settings</Label>
          <div className="space-y-2">
            <Label className="text-xs">Send To</Label>
            <Select
              value={config.emailConfig.to}
              onValueChange={(val) =>
                setConfig({
                  ...config,
                  emailConfig: { ...config.emailConfig, to: val },
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="lead.email">Lead&apos;s Email</SelectItem>
                <SelectItem value="custom">Custom Email</SelectItem>
              </SelectContent>
            </Select>
            {config.emailConfig.to === "custom" && (
              <Input
                value={config.emailConfig.customEmail}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    emailConfig: { ...config.emailConfig, customEmail: e.target.value },
                  })
                }
                placeholder="Enter email address"
              />
            )}
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Reply To (optional)</Label>
            <Input
              value={config.emailConfig.replyTo || ""}
              onChange={(e) =>
                setConfig({
                  ...config,
                  emailConfig: { ...config.emailConfig, replyTo: e.target.value },
                })
              }
              placeholder="reply@example.com"
            />
          </div>
        </div>
      )}

      {/* SMS/WhatsApp Config */}
      {(config.actionType === "send_sms" || config.actionType === "send_whatsapp") && (
        <div className="space-y-3">
          <Label className="text-sm font-semibold">
            {config.actionType === "send_sms" ? "SMS" : "WhatsApp"} Settings
          </Label>
          <div className="space-y-2">
            <Label className="text-xs">Send To</Label>
            <Select
              value={config.phoneConfig.to}
              onValueChange={(val) =>
                setConfig({
                  ...config,
                  phoneConfig: { ...config.phoneConfig, to: val },
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="lead.phone">Lead&apos;s Phone</SelectItem>
                <SelectItem value="custom">Custom Number</SelectItem>
              </SelectContent>
            </Select>
            {config.phoneConfig.to === "custom" && (
              <Input
                value={config.phoneConfig.customPhone}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    phoneConfig: { ...config.phoneConfig, customPhone: e.target.value },
                  })
                }
                placeholder="+91XXXXXXXXXX"
              />
            )}
          </div>
        </div>
      )}

    </div>
  );

  const getStepTitle = () => {
    if (!needsProvider) {
      if (config.actionType === "update_lead") return "Configure Update Lead";
      if (config.actionType === "webhook") return "Configure Webhook";
      if (config.actionType === "add_tag") return "Configure Add Tag";
      return "Configure Action";
    }
    if (step === 1) return "Step 1: Select Provider";
    if (step === 2) return isCalendarAction ? "Step 2: Select Template" : "Step 2: Select Template";
    return "Step 3: Configure Details";
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {actionInfo.icon && <actionInfo.icon className="h-5 w-5" />}
            {actionInfo.label || "Configure Action"}
          </DialogTitle>
          <DialogDescription>{getStepTitle()}</DialogDescription>
        </DialogHeader>

        {/* Step Indicator */}
        {needsProvider && (
          <div className="flex items-center gap-2 pb-2">
            {(isCalendarAction ? [1, 2] : [1, 2, 3]).map((s) => (
              <React.Fragment key={s}>
                <button
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${
                    step === s
                      ? "bg-primary text-primary-foreground"
                      : step > s
                      ? "bg-success/15 text-success"
                      : "bg-muted text-muted-foreground"
                  }`}
                  onClick={() => {
                    if (s < step) setStep(s);
                  }}
                >
                  {step > s ? <CheckCircle2 className="h-4 w-4" /> : s}
                </button>
                {s < (isCalendarAction ? 2 : 3) && (
                  <div
                    className={`flex-1 h-0.5 ${
                      step > s ? "bg-success/40" : "bg-muted"
                    }`}
                  />
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        <div className="py-2">
          {needsProvider ? (
            <>
              {step === 1 && renderStep1()}
              {step === 2 && renderStep2()}
              {step === 3 && !isCalendarAction && renderStep3()}
            </>
          ) : (
            renderStep1()
          )}
        </div>

        <DialogFooter className="flex items-center justify-between">
          <div>
            {needsProvider && step > 1 && (
              <Button variant="outline" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            {needsProvider && step === 1 && (isCalendarAction ? config.calendarConfig?.providerId : config.providerId) ? (
              <Button onClick={() => setStep(2)}>Next</Button>
            ) : needsProvider && step === 2 && isCalendarAction && config.calendarConfig?.templateId ? (
              <Button onClick={handleSave}>Save</Button>
            ) : needsProvider && step === 2 && !isCalendarAction && config.templateId ? (
              <Button onClick={() => setStep(3)}>Next</Button>
            ) : (
              <Button onClick={handleSave}>Save Action</Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ActionConfigDialog;
