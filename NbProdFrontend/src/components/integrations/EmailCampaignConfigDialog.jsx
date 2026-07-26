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
import { Plus, X, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useQuery } from "@tanstack/react-query";

const EmailCampaignConfigDialog = ({
  open,
  onOpenChange,
  template,
  provider,
  categoryId,
  onSuccess,
}) => {
  const api = useApi();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("apiFields"); // "apiFields", "subject", "mergeFields"
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [testFromEmail, setTestFromEmail] = useState("");
  const [testing, setTesting] = useState(false);
  const [testPreview, setTestPreview] = useState(null);

  // Fetch categories for selection
  const { data: categoriesData, isLoading: isLoadingCategories } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const res = await api.get("/category/get-categories");
      return res.data;
    },
    enabled: open,
  });

  const categories = categoriesData?.categories || [];
  
  // Helper to convert categoryId to string
  const getCategoryIdString = (id) => {
    if (!id) return "";
    return typeof id === 'string' ? id : String(id);
  };
  
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    getCategoryIdString(categoryId || template?.categoryId)
  );

  // Update selectedCategoryId when template changes
  useEffect(() => {
    if (open) {
      const catId = getCategoryIdString(template?.categoryId || categoryId);
      if (catId) {
        setSelectedCategoryId(catId);
      }
    }
  }, [open, template?.categoryId, categoryId]);

  // Fetch dynamic field schema for the selected category
  const { data: fieldSchemaData } = useQuery({
    queryKey: ["categoryFieldSchema", selectedCategoryId],
    queryFn: async () => {
      if (selectedCategoryId) {
        const res = await api.get(`/api/field-schema/category/${selectedCategoryId}`);
        return res.data;
      }
      return { data: null };
    },
    enabled: open && !!selectedCategoryId,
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
    toMapping: {
      leadField: "email", // Default to email
      defaultValue: "",
    },
    fromMapping: {
      staticValue: "", // Will use provider default if empty
    },
    // Subject Mapping
    subjectMapping: {
      leadField: "",
      expression: "",
      staticValue: template?.subject || "",
      transform: "",
      transformArgs: [],
      defaultValue: "",
    },
    // Merge Fields Mapping (for Mailchimp merge tags like *|FNAME|*, *|LNAME|*)
    mergeFieldsMapping: [],
  });

  // Initialize config from template
  useEffect(() => {
    if (open && template) {
      setConfig({
        toMapping: template.campaignConfig?.toMapping || {
          leadField: "email",
          defaultValue: "",
        },
        fromMapping: template.campaignConfig?.fromMapping || {
          staticValue: "",
        },
        subjectMapping: template.campaignConfig?.subjectMapping || {
          leadField: "",
          expression: "",
          staticValue: template.subject || "",
          transform: "",
          transformArgs: [],
          defaultValue: "",
        },
        mergeFieldsMapping: template.campaignConfig?.mergeFieldsMapping || [],
      });
    }
  }, [open, template]);

  // Initialize merge fields mapping from template variables
  useEffect(() => {
    if (
      open &&
      template &&
      template.variables &&
      template.variables.length > 0 &&
      config.mergeFieldsMapping.length === 0
    ) {
      const mapping = template.variables.map((v, idx) => ({
        mergeTag: v.name || v.originalName || `VAR${idx + 1}`, // Mailchimp merge tag like FNAME, LNAME
        leadField: "",
        expression: "",
        transform: "",
        transformArgs: [],
        defaultValue: "",
      }));
      setConfig((prev) => ({
        ...prev,
        mergeFieldsMapping: mapping,
      }));
    }
  }, [open, template]);

  const handleAddMergeField = () => {
    setConfig({
      ...config,
      mergeFieldsMapping: [
        ...config.mergeFieldsMapping,
        {
          mergeTag: `VAR${config.mergeFieldsMapping.length + 1}`,
          leadField: "",
          expression: "",
          transform: "",
          transformArgs: [],
          defaultValue: "",
        },
      ],
    });
  };

  const handleRemoveMergeField = (index) => {
    const newMapping = config.mergeFieldsMapping.filter((_, i) => i !== index);
    setConfig({
      ...config,
      mergeFieldsMapping: newMapping,
    });
  };

  const handleMergeFieldChange = (index, field, value) => {
    const newMapping = [...config.mergeFieldsMapping];
    newMapping[index] = {
      ...newMapping[index],
      [field]: value,
    };
    setConfig({
      ...config,
      mergeFieldsMapping: newMapping,
    });
  };

  const handleSave = async () => {
    // Validate category is selected
    if (!selectedCategoryId) {
      toast.error("Please select a voice agent before saving");
      return;
    }

    setLoading(true);
    try {
      // First update categoryId if it changed
      // Use generic endpoint that works for both manual and synced templates
      const currentCatId = getCategoryIdString(template?.categoryId || categoryId);
      if (selectedCategoryId !== currentCatId) {
        // Use email-specific route for category updates
        await api.put(`/api/integrations/email/templates/${template._id}`, {
          categoryId: selectedCategoryId,
        });
      }

      // Then save campaign config (email-specific endpoint)
      const response = await api.put(
        `/api/integrations/email/templates/${template._id}/config`,
        { campaignConfig: config }
      );

      if (response.data.success) {
        toast.success("Campaign configuration saved successfully");
        onSuccess?.();
        onOpenChange(false);
      }
    } catch (error) {
      console.error("Save error:", error);
      toast.error(
        error.response?.data?.message || "Failed to save configuration"
      );
    } finally {
      setLoading(false);
    }
  };

  // Build test preview from campaignConfig - show only email API fields
  useEffect(() => {
    if (testDialogOpen && config && testEmail) {
      const preview = {};
      
      // Build preview based on actual email API fields that will be used
      // 1. 'to' field (from toMapping)
      if (config.toMapping?.leadField) {
        const toValue = config.toMapping.leadField === "email" 
          ? testEmail 
          : (config.toMapping.defaultValue || `Test ${config.toMapping.leadField}`);
        preview.to = toValue;
      }
      
      // 2. 'from' field (from fromMapping)
      if (config.fromMapping?.staticValue) {
        preview.from = config.fromMapping.staticValue;
      } else if (config.fromMapping?.leadField) {
        preview.from = `Test ${config.fromMapping.leadField}`;
      } else {
        preview.from = "(Provider default)";
      }
      
      // 3. 'subject' field (from subjectMapping)
      if (config.subjectMapping?.staticValue) {
        preview.subject = config.subjectMapping.staticValue;
      } else if (config.subjectMapping?.leadField) {
        preview.subject = `Test ${config.subjectMapping.leadField}`;
      } else if (config.subjectMapping?.expression) {
        preview.subject = config.subjectMapping.expression.replace(/{{lead\.(\w+)}}/g, "Test $1");
      } else if (template?.subject) {
        preview.subject = template.subject;
      } else {
        preview.subject = "(Template default)";
      }
      
      // 4. 'mergeFields' (from mergeFieldsMapping)
      const mergeFields = {};
      config.mergeFieldsMapping?.forEach((mapping) => {
        if (mapping.name || mapping.mergeTag) {
          const tagName = mapping.name || mapping.mergeTag;
          if (mapping.leadField) {
            mergeFields[tagName] = mapping.leadField === "email" 
              ? testEmail 
              : (mapping.defaultValue || `Test ${mapping.leadField}`);
          } else if (mapping.expression) {
            mergeFields[tagName] = mapping.expression.replace(/{{lead\.(\w+)}}/g, "Test $1");
          } else if (mapping.defaultValue) {
            mergeFields[tagName] = mapping.defaultValue;
          }
        }
      });
      if (Object.keys(mergeFields).length > 0) {
        preview.mergeFields = mergeFields;
      }

      setTestPreview(preview);
    } else {
      setTestPreview(null);
    }
  }, [testDialogOpen, config, testEmail, template]);

  const handleTest = async () => {
    if (!testEmail) {
      toast.error("Please enter an email address");
      return;
    }

    // Validate category is selected
    if (!selectedCategoryId) {
      toast.error("Please select a voice agent before testing");
      return;
    }

    setTesting(true);
    try {
      // First update categoryId if it changed
      const currentCatId = getCategoryIdString(template?.categoryId || categoryId);
      if (selectedCategoryId !== currentCatId) {
        // Use email-specific route for category updates
        await api.put(`/api/integrations/email/templates/${template._id}`, {
          categoryId: selectedCategoryId,
        });
      }

      // Save the config if there are changes (email-specific endpoint)
      if (config) {
        await api.put(
          `/api/integrations/email/templates/${template._id}/config`,
          { campaignConfig: config }
        );
      }

      // Build test lead data from config mappings
      const testLeadData = {
        email: testEmail,
        firstName: "Test",
        lastName: "User",
      };

      // Add fields from toMapping
      if (config.toMapping?.leadField && config.toMapping.leadField !== "email") {
        testLeadData[config.toMapping.leadField] = config.toMapping.defaultValue || `Test ${config.toMapping.leadField}`;
      }

      // Add fields from fromMapping
      if (config.fromMapping?.leadField) {
        testLeadData[config.fromMapping.leadField] = config.fromMapping.defaultValue || `Test ${config.fromMapping.leadField}`;
      }

      // Add fields from subjectMapping
      if (config.subjectMapping?.leadField) {
        testLeadData[config.subjectMapping.leadField] = config.subjectMapping.defaultValue || `Test ${config.subjectMapping.leadField}`;
      }

      // Add fields from mergeFieldsMapping
      config.mergeFieldsMapping?.forEach((mapping) => {
        if (mapping.leadField && !testLeadData[mapping.leadField]) {
          testLeadData[mapping.leadField] = mapping.defaultValue || `Test ${mapping.leadField}`;
        }
      });

      // Build the email API payload that will be sent
      const emailPayload = {
        to: config.toMapping?.leadField === "email" 
          ? testEmail 
          : (testLeadData[config.toMapping?.leadField] || config.toMapping?.defaultValue || testEmail),
        from: config.fromMapping?.staticValue || config.fromMapping?.leadField 
          ? (testLeadData[config.fromMapping.leadField] || config.fromMapping.staticValue || "(Provider default)")
          : "(Provider default)",
        subject: config.subjectMapping?.staticValue 
          ? config.subjectMapping.staticValue
          : config.subjectMapping?.leadField
          ? (testLeadData[config.subjectMapping.leadField] || config.subjectMapping.defaultValue || template?.subject || "")
          : config.subjectMapping?.expression
          ? config.subjectMapping.expression.replace(/{{lead\.(\w+)}}/g, (match, field) => testLeadData[field] || `Test ${field}`)
          : template?.subject || "",
        mergeFields: {}
      };

      // Build mergeFields
      config.mergeFieldsMapping?.forEach((mapping) => {
        if (mapping.name || mapping.mergeTag) {
          const tagName = mapping.name || mapping.mergeTag;
          if (mapping.leadField) {
            emailPayload.mergeFields[tagName] = testLeadData[mapping.leadField] || mapping.defaultValue || "";
          } else if (mapping.expression) {
            emailPayload.mergeFields[tagName] = mapping.expression.replace(/{{lead\.(\w+)}}/g, (match, field) => testLeadData[field] || `Test ${field}`);
          } else if (mapping.defaultValue) {
            emailPayload.mergeFields[tagName] = mapping.defaultValue;
          }
        }
      });

      // Log the email API payload
      console.log("📧 [Test Email] Email API Payload:", JSON.stringify(emailPayload, null, 2));
      console.log("📧 [Test Email] Test Lead Data:", JSON.stringify(testLeadData, null, 2));
      console.log("📧 [Test Email] Campaign Config:", JSON.stringify(config, null, 2));

      // Then send test email (email-specific endpoint)
      const response = await api.post(
        `/api/integrations/email/templates/${template._id}/test`,
        {
          email: testEmail,
          fromEmail: testFromEmail || config.fromMapping?.staticValue || undefined,
          leadData: testLeadData,
          templateId: template._id,
        }
      );

      console.log("📧 [Test Email] API Response:", response.data);

      if (response.data.success) {
        toast.success("Test email sent successfully!");
        setTestDialogOpen(false);
        setTestEmail("");
      }
    } catch (error) {
      console.error("Test email error:", error);
      toast.error(
        error.response?.data?.message || "Failed to send test email"
      );
    } finally {
      setTesting(false);
    }
  };

  if (!template) {
    return null;
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0">
          {/* Fixed Header */}
          <DialogHeader className="px-6 pt-6 pb-4 border-b flex-shrink-0">
            <DialogTitle>Configure Email Campaign</DialogTitle>
            <DialogDescription>
              Configure field mappings for this email campaign
            </DialogDescription>
          </DialogHeader>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto px-6 py-4">
            {/* Category Selection */}
            <div className="space-y-2 pb-4 border-b mb-4">
            <Label className="text-sm font-semibold">
              Voice Agent <span className="text-destructive">*</span>
            </Label>
            <Select
              value={selectedCategoryId || undefined}
              onValueChange={(value) => {
                // Just update the local state, don't save yet - will be saved when user clicks Save button
                setSelectedCategoryId(value || "");
              }}
              disabled={isLoadingCategories}
            >
              <SelectTrigger className="h-9">
                <SelectValue placeholder={isLoadingCategories ? "Loading voice agents..." : "Select a voice agent"} />
              </SelectTrigger>
              <SelectContent>
                {isLoadingCategories ? (
                  <div className="px-2 py-1.5 text-sm text-muted-foreground flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading categories...
                  </div>
                ) : categories.length === 0 ? (
                  <div className="px-2 py-1.5 text-sm text-muted-foreground">
                    No categories available
                  </div>
                ) : (
                  categories.map((cat) => {
                    const catIdStr = getCategoryIdString(cat._id);
                    if (!catIdStr) return null;
                    return (
                      <SelectItem key={catIdStr} value={catIdStr}>
                        {cat.category} ({cat.type})
                      </SelectItem>
                    );
                  }).filter(Boolean)
                )}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Select the category to use its dynamic lead field schema for field mappings.
            </p>
            </div>

            {/* Tabs */}
            <div className="flex gap-2 border-b mb-4">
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
                activeTab === "subject"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setActiveTab("subject")}
            >
              Subject
            </button>
            <button
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                activeTab === "mergeFields"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setActiveTab("mergeFields")}
            >
              Merge Fields
            </button>
            </div>

            <div className="space-y-6">
              {/* API Fields Tab */}
              {activeTab === "apiFields" && (
                <div className="space-y-6">
                  {/* To Field */}
                  <div className="space-y-3">
                    <div>
                      <Label className="text-sm font-medium">To Email Address</Label>
                      <p className="text-xs text-muted-foreground mt-1">
                        Select the lead field that contains the recipient email address
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 space-y-1">
                        <Label className="text-xs">Lead Field</Label>
                        <Select
                          value={config.toMapping?.leadField || "email"}
                          onValueChange={(val) =>
                            setConfig({
                              ...config,
                              toMapping: {
                                ...config.toMapping,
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
                      <div className="flex-1 space-y-1">
                        <Label className="text-xs">Default Value (optional)</Label>
                        <Input
                          value={config.toMapping?.defaultValue || ""}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              toMapping: {
                                ...config.toMapping,
                                defaultValue: e.target.value,
                              },
                            })
                          }
                          placeholder="Leave empty if not needed"
                          className="h-9"
                        />
                      </div>
                    </div>
                  </div>

                  {/* From Field */}
                  <div className="space-y-3">
                    <div>
                      <Label className="text-sm font-medium">From Email Address</Label>
                      <p className="text-xs text-muted-foreground mt-1">
                        Sender email address (uses provider default if empty)
                      </p>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Email Address</Label>
                      <Input
                        value={config.fromMapping?.staticValue || ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            fromMapping: {
                              ...config.fromMapping,
                              staticValue: e.target.value,
                            },
                          })
                        }
                        placeholder="noreply@example.com"
                        className="h-9"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Subject Tab */}
              {activeTab === "subject" && (
                <div className="space-y-4">
                  <div>
                    <Label className="text-sm font-medium">Email Subject</Label>
                    <p className="text-xs text-muted-foreground mt-1">
                      Configure how the email subject line is populated
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1">
                      <Label className="text-xs">Expression (e.g., {`{{lead.firstName}} - Welcome!`})</Label>
                      <Input
                        value={config.subjectMapping?.expression || ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            subjectMapping: {
                              ...config.subjectMapping,
                              expression: e.target.value,
                              staticValue: e.target.value ? "" : config.subjectMapping?.staticValue,
                            },
                          })
                        }
                        placeholder='{{lead.firstName}} - Welcome!'
                        className="h-9"
                      />
                      <p className="text-xs text-muted-foreground">
                        Use expressions like {`{{lead.firstName}}`} to include lead data
                      </p>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs">Or Static Value</Label>
                      <Input
                        value={config.subjectMapping?.staticValue || ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            subjectMapping: {
                              ...config.subjectMapping,
                              staticValue: e.target.value,
                              expression: e.target.value ? "" : config.subjectMapping?.expression,
                            },
                          })
                        }
                        placeholder="Welcome to our service!"
                        className="h-9"
                      />
                      <p className="text-xs text-muted-foreground">
                        Use a fixed subject line for all emails
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Merge Fields Tab */}
              {activeTab === "mergeFields" && (
                <div className="space-y-4">
                  <div>
                    <Label className="text-sm font-medium">Merge Fields</Label>
                    <p className="text-xs text-muted-foreground mt-1">
                      Configure how Mailchimp merge tags (like *|FNAME|*, *|LNAME|*) are populated from lead data.
                    </p>
                  </div>

                  {config.mergeFieldsMapping.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <p className="text-sm">No merge fields found in template.</p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleAddMergeField}
                        className="mt-4"
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Merge Field
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {config.mergeFieldsMapping.map((mapping, index) => (
                        <div
                          key={index}
                          className="border rounded-lg p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <Label className="text-sm font-medium">*|{mapping.mergeTag || 'TAG'}|*</Label>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveMergeField(index)}
                              className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs">Merge Tag Name</Label>
                            <Input
                              value={mapping.mergeTag || ""}
                              onChange={(e) => {
                                const value = e.target.value.toUpperCase().replace(/[^A-Z0-9_:]/g, '');
                                handleMergeFieldChange(index, "mergeTag", value);
                              }}
                              placeholder="FNAME"
                              className="h-9 font-mono"
                            />
                            <p className="text-xs text-muted-foreground">
                              Must match the merge tag in your Mailchimp template
                            </p>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <Label className="text-xs">Lead Field</Label>
                              <Select
                                value={mapping.leadField || ""}
                                onValueChange={(val) =>
                                  handleMergeFieldChange(index, "leadField", val)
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

                            <div className="space-y-1">
                              <Label className="text-xs">Or Expression</Label>
                              <Input
                                value={mapping.expression || ""}
                                onChange={(e) =>
                                  handleMergeFieldChange(index, "expression", e.target.value)
                                }
                                placeholder='{{lead.firstName}} {{lead.lastName}}'
                                className="h-9"
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs">Default Value (optional)</Label>
                            <Input
                              value={mapping.defaultValue || ""}
                              onChange={(e) =>
                                handleMergeFieldChange(index, "defaultValue", e.target.value)
                              }
                              placeholder="Default value if field is empty"
                              className="h-9"
                            />
                          </div>
                        </div>
                      ))}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleAddMergeField}
                        className="w-full"
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Merge Field
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Fixed Footer */}
          <DialogFooter className="px-6 py-4 border-t flex-shrink-0">

            <Button
              variant="outline"
              onClick={() => setTestDialogOpen(true)}
              disabled={loading}
            >
              <Send className="h-4 w-4 mr-2" />
              Test Email
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save"
                )}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Test Email Dialog */}
      <Dialog open={testDialogOpen} onOpenChange={setTestDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Test Email</DialogTitle>
            <DialogDescription>
              Send a test email to verify the campaign configuration
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Email Address <span className="text-destructive">*</span></Label>
              <Input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="test@example.com"
              />
            </div>
            
            <div className="space-y-2">
              <Label>From Email (Optional)</Label>
              <Input
                type="email"
                value={testFromEmail || config.fromMapping?.staticValue || ''}
                onChange={(e) => setTestFromEmail(e.target.value)}
                placeholder={config.fromMapping?.staticValue || "noreply@example.com"}
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to use provider default or configured value
              </p>
            </div>

            {testPreview && (
              <div className="bg-muted p-3 rounded text-xs space-y-2">
                <p className="font-semibold">Email API Fields (will be sent to Mailchimp):</p>
                <div className="space-y-1">
                  {testPreview.to && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">to:</span>
                      <span className="font-medium">{String(testPreview.to)}</span>
                    </div>
                  )}
                  {testPreview.from && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">from:</span>
                      <span className="font-medium">{String(testPreview.from)}</span>
                    </div>
                  )}
                  {testPreview.subject && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">subject:</span>
                      <span className="font-medium">{String(testPreview.subject)}</span>
                    </div>
                  )}
                  {testPreview.mergeFields && Object.keys(testPreview.mergeFields).length > 0 && (
                    <div className="mt-2">
                      <span className="text-muted-foreground">mergeFields:</span>
                      <div className="ml-4 mt-1 space-y-1">
                        {Object.entries(testPreview.mergeFields).map(([key, value]) => (
                          <div key={key} className="flex justify-between">
                            <span className="text-muted-foreground">*|{key}|*:</span>
                            <span className="font-medium">{String(value)}</span>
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
            <Button variant="outline" onClick={() => setTestDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleTest} disabled={testing || !testEmail}>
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
    </>
  );
};

export default EmailCampaignConfigDialog;
