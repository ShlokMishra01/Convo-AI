"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { useApi } from "@/app/allutils/hooks/useApi";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  Plus,
  Workflow,
  Zap,
  Play,
  Pause,
  Copy,
  Trash2,
  Pencil,
  MoreVertical,
  Clock,
  Mail,
  MessageSquare,
  Phone,
  ArrowRight,
  Filter,
  CheckCircle2,
  XCircle,
  Activity,
  FolderOpen,
  Search,
} from "lucide-react";

const TRIGGER_TYPES = {
  call_outcome: { label: "Call Outcome", icon: Phone, color: "bg-muted text-foreground" },
  lead_stage: { label: "Lead Stage", icon: ArrowRight, color: "bg-muted text-foreground" },
  lead_created: { label: "Lead Created", icon: Plus, color: "bg-muted text-foreground" },
  lead_updated: { label: "Lead Updated", icon: Pencil, color: "bg-muted text-foreground" },
  time_based: { label: "Time Based", icon: Clock, color: "bg-muted text-foreground" },
  manual: { label: "Manual", icon: Zap, color: "bg-muted text-foreground" },
};

const WorkflowsPage = () => {
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [workflowToDelete, setWorkflowToDelete] = useState(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [newWorkflow, setNewWorkflow] = useState({
    name: "",
    description: "",
    categoryId: "",
  });

  const { activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();

  // Fetch categories (same endpoint as leads page)
  const { data: categoriesData } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId, role],
    queryFn: async () => {
      const res = await api.get("/category/get-categories");
      return res.data;
    },
  });

  const categories = categoriesData?.categories || [];

  // Fetch workflows
  const { data: workflowsData, isLoading } = useQuery({
    queryKey: ["workflows", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: async () => {
      const res = await api.get("/api/workflows");
      return res.data;
    },
  });

  const workflows = workflowsData?.data || [];

  // Filter workflows
  const filteredWorkflows = workflows.filter((w) => {
    const matchesCategory =
      selectedCategoryFilter === "all" ||
      w.categoryId?._id === selectedCategoryFilter ||
      w.categoryId === selectedCategoryFilter;
    const matchesSearch =
      !searchQuery ||
      w.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      w.description?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // Create workflow
  const createMutation = useMutation({
    mutationFn: async (data) => {
      const res = await api.post("/api/workflows", data);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      setCreateDialogOpen(false);
      setNewWorkflow({ name: "", description: "", categoryId: "" });
      toast.success("Workflow created");
      router.push(`/dashboard/workflows/builder?id=${data.data._id}`);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to create workflow");
    },
  });

  // Delete workflow
  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/api/workflows/${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      setDeleteDialogOpen(false);
      setWorkflowToDelete(null);
      toast.success("Workflow deleted");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to delete workflow");
    },
  });

  // Activate workflow
  const activateMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.post(`/api/workflows/${id}/activate`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow activated");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to activate workflow");
    },
  });

  // Deactivate workflow
  const deactivateMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.post(`/api/workflows/${id}/deactivate`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow deactivated");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to deactivate workflow");
    },
  });

  // Clone workflow
  const cloneMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.post(`/api/workflows/${id}/clone`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow cloned");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to clone workflow");
    },
  });

  const handleCreate = () => {
    if (!newWorkflow.name.trim()) {
      toast.error("Please enter a workflow name");
      return;
    }
    if (!newWorkflow.categoryId) {
      toast.error("Please select a voice agent");
      return;
    }
    createMutation.mutate({
      name: newWorkflow.name.trim(),
      description: newWorkflow.description.trim(),
      categoryId: newWorkflow.categoryId,
      trigger: {
        type: "manual",
        categories: [newWorkflow.categoryId],
      },
      isDraft: true,
      isActive: false,
    });
  };

  const getCategoryName = (workflow) => {
    if (workflow.categoryId?.category) return workflow.categoryId.category;
    const cat = categories.find((c) => c._id === workflow.categoryId);
    return cat?.category || "Unknown";
  };

  const getCategoryType = (workflow) => {
    if (workflow.categoryId?.type) return workflow.categoryId.type;
    const cat = categories.find((c) => c._id === workflow.categoryId);
    return cat?.type || "";
  };

  const getActionSummary = (workflow) => {
    if (!workflow.actions?.length) return "No actions configured";
    const types = workflow.actions.map((a) => {
      const t = TRIGGER_TYPES[a.type] || { label: a.type };
      return a.type === "send_email"
        ? "Email"
        : a.type === "send_sms"
        ? "SMS"
        : a.type === "send_whatsapp"
        ? "WhatsApp"
        : a.type === "wait"
        ? "Wait"
        : a.type === "update_lead"
        ? "Update"
        : a.type === "webhook"
        ? "Webhook"
        : a.type;
    });
    return types.join(" → ");
  };

  // Stats
  const activeCount = workflows.filter((w) => w.isActive).length;
  const draftCount = workflows.filter((w) => w.isDraft && !w.isActive).length;
  const totalExecutions = workflows.reduce(
    (sum, w) => sum + (w.stats?.totalTriggers || 0),
    0
  );

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Workflows</h1>
          <p className="text-muted-foreground mt-1">
            Automate your lead communication based on categories
          </p>
        </div>
        <Button onClick={() => setCreateDialogOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Create Workflow
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-lg">
                <Workflow className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{workflows.length}</p>
                <p className="text-sm text-muted-foreground">Total Workflows</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-success/15 rounded-lg">
                <CheckCircle2 className="h-5 w-5 text-success" />
              </div>
              <div>
                <p className="text-2xl font-bold">{activeCount}</p>
                <p className="text-sm text-muted-foreground">Active</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-warning/15 rounded-lg">
                <Pencil className="h-5 w-5 text-warning" />
              </div>
              <div>
                <p className="text-2xl font-bold">{draftCount}</p>
                <p className="text-sm text-muted-foreground">Drafts</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-muted rounded-lg">
                <Activity className="h-5 w-5 text-info" />
              </div>
              <div>
                <p className="text-2xl font-bold">{totalExecutions}</p>
                <p className="text-sm text-muted-foreground">Total Executions</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search workflows..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <Select
            value={selectedCategoryFilter}
            onValueChange={setSelectedCategoryFilter}
          >
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="All Voice Agents" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Voice Agents</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat._id} value={cat._id}>
                  {cat.category} ({cat.type})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Workflow List */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="pt-6 space-y-4">
                <div className="h-5 bg-muted rounded w-3/4" />
                <div className="h-4 bg-muted rounded w-1/2" />
                <div className="h-4 bg-muted rounded w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredWorkflows.length === 0 ? (
        <Card>
          <CardContent className="py-16">
            <div className="text-center space-y-4">
              <div className="flex justify-center">
                <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center">
                  <Workflow className="h-8 w-8 text-muted-foreground" />
                </div>
              </div>
              <div>
                <h3 className="text-lg font-semibold">No workflows yet</h3>
                <p className="text-muted-foreground mt-1">
                  Create your first workflow to automate lead communication
                </p>
              </div>
              <Button onClick={() => setCreateDialogOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Create Workflow
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredWorkflows.map((workflow) => {
            const triggerInfo = TRIGGER_TYPES[workflow.trigger?.type] || TRIGGER_TYPES.manual;
            const TriggerIcon = triggerInfo.icon;

            return (
              <Card
                key={workflow._id}
                className="group hover:shadow-md transition-all duration-200 cursor-pointer border"
                onClick={() => router.push(`/dashboard/workflows/builder?id=${workflow._id}`)}
              >
                <CardContent className="pt-6">
                  <div className="space-y-4">
                    {/* Header */}
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-lg truncate">
                          {workflow.name}
                        </h3>
                        {workflow.description && (
                          <p className="text-sm text-muted-foreground mt-1 line-clamp-2">
                            {workflow.description}
                          </p>
                        )}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenuItem
                            onClick={() => router.push(`/dashboard/workflows/builder?id=${workflow._id}`)}
                          >
                            <Pencil className="h-4 w-4 mr-2" />
                            Edit
                          </DropdownMenuItem>
                          {workflow.isActive ? (
                            <DropdownMenuItem onClick={() => deactivateMutation.mutate(workflow._id)}>
                              <Pause className="h-4 w-4 mr-2" />
                              Deactivate
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onClick={() => activateMutation.mutate(workflow._id)}>
                              <Play className="h-4 w-4 mr-2" />
                              Activate
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => cloneMutation.mutate(workflow._id)}>
                            <Copy className="h-4 w-4 mr-2" />
                            Clone
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => {
                              setWorkflowToDelete(workflow);
                              setDeleteDialogOpen(true);
                            }}
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    {/* Category & Status */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="text-xs">
                        <FolderOpen className="h-3 w-3 mr-1" />
                        {getCategoryName(workflow)}
                      </Badge>
                      <Badge
                        variant={workflow.isActive ? "default" : "secondary"}
                        className="text-xs"
                      >
                        {workflow.isActive ? "Active" : workflow.isDraft ? "Draft" : "Inactive"}
                      </Badge>
                      {getCategoryType(workflow) && (
                        <Badge variant="outline" className="text-xs capitalize">
                          {getCategoryType(workflow)}
                        </Badge>
                      )}
                    </div>

                    {/* Trigger */}
                    <div className={`flex items-center gap-2 text-sm px-3 py-2 rounded-lg ${triggerInfo.color}`}>
                      <TriggerIcon className="h-4 w-4" />
                      <span className="font-medium">{triggerInfo.label}</span>
                      {workflow.trigger?.callOutcome?.length > 0 && (
                        <span className="text-xs opacity-75">
                          ({workflow.trigger.callOutcome.join(", ")})
                        </span>
                      )}
                    </div>

                    {/* Actions Summary */}
                    <div className="text-sm text-muted-foreground">
                      <span className="font-medium">{workflow.actions?.length || 0}</span> action
                      {(workflow.actions?.length || 0) !== 1 ? "s" : ""} •{" "}
                      {getActionSummary(workflow)}
                    </div>

                    {/* Stats */}
                    {(workflow.stats?.totalTriggers > 0 || workflow.stats?.successfulExecutions > 0) && (
                      <div className="flex items-center gap-4 text-xs text-muted-foreground pt-2 border-t">
                        <span className="flex items-center gap-1">
                          <Zap className="h-3 w-3" />
                          {workflow.stats.totalTriggers} triggers
                        </span>
                        <span className="flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3 text-success" />
                          {workflow.stats.successfulExecutions} success
                        </span>
                        {workflow.stats.failedExecutions > 0 && (
                          <span className="flex items-center gap-1">
                            <XCircle className="h-3 w-3 text-destructive" />
                            {workflow.stats.failedExecutions} failed
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Workflow Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Create New Workflow</DialogTitle>
            <DialogDescription>
              Set up the basics for your workflow. You&apos;ll configure triggers and actions in the visual builder.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="wf-name">Workflow Name *</Label>
              <Input
                id="wf-name"
                placeholder="e.g., Send welcome email on new lead"
                value={newWorkflow.name}
                onChange={(e) =>
                  setNewWorkflow({ ...newWorkflow, name: e.target.value })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="wf-category">Voice Agent *</Label>
              <Select
                value={newWorkflow.categoryId}
                onValueChange={(val) =>
                  setNewWorkflow({ ...newWorkflow, categoryId: val })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a voice agent" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat) => (
                    <SelectItem key={cat._id} value={cat._id}>
                      <div className="flex items-center gap-2">
                        <FolderOpen className="h-4 w-4" />
                        <span>{cat.category}</span>
                        <Badge variant="outline" className="text-xs capitalize ml-1">
                          {cat.type}
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                This workflow will only trigger for leads in this category
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="wf-desc">Description</Label>
              <Textarea
                id="wf-desc"
                placeholder="Describe what this workflow does..."
                value={newWorkflow.description}
                onChange={(e) =>
                  setNewWorkflow({ ...newWorkflow, description: e.target.value })
                }
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? "Creating..." : "Create & Open Builder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Workflow</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{workflowToDelete?.name}&quot;? This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteMutation.mutate(workflowToDelete?._id)}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default WorkflowsPage;
