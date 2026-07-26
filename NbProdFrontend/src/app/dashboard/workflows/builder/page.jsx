"use client";
import React, { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useNodesState, useEdgesState } from "reactflow";

import WorkflowCanvas from "@/components/workflows/WorkflowCanvas";
import WorkflowSidebar from "@/components/workflows/WorkflowSidebar";
import TriggerConfigDialog from "@/components/workflows/dialogs/TriggerConfigDialog";
import ActionConfigDialog from "@/components/workflows/dialogs/ActionConfigDialog";
import ConditionConfigDialog from "@/components/workflows/dialogs/ConditionConfigDialog";
import WaitConfigDialog from "@/components/workflows/dialogs/WaitConfigDialog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import {
  ArrowLeft,
  Save,
  Play,
  Pause,
  Loader2,
  FolderOpen,
  Pencil,
  Check,
} from "lucide-react";

/**
 * Convert React Flow canvas state → workflow model format
 */
function canvasToWorkflow(nodes, edges) {
  const triggerNode = nodes.find((n) => n.type === "trigger");
  const conditionNodes = nodes.filter((n) => n.type === "condition");
  const actionAndWaitNodes = nodes.filter(
    (n) => n.type === "action" || n.type === "wait"
  );

  // Order actions by tracing edges from trigger
  const orderedActions = orderNodesByEdges(triggerNode, actionAndWaitNodes, conditionNodes, edges);

  // Build trigger
  const trigger = triggerNode
    ? {
        type: triggerNode.data.triggerType || "manual",
        callOutcome: triggerNode.data.callOutcome || [],
        leadStage: triggerNode.data.leadStage || [],
        leadSource: triggerNode.data.leadSource || [],
        customField: triggerNode.data.customField || {},
        timeConfig: triggerNode.data.timeConfig || {},
      }
    : { type: "manual" };

  // Build conditions
  const conditions = conditionNodes.flatMap((n) => n.data.conditions || []);

  // Build actions
  const actions = orderedActions.map((node, index) => {
    if (node.type === "wait") {
      return {
        type: "wait",
        order: index + 1,
        waitConfig: node.data.waitConfig || {},
        delay: 0,
        retryOnFailure: false,
        maxRetries: 0,
        retryDelay: 0,
      };
    }
    return {
      type: node.data.actionType,
      order: index + 1,
      providerId: node.data.providerId || undefined,
      templateId: node.data.templateId || undefined,
      variableMapping: node.data.variableMapping || [],
      emailConfig: node.data.emailConfig || {},
      phoneConfig: node.data.phoneConfig || {},
      leadUpdate: node.data.leadUpdate || {},
      webhookConfig: node.data.webhookConfig || {},
      calendarConfig: node.data.calendarConfig || {},
      delay: node.data.delay || 0,
      retryOnFailure: node.data.retryOnFailure ?? true,
      maxRetries: node.data.maxRetries || 3,
      retryDelay: node.data.retryDelay || 1,
    };
  });

  return { trigger, conditions, actions };
}

/**
 * Order action/wait nodes by tracing edges from trigger
 */
function orderNodesByEdges(triggerNode, actionNodes, conditionNodes, edges) {
  if (!triggerNode || actionNodes.length === 0) return actionNodes;

  const allNodes = [triggerNode, ...conditionNodes, ...actionNodes];
  const adjacencyMap = {};

  edges.forEach((edge) => {
    if (!adjacencyMap[edge.source]) adjacencyMap[edge.source] = [];
    adjacencyMap[edge.source].push(edge.target);
  });

  // BFS from trigger node
  const ordered = [];
  const visited = new Set();
  const queue = [triggerNode.id];

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const currentNode = allNodes.find((n) => n.id === currentId);
    if (currentNode && (currentNode.type === "action" || currentNode.type === "wait")) {
      ordered.push(currentNode);
    }

    const neighbors = adjacencyMap[currentId] || [];
    neighbors.forEach((nId) => {
      if (!visited.has(nId)) queue.push(nId);
    });
  }

  // Add any unconnected nodes at the end (fallback)
  actionNodes.forEach((node) => {
    if (!ordered.find((o) => o.id === node.id)) {
      ordered.push(node);
    }
  });

  return ordered;
}

/**
 * Convert workflow model → React Flow canvas state
 */
function workflowToCanvas(workflow) {
  // If canvasData exists, use it directly
  if (workflow.canvasData?.nodes?.length > 0) {
    return {
      nodes: workflow.canvasData.nodes,
      edges: workflow.canvasData.edges || [],
    };
  }

  // Otherwise, build from workflow model
  const nodes = [];
  const edges = [];
  const xCenter = 300;
  let yPosition = 50;

  // Trigger node
  if (workflow.trigger?.type) {
    nodes.push({
      id: "trigger_initial",
      type: "trigger",
      position: { x: xCenter - 130, y: yPosition },
      data: {
        label: "Trigger",
        triggerType: workflow.trigger.type,
        callOutcome: workflow.trigger.callOutcome || [],
        leadStage: workflow.trigger.leadStage || [],
        leadSource: workflow.trigger.leadSource || [],
        customField: workflow.trigger.customField || {},
        timeConfig: workflow.trigger.timeConfig || {},
      },
    });
    yPosition += 180;
  }

  // Condition node (if conditions exist)
  if (workflow.conditions?.length > 0) {
    const condId = "condition_initial";
    nodes.push({
      id: condId,
      type: "condition",
      position: { x: xCenter - 130, y: yPosition },
      data: {
        label: "Condition",
        conditions: workflow.conditions,
      },
    });

    if (nodes.length > 1) {
      edges.push({
        id: `e_trigger_${condId}`,
        source: "trigger_initial",
        target: condId,
        type: "smoothstep",
        animated: true,
        style: { strokeWidth: 2, stroke: "hsl(var(--muted-foreground))" },
      });
    }
    yPosition += 180;
  }

  // Action nodes
  const sortedActions = (workflow.actions || []).sort(
    (a, b) => (a.order || 0) - (b.order || 0)
  );

  sortedActions.forEach((action, index) => {
    const nodeId = `action_${index}`;
    const nodeType = action.type === "wait" ? "wait" : "action";

    nodes.push({
      id: nodeId,
      type: nodeType,
      position: { x: xCenter - 130, y: yPosition },
      data:
        nodeType === "wait"
          ? {
              label: "Wait",
              waitConfig: action.waitConfig || {},
            }
          : {
              label: action.type,
              actionType: action.type,
              providerId: action.providerId?._id || action.providerId || "",
              providerName: action.providerId?.displayName || action.providerId?.provider || "",
              templateId: action.templateId?._id || action.templateId || "",
              templateName: action.templateId?.templateName || "",
              calendarTemplateName: action.calendarConfig?.templateId ? (action.calendarTemplateName || "") : "",
              variableMapping: action.variableMapping || [],
              emailConfig: action.emailConfig || {},
              phoneConfig: action.phoneConfig || {},
              leadUpdate: action.leadUpdate || {},
              webhookConfig: action.webhookConfig || {},
              calendarConfig: action.calendarConfig || {},
              delay: action.delay || 0,
              retryOnFailure: action.retryOnFailure ?? true,
              maxRetries: action.maxRetries || 3,
            },
    });

    // Connect to previous node
    const prevNodeId =
      index === 0
        ? workflow.conditions?.length > 0
          ? "condition_initial"
          : "trigger_initial"
        : `action_${index - 1}`;

    edges.push({
      id: `e_${prevNodeId}_${nodeId}`,
      source: prevNodeId,
      target: nodeId,
      type: "smoothstep",
      animated: true,
      style: { strokeWidth: 2, stroke: "hsl(var(--muted-foreground))" },
    });

    yPosition += 160;
  });

  return { nodes, edges };
}

const WorkflowBuilderPage = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const workflowId = searchParams.get("id");

  const api = useApi();
  const { activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();
  const queryClient = useQueryClient();

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [mounted, setMounted] = useState(false);

  // Workflow metadata
  const [workflowName, setWorkflowName] = useState("");
  const [isEditingName, setIsEditingName] = useState(false);
  const [workflowDescription, setWorkflowDescription] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [isActive, setIsActive] = useState(false);
  const [isDraft, setIsDraft] = useState(true);

  // Dialog state
  const [triggerDialogOpen, setTriggerDialogOpen] = useState(false);
  const [actionDialogOpen, setActionDialogOpen] = useState(false);
  const [conditionDialogOpen, setConditionDialogOpen] = useState(false);
  const [waitDialogOpen, setWaitDialogOpen] = useState(false);
  const [selectedNode, setSelectedNode] = useState(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Track whether the canvas has been initialized from server data (only once).
  const canvasInitialized = useRef(false);

  // Fetch workflow data — disable refetch-on-focus to prevent background refetches
  // from overwriting unsaved canvas edits the user made since last save.
  const { data: workflowData, isLoading } = useQuery({
    queryKey: ["workflow", workflowId],
    queryFn: async () => {
      const res = await api.get(`/api/workflows/${workflowId}`);
      return res.data;
    },
    enabled: !!workflowId && mounted,
    refetchOnWindowFocus: false,
  });

  // Initialize canvas from workflow data (first load only).
  // Subsequent workflowData updates (after save) only sync metadata — they must NOT
  // reset nodes/edges, as that would overwrite the user's in-progress canvas edits.
  useEffect(() => {
    if (workflowData?.data) {
      const workflow = workflowData.data;
      setWorkflowName(workflow.name || "");
      setWorkflowDescription(workflow.description || "");
      setCategoryId(workflow.categoryId?._id || workflow.categoryId || "");
      setCategoryName(workflow.categoryId?.category || "");
      setIsActive(workflow.isActive || false);
      setIsDraft(workflow.isDraft ?? true);

      if (!canvasInitialized.current) {
        const { nodes: initialNodes, edges: initialEdges } = workflowToCanvas(workflow);
        setNodes(initialNodes);
        setEdges(initialEdges);
        canvasInitialized.current = true;
      }
    }
  }, [workflowData, setNodes, setEdges]);

  // Save workflow
  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const res = await api.put(`/api/workflows/${workflowId}`, data);
      return res.data;
    },
    onSuccess: (data, _, context) => {
      if (data?.data?.isDraft !== undefined) setIsDraft(data.data.isDraft);
      if (data?.data?.isActive !== undefined) setIsActive(data.data.isActive);
      queryClient.invalidateQueries({ queryKey: ["workflow", workflowId] });
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      if (!context?.silent) toast.success("Workflow saved");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to save workflow");
    },
  });

  // Activate mutation
  const activateMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/api/workflows/${workflowId}/activate`);
      return res.data;
    },
    onSuccess: () => {
      setIsActive(true);
      setIsDraft(false);
      queryClient.invalidateQueries({ queryKey: ["workflow", workflowId] });
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow activated");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to activate");
    },
  });

  // Deactivate mutation
  const deactivateMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/api/workflows/${workflowId}/deactivate`);
      return res.data;
    },
    onSuccess: () => {
      setIsActive(false);
      queryClient.invalidateQueries({ queryKey: ["workflow", workflowId] });
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow deactivated");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to deactivate");
    },
  });

  const buildSavePayload = useCallback(() => {
    const { trigger, conditions, actions } = canvasToWorkflow(nodes, edges);

    // Update trigger categories to include the workflow's category
    if (categoryId) {
      trigger.categories = [categoryId];
    }

    return {
      name: workflowName,
      description: workflowDescription,
      trigger,
      conditions,
      actions,
      canvasData: {
        nodes,
        edges,
        viewport: { x: 0, y: 0, zoom: 1 },
      },
    };
  }, [nodes, edges, workflowName, workflowDescription, categoryId]);

  const handleSave = useCallback(() => {
    saveMutation.mutate(buildSavePayload());
  }, [saveMutation, buildSavePayload]);

  const handleSaveAndActivate = useCallback(async () => {
    try {
      await saveMutation.mutateAsync(buildSavePayload());
      activateMutation.mutate();
    } catch {
      // Save failed — don't activate
    }
  }, [saveMutation, activateMutation, buildSavePayload]);

  const handleNodeDoubleClick = useCallback((node) => {
    setSelectedNode(node);
    switch (node.type) {
      case "trigger":
        setTriggerDialogOpen(true);
        break;
      case "condition":
        setConditionDialogOpen(true);
        break;
      case "action":
        setActionDialogOpen(true);
        break;
      case "wait":
        setWaitDialogOpen(true);
        break;
    }
  }, []);

  const handleTriggerSave = useCallback(
    (nodeId, config) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  ...config,
                },
              }
            : n
        )
      );
    },
    [setNodes]
  );

  const handleActionSave = useCallback(
    (nodeId, config) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  ...config,
                },
              }
            : n
        )
      );
    },
    [setNodes]
  );

  const handleConditionSave = useCallback(
    (nodeId, config) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  ...config,
                },
              }
            : n
        )
      );
    },
    [setNodes]
  );

  const handleWaitSave = useCallback(
    (nodeId, config) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  ...config,
                },
              }
            : n
        )
      );
    },
    [setNodes]
  );

  const hasTrigger = useMemo(() => nodes.some((n) => n.type === "trigger"), [nodes]);

  if (!mounted) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-64px)]">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-sm text-muted-foreground">Loading workflow...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-64px)]">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push("/dashboard/workflows")}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>

          <div className="flex items-center gap-2">
            {isEditingName ? (
              <div className="flex items-center gap-2">
                <Input
                  value={workflowName}
                  onChange={(e) => setWorkflowName(e.target.value)}
                  className="h-8 w-64 text-lg font-semibold"
                  autoFocus
                  onBlur={() => setIsEditingName(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setIsEditingName(false);
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setIsEditingName(false)}
                >
                  <Check className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <button
                className="flex items-center gap-2 hover:bg-muted px-2 py-1 rounded-lg transition-colors"
                onClick={() => setIsEditingName(true)}
              >
                <h2 className="text-lg font-semibold">
                  {workflowName || "Untitled Workflow"}
                </h2>
                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            )}
          </div>

          {categoryName && (
            <Badge variant="outline" className="text-xs">
              <FolderOpen className="h-3 w-3 mr-1" />
              {categoryName}
            </Badge>
          )}

          <Badge
            variant={isActive && !isDraft ? "default" : "secondary"}
            className={`text-xs ${isActive && isDraft ? "border-warning/40 bg-warning/10 text-warning" : ""}`}
          >
            {isActive && !isDraft ? "Live" : isActive && isDraft ? "Unpublished changes" : isDraft ? "Draft" : "Inactive"}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSave}
                  disabled={saveMutation.isPending}
                >
                  {saveMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Save
                </Button>
              </TooltipTrigger>
              <TooltipContent>Save workflow as draft</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {isActive && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => deactivateMutation.mutate()}
              disabled={deactivateMutation.isPending}
            >
              {deactivateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Pause className="h-4 w-4 mr-2" />}
              Deactivate
            </Button>
          )}
          {(!isActive || isDraft) && (
            <Button
              size="sm"
              onClick={handleSaveAndActivate}
              disabled={saveMutation.isPending || activateMutation.isPending}
              className={isActive && isDraft ? "bg-warning text-warning-foreground hover:bg-warning/90" : ""}
            >
              {activateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Play className="h-4 w-4 mr-2" />}
              {isActive && isDraft ? "Publish changes" : "Publish"}
            </Button>
          )}
        </div>
      </div>

      {/* Builder Area */}
      <div className="flex flex-1 overflow-hidden">
        <WorkflowSidebar hasTrigger={hasTrigger} />
        <WorkflowCanvas
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          setNodes={setNodes}
          setEdges={setEdges}
          onNodeDoubleClick={handleNodeDoubleClick}
        />
      </div>

      {/* Dialogs */}
      <TriggerConfigDialog
        open={triggerDialogOpen}
        onOpenChange={setTriggerDialogOpen}
        node={selectedNode}
        onSave={handleTriggerSave}
        categoryId={categoryId}
      />
      <ActionConfigDialog
        open={actionDialogOpen}
        onOpenChange={setActionDialogOpen}
        node={selectedNode}
        onSave={handleActionSave}
        categoryId={categoryId}
      />
      <ConditionConfigDialog
        open={conditionDialogOpen}
        onOpenChange={setConditionDialogOpen}
        node={selectedNode}
        onSave={handleConditionSave}
        categoryId={categoryId}
      />
      <WaitConfigDialog
        open={waitDialogOpen}
        onOpenChange={setWaitDialogOpen}
        node={selectedNode}
        onSave={handleWaitSave}
      />
    </div>
  );
};

export default WorkflowBuilderPage;
