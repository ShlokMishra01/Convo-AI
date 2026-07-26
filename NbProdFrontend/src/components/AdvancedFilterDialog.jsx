"use client";
import React from "react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, Filter } from "lucide-react";
import { format } from "date-fns";

export default function AdvancedFilterDialog({
  isOpen,
  onClose,
  filterInputs,
  onFilterChange,
  onApply,
  onReset,
  fieldSchema = [],
  outcomeOptions = [],
  distinctSubStages = [],
}) {
  // Get filterable fields
  const getFilterableFields = () => {
    const baseFields = [];
    
    // Core fields
    const firstNameField = fieldSchema.find(f => f.fieldName === 'firstName');
    const lastNameField = fieldSchema.find(f => f.fieldName === 'lastName');
    const emailField = fieldSchema.find(f => f.fieldName === 'email');
    const phoneField = fieldSchema.find(f => f.fieldName === 'phone');
    const currentStatusField = fieldSchema.find(f => f.fieldName === 'currentStatus');
    const leadSourceField = fieldSchema.find(f => f.fieldName === 'leadSource');
    const housingTypeField = fieldSchema.find(f => f.fieldName === 'HousingType');
    
    if (firstNameField?.isVisible !== false) {
      baseFields.push({ fieldName: 'firstName', displayName: 'First Name', fieldType: 'text' });
    }
    if (lastNameField?.isVisible !== false) {
      baseFields.push({ fieldName: 'lastName', displayName: 'Last Name', fieldType: 'text' });
    }
    if (emailField?.isVisible !== false) {
      baseFields.push({ fieldName: 'email', displayName: 'Email', fieldType: 'email' });
    }
    if (phoneField?.isVisible !== false) {
      baseFields.push({ fieldName: 'mobile', displayName: 'Mobile', fieldType: 'phone' });
    }
    if (currentStatusField?.isVisible !== false) {
      // Use distinct subStage values from the database (dynamic, not hardcoded)
      baseFields.push({ 
        fieldName: 'currentStatus', 
        displayName: 'Current Status', 
        fieldType: distinctSubStages.length > 0 ? 'select' : 'text',
        options: distinctSubStages
      });
    }
    if (leadSourceField?.isVisible !== false) {
      baseFields.push({ fieldName: 'leadSource', displayName: 'Lead Source', fieldType: 'text' });
    }
    if (housingTypeField?.isVisible !== false) {
      baseFields.push({ 
        fieldName: 'HousingType', 
        displayName: 'Housing Type', 
        fieldType: housingTypeField?.fieldType === 'select' ? 'select' : 'text',
        options: housingTypeField?.options || []
      });
    }
    
    // Add other custom fields from schema
    const customFields = fieldSchema.filter(f => 
      !['leadStage', 'finalOutcome', 'attempt', 'firstName', 'lastName', 'email', 'phone', 
        'currentStatus', 'leadSource', 'HousingType'].includes(f.fieldName) &&
      f.isVisible !== false
    );
    baseFields.push(...customFields);
    
    return baseFields;
  };

  const filterableFields = getFilterableFields();

  const renderFieldInput = (field) => {
    const fieldKey = field.fieldName;
    const fieldValue = filterInputs[fieldKey] || "";

    if (field.fieldType === 'date' || field.fieldType === 'datetime') {
      return (
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className="w-full justify-start text-left font-normal">
              <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
              {fieldValue
                ? format(new Date(fieldValue), "MMM dd, yyyy")
                : `Select ${field.displayName || fieldKey}`}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={fieldValue ? new Date(fieldValue) : undefined}
              onSelect={(date) => onFilterChange(fieldKey, date ? format(date, "yyyy-MM-dd") : "")}
              initialFocus
            />
          </PopoverContent>
        </Popover>
      );
    }

    if (field.fieldType === 'select' && field.options && field.options.length > 0) {
      return (
        <Select
          value={fieldValue || ""}
          onValueChange={(v) => onFilterChange(fieldKey, v === "all" ? "" : v)}
        >
          <SelectTrigger>
            <SelectValue placeholder={`Select ${field.displayName || fieldKey}`} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All {field.displayName || fieldKey}</SelectItem>
            {field.options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    // Default to text input
    return (
      <Input
        placeholder={`Enter ${field.displayName || fieldKey}`}
        value={fieldValue}
        onChange={(e) => onFilterChange(fieldKey, e.target.value)}
        type={field.fieldType === 'email' ? 'email' : field.fieldType === 'number' ? 'number' : 'text'}
      />
    );
  };

  const handleApply = () => {
    onApply();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0">
        {/* Fixed Header */}
        <DialogHeader className="px-6 pt-6 pb-4 border-b flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Advanced Filters
          </DialogTitle>
          <DialogDescription>
            Filter leads by any field. Leave fields empty to ignore them.
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="space-y-6">
          {/* Basic Filters */}
          <div>
            <h3 className="text-sm font-semibold mb-3 text-foreground">Basic Filters</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="search">Search</Label>
                <Input
                  id="search"
                  placeholder="Search by name or ID"
                  value={filterInputs.search || ""}
                  onChange={(e) => onFilterChange("search", e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="city">City</Label>
                <Input
                  id="city"
                  placeholder="Filter by city"
                  value={filterInputs.city || ""}
                  onChange={(e) => onFilterChange("city", e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Contact Fields */}
          {filterableFields.filter(f => ['firstName', 'lastName', 'email', 'mobile'].includes(f.fieldName)).length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-3 text-foreground">Contact Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filterableFields
                  .filter(f => ['firstName', 'lastName', 'email', 'mobile'].includes(f.fieldName))
                  .map((field) => (
                    <div key={field.fieldName}>
                      <Label htmlFor={field.fieldName}>{field.displayName}</Label>
                      {renderFieldInput(field)}
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Status & Stage Fields */}
          <div>
            <h3 className="text-sm font-semibold mb-3 text-foreground">Status & Stage</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="leadStage">Lead Stage</Label>
                <Select
                  value={filterInputs.leadStage || ""}
                  onValueChange={(v) => onFilterChange("leadStage", v === "all" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="All stages" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All stages</SelectItem>
                    <SelectItem value="New">New</SelectItem>
                    <SelectItem value="Assigned">Assigned</SelectItem>
                    <SelectItem value="processing">Processing</SelectItem>
                    <SelectItem value="DND">Do Not Call</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="finalOutcome">Final Outcome</Label>
                <Select
                  value={filterInputs.finalOutcome || ""}
                  onValueChange={(v) => onFilterChange("finalOutcome", v === "all" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="All outcomes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All outcomes</SelectItem>
                    {outcomeOptions.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {filterableFields
                .filter(f => ['currentStatus'].includes(f.fieldName))
                .map((field) => (
                  <div key={field.fieldName}>
                    <Label htmlFor={field.fieldName}>{field.displayName}</Label>
                    {renderFieldInput(field)}
                  </div>
                ))}
            </div>
          </div>

          {/* Date Range */}
          <div>
            <h3 className="text-sm font-semibold mb-3 text-foreground">Date Range</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="dateFrom">From Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className="w-full justify-start text-left font-normal">
                      <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
                      {filterInputs.dateFrom
                        ? format(new Date(filterInputs.dateFrom), "MMM dd, yyyy")
                        : "Select from date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={filterInputs.dateFrom ? new Date(filterInputs.dateFrom) : undefined}
                      onSelect={(date) => onFilterChange("dateFrom", date ? format(date, "yyyy-MM-dd") : "")}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
              <div>
                <Label htmlFor="dateTo">To Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className="w-full justify-start text-left font-normal">
                      <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
                      {filterInputs.dateTo
                        ? format(new Date(filterInputs.dateTo), "MMM dd, yyyy")
                        : "Select to date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={filterInputs.dateTo ? new Date(filterInputs.dateTo) : undefined}
                      onSelect={(date) => onFilterChange("dateTo", date ? format(date, "yyyy-MM-dd") : "")}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </div>

          {/* Custom Fields */}
          {filterableFields.filter(f => 
            !['firstName', 'lastName', 'email', 'mobile', 'currentStatus', 'leadSource', 'HousingType'].includes(f.fieldName)
          ).length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-3 text-foreground">Custom Fields</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filterableFields
                  .filter(f => !['firstName', 'lastName', 'email', 'mobile', 'currentStatus', 'leadSource', 'HousingType'].includes(f.fieldName))
                  .map((field) => (
                    <div key={field.fieldName}>
                      <Label htmlFor={field.fieldName}>{field.displayName}</Label>
                      {renderFieldInput(field)}
                    </div>
                  ))}
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Fixed Footer */}
        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t flex-shrink-0">
          <Button variant="outline" onClick={onReset}>
            Reset
          </Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleApply} className="bg-primary text-primary-foreground hover:bg-primary/90">
            Apply Filters
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
