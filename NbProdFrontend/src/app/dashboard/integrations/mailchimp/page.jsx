"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  ArrowLeft,
  Plus,
  RefreshCw,
  Trash2,
  CheckCircle2,
  XCircle,
  FileText,
  Search,
  Send,
  MoreVertical,
  Settings,
  Mail,
} from "lucide-react";
import AddCampaignDialog from "@/components/integrations/AddCampaignDialog";
import EmailCampaignConfigDialog from "@/components/integrations/EmailCampaignConfigDialog";
import ProviderLogo from "@/components/integrations/ProviderLogo";

const MailchimpIntegrationPage = () => {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();

  const [templateSearch, setTemplateSearch] = useState("");
  const [addCampaignDialogOpen, setAddCampaignDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [configuringTemplate, setConfiguringTemplate] = useState(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [providerToDelete, setProviderToDelete] = useState(null);

  // Fetch Mailchimp provider
  const { data: integrationsData, isLoading } = useQuery({
    queryKey: ["integrations", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: async () => {
      const response = await api.get("/api/integrations");
      return response.data;
    },
  });

  // Find Mailchimp provider
  const mailchimpProvider = integrationsData?.data?.find(
    (int) => int.provider === "mailchimp" && int.type === "email"
  );

  // Fetch templates for Mailchimp (email-specific endpoint)
  const { data: templatesData, isLoading: isLoadingTemplates } = useQuery({
    queryKey: ["emailTemplates", mailchimpProvider?._id, activeUserId, activeAgencyId],
    queryFn: async () => {
      if (!mailchimpProvider?._id) return { data: [] };
      const response = await api.get(`/api/integrations/email/templates?providerId=${mailchimpProvider._id}`);
      return response.data;
    },
    enabled: !!mailchimpProvider?._id,
  });

  // Fetch categories to get category names
  const { data: categoriesData } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId],
    queryFn: async () => {
      const response = await api.get("/category/get-categories");
      return response.data;
    },
  });

  const categories = categoriesData?.categories || [];
  const categoryMap = useMemo(() => {
    const map = {};
    categories.forEach((cat) => {
      map[cat._id] = cat;
    });
    return map;
  }, [categories]);

  const templates = templatesData?.data || [];
  
  // Sort templates: categorized and mapped first, then others
  const sortedTemplates = useMemo(() => {
    return [...templates].sort((a, b) => {
      // Check if categorized
      const aHasCategory = !!a.categoryId;
      const bHasCategory = !!b.categoryId;
      
      // Check if mapped (has meaningful configuration)
      const getIsMapped = (template) => {
        const config = template.campaignConfig;
        if (!config) return false;
        const hasToMapping = config.toMapping && 
          config.toMapping.leadField && 
          config.toMapping.leadField.trim() !== '';
        const hasFromMapping = config.fromMapping && (
          (config.fromMapping.staticValue && config.fromMapping.staticValue.trim() !== '') ||
          (config.fromMapping.leadField && config.fromMapping.leadField.trim() !== '') ||
          (config.fromMapping.expression && config.fromMapping.expression.trim() !== '')
        );
        const hasSubjectMapping = config.subjectMapping && (
          (config.subjectMapping.leadField && config.subjectMapping.leadField.trim() !== '') ||
          (config.subjectMapping.expression && config.subjectMapping.expression.trim() !== '') ||
          (config.subjectMapping.staticValue && 
           config.subjectMapping.staticValue.trim() !== '' && 
           config.subjectMapping.staticValue !== template.subject)
        );
        const hasMergeFields = config.mergeFieldsMapping && 
          Array.isArray(config.mergeFieldsMapping) &&
          config.mergeFieldsMapping.length > 0 &&
          config.mergeFieldsMapping.some(mf => 
            mf.mergeTag && 
            mf.mergeTag.trim() !== '' &&
            (mf.leadField || mf.expression)
          );
        return hasToMapping || hasFromMapping || hasSubjectMapping || hasMergeFields;
      };
      
      const aIsMapped = getIsMapped(a);
      const bIsMapped = getIsMapped(b);
      
      // Priority: Both categorized and mapped > Categorized only > Mapped only > Neither
      if (aHasCategory && aIsMapped && !(bHasCategory && bIsMapped)) return -1;
      if (bHasCategory && bIsMapped && !(aHasCategory && aIsMapped)) return 1;
      if (aHasCategory && !bHasCategory) return -1;
      if (bHasCategory && !aHasCategory) return 1;
      if (aIsMapped && !bIsMapped) return -1;
      if (bIsMapped && !aIsMapped) return 1;
      return 0;
    });
  }, [templates]);
  
  const filteredTemplates = sortedTemplates.filter((template) =>
    template.templateName?.toLowerCase().includes(templateSearch.toLowerCase()) ||
    template.templateContent?.toLowerCase().includes(templateSearch.toLowerCase()) ||
    template.subject?.toLowerCase().includes(templateSearch.toLowerCase())
  );

  // Sync templates mutation
  const syncTemplatesMutation = useMutation({
    mutationFn: async (providerId) => {
      const response = await api.post(`/api/integrations/${providerId}/sync-templates`);
      return response.data;
    },
    onSuccess: (data) => {
      if (data.success) {
        toast.success(`Synced ${data.data?.synced || 0} templates`);
        queryClient.invalidateQueries(["emailTemplates"]);
        queryClient.invalidateQueries(["integrations"]);
      } else {
        toast.error(data.message || "Failed to sync templates");
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to sync templates");
    },
  });

  // Delete template mutation (email-specific endpoint)
  const deleteTemplateMutation = useMutation({
    mutationFn: async (templateId) => {
      const response = await api.delete(`/api/integrations/email/templates/${templateId}`);
      return response.data;
    },
    onSuccess: () => {
      toast.success("Campaign deleted successfully");
      queryClient.invalidateQueries(["templates"]);
      queryClient.invalidateQueries(["integrations"]);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to delete campaign");
    },
  });

  // Toggle template active status mutation (email-specific endpoint)
  const toggleTemplateActiveMutation = useMutation({
    mutationFn: async ({ templateId, isActive }) => {
      const response = await api.put(`/api/integrations/email/templates/${templateId}`, {
        isActive,
      });
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(["templates"]);
      queryClient.invalidateQueries(["integrations"]);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to update campaign status");
    },
  });

  // Delete provider mutation
  const deleteProviderMutation = useMutation({
    mutationFn: async (providerId) => {
      const response = await api.delete(`/api/integrations/${providerId}`);
      return response.data;
    },
    onSuccess: () => {
      toast.success("Provider disconnected successfully");
      queryClient.invalidateQueries(["integrations"]);
      router.push("/dashboard/integrations");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to disconnect provider");
    },
  });

  const handleDelete = (provider) => {
    setProviderToDelete(provider);
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = () => {
    if (providerToDelete) {
      deleteProviderMutation.mutate(providerToDelete._id);
    }
    setDeleteDialogOpen(false);
    setProviderToDelete(null);
  };

  // Helper to check if template is ready to be active (has category and mapping)
  const isTemplateReady = (template) => {
    const hasCategory = !!template.categoryId && categoryMap[template.categoryId];
    const config = template.campaignConfig;
    if (!config) return false;
    
    const hasToMapping = config.toMapping && 
      config.toMapping.leadField && 
      config.toMapping.leadField.trim() !== '';
    
    const hasFromMapping = config.fromMapping && (
      (config.fromMapping.staticValue && config.fromMapping.staticValue.trim() !== '') ||
      (config.fromMapping.leadField && config.fromMapping.leadField.trim() !== '') ||
      (config.fromMapping.expression && config.fromMapping.expression.trim() !== '')
    );
    
    const hasSubjectMapping = config.subjectMapping && (
      (config.subjectMapping.leadField && config.subjectMapping.leadField.trim() !== '') ||
      (config.subjectMapping.expression && config.subjectMapping.expression.trim() !== '') ||
      (config.subjectMapping.staticValue && 
       config.subjectMapping.staticValue.trim() !== '' && 
       config.subjectMapping.staticValue !== template.subject)
    );
    
    const hasMergeFields = config.mergeFieldsMapping && 
      Array.isArray(config.mergeFieldsMapping) &&
      config.mergeFieldsMapping.length > 0 &&
      config.mergeFieldsMapping.some(mf => 
        mf.mergeTag && 
        mf.mergeTag.trim() !== '' &&
        (mf.leadField || mf.expression)
      );
    
    const isMapped = hasToMapping || hasFromMapping || hasSubjectMapping || hasMergeFields;
    return hasCategory && isMapped;
  };

  // Redirect if no provider
  useEffect(() => {
    if (!isLoading && !mailchimpProvider) {
      toast.error("Mailchimp provider not found. Please connect it first.");
      router.push("/dashboard/integrations");
    }
  }, [isLoading, mailchimpProvider, router]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!mailchimpProvider) {
    return null;
  }

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push("/dashboard/integrations")}
            className="h-9 w-9"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-4">
            <ProviderLogo provider="mailchimp" size="xl" />
            <div>
              <h1 className="text-2xl font-bold">{mailchimpProvider.displayName || "Mailchimp"}</h1>
              <p className="text-muted-foreground text-sm capitalize mt-0.5">
                Mailchimp • Email
              </p>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncTemplatesMutation.mutate(mailchimpProvider._id)}
            disabled={syncTemplatesMutation.isPending}
          >
            {syncTemplatesMutation.isPending ? (
              <>
                <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                Syncing...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4 mr-2" />
                Sync
              </>
            )}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => handleDelete(mailchimpProvider)}
                className="text-destructive"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Disconnect
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="border">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Status</p>
                <div className="flex items-center gap-2">
                  <div className={`h-2 w-2 rounded-full ${mailchimpProvider.connectionStatus === "connected" ? "bg-success" : "bg-muted-foreground"}`} />
                  <span className="text-base font-medium">
                    {mailchimpProvider.connectionStatus === "connected" ? "Connected" : "Disconnected"}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border">
          <CardContent className="pt-6">
            <div>
              <p className="text-sm text-muted-foreground mb-1">Emails Sent</p>
              <p className="text-2xl font-semibold">
                {mailchimpProvider.totalMessagesSent?.toLocaleString() || 0}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="border">
          <CardContent className="pt-6">
            <div>
              <p className="text-sm text-muted-foreground mb-1">Campaigns</p>
              <p className="text-2xl font-semibold">{templates.length}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border">
          <CardContent className="pt-6">
            <div>
              <p className="text-sm text-muted-foreground mb-1">Last Used</p>
              <p className="text-base font-medium">
                {mailchimpProvider.lastUsedAt
                  ? new Date(mailchimpProvider.lastUsedAt).toLocaleDateString()
                  : "Never"}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Campaigns Section */}
      <Card className="border">
        <CardHeader className="border-b bg-muted/30">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg">Campaigns</CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Manage your Mailchimp email campaigns
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-64">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search campaigns..."
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  className="pl-10 h-9 bg-background"
                />
              </div>
              <Button
                onClick={() => {
                  setEditingTemplate(null);
                  setAddCampaignDialogOpen(true);
                }}
                size="sm"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Campaign
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoadingTemplates ? (
            <div className="py-16">
              <div className="flex items-center justify-center">
                <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="py-16">
              <div className="text-center space-y-4">
                <FileText className="h-12 w-12 mx-auto text-muted-foreground" />
                <div>
                  <h3 className="text-base font-semibold">No campaigns found</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    {templateSearch
                      ? "Try adjusting your search"
                      : "Add your first campaign to get started"}
                  </p>
                </div>
                {!templateSearch && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEditingTemplate(null);
                      setAddCampaignDialogOpen(true);
                    }}
                    className="mt-4"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add Campaign
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y">
              {filteredTemplates.map((template) => {
                const isReady = isTemplateReady(template);
                const isActive = template.isActive === true;
                const hasCategory = !!template.categoryId && categoryMap[template.categoryId];
                const config = template.campaignConfig;
                const isMapped = config && (
                  (config.toMapping && config.toMapping.leadField && config.toMapping.leadField.trim() !== '') ||
                  (config.fromMapping && (
                    (config.fromMapping.staticValue && config.fromMapping.staticValue.trim() !== '') ||
                    (config.fromMapping.leadField && config.fromMapping.leadField.trim() !== '') ||
                    (config.fromMapping.expression && config.fromMapping.expression.trim() !== '')
                  )) ||
                  (config.subjectMapping && (
                    (config.subjectMapping.leadField && config.subjectMapping.leadField.trim() !== '') ||
                    (config.subjectMapping.expression && config.subjectMapping.expression.trim() !== '') ||
                    (config.subjectMapping.staticValue && config.subjectMapping.staticValue.trim() !== '' && config.subjectMapping.staticValue !== template.subject)
                  )) ||
                  (config.mergeFieldsMapping && Array.isArray(config.mergeFieldsMapping) && config.mergeFieldsMapping.length > 0 && config.mergeFieldsMapping.some(mf => mf.mergeTag && mf.mergeTag.trim() !== '' && (mf.leadField || mf.expression)))
                );
                
                return (
                  <div
                    key={template._id}
                    className={`p-5 hover:bg-muted/40 transition-colors ${isActive ? 'bg-muted/20' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-6">
                      {/* Template Info */}
                      <div className="flex-1 min-w-0 space-y-3">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-1.5">
                              <h3 className="text-base font-semibold">
                                {template.templateName}
                              </h3>
                              <Badge color={isActive ? "green" : "gray"} dot>
                                {isActive ? "Active" : "Inactive"}
                              </Badge>
                            </div>
                            {template.subject && (
                              <p className="text-sm text-muted-foreground">
                                {template.subject}
                              </p>
                            )}
                          </div>
                        </div>
                        
                        {/* Status Indicators */}
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <div className="flex items-center gap-2">
                            {hasCategory ? (
                              <span className="text-muted-foreground">
                                {categoryMap[template.categoryId].category} ({categoryMap[template.categoryId].type})
                              </span>
                            ) : (
                              <span className="text-muted-foreground/60 flex items-center gap-1">
                                <XCircle className="h-3 w-3" />
                                No Voice Agent
                              </span>
                            )}
                          </div>
                          <span className="text-muted-foreground/30">•</span>
                          <div className="flex items-center gap-2">
                            {isMapped ? (
                              <span className="text-muted-foreground flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                Mapped
                              </span>
                            ) : (
                              <span className="text-muted-foreground/60 flex items-center gap-1">
                                <XCircle className="h-3 w-3" />
                                Not Mapped
                              </span>
                            )}
                          </div>
                        </div>
                        
                        {/* Usage Stats */}
                        <div className="flex items-center gap-3 text-xs text-muted-foreground/70 pt-1">
                          <span>Used in {template.usedInWorkflows || 0} workflow{template.usedInWorkflows !== 1 ? "s" : ""}</span>
                          <span>•</span>
                          <span>Sent {template.totalSent?.toLocaleString() || 0} times</span>
                        </div>
                      </div>
                      
                      {/* Actions */}
                      <div className="flex items-center gap-3">
                        {isReady && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground whitespace-nowrap">Active</span>
                            <Switch
                              checked={isActive}
                              onCheckedChange={(checked) => {
                                toggleTemplateActiveMutation.mutate({
                                  templateId: template._id,
                                  isActive: checked,
                                });
                              }}
                              disabled={toggleTemplateActiveMutation.isPending}
                            />
                          </div>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setConfiguringTemplate(template);
                            setConfigDialogOpen(true);
                          }}
                          title="Configure field mappings"
                          className="h-9 w-9 p-0"
                        >
                          <Settings className="h-4 w-4" />
                        </Button>
                        {template.manuallyAdded && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingTemplate(template);
                              setAddCampaignDialogOpen(true);
                            }}
                            className="h-9 px-3"
                          >
                            Edit
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (confirm("Are you sure you want to delete this campaign? This action cannot be undone.")) {
                              deleteTemplateMutation.mutate(template._id);
                            }
                          }}
                          className="h-9 w-9 p-0 text-muted-foreground hover:text-destructive"
                          title="Delete campaign"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add/Edit Campaign Dialog */}
      <AddCampaignDialog
        open={addCampaignDialogOpen}
        onOpenChange={(open) => {
          setAddCampaignDialogOpen(open);
          if (!open) {
            setEditingTemplate(null);
          }
        }}
        provider={mailchimpProvider}
        template={editingTemplate}
        onSuccess={() => {
          queryClient.invalidateQueries(["templates"]);
          queryClient.invalidateQueries(["integrations"]);
          setEditingTemplate(null);
          setAddCampaignDialogOpen(false);
        }}
      />

      {/* Campaign Configuration Dialog */}
      <EmailCampaignConfigDialog
        open={configDialogOpen}
        onOpenChange={(open) => {
          setConfigDialogOpen(open);
          if (!open) {
            setConfiguringTemplate(null);
          }
        }}
        template={configuringTemplate}
        provider={mailchimpProvider}
        categoryId={configuringTemplate?.categoryId}
        onSuccess={() => {
          queryClient.invalidateQueries(["templates"]);
          queryClient.invalidateQueries(["integrations"]);
          setConfiguringTemplate(null);
          setConfigDialogOpen(false);
        }}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Provider</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to disconnect {mailchimpProvider.displayName}? This will remove
              all associated templates and you won't be able to send emails through this provider.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteDialogOpen(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default MailchimpIntegrationPage;
