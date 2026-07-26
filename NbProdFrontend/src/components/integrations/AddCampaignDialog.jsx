"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useQuery } from "@tanstack/react-query";

const AddCampaignDialog = ({
  open,
  onOpenChange,
  provider,
  template = null, // If provided, we're editing
  onSuccess,
}) => {
  const api = useApi();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    templateName: "", // Campaign name (required)
    templateContent: "", // Optional: for reference only
    subject: "", // Email subject (for email providers)
    categoryId: "", // Category ID for dynamic lead schema
    category: "marketing", // WhatsApp category (marketing/transactional/etc)
    language: "en",
  });
  
  // Check if provider is email type
  const isEmailProvider = provider?.type === "email";

  // Fetch categories for selection - always fetch when dialog is open
  const { data: categoriesData, isLoading: isLoadingCategories } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const res = await api.get("/category/get-categories");
      return res.data;
    },
    enabled: open, // Fetch when dialog is open (both creating and editing)
  });

  const categories = categoriesData?.categories || [];

  // Initialize form when dialog opens or template changes
  useEffect(() => {
    if (open) {
      if (template) {
        // Editing existing template
        // Convert categoryId to string for proper matching
        const categoryIdStr = template.categoryId 
          ? (typeof template.categoryId === 'string' ? template.categoryId : template.categoryId.toString())
          : "";
        setFormData({
          templateName: template.templateName || "",
          templateContent: template.templateContent || "",
          subject: template.subject || "",
          categoryId: categoryIdStr,
          category: template.category || "marketing",
          language: template.language || "en",
        });
      } else {
        // Creating new template reference
        setFormData({
          templateName: "",
          templateContent: "",
          subject: "",
          categoryId: "",
          category: "marketing",
          language: "en",
        });
      }
    }
  }, [open, template]);


  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!formData.templateName.trim()) {
      toast.error("Campaign name is required");
      return;
    }

    if (!formData.categoryId) {
      toast.error("Please select a voice agent");
      return;
    }

    setLoading(true);

    try {
      const url = template
        ? `/api/integrations/templates/manual/${template._id}`
        : "/api/integrations/templates/manual";

      const payload = {
        providerId: provider._id,
        templateName: formData.templateName.trim(),
        templateContent: formData.templateContent || "",
        subject: isEmailProvider ? (formData.subject || "") : undefined, // Email subject
        categoryId: formData.categoryId, // Category for dynamic lead schema
        category: isEmailProvider ? undefined : formData.category, // WhatsApp category (marketing/transactional/etc)
        language: isEmailProvider ? undefined : formData.language, // WhatsApp language
        variables: [], // Variables will be configured in CampaignConfigDialog
      };

      const response = template
        ? await api.put(url, payload)
        : await api.post(url, payload);
      
      if (response.data.success) {
        toast.success(
          template
            ? "Campaign updated successfully"
            : "Campaign created successfully"
        );
        onSuccess?.();
        onOpenChange(false);
      }
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          (template
            ? "Failed to update campaign"
            : "Failed to create campaign")
      );
    } finally {
      setLoading(false);
    }
  };

  // Debug logging
  useEffect(() => {
    console.log("AddCampaignDialog render", { 
      open, 
      provider: provider?.provider, 
      template: template?._id,
      providerExists: !!provider,
      willShow: open && !!provider
    });
  }, [open, provider, template]);

  // Always render Dialog, but only show content if provider exists
  const shouldShow = open && !!provider;

  return (
    <Dialog open={shouldShow} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {template ? "Edit Campaign" : "Add Campaign"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Campaign Name */}
          <div className="space-y-2">
            <Label htmlFor="templateName">
              Campaign Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="templateName"
              value={formData.templateName}
              onChange={(e) =>
                setFormData({ ...formData, templateName: e.target.value })
              }
              placeholder="e.g., welcome_message, order_confirmation"
              required
            />
            <p className="text-xs text-muted-foreground">
              {isEmailProvider 
                ? "Enter a name for this email campaign."
                : "Enter the exact campaign name that exists in your AiSensy dashboard. This campaign must already be created and approved in AiSensy."}
            </p>
          </div>

          {/* Email Subject (for email providers) */}
          {isEmailProvider && (
            <div className="space-y-2">
              <Label htmlFor="subject">
                Email Subject <span className="text-destructive">*</span>
              </Label>
              <Input
                id="subject"
                value={formData.subject}
                onChange={(e) =>
                  setFormData({ ...formData, subject: e.target.value })
                }
                placeholder="e.g., Welcome to our service!"
                required
              />
              <p className="text-xs text-muted-foreground">
                The subject line for your email campaign. You can configure dynamic subject mapping in the campaign configuration.
              </p>
            </div>
          )}

          {/* Category Selection */}
          <div className="space-y-2">
            <Label htmlFor="categoryId">
              Voice Agent <span className="text-destructive">*</span>
            </Label>
            <Select
              value={formData.categoryId}
              onValueChange={(value) =>
                setFormData({ ...formData, categoryId: value })
              }
              disabled={!!template || isLoadingCategories} // Disable when editing or loading
            >
              <SelectTrigger id="categoryId">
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
                  categories.map((cat) => (
                    <SelectItem key={cat._id} value={cat._id.toString()}>
                      {cat.category} ({cat.type})
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Select the category to use its dynamic lead field schema for field mappings.
            </p>
          </div>

          {/* Info Box */}
          <div className="bg-muted border border-border rounded-lg p-4">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 mt-0.5">
                <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="flex-1">
                <h4 className="text-sm font-semibold text-foreground mb-1">
                  {isEmailProvider ? "Create Email Campaign" : "Reference Existing Template"}
                </h4>
                <p className="text-xs text-muted-foreground">
                  {isEmailProvider
                    ? "After creating this campaign, you can configure how lead fields map to email fields (to, from, subject, merge fields) by clicking the 'Configure' button. Field mappings will use the selected voice agent's lead schema."
                    : "You are referencing a template that already exists in your AiSensy dashboard. After creating this reference, you can configure how lead fields map to the template parameters (userName, templateParams, media) by clicking the 'Configure' button. Field mappings will use the selected voice agent's lead schema."}
                </p>
              </div>
            </div>
          </div>

          {/* Template Content (Optional) */}
          <div className="space-y-2">
            <Label htmlFor="templateContent">Template Content (Optional)</Label>
            <Textarea
              id="templateContent"
              value={formData.templateContent}
              onChange={(e) =>
                setFormData({ ...formData, templateContent: e.target.value })
              }
              placeholder="Enter the template message content for your reference..."
              rows={3}
            />
            <p className="text-xs text-muted-foreground">
              Optional: Add the template content for your reference. This helps you remember what the template contains.
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {template ? "Updating..." : "Creating..."}
                </>
              ) : (
                template ? "Update Campaign" : "Create Campaign"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AddCampaignDialog;
