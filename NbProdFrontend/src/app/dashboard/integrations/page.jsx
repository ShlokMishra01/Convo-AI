"use client";
import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Mail,
  MessageSquare,
  Smartphone,
  MoreVertical,
  Plus,
  RefreshCw,
  Trash2,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  FileText,
  Search,
  Send,
  ExternalLink,
  Clock,
  Pencil,
} from "lucide-react";
import Image from "next/image";
import ConnectProviderDialog from "@/components/integrations/ConnectProviderDialog";
import AddCampaignDialog from "@/components/integrations/AddCampaignDialog";
import CampaignConfigDialog from "@/components/integrations/CampaignConfigDialog";
import CalendarTemplateDialog from "@/components/integrations/CalendarTemplateDialog";

// Provider icon file mapping
const getProviderIconPath = (provider) => {
  const providerLower = provider?.toLowerCase();
  const iconMap = {
    mailchimp: "/integration/mailchimp.jpeg",
    sendgrid: "/integration/sendgrid.svg",
    mailerlite: "/integration/mailerlite.svg",
    resend: "/integration/resendd.svg", // Note: file is named resendd.svg
    postmark: "/integration/postmark.png",
    mailgun: "/integration/mailgun.svg",
    gupshup: "/integration/gupshup.jpeg",
    aisensy: "/integration/aisensy.jpeg",
    interakt: "/integration/interakt.png",
    wati: "/integration/wati.jpeg",
    "360dialog": "/integration/360.jpeg",
    twilio_whatsapp: "/integration/twilio.svg",
    twilio: "/integration/twilio.svg",
    messagebird: "/integration/messagebird.svg",
    vonage: "/integration/vonage.jpeg",
    plivo: "/integration/plivo.jpeg",
  };
  return iconMap[providerLower] || null;
};

// Small square provider icon - uniform gray bg + border
const ProviderIcon = ({ provider, size = 36 }) => {
  const iconPath = getProviderIconPath(provider);
  const [imageError, setImageError] = useState(false);

  return (
    <div
      className="flex items-center justify-center rounded-xl bg-card border border-border overflow-hidden"
      style={{ width: size, height: size }}
    >
      {iconPath && !imageError ? (
        <Image
          src={iconPath}
          alt={provider || "Provider"}
          width={size}
          height={size}
          className="object-contain p-1 rounded-xl"
          style={{ maxWidth: "100%", maxHeight: "100%" }}
          onError={() => setImageError(true)}
          unoptimized
        />
      ) : (
        <Mail size={Math.round(size * 0.5)} className="text-muted-foreground" />
      )}
    </div>
  );
};

// All available providers
const AVAILABLE_PROVIDERS = {
  email: [
    {
      id: "mailchimp",
      name: "Mailchimp",
      description: "Email marketing platform with automation and analytics",
      website: "https://mailchimp.com",
      popular: true,
    },
    {
      id: "sendgrid",
      name: "SendGrid",
      description: "Twilio's email delivery platform for transactional emails",
      website: "https://sendgrid.com",
      popular: true,
    },
    {
      id: "resend",
      name: "Resend",
      description: "Modern email API for developers",
      website: "https://resend.com",
    },
  ],
  whatsapp: [
    {
      id: "gupshup",
      name: "Gupshup",
      description: "Conversational messaging platform for WhatsApp Business",
      website: "https://gupshup.io",
      popular: true,
    },
    {
      id: "aisensy",
      name: "AiSensy",
      description: "WhatsApp Business API platform with automation",
      website: "https://aisensy.com",
      popular: true,
    },
    {
      id: "twilio_whatsapp",
      name: "Twilio WhatsApp",
      description: "WhatsApp messaging via Twilio",
      website: "https://twilio.com",
    },
  ],
  calendar: [
    {
      id: "google_calendar",
      name: "Google Calendar",
      description: "Connect your Google Calendar to book meetings from workflows",
      website: "https://calendar.google.com",
      popular: true,
    },
  ],
  sms: [
    {
      id: "twilio",
      name: "Twilio",
      description: "Cloud communications platform for SMS and voice",
      website: "https://twilio.com",
      popular: true,
    },
    {
      id: "plivo",
      name: "Plivo",
      description: "SMS and voice API platform",
      website: "https://plivo.com",
    },
  ],
};

const IntegrationsPage = () => {
  const api = useApi();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { activeUserId, activeAgencyId, role, isSuperAdmin, token } = useAuthStore();
  const queryClient = useQueryClient();

  const [selectedType, setSelectedType] = useState("all");
  const [connectDialogOpen, setConnectDialogOpen] = useState(false);
  const [selectedProviderToConnect, setSelectedProviderToConnect] = useState(null);
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [providerToDelete, setProviderToDelete] = useState(null);
  const [templateSearch, setTemplateSearch] = useState("");
  const [addCampaignDialogOpen, setAddCampaignDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [configuringTemplate, setConfiguringTemplate] = useState(null);
  const [calendarTemplateDialogOpen, setCalendarTemplateDialogOpen] = useState(false);
  const [editingCalendarTemplate, setEditingCalendarTemplate] = useState(null);

  // Get provider from URL parameter
  const providerIdFromUrl = searchParams?.get('provider');

  // Fetch connected integrations
  const { data: integrationsData, isLoading } = useQuery({
    queryKey: ["integrations", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: async () => {
      const response = await api.get("/api/integrations");
      return response.data;
    },
  });

  // Handle calendar OAuth callback params
  useEffect(() => {
    const calendar = searchParams?.get("calendar");
    if (calendar === "success") {
      toast.success("Google Calendar connected successfully");
      queryClient.invalidateQueries(["integrations"]);
      router.replace("/dashboard/integrations", { scroll: false });
    } else if (calendar === "error") {
      toast.error(searchParams?.get("message") || "Failed to connect Google Calendar");
      router.replace("/dashboard/integrations", { scroll: false });
    }
  }, [searchParams, queryClient, router]);

  // Set selected provider from URL on mount
  useEffect(() => {
    if (providerIdFromUrl && integrationsData?.data) {
      const provider = integrationsData.data.find(
        (int) => int.provider === providerIdFromUrl || int._id === providerIdFromUrl
      );
      if (provider && (!selectedProvider || selectedProvider._id !== provider._id)) {
        setSelectedProvider(provider);
      }
    } else if (!providerIdFromUrl && selectedProvider) {
      // Clear selection if URL param is removed
      setSelectedProvider(null);
    }
  }, [providerIdFromUrl, integrationsData]);

  // Fetch templates for selected provider
  const { data: templatesData, isLoading: isLoadingTemplates } = useQuery({
    queryKey: ["templates", selectedProvider?._id],
    queryFn: async () => {
      if (!selectedProvider) return { data: [] };
      const response = await api.get(`/api/integrations/templates?providerId=${selectedProvider._id}`);
      return response.data;
    },
    enabled: !!selectedProvider,
  });

  // Fetch calendar templates for selected calendar provider
  const { data: calendarTemplatesData, refetch: refetchCalendarTemplates } = useQuery({
    queryKey: ["calendarTemplates", selectedProvider?._id, activeUserId, activeAgencyId],
    queryFn: async () => {
      if (!selectedProvider?._id || selectedProvider?.type !== "calendar") return { data: [] };
      try {
        const res = await api.get(`/api/calendar-templates/provider/${selectedProvider._id}`);
        return res.data;
      } catch (error) {
        return { data: [] };
      }
    },
    enabled: !!selectedProvider?._id && selectedProvider?.type === "calendar",
  });

  // Always define calendarTemplates to prevent undefined errors
  const calendarTemplates = (selectedProvider?.type === "calendar" && calendarTemplatesData?.data) ? calendarTemplatesData.data : [];

  // Fetch calendar event stats (events created count)
  const { data: calendarStatsData } = useQuery({
    queryKey: ["calendarStats", selectedProvider?._id, activeUserId, activeAgencyId],
    queryFn: async () => {
      if (!selectedProvider?._id || selectedProvider?.type !== "calendar") return null;
      try {
        const res = await api.get(`/api/workflows/calendar-stats?providerId=${selectedProvider._id}`);
        return res.data;
      } catch (error) {
        return { eventsCreated: 0, lastEventCreated: null };
      }
    },
    enabled: !!selectedProvider?._id && selectedProvider?.type === "calendar",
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
      setDeleteDialogOpen(false);
      setProviderToDelete(null);
      if (selectedProvider?._id === providerToDelete?._id) {
        setSelectedProvider(null);
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to disconnect provider");
    },
  });

  // Sync templates mutation
  const syncTemplatesMutation = useMutation({
    mutationFn: async (providerId) => {
      const response = await api.post(
        `/api/integrations/${providerId}/sync-templates`,
        {}
      );
      return response.data;
    },
    onSuccess: (data) => {
      toast.success(`${data.count} templates synced successfully`);
      queryClient.invalidateQueries(["integrations"]);
      queryClient.invalidateQueries(["templates"]);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to sync templates");
    },
  });

  // Delete manual template mutation
  const deleteTemplateMutation = useMutation({
    mutationFn: async (templateId) => {
      const response = await api.delete(
        `/api/integrations/templates/manual/${templateId}`
      );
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

  // Test connection mutation
  const testConnectionMutation = useMutation({
    mutationFn: async (providerId) => {
      const response = await api.post(
        `/api/integrations/${providerId}/test`,
        {}
      );
      return response.data;
    },
    onSuccess: (data) => {
      if (data.success) {
        toast.success("Connection test successful");
      } else {
        toast.error(data.message || "Connection test failed");
      }
      queryClient.invalidateQueries(["integrations"]);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Connection test failed");
    },
  });

  const connectedIntegrations = integrationsData?.data || [];
  const templates = templatesData?.data || [];

  const filteredTemplates = templates.filter((template) => {
    if (templateSearch) {
      const query = templateSearch.toLowerCase();
      return (
        template.templateName?.toLowerCase().includes(query) ||
        template.templateContent?.toLowerCase().includes(query) ||
        template.subject?.toLowerCase().includes(query)
      );
    }
    return true;
  });

  const getTemplateStatusBadge = (status) => {
    switch (status?.toLowerCase()) {
      case "approved":
        return (
          <Badge variant="outline" className="border-success/30 text-success bg-success/10 text-xs">
            <CheckCircle2 className="h-2.5 w-2.5 mr-1" />
            Approved
          </Badge>
        );
      case "pending":
        return (
          <Badge variant="outline" className="border-warning/30 text-warning bg-warning/10 text-xs">
            <Clock className="h-2.5 w-2.5 mr-1" />
            Pending
          </Badge>
        );
      case "rejected":
        return (
          <Badge variant="outline" className="border-destructive/30 text-destructive bg-destructive/10 text-xs">
            <XCircle className="h-2.5 w-2.5 mr-1" />
            Rejected
          </Badge>
        );
      default:
        return <Badge variant="outline" className="text-xs">{status || "Active"}</Badge>;
    }
  };

  const handleDelete = (provider) => {
    setProviderToDelete(provider);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = () => {
    if (providerToDelete) {
      deleteProviderMutation.mutate(providerToDelete._id);
    }
  };

  const handleConnectClick = (providerInfo) => {
    setSelectedProviderToConnect(providerInfo);
    setConnectDialogOpen(true);
  };

  const isProviderConnected = (providerId) => {
    return connectedIntegrations.some((int) => int.provider === providerId);
  };

  const getConnectedProvider = (providerId) => {
    return connectedIntegrations.find((int) => int.provider === providerId);
  };

  // Helper function to get provider priority for sorting
  const getProviderPriority = (providerId, provider) => {
    if (isProviderConnected(providerId)) return 1;
    if (provider?.disabled) return 4;
    if (providerId === "mailchimp" || providerId === "aisensy" || providerId === "google_calendar") return 2;
    return 3;
  };

  const handleConnectGoogleCalendar = async () => {
    try {
      const res = await api.post("/api/integrations/calendar/google/authorize", {});
      if (res.data?.authUrl) {
        window.location.href = res.data.authUrl;
      } else {
        toast.error("Failed to get authorization URL");
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to connect Google Calendar");
    }
  };

  // Provider Details View
  if (selectedProvider) {
    return (
      <div className="p-6 space-y-5 max-w-7xl mx-auto">
        {/* Header Section */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                setSelectedProvider(null);
                router.push('/dashboard/integrations');
              }}
              className="h-9 w-9"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-4">
              {selectedProvider.type === "calendar" && selectedProvider.provider === "google_calendar" ? (
                <Image
                  src="/integration/gcal.png"
                  alt="Google Calendar"
                  width={56}
                  height={56}
                  className="rounded-lg"
                />
              ) : (
                <ProviderIcon provider={selectedProvider.provider} size={56} />
              )}
              <div>
                <h1 className="text-2xl font-bold">{selectedProvider.displayName}</h1>
                <p className="text-muted-foreground text-sm capitalize mt-0.5">
                  {selectedProvider.provider} • {selectedProvider.type}
                </p>
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            {selectedProvider.type !== "calendar" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => testConnectionMutation.mutate(selectedProvider._id)}
                disabled={testConnectionMutation.isPending}
              >
                <Clock className="h-4 w-4 mr-2" />
                {testConnectionMutation.isPending ? "Testing..." : "Test"}
              </Button>
            )}
            {selectedProvider.type === "calendar" ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingCalendarTemplate(null);
                  setCalendarTemplateDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4 mr-2" />
                Create Template
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => syncTemplatesMutation.mutate(selectedProvider._id)}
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
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => handleDelete(selectedProvider)}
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
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-[11px] font-medium text-muted-foreground mb-1.5">Status</p>
            <Badge className="bg-success/10 text-success hover:bg-success/10 border-0">
              <CheckCircle2 className="h-3 w-3 mr-1.5" /> Connected
            </Badge>
          </div>
          {selectedProvider.type === "calendar" ? (
            <Card>
              <CardHeader className="pb-3 pt-4">
                <CardDescription className="text-xs font-medium flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" />
                  Events Created
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0 pb-4">
                <div className="text-2xl font-bold">
                  {calendarStatsData?.eventsCreated?.toLocaleString() || 0}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-3 pt-4">
                <CardDescription className="text-xs font-medium flex items-center gap-2">
                  <Send className="h-4 w-4" />
                  Messages Sent
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0 pb-4">
                <div className="text-2xl font-bold">
                  {selectedProvider.totalMessagesSent?.toLocaleString() || 0}
                </div>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader className="pb-3 pt-4">
              <CardDescription className="text-xs font-medium flex items-center gap-2">
                <FileText className="h-4 w-4" />
                Templates
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0 pb-4">
              <div className="text-2xl font-bold">
                {selectedProvider?.type === "calendar" ? (calendarTemplates?.length || 0) : (templatesData?.data?.length || 0)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-3 pt-4">
              <CardDescription className="text-xs font-medium">Last Used</CardDescription>
            </CardHeader>
            <CardContent className="pt-0 pb-4">
              <div className="text-sm font-medium">
                {calendarStatsData?.lastEventCreated
                  ? new Date(calendarStatsData.lastEventCreated).toLocaleDateString()
                  : "Never"}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Calendar Templates Section */}
        {selectedProvider.type === "calendar" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Templates</h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Create category-specific templates for calendar events
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingCalendarTemplate(null);
                  setCalendarTemplateDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4 mr-2" />
                Create Template
              </Button>
            </div>
            {calendarTemplates.length === 0 ? (
              <Card>
                <CardContent className="py-16">
                  <div className="text-center space-y-4">
                    <FileText className="h-12 w-12 mx-auto text-muted-foreground" />
                    <div>
                      <h3 className="text-base font-semibold">No templates yet</h3>
                      <p className="text-sm text-muted-foreground mt-1">
                        Create templates to easily configure calendar events in workflows
                      </p>
                    </div>
                    <Button onClick={() => {
                      setEditingCalendarTemplate(null);
                      setCalendarTemplateDialogOpen(true);
                    }}>
                      <Plus className="h-4 w-4 mr-2" />
                      Create First Template
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2">
                {calendarTemplates.map((template) => (
                  <Card key={template._id} className="hover:border-border transition-colors">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <h3 className="font-semibold">{template.templateName}</h3>
                            <Badge variant="outline" className="text-xs">
                              {template.categoryId?.category || "Voice Agent"}
                            </Badge>
                          </div>
                          {template.description && (
                            <p className="text-sm text-muted-foreground mb-3">{template.description}</p>
                          )}
                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                              <span className="text-muted-foreground">Title:</span>{" "}
                              <span className="font-medium">{template.title}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Duration:</span>{" "}
                              <span className="font-medium">{template.durationMinutes} min</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Start Time:</span>{" "}
                              <span className="font-medium">{template.startTimeField}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Type:</span>{" "}
                              <span className="font-medium">
                                {template.isInternalBooking ? "Internal" : "External"}
                                {template.sendMeetingLink && !template.isInternalBooking && " (with link)"}
                              </span>
                            </div>
                          </div>
                          <div className="mt-2 text-xs text-muted-foreground">
                            Used {template.usedInWorkflows || 0} time{template.usedInWorkflows !== 1 ? "s" : ""}
                            {template.lastUsedAt && ` • Last used ${new Date(template.lastUsedAt).toLocaleDateString()}`}
                          </div>
                        </div>
                        <div className="flex gap-2 ml-4">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingCalendarTemplate(template);
                              setCalendarTemplateDialogOpen(true);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              if (confirm("Are you sure you want to delete this template?")) {
                                try {
                                  await api.delete(`/api/calendar-templates/${template._id}`);
                                  toast.success("Template deleted successfully");
                                  refetchCalendarTemplates();
                                } catch (error) {
                                  toast.error(error.response?.data?.message || "Failed to delete template");
                                }
                              }
                            }}
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Templates</h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {selectedProvider.provider === "aisensy"
                    ? "Campaigns from AiSensy"
                    : `Templates synced from ${selectedProvider.displayName}`}
                </p>
              </div>
            <div className="flex items-center gap-2">
              {(selectedProvider.provider === "aisensy" || selectedProvider.provider?.toLowerCase() === "aisensy") && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    console.log("Add Campaign button clicked (header)", { 
                      provider: selectedProvider.provider,
                      addCampaignDialogOpen,
                      selectedProvider
                    });
                    setEditingTemplate(null);
                    setAddCampaignDialogOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Campaign
                </Button>
              )}
              <div className="relative w-64">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search templates..."
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  className="pl-10 h-9"
                />
              </div>
            </div>
          </div>

          {isLoadingTemplates ? (
            <Card>
              <CardContent className="py-16">
                <div className="flex items-center justify-center">
                  <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
          ) : filteredTemplates.length === 0 ? (
            <Card>
              <CardContent className="py-16">
                <div className="text-center space-y-4">
                  <FileText className="h-12 w-12 mx-auto text-muted-foreground" />
                  <div>
                    <h3 className="text-base font-semibold">No templates found</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      {templateSearch
                        ? "Try adjusting your search"
                        : "Sync templates to get started"}
                    </p>
                  </div>
                  {!templateSearch && (
                    <div className="flex gap-2 justify-center">
                      {(selectedProvider.provider === "aisensy" || selectedProvider.provider?.toLowerCase() === "aisensy") ? (
                        <Button
                          variant="outline"
                          onClick={() => {
                            console.log("Add Campaign button clicked", { 
                              provider: selectedProvider.provider,
                              addCampaignDialogOpen,
                              selectedProvider
                            });
                            setEditingTemplate(null);
                            setAddCampaignDialogOpen(true);
                            console.log("Set addCampaignDialogOpen to true");
                          }}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Add Campaign
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          onClick={() => syncTemplatesMutation.mutate(selectedProvider._id)}
                        >
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Sync Templates
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {filteredTemplates.map((template) => (
                <div
                  key={template._id}
                  className="group relative flex items-center gap-4 p-4 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-200"
                >
                  {/* Template Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1.5">
                      <h3 className="text-sm font-semibold text-foreground truncate">
                        {template.templateName}
                      </h3>
                      {getTemplateStatusBadge(template.status)}
                      {template.manuallyAdded && (
                        <Badge variant="outline" className="text-xs">
                          Manual
                        </Badge>
                      )}
                    </div>
                    {template.subject && (
                      <p className="text-sm text-muted-foreground mb-2">
                        Subject: {template.subject}
                      </p>
                    )}
                    {template.templateContent && (
                      <p className="text-sm text-muted-foreground mb-2 line-clamp-2">
                        {template.templateContent}
                      </p>
                    )}
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span>Used in: {template.usedInWorkflows || 0} workflow{template.usedInWorkflows !== 1 ? "s" : ""}</span>
                      <span>•</span>
                      <span>Sent: {template.totalSent?.toLocaleString() || 0} times</span>
                    </div>
                  </div>
                  {/* Actions for manual templates */}
                  {template.manuallyAdded && selectedProvider.provider === "aisensy" && (
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingTemplate(template);
                          setAddCampaignDialogOpen(true);
                        }}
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
                        className="text-destructive hover:text-destructive/80"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          </div>
        )}

        {/* Dialogs - Must be inside provider details view */}
        <ConnectProviderDialog
          open={connectDialogOpen}
          onOpenChange={setConnectDialogOpen}
          initialProvider={selectedProviderToConnect}
          onSuccess={async () => {
            await queryClient.invalidateQueries(["integrations"]);
            await queryClient.refetchQueries(["integrations", activeUserId, activeAgencyId, role, isSuperAdmin]);
            setConnectDialogOpen(false);
            setSelectedProviderToConnect(null);
          }}
        />

        <AddCampaignDialog
          key={`add-campaign-${selectedProvider?._id || 'none'}`}
          open={addCampaignDialogOpen && !!selectedProvider && (selectedProvider.provider === "aisensy" || selectedProvider.provider?.toLowerCase() === "aisensy")}
          onOpenChange={(open) => {
            console.log("AddCampaignDialog onOpenChange", { open, addCampaignDialogOpen, selectedProvider });
            setAddCampaignDialogOpen(open);
            if (!open) {
              setEditingTemplate(null);
            }
          }}
          provider={selectedProvider}
          template={editingTemplate}
          onSuccess={() => {
            queryClient.invalidateQueries(["templates"]);
            queryClient.invalidateQueries(["integrations"]);
            setEditingTemplate(null);
            setAddCampaignDialogOpen(false);
          }}
        />

        <CampaignConfigDialog
          open={configDialogOpen && selectedProvider && (selectedProvider.provider === "aisensy" || selectedProvider.provider?.toLowerCase() === "aisensy")}
          onOpenChange={setConfigDialogOpen}
          template={configuringTemplate}
          provider={selectedProvider}
          categoryId={null}
          onSuccess={() => {
            queryClient.invalidateQueries(["templates"]);
            queryClient.invalidateQueries(["integrations"]);
            setConfiguringTemplate(null);
          }}
        />

        <CalendarTemplateDialog
          key={`calendar-template-${selectedProvider?._id || 'none'}`}
          provider={selectedProvider}
          template={editingCalendarTemplate}
          open={calendarTemplateDialogOpen}
          onOpenChange={(open) => {
            console.log("CalendarTemplateDialog onOpenChange", { open, selectedProvider, calendarTemplateDialogOpen });
            setCalendarTemplateDialogOpen(open);
            if (!open) setEditingCalendarTemplate(null);
          }}
          onSuccess={() => {
            refetchCalendarTemplates();
            setCalendarTemplateDialogOpen(false);
            setEditingCalendarTemplate(null);
          }}
        />

        <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="text-lg">Disconnect Provider?</AlertDialogTitle>
              <AlertDialogDescription className="text-sm">
                Are you sure you want to disconnect {providerToDelete?.displayName}? This will:
                <ul className="list-disc list-inside mt-2 space-y-1 text-xs">
                  <li>Remove all cached templates</li>
                  <li>Disable workflows using this provider</li>
                  <li>Delete all connection data</li>
                </ul>
                <p className="mt-2 font-semibold text-destructive text-xs">This action cannot be undone.</p>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="text-sm">Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={confirmDelete}
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground text-sm"
              >
                Disconnect
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  // Render a single provider card
  const renderProviderCard = (provider, type) => {
    const connected = isProviderConnected(provider.id);
    const connectedProvider = getConnectedProvider(provider.id);
    const isCalendar = type === "calendar";
    const isGoogleCal = provider.id === "google_calendar";
    const isAvailable = connected || !provider.disabled;
    const isDisabled = provider.disabled;

    return (
      <div
        key={provider.id}
        className={`bg-card rounded-xl border border-border p-4 flex flex-col transition-all duration-200 ${
          isAvailable && !isDisabled ? 'hover:shadow-sm hover:border-border/80' : 'opacity-60'
        }`}
      >
        {/* Top row: icon left, status right */}
        <div className="flex items-start justify-between mb-4">
          {isCalendar && isGoogleCal ? (
            <Image
              src="/integration/gcal.png"
              alt="Google Calendar"
              width={40}
              height={40}
              className="rounded-lg"
            />
          ) : (
            <ProviderIcon provider={provider.id} size={40} />
          )}
          {connected ? (
            <span className="text-[10px] font-medium flex items-center gap-1 text-success">
              <CheckCircle2 className="h-3 w-3" /> Connected
            </span>
          ) : isDisabled ? (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">Soon</Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">Available</Badge>
          )}
        </div>

        {/* App name */}
        <h3 className={`text-sm font-semibold mb-0.5 ${isAvailable && !isDisabled ? 'text-foreground' : 'text-muted-foreground'}`}>
          {provider.name}
        </h3>

        {/* Description - truncated to 2 lines for uniform height */}
        <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2 mb-3 min-h-[2rem]">
          {provider.description}
        </p>

        {/* Bottom button - full width */}
        <div className="mt-auto">
          {connected ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (connectedProvider.provider === "aisensy") {
                    router.push("/dashboard/integrations/aisensy");
                  } else if (connectedProvider.provider === "mailchimp") {
                    router.push("/dashboard/integrations/mailchimp");
                  } else if (connectedProvider.type === "calendar") {
                    setSelectedProvider(connectedProvider);
                    router.push(`/dashboard/integrations?provider=${connectedProvider.provider}`);
                  } else {
                    setSelectedProvider(connectedProvider);
                    router.push(`/dashboard/integrations?provider=${connectedProvider.provider}`);
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-foreground bg-muted/30 border border-border rounded-lg hover:bg-muted/50 transition-colors"
              >
                View Details
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="inline-flex items-center justify-center w-8 h-8 text-muted-foreground bg-card border border-border rounded-lg hover:bg-muted/30 transition-colors">
                    <MoreVertical className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  {connectedProvider.type !== "calendar" && (
                    <DropdownMenuItem
                      onClick={() => testConnectionMutation.mutate(connectedProvider._id)}
                      className="text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-2" />
                      Test Connection
                    </DropdownMenuItem>
                  )}
                  {connectedProvider.type !== "calendar" && (
                    <DropdownMenuItem
                      onClick={() => syncTemplatesMutation.mutate(connectedProvider._id)}
                      className="text-xs"
                    >
                      <RefreshCw className="h-3.5 w-3.5 mr-2" />
                      Sync Templates
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => handleDelete(connectedProvider)}
                    className="text-destructive text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-2" />
                    Disconnect
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            ) : isDisabled ? (
              <button
                disabled
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 h-8 text-xs font-medium text-muted-foreground bg-muted/20 border border-border rounded-lg cursor-not-allowed"
              >
                <Clock className="h-3.5 w-3.5" />
                Coming Soon
              </button>
            ) : isCalendar && isGoogleCal ? (
              <button
                onClick={handleConnectGoogleCalendar}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 h-8 text-xs font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted/30 transition-colors"
              >
                Connect
              </button>
            ) : (
              <button
                onClick={() => {
                  setSelectedProviderToConnect({ provider: provider.id, type: type, name: provider.name });
                  setConnectDialogOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 h-8 text-xs font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted/30 transition-colors"
              >
                Connect
              </button>
            )}
        </div>
      </div>
    );
  };

  const typeFilters = [
    { value: "all", label: "All" },
    { value: "email", label: "Email" },
    { value: "whatsapp", label: "WhatsApp" },
    { value: "sms", label: "SMS" },
    { value: "calendar", label: "Calendar" },
  ];

  const totalProviders =
    AVAILABLE_PROVIDERS.email.length +
    AVAILABLE_PROVIDERS.whatsapp.length +
    AVAILABLE_PROVIDERS.sms.length +
    AVAILABLE_PROVIDERS.calendar.length;

  // Main Integrations Page
  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div className="animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Mail className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Integrations</h1>
            <p className="text-sm text-muted-foreground">Connect communication providers · {connectedIntegrations.length} connected</p>
          </div>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1 w-fit animate-fadeInUp" style={{ animationDelay: "50ms" }}>
        {typeFilters.map((filter) => (
          <button
            key={filter.value}
            onClick={() => setSelectedType(filter.value)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-all ${
              selectedType === filter.value
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="flex items-center justify-center h-48">
          <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-8">
          {/* Email Providers */}
          {(selectedType === "all" || selectedType === "email") && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider">Email Providers</h2>
                <span className="text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded-full">{AVAILABLE_PROVIDERS.email.length}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {AVAILABLE_PROVIDERS.email
                  .sort((a, b) => {
                    const aPriority = getProviderPriority(a.id, a);
                    const bPriority = getProviderPriority(b.id, b);
                    return aPriority - bPriority;
                  })
                  .map((provider) => renderProviderCard(provider, "email"))}
              </div>
            </section>
          )}

          {/* WhatsApp Providers */}
          {(selectedType === "all" || selectedType === "whatsapp") && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider">WhatsApp Providers</h2>
                <span className="text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded-full">{AVAILABLE_PROVIDERS.whatsapp.length}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {AVAILABLE_PROVIDERS.whatsapp
                  .sort((a, b) => {
                    const aPriority = getProviderPriority(a.id, a);
                    const bPriority = getProviderPriority(b.id, b);
                    return aPriority - bPriority;
                  })
                  .map((provider) => renderProviderCard(provider, "whatsapp"))}
              </div>
            </section>
          )}

          {/* SMS Providers */}
          {(selectedType === "all" || selectedType === "sms") && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider">SMS Providers</h2>
                <span className="text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded-full">{AVAILABLE_PROVIDERS.sms.length}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {AVAILABLE_PROVIDERS.sms
                  .sort((a, b) => {
                    const aPriority = getProviderPriority(a.id, a);
                    const bPriority = getProviderPriority(b.id, b);
                    return aPriority - bPriority;
                  })
                  .map((provider) => renderProviderCard(provider, "sms"))}
              </div>
            </section>
          )}

          {/* Calendar Providers */}
          {(selectedType === "all" || selectedType === "calendar") && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider">Calendar Providers</h2>
                <span className="text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded-full">{AVAILABLE_PROVIDERS.calendar.length}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {AVAILABLE_PROVIDERS.calendar
                  .sort((a, b) => {
                    const aPriority = getProviderPriority(a.id, a);
                    const bPriority = getProviderPriority(b.id, b);
                    return aPriority - bPriority;
                  })
                  .map((provider) => renderProviderCard(provider, "calendar"))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Connect Provider Dialog */}
      <ConnectProviderDialog
        open={connectDialogOpen}
        onOpenChange={setConnectDialogOpen}
        initialProvider={selectedProviderToConnect}
        onSuccess={async () => {
          // Invalidate and refetch integrations to show updated status
          await queryClient.invalidateQueries(["integrations"]);
          await queryClient.refetchQueries(["integrations", activeUserId, activeAgencyId, role, isSuperAdmin]);
          setConnectDialogOpen(false);
          setSelectedProviderToConnect(null);
        }}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg">Disconnect Provider?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              Are you sure you want to disconnect {providerToDelete?.displayName}? This will:
              <ul className="list-disc list-inside mt-2 space-y-1 text-xs">
                <li>Remove all cached templates</li>
                <li>Disable workflows using this provider</li>
                <li>Delete all connection data</li>
              </ul>
              <p className="mt-2 font-semibold text-destructive text-xs">This action cannot be undone.</p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-sm">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground text-sm"
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default IntegrationsPage;
