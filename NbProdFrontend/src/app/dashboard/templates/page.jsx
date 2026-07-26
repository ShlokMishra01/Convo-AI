"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  RefreshCw,
  Search,
  Mail,
  MessageSquare,
  Smartphone,
  CheckCircle,
  Clock,
  XCircle,
  Copy,
  Eye,
  Link as LinkIcon,
  Image as ImageIcon,
} from "lucide-react";
import ProviderIcon from "@/components/integrations/ProviderIcon";
import Image from "next/image";

// Email Template Placeholder Component - Mailchimp style
const EmailPlaceholder = ({ type }) => {
  return (
    <div className="w-full h-full bg-card flex items-center justify-center p-3">
      {/* Compact Email Preview Mockup - Similar to Mailchimp */}
      <div className="w-full h-full bg-card border border-border rounded overflow-hidden flex flex-col">
        {/* Email Header - Compact */}
        <div className="bg-muted border-b border-border px-3 py-1.5 flex items-center gap-1.5 flex-shrink-0">
          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40"></div>
          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40"></div>
          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40"></div>
        </div>
        {/* Email Body - Compact */}
        <div className="flex-1 p-3 space-y-2 flex flex-col justify-center">
          {/* Logo/Icon */}
          <div className="flex justify-center">
            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center">
              <span className="text-muted-foreground text-xs font-semibold">A</span>
            </div>
          </div>
          {/* Dots */}
          <div className="flex justify-center gap-1">
            <div className="w-1 h-1 rounded-full bg-muted-foreground/30"></div>
            <div className="w-1 h-1 rounded-full bg-muted-foreground/30"></div>
            <div className="w-1 h-1 rounded-full bg-muted-foreground/30"></div>
          </div>
          {/* Button */}
          <div className="flex justify-center mt-1">
            <div className="px-3 py-1 bg-muted rounded text-xs text-muted-foreground font-medium">
              Button
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const TemplatesPage = () => {
  const api = useApi();
  const { activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();
  const queryClient = useQueryClient();

  const [selectedType, setSelectedType] = useState("all");
  const [selectedProvider, setSelectedProvider] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [previewTemplate, setPreviewTemplate] = useState(null);

  // Fetch templates
  const { data: templatesData, isLoading } = useQuery({
    queryKey: ["templates", selectedType, selectedProvider, activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: async () => {
      const params = {};
      if (selectedType !== "all") params.type = selectedType;
      if (selectedProvider !== "all") params.providerId = selectedProvider;

      const response = await api.get("/api/integrations/templates", { params });
      return response.data;
    },
  });

  // Fetch integrations for filter dropdown
  const { data: integrationsData } = useQuery({
    queryKey: ["integrations", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: async () => {
      const response = await api.get("/api/integrations");
      return response.data;
    },
  });

  // Sync all templates mutation — syncs each connected provider individually
  const syncAllMutation = useMutation({
    mutationFn: async () => {
      const providers = integrationsData?.data || [];
      if (providers.length === 0) throw new Error("No connected providers to sync");
      let totalCount = 0;
      const errors = [];
      for (const provider of providers) {
        try {
          const response = await api.post(`/api/integrations/${provider._id}/sync-templates`, {});
          totalCount += response.data?.count || 0;
        } catch (err) {
          errors.push(`${provider.displayName || provider.provider}: ${err.response?.data?.message || err.message}`);
        }
      }
      return { count: totalCount, errors };
    },
    onSuccess: (data) => {
      toast.success(`${data.count} templates synced successfully`);
      if (data.errors?.length > 0) {
        data.errors.forEach((e) => toast.error(e));
      }
      queryClient.invalidateQueries(["templates"]);
    },
    onError: (error) => {
      toast.error(error.message || "Failed to sync templates");
    },
  });

  const templates = templatesData?.data || [];
  const integrations = integrationsData?.data || [];

  const filteredTemplates = templates.filter((template) => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return (
        template.templateName?.toLowerCase().includes(query) ||
        template.templateContent?.toLowerCase().includes(query) ||
        template.subject?.toLowerCase().includes(query)
      );
    }
    return true;
  });

  const getStatusBadge = (status) => {
    switch (status?.toLowerCase()) {
      case "approved":
        return <Badge color="green"><CheckCircle className="h-3 w-3 mr-1" />Approved</Badge>;
      case "pending":
        return <Badge color="yellow"><Clock className="h-3 w-3 mr-1" />Pending</Badge>;
      case "rejected":
        return <Badge color="red"><XCircle className="h-3 w-3 mr-1" />Rejected</Badge>;
      default:
        return <Badge color="gray">{status || "Active"}</Badge>;
    }
  };

  const getTypeIcon = (type) => {
    switch (type) {
      case "email":
        return <Mail className="h-4 w-4" />;
      case "whatsapp":
        return <MessageSquare className="h-4 w-4" />;
      case "sms":
        return <Smartphone className="h-4 w-4" />;
      default:
        return <Mail className="h-4 w-4" />;
    }
  };

  const copyTemplate = (template) => {
    const text = template.templateContent || template.subject || template.templateName;
    navigator.clipboard.writeText(text);
    toast.success("Template content copied to clipboard");
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Templates</h1>
          <p className="text-muted-foreground mt-1">
            View and manage templates from connected providers
          </p>
        </div>
        <Button
          onClick={() => syncAllMutation.mutate()}
          disabled={syncAllMutation.isPending}
        >
          {syncAllMutation.isPending ? (
            <>
              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
              Syncing...
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4 mr-2" />
              Sync All Templates
            </>
          )}
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search templates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={selectedProvider} onValueChange={setSelectedProvider}>
          <SelectTrigger className="w-full sm:w-[200px]">
            <SelectValue placeholder="All Providers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Providers</SelectItem>
            {integrations.map((integration) => (
              <SelectItem key={integration._id} value={integration._id}>
                {integration.displayName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Tabs */}
      <Tabs value={selectedType} onValueChange={setSelectedType}>
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="email">Email</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
          <TabsTrigger value="sms">SMS</TabsTrigger>
        </TabsList>

        <TabsContent value={selectedType} className="mt-6">
          {isLoading ? (
            <div className="flex items-center justify-center h-64">
              <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredTemplates.length === 0 ? (
            <Card>
              <CardContent className="py-16">
                <div className="text-center space-y-4">
                  <div className="flex justify-center">
                    {getTypeIcon(selectedType)}
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold">No templates found</h3>
                    <p className="text-muted-foreground">
                      {searchQuery
                        ? "Try adjusting your search or filters"
                        : "Connect a provider and sync templates to get started"}
                    </p>
                  </div>
                  {!searchQuery && (
                    <Button onClick={() => syncAllMutation.mutate()}>
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Sync Templates
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTemplates.map((template) => (
                <Card key={template._id} className="hover:shadow-lg transition-all duration-200 overflow-hidden group">
                  {/* Thumbnail/Preview Section */}
                  <div className="relative w-full h-48 bg-card border-b border-border overflow-hidden">
                    {template.thumbnail ? (
                      <Image
                        src={template.thumbnail}
                        alt={template.templateName}
                        fill
                        className="object-contain bg-card group-hover:scale-[1.02] transition-transform duration-200"
                        unoptimized
                        onError={(e) => {
                          // Hide image and show placeholder on error
                          e.target.style.display = 'none';
                          const placeholder = e.target.parentElement?.querySelector('.template-placeholder');
                          if (placeholder) placeholder.style.display = 'flex';
                        }}
                      />
                    ) : null}
                    {/* Placeholder - shown when no thumbnail or image fails */}
                    <div className={`template-placeholder absolute inset-0 ${template.thumbnail ? 'hidden' : 'flex'}`}>
                      <EmailPlaceholder type={template.providerType} />
                    </div>
                    {/* Provider Badge */}
                    <div className="absolute top-2 right-2">
                      <div className="bg-card/90 backdrop-blur-sm rounded-full p-1.5 shadow-sm">
                        <ProviderIcon provider={template.providerName} size="sm" />
                      </div>
                    </div>
                    {/* Status Badge */}
                    <div className="absolute top-2 left-2">
                      {getStatusBadge(template.status)}
                    </div>
                  </div>
                  
                  <CardHeader className="pb-3">
                    <div className="space-y-2">
                      <CardTitle className="text-base line-clamp-2 leading-tight">
                        {template.templateName}
                      </CardTitle>
                      {template.subject && (
                        <p className="text-xs text-muted-foreground line-clamp-1">
                          {template.subject}
                        </p>
                      )}
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className="text-xs capitalize">
                          {getTypeIcon(template.providerType)}
                          <span className="ml-1">{template.providerType}</span>
                        </Badge>
                        {template.category && (
                          <Badge variant="secondary" className="text-xs capitalize">
                            {template.category}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-0">
                    {template.variables && template.variables.length > 0 && (
                      <div className="mb-3">
                        <p className="text-xs text-muted-foreground mb-1.5">Variables:</p>
                        <div className="flex flex-wrap gap-1">
                          {template.variables.slice(0, 3).map((variable, idx) => (
                            <Badge key={idx} variant="secondary" className="text-xs">
                              {variable.name || variable}
                            </Badge>
                          ))}
                          {template.variables.length > 3 && (
                            <Badge variant="secondary" className="text-xs">
                              +{template.variables.length - 3} more
                            </Badge>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-3 border-t">
                      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                        <span>{template.usedInWorkflows || 0} workflow{template.usedInWorkflows !== 1 ? "s" : ""}</span>
                        <span>{template.totalSent?.toLocaleString() || 0} sent</span>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => copyTemplate(template)}
                          title="Copy template"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => setPreviewTemplate(template)}
                          title="Preview template"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Preview Dialog */}
      <Dialog open={!!previewTemplate} onOpenChange={() => setPreviewTemplate(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ProviderIcon provider={previewTemplate?.providerName} size="sm" />
              {previewTemplate?.templateName}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {/* Thumbnail Preview */}
            {previewTemplate?.thumbnail && (
              <div className="relative w-full h-64 rounded-lg overflow-hidden border border-border bg-muted">
                <Image
                  src={previewTemplate.thumbnail}
                  alt={previewTemplate.templateName}
                  fill
                  className="object-contain"
                  unoptimized
                  onError={(e) => {
                    e.target.style.display = 'none';
                  }}
                />
              </div>
            )}
            {previewTemplate?.subject && (
              <div>
                <h4 className="font-semibold mb-2">Subject:</h4>
                <p className="text-sm bg-muted p-3 rounded">{previewTemplate.subject}</p>
              </div>
            )}
            {previewTemplate?.header && (
              <div>
                <h4 className="font-semibold mb-2">Header:</h4>
                <p className="text-sm bg-muted p-3 rounded">
                  {previewTemplate.header.type}: {previewTemplate.header.content}
                </p>
              </div>
            )}
            {previewTemplate?.templateContent && (
              <div>
                <h4 className="font-semibold mb-2">Content:</h4>
                <div className="text-sm bg-muted p-4 rounded whitespace-pre-wrap">
                  {previewTemplate.templateContent}
                </div>
              </div>
            )}
            {previewTemplate?.footer && (
              <div>
                <h4 className="font-semibold mb-2">Footer:</h4>
                <p className="text-sm bg-muted p-3 rounded">{previewTemplate.footer}</p>
              </div>
            )}
            {previewTemplate?.buttons && previewTemplate.buttons.length > 0 && (
              <div>
                <h4 className="font-semibold mb-2">Buttons:</h4>
                <div className="flex flex-wrap gap-2">
                  {previewTemplate.buttons.map((button, idx) => (
                    <Badge key={idx} variant="outline">
                      {button.text}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {previewTemplate?.variables && previewTemplate.variables.length > 0 && (
              <div>
                <h4 className="font-semibold mb-2">Variables:</h4>
                <div className="flex flex-wrap gap-2">
                  {previewTemplate.variables.map((variable, idx) => (
                    <Badge key={idx} variant="secondary">
                      {variable.name || variable}
                      {variable.position && ` ({{${variable.position}}})`}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default TemplatesPage;
