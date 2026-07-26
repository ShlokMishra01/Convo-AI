"use client";
import React, { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Save, Loader2 } from "lucide-react";

const CalendarTemplateDialog = ({ provider, template, open, onOpenChange, onSuccess }) => {
  const api = useApi();
  const { activeUserId, activeAgencyId } = useAuthStore();
  const queryClient = useQueryClient();

  // Debug logging
  useEffect(() => {
    console.log("CalendarTemplateDialog render", {
      open,
      provider: provider ? { _id: provider._id, type: provider.type, displayName: provider.displayName } : null,
      template: template ? { _id: template._id, templateName: template.templateName } : null,
      providerExists: !!provider,
      providerType: provider?.type,
      willShow: open && !!provider && provider.type === "calendar"
    });
  }, [open, provider, template]);

  const [formData, setFormData] = useState({
    templateName: "",
    description: "",
    categoryId: "",
    title: "Meeting with {{lead.firstName}}",
    eventDescription: "",
    durationMinutes: 60,
    startTimeField: "call_later_datetime",
    startTimeTemplate: "",
    sendMeetingLink: true,
    isInternalBooking: false,
    attendeeEmailSource: "{{lead.email}}",
    eventKeyword: "[BOOKING]"
  });

  // Fetch categories
  const { data: categoriesData, isLoading: isLoadingCategories } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId],
    queryFn: async () => {
      const res = await api.get("/category/get-categories");
      return res.data;
    },
    enabled: open && !!provider,
  });

  const categories = categoriesData?.categories || [];

  // Fetch lead schema for selected category
  const { data: fieldSchemaData } = useQuery({
    queryKey: ["categoryFieldSchema", formData.categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      if (!formData.categoryId) return null;
      try {
        const res = await api.get(`/api/field-schema/category/${formData.categoryId}`);
        return res.data;
      } catch (error) {
        return null;
      }
    },
    enabled: !!formData.categoryId && open && !!provider,
  });

  // Fetch structured data schema for selected category
  const { data: structuredDataSchemaData } = useQuery({
    queryKey: ["structuredDataSchema", formData.categoryId, activeUserId, activeAgencyId],
    queryFn: async () => {
      if (!formData.categoryId) return null;
      try {
        const res = await api.get(`/api/structured-data-schema/category/${formData.categoryId}`);
        return res.data;
      } catch (error) {
        return null;
      }
    },
    enabled: !!formData.categoryId && open && !!provider,
  });

  // Build lead fields from schema
  const leadFields = useMemo(() => {
    if (fieldSchemaData?.schema) {
      return fieldSchemaData.schema.map((f) => ({
        value: f.fieldName,
        label: f.displayName || f.fieldName,
        fieldType: f.fieldType,
      }));
    }
    return [];
  }, [fieldSchemaData]);

  const structuredDataFields = structuredDataSchemaData?.schema?.fields || [];
  
  // Filter datetime fields from lead schema
  const leadDateTimeFields = useMemo(() => {
    return leadFields.filter(f => 
      ['datetime', 'date', 'time', 'timestamp'].includes(f.fieldType?.toLowerCase())
    ).map(f => ({
      fieldName: f.value,
      displayName: f.label,
      dataType: f.fieldType,
      source: 'lead'
    }));
  }, [leadFields]);

  // Filter datetime fields from structured data (for reference)
  const structuredDateTimeFields = useMemo(() => {
    return structuredDataFields.filter(f => 
      ['datetime', 'date', 'time'].includes(f.dataType)
    ).map(f => ({
      ...f,
      source: 'structuredData'
    }));
  }, [structuredDataFields]);

  // All structured data fields (not just datetime) - user can select any field
  const allStructuredDataFields = useMemo(() => {
    return structuredDataFields.map(f => ({
      ...f,
      source: 'structuredData'
    }));
  }, [structuredDataFields]);

  // Combine all fields for Start Time Field dropdown (lead datetime + all structured data)
  const allDateTimeFields = useMemo(() => {
    return [...leadDateTimeFields, ...allStructuredDataFields];
  }, [leadDateTimeFields, allStructuredDataFields]);

  // Variable selector component
  const VariableSelector = ({ value, onChange, placeholder, fieldName }) => {
    const [showDropdown, setShowDropdown] = useState(false);
    const [inputValue, setInputValue] = useState(value || "");

    useEffect(() => {
      setInputValue(value || "");
    }, [value]);

    const insertVariable = (variable) => {
      const newValue = inputValue + (inputValue && !inputValue.endsWith(" ") ? " " : "") + variable;
      setInputValue(newValue);
      onChange(newValue);
      setShowDropdown(false);
    };

    return (
      <div className="relative">
        <div className="flex gap-2">
          <Input
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              onChange(e.target.value);
            }}
            placeholder={placeholder}
            onFocus={() => setShowDropdown(true)}
            onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
          />
          <Select
            value=""
            onValueChange={(variable) => insertVariable(variable)}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Insert variable" />
            </SelectTrigger>
            <SelectContent>
              <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">Lead Fields</div>
              {leadFields.length > 0 ? (
                leadFields.map((field) => (
                  <SelectItem key={`lead.${field.value}`} value={`{{lead.${field.value}}}`}>
                    {field.label} ({`{{lead.${field.value}}}`})
                  </SelectItem>
                ))
              ) : (
                <div className="px-2 py-1 text-xs text-muted-foreground">No lead fields available</div>
              )}
              <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground mt-2">Structured Data</div>
              {structuredDataFields.length > 0 ? (
                structuredDataFields.map((field) => (
                  <SelectItem key={`structured.${field.fieldName}`} value={`{{context.structuredData.${field.fieldName}}}`}>
                    {field.displayName} ({`{{context.structuredData.${field.fieldName}}}`})
                  </SelectItem>
                ))
              ) : (
                <div className="px-2 py-1 text-xs text-muted-foreground">No structured data fields available</div>
              )}
            </SelectContent>
          </Select>
        </div>
      </div>
    );
  };

  // Update form when template is provided (edit mode)
  useEffect(() => {
    if (template) {
      setFormData({
        templateName: template.templateName || "",
        description: template.description || "",
        categoryId: template.categoryId?._id || template.categoryId || "",
        title: template.title || "Meeting with {{lead.firstName}}",
        eventDescription: template.eventDescription || "",
        durationMinutes: template.durationMinutes || 60,
        startTimeField: template.startTimeField || "call_later_datetime",
        startTimeTemplate: template.startTimeTemplate || `{{context.structuredData.${template.startTimeField || 'call_later_datetime'}}}`,
        sendMeetingLink: template.sendMeetingLink !== undefined ? template.sendMeetingLink : true,
        isInternalBooking: template.isInternalBooking || false,
        attendeeEmailSource: template.attendeeEmailSource || "{{lead.email}}",
        eventKeyword: template.eventKeyword || "[BOOKING]"
      });
    } else {
      // Reset form for new template
      setFormData({
        templateName: "",
        description: "",
        categoryId: "",
        title: "Meeting with {{lead.firstName}}",
        eventDescription: "",
        durationMinutes: 60,
        startTimeField: "call_later_datetime",
        startTimeTemplate: "",
        sendMeetingLink: true,
        isInternalBooking: false,
        attendeeEmailSource: "{{lead.email}}",
        eventKeyword: "[BOOKING]"
      });
    }
  }, [template, open]);

  // Update startTimeTemplate when startTimeField changes
  useEffect(() => {
    if (formData.startTimeField && !formData.startTimeTemplate) {
      const template = formData.startTimeField.startsWith('lead.') 
        ? `{{${formData.startTimeField}}}`
        : `{{context.structuredData.${formData.startTimeField}}}`;
      setFormData(prev => ({
        ...prev,
        startTimeTemplate: template
      }));
    }
  }, [formData.startTimeField]);

  // Save mutation
  const saveMutation = useMutation({
    mutationFn: async (data) => {
      if (!provider?._id) {
        throw new Error("Provider is required");
      }
      if (template) {
        const res = await api.put(`/api/calendar-templates/${template._id}`, data);
        return res.data;
      } else {
        const res = await api.post("/api/calendar-templates", {
          ...data,
          providerId: provider._id
        });
        return res.data;
      }
    },
    onSuccess: () => {
      toast.success(template ? "Template updated successfully" : "Template created successfully");
      queryClient.invalidateQueries(["calendarTemplates"]);
      onSuccess?.();
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to save template");
    }
  });

  const handleSave = () => {
    if (!provider) {
      toast.error("Provider is required");
      return;
    }
    
    if (!formData.templateName || !formData.categoryId || !formData.title) {
      toast.error("Template name, voice agent, and title are required");
      return;
    }

    saveMutation.mutate({
      ...formData,
      startTimeTemplate: formData.startTimeTemplate || `{{context.structuredData.${formData.startTimeField}}}`
    });
  };

  // Always render Dialog, but only show content if provider exists and is calendar type
  const shouldShow = open && (!!provider ? provider.type === "calendar" : false);

  // Debug: Log when shouldShow changes
  useEffect(() => {
    if (open) {
      console.log("CalendarTemplateDialog shouldShow check", {
        open,
        hasProvider: !!provider,
        providerType: provider?.type,
        shouldShow
      });
    }
  }, [open, provider, shouldShow]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{template ? "Edit Template" : "Create Calendar Template"}</DialogTitle>
          <DialogDescription>
            Create a reusable template for calendar events in workflows
          </DialogDescription>
        </DialogHeader>

        {!provider || provider.type !== "calendar" ? (
          <div className="py-8 text-center text-muted-foreground">
            <p>No calendar provider selected. Please select a calendar provider first.</p>
          </div>
        ) : (
          <div className="space-y-6 py-4">
          {/* Basic Info */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Template Name *</Label>
                <Input
                  value={formData.templateName}
                  onChange={(e) => setFormData(prev => ({ ...prev, templateName: e.target.value }))}
                  placeholder="e.g., Restaurant Booking"
                />
              </div>
              <div className="space-y-2">
                <Label>Voice Agent *</Label>
                <Select
                  value={formData.categoryId}
                  onValueChange={(value) => setFormData(prev => ({ ...prev, categoryId: value }))}
                  disabled={isLoadingCategories}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={isLoadingCategories ? "Loading voice agents..." : "Select voice agent"} />
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingCategories ? (
                      <div className="px-2 py-1.5 text-sm text-muted-foreground flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading categories...
                      </div>
                    ) : categories.length === 0 ? (
                      <div className="px-2 py-1.5 text-sm text-muted-foreground">No voice agents available</div>
                    ) : (
                      categories.map((category) => (
                        <SelectItem key={category._id} value={category._id}>
                          {category.category}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Description</Label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Brief description of this template"
              />
            </div>
          </div>

          {/* Event Configuration */}
          <div className="space-y-4 border-t pt-4">
            <h3 className="font-semibold text-sm">Event Configuration</h3>
            
            <div className="space-y-2">
              <Label>Event Title *</Label>
              <VariableSelector
                value={formData.title}
                onChange={(value) => setFormData(prev => ({ ...prev, title: value }))}
                placeholder="Meeting with {{lead.firstName}}"
                fieldName="title"
              />
              <p className="text-xs text-muted-foreground">
                Select variables from lead fields or structured data
              </p>
            </div>

            <div className="space-y-2">
              <Label>Event Keyword/Tag</Label>
              <Input
                value={formData.eventKeyword}
                onChange={(e) => setFormData(prev => ({ ...prev, eventKeyword: e.target.value }))}
                placeholder="[BOOKING]"
              />
              <p className="text-xs text-muted-foreground">
                This keyword will be prefixed to event titles (e.g., "[BOOKING] Meeting with John"). 
                Use this to filter booking events in Google Calendar. Leave empty to disable.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Event Description</Label>
              <VariableSelector
                value={formData.eventDescription}
                onChange={(value) => setFormData(prev => ({ ...prev, eventDescription: value }))}
                placeholder="Event description..."
                fieldName="eventDescription"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Duration (minutes) *</Label>
                <Input
                  type="number"
                  value={formData.durationMinutes}
                  onChange={(e) => setFormData(prev => ({ ...prev, durationMinutes: parseInt(e.target.value) || 60 }))}
                  min={1}
                />
              </div>
              <div className="space-y-2">
                <Label>Start Time Field *</Label>
                {allDateTimeFields.length > 0 ? (
                  <Select
                    value={formData.startTimeField}
                    onValueChange={(value) => {
                      const selectedField = allDateTimeFields.find(f => {
                        if (f.source === 'lead') {
                          return `lead.${f.fieldName}` === value;
                        } else {
                          return f.fieldName === value;
                        }
                      });
                      const template = selectedField?.source === 'lead' 
                        ? `{{lead.${selectedField.fieldName}}}`
                        : `{{context.structuredData.${selectedField.fieldName}}}`;
                      setFormData(prev => ({ 
                        ...prev, 
                        startTimeField: selectedField?.source === 'lead' ? `lead.${selectedField.fieldName}` : selectedField.fieldName,
                        startTimeTemplate: template
                      }));
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {leadDateTimeFields.length > 0 && (
                        <>
                          <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">Lead Fields</div>
                          {leadDateTimeFields.map((field) => (
                            <SelectItem key={`lead.${field.fieldName}`} value={`lead.${field.fieldName}`}>
                              {field.displayName} ({field.fieldName})
                            </SelectItem>
                          ))}
                        </>
                      )}
                      {allStructuredDataFields.length > 0 && (
                        <>
                          {leadDateTimeFields.length > 0 && (
                            <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground mt-2">Structured Data</div>
                          )}
                          {allStructuredDataFields.map((field) => {
                            const isDateTime = ['datetime', 'date', 'time'].includes(field.dataType);
                            return (
                              <SelectItem key={field.fieldName} value={field.fieldName}>
                                <div className="flex items-center gap-2">
                                  <span>{field.displayName} ({field.fieldName})</span>
                                  {isDateTime && (
                                    <span className="text-xs text-muted-foreground">• datetime</span>
                                  )}
                                </div>
                              </SelectItem>
                            );
                          })}
                        </>
                      )}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={formData.startTimeField}
                    onChange={(e) => setFormData(prev => ({ 
                      ...prev, 
                      startTimeField: e.target.value,
                      startTimeTemplate: e.target.value.startsWith('lead.') 
                        ? `{{${e.target.value}}}`
                        : `{{context.structuredData.${e.target.value}}}`
                    }))}
                    placeholder="reservation_time or lead.fieldName"
                  />
                )}
                {!formData.categoryId && (
                  <p className="text-xs text-muted-foreground">Select a voice agent to see available fields</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Start Time Template</Label>
              <VariableSelector
                value={formData.startTimeTemplate || (formData.startTimeField?.startsWith('lead.') 
                  ? `{{${formData.startTimeField}}}`
                  : `{{context.structuredData.${formData.startTimeField}}}`)}
                onChange={(value) => setFormData(prev => ({ ...prev, startTimeTemplate: value }))}
                placeholder={formData.startTimeField?.startsWith('lead.') 
                  ? `{{${formData.startTimeField}}}`
                  : `{{context.structuredData.${formData.startTimeField}}}`}
                fieldName="startTimeTemplate"
              />
              <p className="text-xs text-muted-foreground">
                Select variable from lead fields or structured data (auto-generated from Start Time Field selection)
              </p>
            </div>
          </div>

          {/* Meeting & Booking Settings */}
          <div className="space-y-4 border-t pt-4">
            <h3 className="font-semibold text-sm">Meeting & Booking Settings</h3>

            <div className="flex items-center space-x-2">
              <Checkbox
                id="sendMeetingLink"
                checked={formData.sendMeetingLink}
                onCheckedChange={(checked) => setFormData(prev => ({ ...prev, sendMeetingLink: checked }))}
              />
              <Label htmlFor="sendMeetingLink" className="cursor-pointer">
                Send Google Meet Link
              </Label>
            </div>

            <div className="space-y-3">
              <Label>Booking Type</Label>
              <RadioGroup
                value={formData.isInternalBooking ? "internal" : "external"}
                onValueChange={(value) => setFormData(prev => ({ ...prev, isInternalBooking: value === "internal" }))}
              >
                <div className="flex items-start space-x-2 py-2">
                  <RadioGroupItem value="internal" id="internal" className="mt-1" />
                  <Label htmlFor="internal" className="flex-1 cursor-pointer">
                    <div className="font-medium">Internal</div>
                    <div className="text-xs text-muted-foreground">
                      Calendar entry only - no meeting link, no attendee email (e.g., restaurant reservations)
                    </div>
                  </Label>
                </div>
                <div className="flex items-start space-x-2 py-2">
                  <RadioGroupItem value="external" id="external" className="mt-1" />
                  <Label htmlFor="external" className="flex-1 cursor-pointer">
                    <div className="font-medium">External</div>
                    <div className="text-xs text-muted-foreground">
                      Send meeting link and attendee email (e.g., business meetings)
                    </div>
                  </Label>
                </div>
              </RadioGroup>
            </div>

            {!formData.isInternalBooking && (
              <div className="space-y-2">
                <Label>Attendee Email Source</Label>
                <VariableSelector
                  value={formData.attendeeEmailSource}
                  onChange={(value) => setFormData(prev => ({ ...prev, attendeeEmailSource: value }))}
                  placeholder="{{lead.email}}"
                  fieldName="attendeeEmailSource"
                />
                <p className="text-xs text-muted-foreground">
                  Select email field from lead fields or structured data
                </p>
              </div>
            )}
          </div>
        </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {provider && provider.type === "calendar" && (
            <Button onClick={handleSave} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                {template ? "Update Template" : "Create Template"}
              </>
            )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CalendarTemplateDialog;
