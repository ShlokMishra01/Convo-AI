"use client"
import React, { useState, useEffect } from "react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { X, Plus, Trash2, Filter } from "lucide-react"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { CalendarIcon } from "lucide-react"
import { format } from "date-fns"
import { toast } from "sonner"

const filterOperators = {
  text: ["equals", "contains", "is_empty", "is_not_empty", "starts_with", "ends_with"],
  email: ["equals", "contains", "is_empty", "is_not_empty"],
  phone: ["equals", "contains", "is_empty", "is_not_empty"],
  number: ["equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"],
  date: ["equals", "before", "after", "between", "is_empty", "is_not_empty"],
  select: ["equals", "is_any_of", "is_not_any_of", "is_empty", "is_not_empty"],
  multiselect: ["contains_any", "contains_all", "is_empty", "is_not_empty"],
}

export default function AdvancedFilterSidebar({
  isOpen,
  onClose,
  fieldSchema = [],
  outcomes = [],
  onSave,
  initialFilters = null,
  listName = "",
}) {
  const [viewName, setViewName] = useState(listName || "")
  const [filterGroups, setFilterGroups] = useState(
    initialFilters || {
      operator: "AND",
      conditions: [],
      groups: [],
    }
  )

  // Reset form when opening/closing or when initialFilters change
  useEffect(() => {
    if (isOpen) {
      setViewName(listName || "")
      setFilterGroups(
        initialFilters || {
          operator: "AND",
          conditions: [],
          groups: [],
        }
      )
    }
  }, [isOpen, listName, initialFilters])

  const handleAddCondition = () => {
    setFilterGroups({
      ...filterGroups,
      conditions: [
        ...filterGroups.conditions,
        {
          field: "",
          operator: "",
          value: "",
        },
      ],
    })
  }

  const handleRemoveCondition = (index) => {
    const newConditions = filterGroups.conditions.filter((_, i) => i !== index)
    setFilterGroups({
      ...filterGroups,
      conditions: newConditions,
    })
  }

  const handleConditionChange = (index, field, value) => {
    const newConditions = [...filterGroups.conditions]
    newConditions[index] = {
      ...newConditions[index],
      [field]: value,
      // Reset value when field or operator changes
      ...(field === "field" || field === "operator" ? { value: "" } : {}),
    }
    setFilterGroups({
      ...filterGroups,
      conditions: newConditions,
    })
  }

  const getFieldType = (fieldName) => {
    const field = fieldSchema.find((f) => f.fieldName === fieldName)
    return field?.fieldType || "text"
  }

  const getFieldOptions = (fieldName) => {
    const field = fieldSchema.find((f) => f.fieldName === fieldName)
    return field?.options || []
  }

  const handleSave = () => {
    if (!viewName.trim()) {
      toast.error("Please enter a view name")
      return
    }
    if (filterGroups.conditions.length === 0) {
      toast.error("Please add at least one filter condition")
      return
    }
    
    // Validate that all conditions have field, operator, and value
    const incompleteConditions = filterGroups.conditions.filter(
      (c) => !c.field || !c.operator || !c.value || c.value.trim() === ""
    )
    
    if (incompleteConditions.length > 0) {
      toast.error("Please complete all filter conditions")
      return
    }
    
    onSave({
      name: viewName,
      filters: filterGroups,
    })
  }

  const renderValueInput = (condition, index) => {
    const fieldType = getFieldType(condition.field)
    const fieldOptions = getFieldOptions(condition.field)

    if (condition.field === "finalOutcome") {
      // Special handling for outcomes
      return (
        <Select
          value={condition.value}
          onValueChange={(value) => handleConditionChange(index, "value", value)}
        >
          <SelectTrigger className="w-full h-10">
            <SelectValue placeholder="Select outcome" />
          </SelectTrigger>
          <SelectContent>
            {outcomes.map((outcome) => (
              <SelectItem key={outcome.internalName} value={outcome.internalName}>
                {outcome.displayName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    }

    switch (fieldType) {
      case "select":
        return (
          <Select
            value={condition.value}
            onValueChange={(value) => handleConditionChange(index, "value", value)}
          >
            <SelectTrigger className="w-full h-10">
              <SelectValue placeholder="Select value" />
            </SelectTrigger>
            <SelectContent>
              {fieldOptions.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
      case "date":
      case "datetime":
        return (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="w-full justify-start text-left font-normal h-10"
              >
                <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
                {condition.value ? format(new Date(condition.value), "PPP") : "Pick a date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={condition.value ? new Date(condition.value) : undefined}
                onSelect={(date) =>
                  handleConditionChange(index, "value", date ? date.toISOString() : "")
                }
                initialFocus
              />
            </PopoverContent>
          </Popover>
        )
      case "number":
        return (
          <Input
            type="number"
            value={condition.value}
            onChange={(e) => handleConditionChange(index, "value", e.target.value)}
            placeholder="Enter number"
            className="w-full h-10"
          />
        )
      default:
        return (
          <Input
            value={condition.value}
            onChange={(e) => handleConditionChange(index, "value", e.target.value)}
            placeholder="Enter value"
            className="w-full h-10"
          />
        )
    }
  }

  return (
    <Sheet open={isOpen} onOpenChange={onClose}>
      <SheetContent side="right" className="w-full sm:max-w-2xl p-0 flex flex-col bg-background">
        {/* Fixed Header */}
        <div className="px-8 pt-6 pb-5 border-b border-border bg-background flex-shrink-0">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2 text-xl font-bold text-foreground">
              <Filter className="h-5 w-5 text-primary" />
              {listName ? "Edit View" : "Create View"}
            </SheetTitle>
            <SheetDescription className="text-sm text-muted-foreground mt-2">
              {listName 
                ? "Modify your saved view filters"
                : "Create custom filters based on your voice agent's field schema and outcomes"}
            </SheetDescription>
          </SheetHeader>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="space-y-6">
            {/* View Name */}
            <div className="space-y-2">
              <Label htmlFor="view-name" className="text-sm font-semibold text-foreground">
                View Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="view-name"
                value={viewName}
                onChange={(e) => setViewName(e.target.value)}
                placeholder="e.g., Hot Leads, Needs Follow-up"
                className="w-full h-11"
              />
              <p className="text-xs text-muted-foreground">
                Give your view a descriptive name to easily identify it later
              </p>
            </div>

            {/* Filter Conditions */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm font-semibold text-foreground">
                    Filter Conditions <span className="text-destructive">*</span>
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    Define the criteria for this view
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddCondition}
                  className="shrink-0 h-9"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Condition
                </Button>
              </div>

              <div className="space-y-4">
                {filterGroups.conditions.map((condition, index) => (
                  <div
                    key={index}
                    className="relative p-5 bg-card border border-border rounded-xl hover:border-primary/50 transition-all shadow-sm"
                  >
                    {/* Condition number badge */}
                    <div className="absolute -top-3 -left-3 flex items-center justify-center w-8 h-8 rounded-full bg-primary text-primary-foreground text-sm font-bold shadow-md">
                      {index + 1}
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="flex-1 space-y-4 pt-1">
                        {/* Field Select */}
                        <div className="space-y-2">
                          <Label className="text-xs font-semibold text-foreground uppercase tracking-wide">Field</Label>
                          <Select
                            value={condition.field}
                            onValueChange={(value) => handleConditionChange(index, "field", value)}
                          >
                            <SelectTrigger className="w-full h-10">
                              <SelectValue placeholder="Select field" />
                            </SelectTrigger>
                            <SelectContent>
                              {fieldSchema.map((field) => (
                                <SelectItem key={field.fieldName} value={field.fieldName}>
                                  {field.displayName}
                                </SelectItem>
                              ))}
                              <SelectItem value="finalOutcome">Final Outcome</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Operator Select */}
                        {condition.field && (
                          <div className="space-y-2">
                            <Label className="text-xs font-semibold text-foreground uppercase tracking-wide">Operator</Label>
                            <Select
                              value={condition.operator}
                              onValueChange={(value) => handleConditionChange(index, "operator", value)}
                            >
                              <SelectTrigger className="w-full h-10">
                                <SelectValue placeholder="Select operator" />
                              </SelectTrigger>
                              <SelectContent>
                                {filterOperators[getFieldType(condition.field)]?.map((op) => (
                                  <SelectItem key={op} value={op}>
                                    {op.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        {/* Value Input */}
                        {condition.field && condition.operator && (
                          <div className="space-y-2">
                            <Label className="text-xs font-semibold text-foreground uppercase tracking-wide">Value</Label>
                            {renderValueInput(condition, index)}
                          </div>
                        )}
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveCondition(index)}
                        className="text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0 mt-1 p-2 rounded-lg"
                      >
                        <Trash2 className="h-5 w-5" />
                      </Button>
                    </div>
                  </div>
                ))}

                {filterGroups.conditions.length === 0 && (
                  <div className="text-center py-16 border-2 border-dashed border-border rounded-xl bg-muted/30">
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                        <Filter className="h-8 w-8 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          No filter conditions added yet
                        </p>
                        <p className="text-xs text-muted-foreground mt-1.5">
                          Click "Add Condition" to start filtering
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Fixed Footer */}
        <div className="px-8 py-5 border-t border-border bg-background flex items-center justify-end gap-3 flex-shrink-0">
          <Button 
            variant="outline" 
            onClick={onClose}
            className="px-6 h-10"
          >
            Cancel
          </Button>
          <Button 
            onClick={handleSave} 
            disabled={!viewName.trim() || filterGroups.conditions.length === 0}
            className="min-w-[120px] bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 px-6 h-10 shadow-md"
          >
            {listName ? "Update View" : "Save View"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
