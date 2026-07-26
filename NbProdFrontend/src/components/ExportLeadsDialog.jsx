"use client";
import React, { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Download, Loader2, ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const ExportLeadsDialog = ({ isOpen, onClose, onExport, api, fieldSchema = [], categoryId = null }) => {
  // Ensure fieldSchema is always an array
  const safeFieldSchema = Array.isArray(fieldSchema) ? fieldSchema : [];
  const [exportType, setExportType] = useState("all");
  const [customLimit, setCustomLimit] = useState("100");
  const [isExporting, setIsExporting] = useState(false);
  
  // System fields that are always available
  const systemFields = {
    leadId: { fieldName: 'leadId', displayName: 'Lead ID', section: 'basicInfo' },
    createdAt: { fieldName: 'createdAt', displayName: 'Created At', section: 'leadDetails' },
    updatedAt: { fieldName: 'updatedAt', displayName: 'Updated At', section: 'leadDetails' },
    leadStage: { fieldName: 'leadStage', displayName: 'Lead Stage', section: 'leadDetails' },
    currentStatus: { fieldName: 'currentStatus', displayName: 'Current Status', section: 'leadDetails' },
    finalOutcome: { fieldName: 'finalOutcome', displayName: 'Final Outcome', section: 'leadDetails' },
    attempt: { fieldName: 'attempt', displayName: 'Attempt', section: 'leadDetails' },
    attempts: { fieldName: 'attempts', displayName: 'Attempts', section: 'leadDetails' },
    queueStatus: { fieldName: 'queueStatus', displayName: 'Queue Status', section: 'leadDetails' },
    isDnd: { fieldName: 'isDnd', displayName: 'Do Not Call', section: 'leadDetails' },
  };

  // Organize fields by sections dynamically
  const organizedFields = useMemo(() => {
    const sections = {
      basicInfo: {
        name: "Basic Information",
        fields: []
      },
      customFields: {
        name: "Custom Fields",
        fields: []
      },
      leadDetails: {
        name: "Lead Details",
        fields: []
      },
      callHistory: {
        name: "Call History",
        fields: []
      }
    };

    // Add system basic fields
    if (systemFields.leadId) sections.basicInfo.fields.push(systemFields.leadId);
    
    // Add fields from schema
    safeFieldSchema.forEach(field => {
      const fieldConfig = {
        fieldName: field.fieldName,
        displayName: field.displayName || field.fieldName,
        section: 'customFields'
      };

      // Categorize based on common field names
      if (['firstName', 'lastName', 'email', 'phone', 'mobile'].includes(field.fieldName.toLowerCase())) {
        sections.basicInfo.fields.push(fieldConfig);
      } else if (['category', 'city', 'country', 'leadSource', 'HousingType'].includes(field.fieldName)) {
        sections.leadDetails.fields.push(fieldConfig);
      } else {
        sections.customFields.fields.push(fieldConfig);
      }
    });

    // Add system detail fields
    Object.values(systemFields).forEach(field => {
      if (field.section === 'leadDetails' && !sections.leadDetails.fields.find(f => f.fieldName === field.fieldName)) {
        sections.leadDetails.fields.push(field);
      }
    });

    // Add call history fields
    sections.callHistory.fields = [
      { fieldName: 'includeCallHistory', displayName: 'Include Call History', section: 'callHistory' },
      { fieldName: 'callDuration', displayName: 'Call Duration', section: 'callHistory' },
      { fieldName: 'callStatus', displayName: 'Call Status', section: 'callHistory' },
      { fieldName: 'callOutcome', displayName: 'Call Outcome', section: 'callHistory' },
      { fieldName: 'callTimestamp', displayName: 'Call Timestamp', section: 'callHistory' },
      { fieldName: 'callId', displayName: 'Call ID', section: 'callHistory' },
      { fieldName: 'callSummary', displayName: 'Call Summary', section: 'callHistory' },
    ];

    return sections;
  }, [safeFieldSchema]);

  // Initialize expanded sections
  const [expandedSections, setExpandedSections] = useState(() => {
    const sections = {
      basicInfo: true,
      customFields: true,
      leadDetails: true,
      callHistory: true,
    };
    return sections;
  });

  // Update expanded sections when organizedFields changes
  useEffect(() => {
    if (Object.keys(organizedFields).length > 0) {
      const sections = {};
      Object.keys(organizedFields).forEach(key => {
        sections[key] = expandedSections[key] !== undefined ? expandedSections[key] : true;
      });
      // Only update if there are new sections
      const hasNewSections = Object.keys(sections).some(key => expandedSections[key] === undefined);
      if (hasNewSections) {
        setExpandedSections(prev => ({ ...prev, ...sections }));
      }
    }
  }, [organizedFields]);

  // Initialize selected fields based on visible schema fields
  const initializeSelectedFields = useMemo(() => {
    const fields = {};
    
    // Add all system fields
    Object.keys(systemFields).forEach(key => {
      fields[key] = true;
    });

    // Add all visible schema fields
    safeFieldSchema.forEach(field => {
      if (field && field.fieldName && field.isVisible !== false) {
        fields[field.fieldName] = true;
      }
    });

    // Add call history fields (default to false except includeCallHistory)
    fields.includeCallHistory = true;
    fields.callDuration = true;
    fields.callStatus = true;
    fields.callOutcome = true;
    fields.callTimestamp = false;
    fields.callId = false;
    fields.callSummary = false;

    return fields;
  }, [safeFieldSchema]);

  const [selectedFields, setSelectedFields] = useState(initializeSelectedFields);

  // Update selected fields when schema changes
  useEffect(() => {
    if (isOpen && safeFieldSchema.length > 0) {
      setSelectedFields(initializeSelectedFields);
    }
  }, [safeFieldSchema, isOpen, initializeSelectedFields]);

  // Predefined export templates
  const exportTemplates = useMemo(() => {
    const basicFields = {
      leadId: true,
      createdAt: true,
    };
    
    // Add common basic fields if they exist in schema
    safeFieldSchema.forEach(field => {
      if (field && field.fieldName) {
        const fieldName = field.fieldName.toLowerCase();
        if (['firstname', 'lastname', 'email', 'phone', 'mobile'].includes(fieldName)) {
          basicFields[field.fieldName] = true;
        }
      }
    });
    basicFields.category = true;
    basicFields.leadStage = true;
    basicFields.finalOutcome = true;
    basicFields.includeCallHistory = false;

    return {
      basic: {
        name: "Basic Export",
        description: "Essential lead information only",
        fields: basicFields
      },
      detailed: {
        name: "Detailed Export",
        description: "Complete lead information with call history",
        fields: initializeSelectedFields
      },
      custom: {
        name: "Custom Export",
        description: "Select your own fields",
        fields: selectedFields
      }
    };
  }, [safeFieldSchema, selectedFields, initializeSelectedFields]);

  const [selectedTemplate, setSelectedTemplate] = useState("detailed");

  const handleTemplateChange = (template) => {
    setSelectedTemplate(template);
    if (template !== "custom") {
      setSelectedFields(exportTemplates[template].fields);
    }
  };

  const handleFieldToggle = (field) => {
    setSelectedFields(prev => ({
      ...prev,
      [field]: !prev[field]
    }));
    if (selectedTemplate !== "custom") {
      setSelectedTemplate("custom");
    }
  };

  const handleSectionToggle = (section) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  const handleSelectAllInSection = (section, value) => {
    const sectionFields = organizedFields[section]?.fields || [];
    
    setSelectedFields(prev => {
      const updated = { ...prev };
      sectionFields.forEach(field => {
        updated[field.fieldName] = value;
      });
      return updated;
    });
    
    if (selectedTemplate !== "custom") {
      setSelectedTemplate("custom");
    }
  };

  const handleExport = async () => {
    try {
      setIsExporting(true);
      
      // Validate selected fields
      if (!selectedFields || Object.keys(selectedFields).length === 0) {
        toast.error("Please select at least one field to export");
        setIsExporting(false);
        return;
      }

      // Filter out undefined/null values from selectedFields
      const cleanedSelectedFields = {};
      Object.entries(selectedFields).forEach(([key, value]) => {
        if (value === true) {
          cleanedSelectedFields[key] = true;
        }
      });

      if (Object.keys(cleanedSelectedFields).length === 0) {
        toast.error("Please select at least one field to export");
        setIsExporting(false);
        return;
      }
      
      const payload = {
        limit: exportType === "custom" ? customLimit : "all",
        selectedFields: cleanedSelectedFields,
        categoryId: categoryId, // Include categoryId for filtering
      };

      const response = await api.post("/lead/export", payload, {
        responseType: "blob",
      });

      // Check if response is JSON (error case - "No leads found")
      // Small blob size (< 1000 bytes) likely indicates JSON error response
      const contentType = response.headers['content-type'] || '';
      if (contentType.includes('application/json') || response.data.size < 1000) {
        // Parse the blob as text to get JSON error message
        const text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsText(response.data);
        });
        
        try {
          const errorData = JSON.parse(text);
          if (!errorData.success) {
            toast.error(errorData.message || "No leads found to export");
            setIsExporting(false);
            return;
          }
        } catch (e) {
          // Not JSON, continue with blob handling
        }
      }

      // Create download link for Excel file
      const blob = new Blob([response.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      
      // Extract filename from response headers or use default
      const contentDisposition = response.headers["content-disposition"];
      let filename = "leads_export.xlsx";
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename="(.+)"/);
        if (filenameMatch) {
          filename = filenameMatch[1];
        }
      }
      
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast.success("Leads exported successfully!");
      onClose();
    } catch (error) {
      console.error("Export error:", error);
      toast.error(error.response?.data?.message || "Error exporting leads");
    } finally {
      setIsExporting(false);
    }
  };

  const handleClose = () => {
    if (!isExporting) {
      setExportType("all");
      setCustomLimit("100");
      setSelectedTemplate("detailed");
      setSelectedFields(initializeSelectedFields);
      const sections = {};
      Object.keys(organizedFields).forEach(key => {
        sections[key] = true;
      });
      setExpandedSections(sections);
      onClose();
    }
  };

  const getSelectedFieldsCount = () => {
    if (!selectedFields) return 0;
    return Object.values(selectedFields).filter(Boolean).length;
  };

  const getSectionSelectedCount = (section) => {
    const sectionFields = organizedFields[section]?.fields || [];
    if (sectionFields.length === 0) return 0;
    return sectionFields.filter(field => field && field.fieldName && selectedFields[field.fieldName]).length;
  };

  const isSectionAllSelected = (section) => {
    const sectionFields = organizedFields[section]?.fields || [];
    if (sectionFields.length === 0) return false;
    return sectionFields.every(field => field && field.fieldName && selectedFields[field.fieldName]);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="max-w-3xl max-h-[95vh] p-0 flex flex-col">
        {/* Fixed Header */}
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border flex-shrink-0">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold text-foreground">
            <Download className="h-5 w-5 text-primary" />
            Export Leads
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground mt-1.5">
            Choose how many leads to export and select the data fields to include.
          </DialogDescription>
        </DialogHeader>
        
        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="space-y-6">
            {/* Export Templates */}
            <div className="space-y-3">
              <Label className="text-base font-semibold text-foreground">Export Template</Label>
              <RadioGroup value={selectedTemplate} onValueChange={handleTemplateChange} className="space-y-3">
                {Object.entries(exportTemplates).map(([key, template]) => (
                  <div key={key} className="flex items-start space-x-3 p-3 border border-border rounded-lg hover:border-primary/50 transition-colors cursor-pointer">
                    <RadioGroupItem value={key} id={key} className="mt-0.5" />
                    <Label htmlFor={key} className="flex-1 cursor-pointer">
                      <div className="font-semibold text-foreground">{template.name}</div>
                      <div className="text-sm text-muted-foreground mt-0.5">{template.description}</div>
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

            {/* Number of Leads */}
            <div className="space-y-3">
              <Label className="text-base font-semibold text-foreground">Number of Leads</Label>
              <RadioGroup value={exportType} onValueChange={setExportType} className="space-y-2">
                <div className="flex items-center space-x-3 p-3 border border-border rounded-lg hover:border-primary/50 transition-colors cursor-pointer">
                  <RadioGroupItem value="all" id="all" />
                  <Label htmlFor="all" className="cursor-pointer font-medium text-foreground">All leads</Label>
                </div>
                <div className="flex items-center space-x-3 p-3 border border-border rounded-lg hover:border-primary/50 transition-colors cursor-pointer">
                  <RadioGroupItem value="custom" id="custom" />
                  <Label htmlFor="custom" className="cursor-pointer font-medium text-foreground">Custom number</Label>
                </div>
              </RadioGroup>
              
              {exportType === "custom" && (
                <div className="ml-6 mt-2">
                  <Label htmlFor="customLimit" className="text-sm font-medium text-foreground mb-2 block">
                    Number of leads to export
                  </Label>
                  <Input
                    id="customLimit"
                    type="number"
                    min="1"
                    max="10000"
                    value={customLimit}
                    onChange={(e) => setCustomLimit(e.target.value)}
                    className="h-10 max-w-[200px]"
                    placeholder="Enter number (1-10000)"
                  />
                </div>
              )}
            </div>

            {/* Field Selection */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label className="text-base font-semibold text-foreground">Data Fields</Label>
                <div className="text-sm font-medium text-primary">
                  {getSelectedFieldsCount()} fields selected
                </div>
              </div>

              {/* Render sections dynamically */}
              {organizedFields && Object.entries(organizedFields).map(([sectionKey, section]) => {
                if (!section || !section.fields || section.fields.length === 0) return null;
                const isExpanded = expandedSections[sectionKey] !== undefined ? expandedSections[sectionKey] : true;
                
                return (
                  <Collapsible 
                    key={sectionKey} 
                    open={isExpanded} 
                    onOpenChange={() => handleSectionToggle(sectionKey)}
                  >
                    <CollapsibleTrigger asChild>
                      <div className="flex items-center justify-between w-full p-3 border border-border rounded-lg hover:border-primary/50 transition-colors cursor-pointer bg-card">
                        <div className="flex items-center gap-3">
                          {isExpanded ? (
                            <ChevronDown className="h-5 w-5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-5 w-5 text-muted-foreground" />
                          )}
                          <span className="font-semibold text-foreground">{section.name || sectionKey}</span>
                          <span className="text-xs px-2 py-1 bg-muted text-muted-foreground rounded-md">
                            {getSectionSelectedCount(sectionKey)}/{section.fields.length}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={isSectionAllSelected(sectionKey)}
                            onCheckedChange={(checked) => handleSelectAllInSection(sectionKey, checked)}
                            className="border-border"
                            onClick={(e) => e.stopPropagation()}
                          />
                          <span className="text-sm font-medium text-muted-foreground">Select All</span>
                        </div>
                      </div>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="mt-2 ml-2 space-y-2">
                      <div className="grid grid-cols-2 gap-3 p-3 bg-muted/40 rounded-lg">
                        {section.fields.map((field) => {
                          if (!field || !field.fieldName) return null;
                          const isCallHistoryField = sectionKey === 'callHistory' && field.fieldName !== 'includeCallHistory';
                          const isDisabled = isCallHistoryField && !selectedFields.includeCallHistory;
                          
                          return (
                            <div key={field.fieldName} className="flex items-center space-x-2">
                              <Checkbox
                                id={field.fieldName}
                                checked={selectedFields[field.fieldName] || false}
                                onCheckedChange={() => handleFieldToggle(field.fieldName)}
                                disabled={isDisabled}
                                className="border-border"
                              />
                              <Label 
                                htmlFor={field.fieldName} 
                                className={`text-sm cursor-pointer ${isDisabled ? 'text-muted-foreground' : 'text-foreground'}`}
                              >
                                {field.displayName || field.fieldName}
                              </Label>
                            </div>
                          );
                        })}
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                );
              })}
            </div>

            {/* Export Summary */}
            <div className="bg-muted/40 border border-border rounded-xl p-4">
              <h4 className="font-semibold text-foreground mb-3">Export Summary</h4>
              <div className="text-sm text-foreground space-y-1.5">
                <div>• {exportType === "all" ? "All leads" : `${customLimit} leads`} will be exported</div>
                <div>• {getSelectedFieldsCount()} fields selected for export</div>
                {selectedFields.includeCallHistory && (
                  <div>• Call history will be included with selected fields</div>
                )}
                <div>• File will be downloaded as Excel (.xlsx) format</div>
              </div>
            </div>
          </div>
        </div>

        {/* Fixed Footer */}
        <div className="px-6 py-4 border-t border-border flex justify-end gap-3 flex-shrink-0">
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={isExporting}
            className="px-6 h-10"
          >
            Cancel
          </Button>
          <Button
            onClick={handleExport}
            disabled={isExporting || (exportType === "custom" && (!customLimit || customLimit < 1)) || getSelectedFieldsCount() === 0}
            className="bg-primary text-primary-foreground hover:bg-primary/90 px-6 h-10 shadow-md disabled:opacity-50"
          >
            {isExporting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Exporting...
              </>
            ) : (
              <>
                <Download className="mr-2 h-4 w-4" />
                Export Leads ({getSelectedFieldsCount()} fields)
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ExportLeadsDialog;
