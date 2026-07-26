"use client";

import React, { useState, useEffect, useMemo } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Plus, X, Loader2, ArrowRight, Image as ImageIcon, Upload, Send, Code, Database, Info } from "lucide-react";
import { toast } from "sonner";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";

const CampaignConfigDialog = ({
  open,
  onOpenChange,
  template,
  provider,
  categoryId,
  onSuccess,
}) => {
  const api = useApi();
  const [loading, setLoading] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [activeTab, setActiveTab] = useState("apiFields"); // "apiFields", "userName", "variables", or "media"
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [testPhoneNumber, setTestPhoneNumber] = useState("");
  const [testing, setTesting] = useState(false);
  const [testPreview, setTestPreview] = useState(null);

  // Fetch dynamic field schema for the category
  // If categoryId not provided, try to get from template's category or use default fields
  const { data: fieldSchemaData } = useQuery({
    queryKey: ["categoryFieldSchema", categoryId || template?.categoryId],
    queryFn: async () => {
      const catId = categoryId || template?.categoryId;
      if (catId) {
        const res = await api.get(`/api/field-schema/category/${catId}`);
        return res.data;
      }
      return { data: null };
    },
    enabled: open,
  });

  // Build lead fields from schema
  const leadFields = useMemo(() => {
    const fields = [];
    if (fieldSchemaData?.data?.fieldConfigurations) {
      fieldSchemaData.data.fieldConfigurations.forEach((field) => {
        fields.push({
          value: field.fieldName,
          label: field.displayName || field.fieldName,
        });
      });
    }
    // Add common fields
    const commonFields = [
      { value: "firstName", label: "First Name" },
      { value: "lastName", label: "Last Name" },
      { value: "email", label: "Email" },
      { value: "phone", label: "Phone" },
      { value: "leadStage", label: "Lead Stage" },
      { value: "finalOutcome", label: "Final Outcome" },
    ];
    commonFields.forEach((field) => {
      if (!fields.find((f) => f.value === field.value)) {
        fields.push(field);
      }
    });
    return fields;
  }, [fieldSchemaData]);

  const [config, setConfig] = useState({
    // API Field Mappings
    destinationMapping: {
      leadField: "phone", // Default to phone
      defaultValue: "",
    },
    sourceMapping: {
      staticValue: "workflow", // Default source
    },
    // User Name Mapping
    userNameMapping: {
      leadField: "",
      expression: "",
      transform: "",
      transformArgs: [],
      defaultValue: "Customer",
    },
    // Template Parameters Mapping
    templateParamsMapping: [],
    // Media Configuration
    mediaConfig: {
      enabled: false,
      source: "static",
      staticMedia: { url: "", filename: "", type: "image" },
      leadFieldMapping: { urlField: "", filenameField: "" },
      useTemplateHeader: false,
    },
  });

  // Initialize config from template
  useEffect(() => {
    if (open && template) {
      setConfig({
        destinationMapping: template.campaignConfig?.destinationMapping || {
          leadField: "phone",
          defaultValue: "",
        },
        sourceMapping: template.campaignConfig?.sourceMapping || {
          staticValue: "workflow",
        },
        userNameMapping: template.campaignConfig?.userNameMapping || {
          leadField: "",
          expression: "",
          transform: "",
          transformArgs: [],
          defaultValue: "Customer",
        },
        templateParamsMapping:
          template.campaignConfig?.templateParamsMapping || [],
        mediaConfig: template.campaignConfig?.mediaConfig || {
          enabled: false,
          source: "static",
          staticMedia: { url: "", filename: "", type: "image" },
          leadFieldMapping: { urlField: "", filenameField: "" },
          useTemplateHeader: false,
        },
      });
    }
  }, [open, template]);

  // Initialize template params mapping from template variables
  useEffect(() => {
    if (
      open &&
      template &&
      template.variables &&
      template.variables.length > 0 &&
      config.templateParamsMapping.length === 0
    ) {
      const mapping = template.variables.map((v, idx) => ({
        position: v.position || idx + 1,
        leadField: "",
        expression: "",
        transform: "",
        transformArgs: [],
        defaultValue: "",
      }));
      setConfig((prev) => ({
        ...prev,
        templateParamsMapping: mapping,
      }));
    }
  }, [open, template]);

  const handleAddParamMapping = () => {
    setConfig({
      ...config,
      templateParamsMapping: [
        ...config.templateParamsMapping,
        {
          position: config.templateParamsMapping.length + 1,
          leadField: "",
          expression: "",
          transform: "",
          transformArgs: [],
          defaultValue: "",
        },
      ],
    });
  };

  const handleRemoveParamMapping = (index) => {
    const newMapping = config.templateParamsMapping.filter((_, i) => i !== index);
    newMapping.forEach((m, i) => {
      m.position = i + 1;
    });
    setConfig({
      ...config,
      templateParamsMapping: newMapping,
    });
  };

  const handleParamMappingChange = (index, field, value) => {
    const newMapping = [...config.templateParamsMapping];
    newMapping[index] = {
      ...newMapping[index],
      [field]: value,
    };
    setConfig({
      ...config,
      templateParamsMapping: newMapping,
    });
  };

  const handleMediaUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingMedia(true);
    try {
      const formData = new FormData();
      formData.append("media", file);
      if (provider?._id) {
        formData.append("providerId", provider._id);
      }

      // Don't set Content-Type header - browser will set it automatically with boundary for FormData
      const response = await api.post("/api/media/upload", formData);

      if (response.data.success) {
        const mediaData = response.data.data;
        setConfig({
          ...config,
          mediaConfig: {
            ...config.mediaConfig,
            staticMedia: {
              url: mediaData.publicUrl || mediaData.url,
              filename: mediaData.filename || file.name,
              type: mediaData.type || "image",
            },
          },
        });
        toast.success("Media uploaded successfully");
      }
    } catch (error) {
      console.error("Media upload error:", error);
      toast.error(
        error.response?.data?.message || "Failed to upload media"
      );
    } finally {
      setUploadingMedia(false);
      e.target.value = "";
    }
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      // Use WhatsApp-specific endpoint
      const response = await api.put(
        `/api/integrations/whatsapp/templates/${template._id}/config`,
        { campaignConfig: config }
      );

      if (response.data.success) {
        toast.success("Campaign configuration saved successfully");
        onSuccess?.();
        onOpenChange(false);
      }
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to save configuration"
      );
    } finally {
      setLoading(false);
    }
  };

  // Build test preview from campaignConfig
  useEffect(() => {
    if (testDialogOpen && config && testPhoneNumber) {
      const preview = {
        phone: testPhoneNumber,
        firstName: "Test",
        lastName: "User",
        email: "test@example.com",
      };

      // Auto-fill from userNameMapping
      if (config.userNameMapping?.leadField) {
        if (config.userNameMapping.leadField === "firstName") {
          preview.firstName = "Test";
        } else if (config.userNameMapping.leadField === "lastName") {
          preview.lastName = "User";
        }
      }

      // Auto-fill from templateParamsMapping
      config.templateParamsMapping?.forEach((mapping) => {
        if (mapping.leadField) {
          if (mapping.leadField === "firstName") {
            preview.firstName = "Test";
          } else if (mapping.leadField === "lastName") {
            preview.lastName = "User";
          } else if (mapping.leadField === "email") {
            preview.email = "test@example.com";
          } else {
            // For other fields, use a default value
            preview[mapping.leadField] = mapping.defaultValue || "Test Value";
          }
        }
      });

      setTestPreview(preview);
    } else {
      setTestPreview(null);
    }
  }, [testDialogOpen, config, testPhoneNumber]);

  const handleTest = async () => {
    if (!testPhoneNumber) {
      toast.error("Please enter a phone number");
      return;
    }

    setTesting(true);
    try {
      // First save the config if there are changes (WhatsApp-specific endpoint)
      if (config) {
        await api.put(
          `/api/integrations/whatsapp/templates/${template._id}/config`,
          { campaignConfig: config }
        );
      }

      // Build test lead data from config mappings
      const testLeadData = {
        phone: testPhoneNumber,
        firstName: "Test",
        lastName: "User",
        email: "test@example.com",
      };

      // Add other fields from templateParamsMapping
      config.templateParamsMapping?.forEach((mapping) => {
        if (mapping.leadField && !testLeadData[mapping.leadField]) {
          testLeadData[mapping.leadField] = mapping.defaultValue || "Test Value";
        }
      });

      // Then send test message (WhatsApp-specific endpoint)
      const response = await api.post(
        `/api/integrations/whatsapp/templates/${template._id}/test`,
        {
          phoneNumber: testPhoneNumber,
          leadData: testLeadData,
          templateId: template._id, // Explicitly pass template ID in body for reliable lookup
        }
      );

      if (response.data.success) {
        toast.success("Test message sent successfully!");
        setTestDialogOpen(false);
        setTestPhoneNumber("");
      }
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to send test message"
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configure Campaign: {template?.templateName}</DialogTitle>
          <DialogDescription>
            Configure field mappings and media for this campaign
          </DialogDescription>
        </DialogHeader>

        {/* Tabs */}
        <div className="flex gap-2 border-b">
          <button
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "apiFields"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setActiveTab("apiFields")}
          >
            API Fields
          </button>
          <button
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "userName"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setActiveTab("userName")}
          >
            User Name
          </button>
          <button
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "variables"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setActiveTab("variables")}
          >
            Template Parameters
          </button>
          <button
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "media"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setActiveTab("media")}
          >
            Media
          </button>
        </div>

        <div className="py-4 space-y-4">
          {/* API Fields Tab */}
          {activeTab === "apiFields" && (
            <div className="space-y-4">
              <div>
                <Label className="text-sm font-semibold flex items-center gap-2">
                  <Code className="h-4 w-4" />
                  Map AiSensy API Fields to Lead Data
                </Label>
                <p className="text-xs text-muted-foreground mt-1">
                  Configure how AiSensy API fields are populated from your lead data. Each API field maps to a lead field.
                </p>
              </div>

              {/* Destination Field */}
              <div className="space-y-3 border-2 rounded-lg p-4 bg-muted/30">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="bg-muted text-muted-foreground">
                      <Code className="h-3 w-3 mr-1" />
                      AiSensy API Field
                    </Badge>
                    <Label className="text-sm font-semibold">destination</Label>
                    <Badge variant="destructive" className="text-xs">Required</Badge>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  Phone number field sent to AiSensy API (must include country code)
                </p>
                
                <div className="flex items-center gap-3">
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs flex items-center gap-1">
                      <Database className="h-3 w-3" />
                      Lead Field
                    </Label>
                    <Select
                      value={config.destinationMapping?.leadField || "phone"}
                      onValueChange={(val) =>
                        setConfig({
                          ...config,
                          destinationMapping: {
                            ...config.destinationMapping,
                            leadField: val,
                          },
                        })
                      }
                    >
                      <SelectTrigger className="h-9">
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
                  <ArrowRight className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-6" />
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs">Default Value (if empty)</Label>
                    <Input
                      value={config.destinationMapping?.defaultValue || ""}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          destinationMapping: {
                            ...config.destinationMapping,
                            defaultValue: e.target.value,
                          },
                        })
                      }
                      placeholder="Leave empty if not needed"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="text-xs text-muted-foreground bg-muted p-2 rounded flex items-start gap-2">
                  <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
                  <span>
                    <strong>API Payload:</strong> <code className="bg-background px-1 rounded">destination</code> will be set to the selected lead field value (e.g., "+919876543210")
                  </span>
                </div>
              </div>

              {/* Source Field */}
              <div className="space-y-3 border-2 rounded-lg p-4 bg-muted/30">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="bg-muted text-muted-foreground">
                      <Code className="h-3 w-3 mr-1" />
                      AiSensy API Field
                    </Badge>
                    <Label className="text-sm font-semibold">source</Label>
                    <Badge variant="secondary" className="text-xs">Optional</Badge>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  Source identifier for tracking messages (static value)
                </p>
                
                <div className="flex items-center gap-3">
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs">Static Value</Label>
                    <Input
                      value={config.sourceMapping?.staticValue || "workflow"}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          sourceMapping: {
                            ...config.sourceMapping,
                            staticValue: e.target.value,
                          },
                        })
                      }
                      placeholder="workflow"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="text-xs text-muted-foreground bg-muted p-2 rounded flex items-start gap-2">
                  <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
                  <span>
                    <strong>API Payload:</strong> <code className="bg-background px-1 rounded">source</code> will be set to this static value (e.g., "workflow", "aicall1")
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* User Name Tab */}
          {activeTab === "userName" && (
            <div className="space-y-4">
              <div>
                <Label className="text-sm font-semibold flex items-center gap-2">
                  <Code className="h-4 w-4" />
                  Map AiSensy userName Field
                </Label>
                <p className="text-xs text-muted-foreground mt-1">
                  Configure how the <code className="bg-muted px-1 rounded">userName</code> field is populated for AiSensy API (required field)
                </p>
              </div>

              <div className="space-y-3 border-2 rounded-lg p-4 bg-muted/30">
                <div className="flex items-center gap-2 mb-3">
                  <Badge variant="outline" className="bg-muted text-muted-foreground">
                    <Code className="h-3 w-3 mr-1" />
                    AiSensy API Field
                  </Badge>
                  <Label className="text-sm font-semibold">userName</Label>
                  <Badge variant="destructive" className="text-xs">Required</Badge>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs flex items-center gap-1">
                      <Database className="h-3 w-3" />
                      Lead Field
                    </Label>
                    <Select
                      value={config.userNameMapping?.leadField || ""}
                      onValueChange={(val) =>
                        setConfig({
                          ...config,
                          userNameMapping: {
                            ...config.userNameMapping,
                            leadField: val,
                            expression: val ? "" : config.userNameMapping?.expression,
                          },
                        })
                      }
                    >
                      <SelectTrigger className="h-8">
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

                  <div className="space-y-1">
                    <Label className="text-xs">Or Expression</Label>
                    <Input
                      value={config.userNameMapping?.expression || ""}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          userNameMapping: {
                            ...config.userNameMapping,
                            expression: e.target.value,
                            leadField: e.target.value ? "" : config.userNameMapping?.leadField,
                          },
                        })
                      }
                      placeholder='{{lead.firstName}} {{lead.lastName}}'
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Default Value</Label>
                    <Input
                      value={config.userNameMapping?.defaultValue || "Customer"}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          userNameMapping: {
                            ...config.userNameMapping,
                            defaultValue: e.target.value,
                          },
                        })
                      }
                      placeholder="Customer"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Transform</Label>
                    <Select
                      value={config.userNameMapping?.transform || "none"}
                      onValueChange={(val) =>
                        setConfig({
                          ...config,
                          userNameMapping: {
                            ...config.userNameMapping,
                            transform: val === "none" ? "" : val,
                          },
                        })
                      }
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue placeholder="None" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="concat">Concat</SelectItem>
                        <SelectItem value="uppercase">Uppercase</SelectItem>
                        <SelectItem value="lowercase">Lowercase</SelectItem>
                        <SelectItem value="capitalize">Capitalize</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="text-xs text-muted-foreground bg-muted p-2 rounded flex items-start gap-2">
                  <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
                  <span>
                    <strong>Example:</strong> If you select "First Name" and "Last Name" fields, or use expression <code className="bg-background px-1 rounded">{"{{lead.firstName}} {{lead.lastName}}"}</code>, the userName will be populated as "John Doe"
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Template Parameters Tab */}
          {activeTab === "variables" && (
            <div className="space-y-4">
              <div>
                <Label className="text-sm font-semibold flex items-center gap-2">
                  <Code className="h-4 w-4" />
                  Map Template Parameters to Lead Fields
                </Label>
                <p className="text-xs text-muted-foreground mt-1">
                  Configure how template variables are populated from lead data. Each parameter position maps to a lead field.
                </p>
              </div>

              {config.templateParamsMapping.length === 0 ? (
                <div className="text-center py-8 border rounded-lg bg-muted/30">
                  <p className="text-sm text-muted-foreground mb-2">
                    No template parameters found
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddParamMapping}
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add Parameter Mapping
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {config.templateParamsMapping.map((mapping, idx) => (
                    <div
                      key={idx}
                      className="border-2 rounded-lg p-4 space-y-3 bg-muted/30"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="bg-muted text-muted-foreground">
                            <Code className="h-3 w-3 mr-1" />
                            Parameter {mapping.position}
                          </Badge>
                          {template?.variables?.[idx] && (
                            <span className="text-xs text-muted-foreground">
                              ({template.variables[idx].name || `{{${mapping.position}}}`})
                            </span>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() => handleRemoveParamMapping(idx)}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                      
                      <div className="flex items-center gap-3">
                        <div className="flex-1 space-y-1">
                          <Label className="text-xs flex items-center gap-1">
                            <Database className="h-3 w-3" />
                            Lead Field
                          </Label>
                          <Select
                            value={mapping.leadField || ""}
                            onValueChange={(val) =>
                              handleParamMappingChange(idx, "leadField", val)
                            }
                          >
                            <SelectTrigger className="h-9">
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
                        <ArrowRight className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-6" />
                        <div className="flex-1 space-y-1">
                          <Label className="text-xs">Or Expression</Label>
                          <Input
                            value={mapping.expression || ""}
                            onChange={(e) =>
                              handleParamMappingChange(
                                idx,
                                "expression",
                                e.target.value
                              )
                            }
                            placeholder='{{lead.firstName}} {{lead.lastName}}'
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs">Default Value</Label>
                          <Input
                            value={mapping.defaultValue || ""}
                            onChange={(e) =>
                              handleParamMappingChange(
                                idx,
                                "defaultValue",
                                e.target.value
                              )
                            }
                            placeholder="Default if field is empty"
                            className="h-9 text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">Transform</Label>
                          <Select
                            value={mapping.transform || "none"}
                            onValueChange={(val) =>
                              handleParamMappingChange(idx, "transform", val === "none" ? "" : val)
                            }
                          >
                            <SelectTrigger className="h-9">
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">None</SelectItem>
                              <SelectItem value="concat">Concat</SelectItem>
                              <SelectItem value="uppercase">Uppercase</SelectItem>
                              <SelectItem value="lowercase">Lowercase</SelectItem>
                              <SelectItem value="format_phone">Format Phone</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      
                      <div className="text-xs text-muted-foreground bg-muted p-2 rounded flex items-start gap-2">
                        <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
                        <span>
                          <strong>API Payload:</strong> <code className="bg-background px-1 rounded">templateParams[{mapping.position - 1}]</code> will be set to the selected lead field value
                        </span>
                      </div>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddParamMapping}
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add Parameter Mapping
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Media Configuration Tab */}
          {activeTab === "media" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm font-semibold">Media Configuration</Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    Configure media attachment for this campaign
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="enableMedia"
                    checked={config.mediaConfig?.enabled || false}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        mediaConfig: {
                          ...config.mediaConfig,
                          enabled: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-border"
                  />
                  <Label htmlFor="enableMedia" className="text-xs cursor-pointer">
                    Enable Media
                  </Label>
                </div>
              </div>

              {config.mediaConfig?.enabled && (
                <div className="space-y-4 border rounded-lg p-4 bg-muted/20">
                  <div className="space-y-2">
                    <Label className="text-xs">Media Source</Label>
                    <Select
                      value={config.mediaConfig.source || "static"}
                      onValueChange={(val) =>
                        setConfig({
                          ...config,
                          mediaConfig: {
                            ...config.mediaConfig,
                            source: val,
                          },
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="static">Static Media (Upload/URL)</SelectItem>
                        <SelectItem value="lead_field">From Lead Field</SelectItem>
                        <SelectItem value="template_header">Use Template Header Media</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Static Media */}
                  {config.mediaConfig.source === "static" && (
                    <div className="space-y-2">
                      <Label className="text-xs">Media URL</Label>
                      <div className="flex gap-2">
                        <Input
                          value={config.mediaConfig.staticMedia?.url || ""}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              mediaConfig: {
                                ...config.mediaConfig,
                                staticMedia: {
                                  ...config.mediaConfig.staticMedia,
                                  url: e.target.value,
                                },
                              },
                            })
                          }
                          placeholder="https://example.com/image.jpg or upload file"
                          className="flex-1"
                        />
                        <input
                          type="file"
                          id="mediaUpload"
                          accept="image/*,video/*,.pdf,.doc,.docx"
                          onChange={handleMediaUpload}
                          className="hidden"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            document.getElementById("mediaUpload")?.click()
                          }
                          disabled={uploadingMedia}
                        >
                          {uploadingMedia ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <>
                              <Upload className="h-4 w-4 mr-1" />
                              Upload
                            </>
                          )}
                        </Button>
                      </div>
                      <Input
                        value={config.mediaConfig.staticMedia?.filename || ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            mediaConfig: {
                              ...config.mediaConfig,
                              staticMedia: {
                                ...config.mediaConfig.staticMedia,
                                filename: e.target.value,
                              },
                            },
                          })
                        }
                        placeholder="Filename (optional)"
                        className="text-xs"
                      />
                      {config.mediaConfig.staticMedia?.url && (
                        <div className="text-xs text-muted-foreground bg-muted p-2 rounded">
                          <ImageIcon className="h-3 w-3 inline mr-1" />
                          {config.mediaConfig.staticMedia.url}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Lead Field Mapping */}
                  {config.mediaConfig.source === "lead_field" && (
                    <div className="space-y-2">
                      <Label className="text-xs">URL Field</Label>
                      <Select
                        value={config.mediaConfig.leadFieldMapping?.urlField || undefined}
                        onValueChange={(val) =>
                          setConfig({
                            ...config,
                            mediaConfig: {
                              ...config.mediaConfig,
                              leadFieldMapping: {
                                ...config.mediaConfig.leadFieldMapping,
                                urlField: val,
                              },
                            },
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select lead field for media URL" />
                        </SelectTrigger>
                        <SelectContent>
                          {leadFields.map((f) => (
                            <SelectItem key={f.value} value={f.value}>
                              {f.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Label className="text-xs">Filename Field (Optional)</Label>
                      <Select
                        value={config.mediaConfig.leadFieldMapping?.filenameField || undefined}
                        onValueChange={(val) =>
                          setConfig({
                            ...config,
                            mediaConfig: {
                              ...config.mediaConfig,
                              leadFieldMapping: {
                                ...config.mediaConfig.leadFieldMapping,
                                filenameField: val,
                              },
                            },
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select lead field for filename (optional)" />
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
                  )}

                  {/* Template Header */}
                  {config.mediaConfig.source === "template_header" && (
                    <div className="text-xs text-muted-foreground bg-muted p-3 rounded">
                      Media will be taken from the template&apos;s header if available.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setTestDialogOpen(true)}
            disabled={loading || testing}
          >
            <Send className="h-4 w-4 mr-2" />
            Test
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading || testing}
          >
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={loading || testing}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              "Save Configuration"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>

      {/* Test Dialog */}
      <Dialog open={testDialogOpen} onOpenChange={setTestDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Test Message</DialogTitle>
            <DialogDescription>
              Enter a phone number to send a test {template?.providerType === "whatsapp" ? "WhatsApp" : "SMS"} message. All other values will be auto-filled from your configuration.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="testPhone">Phone Number *</Label>
              <Input
                id="testPhone"
                type="tel"
                placeholder="+1234567890"
                value={testPhoneNumber}
                onChange={(e) => setTestPhoneNumber(e.target.value)}
                className="mt-1"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Include country code (e.g., +91 for India)
              </p>
            </div>

            {/* Preview of auto-filled values */}
            {testPreview && (
              <div className="border rounded-lg p-4 bg-muted/20 space-y-2">
                <Label className="text-sm font-semibold">Auto-filled Test Data:</Label>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Phone:</span>
                    <span className="font-mono">{testPreview.phone}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">First Name:</span>
                    <span>{testPreview.firstName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Last Name:</span>
                    <span>{testPreview.lastName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Email:</span>
                    <span>{testPreview.email}</span>
                  </div>
                  {config.templateParamsMapping?.length > 0 && (
                    <div className="mt-2 pt-2 border-t">
                      <span className="text-muted-foreground text-xs">Template Parameters:</span>
                      <div className="mt-1 space-y-1">
                        {config.templateParamsMapping.map((mapping, idx) => (
                          <div key={idx} className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Param {mapping.position}:</span>
                            <span>
                              {mapping.leadField && testPreview[mapping.leadField]
                                ? testPreview[mapping.leadField]
                                : mapping.defaultValue || "N/A"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setTestDialogOpen(false);
                setTestPhoneNumber("");
              }}
              disabled={testing}
            >
              Cancel
            </Button>
            <Button onClick={handleTest} disabled={testing || !testPhoneNumber}>
              {testing ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Send Test
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
};

export default CampaignConfigDialog;
