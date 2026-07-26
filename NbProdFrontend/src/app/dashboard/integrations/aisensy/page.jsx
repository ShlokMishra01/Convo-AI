"use client";

import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
import CampaignConfigDialog from "@/components/integrations/CampaignConfigDialog";
import ProviderLogo from "@/components/integrations/ProviderLogo";

const AiSensyIntegrationPage = () => {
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

  // Fetch AiSensy provider
  const { data: integrationsData, isLoading } = useQuery({
    queryKey: ["integrations", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: async () => {
      const response = await api.get("/api/integrations");
      return response.data;
    },
  });

  // Find AiSensy provider
  const aiSensyProvider = integrationsData?.data?.find(
    (int) => int.provider === "aisensy" && int.type === "whatsapp"
  );

  // Fetch templates for AiSensy (WhatsApp-specific endpoint)
  const { data: templatesData, isLoading: isLoadingTemplates } = useQuery({
    queryKey: ["whatsappTemplates", aiSensyProvider?._id, activeUserId, activeAgencyId],
    queryFn: async () => {
      if (!aiSensyProvider?._id) return { data: [] };
      const response = await api.get(`/api/integrations/whatsapp/templates?providerId=${aiSensyProvider._id}`);
      return response.data;
    },
    enabled: !!aiSensyProvider?._id,
  });

  const templates = templatesData?.data || [];
  const filteredTemplates = templates.filter((template) =>
    template.templateName?.toLowerCase().includes(templateSearch.toLowerCase()) ||
    template.templateContent?.toLowerCase().includes(templateSearch.toLowerCase())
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
        queryClient.invalidateQueries(["whatsappTemplates"]);
        queryClient.invalidateQueries(["integrations"]);
      } else {
        toast.error(data.message || "Failed to sync templates");
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to sync templates");
    },
  });

  // Delete template mutation (WhatsApp-specific endpoint)
  const deleteTemplateMutation = useMutation({
    mutationFn: async (templateId) => {
      const response = await api.delete(`/api/integrations/whatsapp/templates/${templateId}`);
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

  const getTemplateStatusBadge = (status) => {
    const statusMap = {
      approved: { variant: "default", label: "Approved", className: "bg-success/10 text-success" },
      pending: { variant: "secondary", label: "Pending", className: "bg-warning/10 text-warning" },
      rejected: { variant: "destructive", label: "Rejected", className: "bg-destructive/10 text-destructive" },
      active: { variant: "default", label: "Active", className: "bg-info/10 text-info" },
    };
    const statusInfo = statusMap[status] || statusMap.active;
    return (
      <Badge variant="outline" className={statusInfo.className}>
        {statusInfo.label}
      </Badge>
    );
  };

  // Redirect if no provider
  useEffect(() => {
    if (!isLoading && !aiSensyProvider) {
      toast.error("AiSensy provider not found. Please connect it first.");
      router.push("/dashboard/integrations");
    }
  }, [isLoading, aiSensyProvider, router]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!aiSensyProvider) {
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
            <ProviderLogo provider="aisensy" size="xl" />
            <div>
              <h1 className="text-2xl font-bold">{aiSensyProvider.displayName || "AiSensy"}</h1>
              <p className="text-muted-foreground text-sm capitalize mt-0.5">
                AiSensy • WhatsApp
              </p>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncTemplatesMutation.mutate(aiSensyProvider._id)}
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
                onClick={() => handleDelete(aiSensyProvider)}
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
        <Card>
          <CardHeader className="pb-3 pt-4">
            <CardDescription className="text-xs font-medium">Status</CardDescription>
          </CardHeader>
          <CardContent className="pt-0 pb-4">
            <Badge className="bg-success/10 text-success hover:bg-success/10 border-0">
              <CheckCircle2 className="h-3 w-3 mr-1.5" />
              {aiSensyProvider.connectionStatus === "connected" ? "Connected" : "Disconnected"}
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3 pt-4">
            <CardDescription className="text-xs font-medium flex items-center gap-2">
              <Send className="h-4 w-4" />
              Messages Sent
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 pb-4">
            <div className="text-2xl font-bold">
              {aiSensyProvider.totalMessagesSent?.toLocaleString() || 0}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3 pt-4">
            <CardDescription className="text-xs font-medium flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Campaigns
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 pb-4">
            <div className="text-2xl font-bold">{templates.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3 pt-4">
            <CardDescription className="text-xs font-medium">Last Used</CardDescription>
          </CardHeader>
          <CardContent className="pt-0 pb-4">
            <div className="text-sm font-medium">
              {aiSensyProvider.lastUsedAt
                ? new Date(aiSensyProvider.lastUsedAt).toLocaleDateString()
                : "Never"}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Campaigns Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Campaigns</CardTitle>
              <CardDescription className="mt-1">
                Manage your AiSensy campaigns
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-64">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search campaigns..."
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  className="pl-10 h-9"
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
        <CardContent>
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
            <div className="space-y-3">
              {filteredTemplates.map((template) => (
                <Card
                  key={template._id}
                  className="group hover:shadow-md transition-shadow duration-200"
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-4">
                      {/* Template Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="text-base font-semibold text-foreground">
                            {template.templateName}
                          </h3>
                          {getTemplateStatusBadge(template.status)}
                          {template.manuallyAdded && (
                            <Badge variant="outline" className="text-xs bg-muted">
                              Manual
                            </Badge>
                          )}
                        </div>
                        {template.templateContent && (
                          <p className="text-sm text-muted-foreground mb-3 line-clamp-2">
                            {template.templateContent}
                          </p>
                        )}
                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <FileText className="h-3 w-3" />
                            Used in {template.usedInWorkflows || 0} workflow{template.usedInWorkflows !== 1 ? "s" : ""}
                          </span>
                          <span className="text-muted-foreground/50">•</span>
                          <span className="flex items-center gap-1">
                            <Send className="h-3 w-3" />
                            Sent {template.totalSent?.toLocaleString() || 0} times
                          </span>
                          {template.variables && template.variables.length > 0 && (
                            <>
                              <span className="text-muted-foreground/50">•</span>
                              <span>{template.variables.length} variable{template.variables.length !== 1 ? "s" : ""}</span>
                            </>
                          )}
                        </div>
                      </div>
                      {/* Actions for manual templates */}
                      {template.manuallyAdded && (
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setConfiguringTemplate(template);
                              setConfigDialogOpen(true);
                            }}
                            title="Configure field mappings and media"
                            className="h-8 w-8 p-0"
                          >
                            <Settings className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingTemplate(template);
                              setAddCampaignDialogOpen(true);
                            }}
                            className="h-8"
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              if (confirm("Are you sure you want to delete this campaign?")) {
                                deleteTemplateMutation.mutate(template._id);
                              }
                            }}
                            className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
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
        provider={aiSensyProvider}
        template={editingTemplate}
        onSuccess={() => {
          queryClient.invalidateQueries(["templates"]);
          queryClient.invalidateQueries(["integrations"]);
          setEditingTemplate(null);
          setAddCampaignDialogOpen(false);
        }}
      />

      {/* Campaign Configuration Dialog */}
      <CampaignConfigDialog
        open={configDialogOpen}
        onOpenChange={(open) => {
          setConfigDialogOpen(open);
          if (!open) {
            setConfiguringTemplate(null);
          }
        }}
        template={configuringTemplate}
        provider={aiSensyProvider}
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
              Are you sure you want to disconnect {aiSensyProvider.displayName}? This will remove
              all associated templates and you won't be able to send messages through this provider.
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

export default AiSensyIntegrationPage;
