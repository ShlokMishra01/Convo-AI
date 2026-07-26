"use client";
import React, { useCallback, useRef, useMemo } from "react";
import ReactFlow, {
  addEdge,
  Background,
  Controls,
  MiniMap,
  MarkerType,
  Panel,
} from "reactflow";
import "reactflow/dist/style.css";

import TriggerNode from "./nodes/TriggerNode";
import ConditionNode from "./nodes/ConditionNode";
import ActionNode from "./nodes/ActionNode";
import WaitNode from "./nodes/WaitNode";

const nodeTypes = {
  trigger: TriggerNode,
  condition: ConditionNode,
  action: ActionNode,
  wait: WaitNode,
};

const defaultEdgeOptions = {
  type: "smoothstep",
  animated: true,
  style: { strokeWidth: 2, stroke: "hsl(var(--muted-foreground))" },
  markerEnd: {
    type: MarkerType.ArrowClosed,
    color: "hsl(var(--muted-foreground))",
    width: 20,
    height: 20,
  },
};

let nodeIdCounter = 0;
const getNodeId = (type) => `${type}_${Date.now()}_${++nodeIdCounter}`;

const WorkflowCanvas = ({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  setNodes,
  setEdges,
  onNodeDoubleClick,
  onNodeDelete,
}) => {
  const reactFlowWrapper = useRef(null);
  const reactFlowInstance = useRef(null);

  const onConnect = useCallback(
    (params) => {
      // Prevent connecting trigger to trigger
      const sourceNode = nodes.find((n) => n.id === params.source);
      const targetNode = nodes.find((n) => n.id === params.target);
      if (sourceNode?.type === "trigger" && targetNode?.type === "trigger") return;

      setEdges((eds) =>
        addEdge(
          {
            ...params,
            ...defaultEdgeOptions,
          },
          eds
        )
      );
    },
    [nodes, setEdges]
  );

  const onDragOver = useCallback((event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event) => {
      event.preventDefault();

      const data = event.dataTransfer.getData("application/reactflow");
      if (!data) return;

      const item = JSON.parse(data);

      // Only allow one trigger node
      if (item.type === "trigger") {
        const hasTrigger = nodes.some((n) => n.type === "trigger");
        if (hasTrigger) return;
      }

      const position = reactFlowInstance.current.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      let newNode;

      if (item.type === "trigger") {
        newNode = {
          id: getNodeId("trigger"),
          type: "trigger",
          position,
          data: {
            label: item.label,
            triggerType: item.triggerType,
            callOutcome: [],
            leadStage: [],
            leadSource: [],
            customField: {},
            timeConfig: {},
          },
        };
      } else if (item.type === "condition") {
        newNode = {
          id: getNodeId("condition"),
          type: "condition",
          position,
          data: {
            label: "Condition",
            conditions: [],
          },
        };
      } else if (item.type === "wait") {
        newNode = {
          id: getNodeId("wait"),
          type: "wait",
          position,
          data: {
            label: "Wait",
            waitConfig: { duration: 0, until: "", time: "" },
          },
        };
      } else if (item.type === "action") {
        newNode = {
          id: getNodeId("action"),
          type: "action",
          position,
          data: {
            label: item.label,
            actionType: item.actionType,
            providerId: "",
            providerName: "",
            templateId: "",
            templateName: "",
            variableMapping: [],
            emailConfig: {},
            phoneConfig: {},
            leadUpdate: {},
            webhookConfig: {},
            calendarConfig: {},
            delay: 0,
            retryOnFailure: true,
            maxRetries: 3,
          },
        };
      }

      if (newNode) {
        setNodes((nds) => nds.concat(newNode));

        // Auto-connect to the last node in the flow
        if (item.type !== "trigger" && nodes.length > 0) {
          // Find the bottom-most node (highest y position)
          const sortedNodes = [...nodes].sort(
            (a, b) => b.position.y - a.position.y
          );
          const lastNode = sortedNodes[0];

          if (lastNode) {
            const newEdge = {
              id: `e_${lastNode.id}_${newNode.id}`,
              source: lastNode.id,
              target: newNode.id,
              ...defaultEdgeOptions,
            };
            setEdges((eds) => eds.concat(newEdge));
          }
        }
      }
    },
    [nodes, setNodes, setEdges]
  );

  const onInit = useCallback((instance) => {
    reactFlowInstance.current = instance;
  }, []);

  const handleNodeDoubleClick = useCallback(
    (event, node) => {
      onNodeDoubleClick?.(node);
    },
    [onNodeDoubleClick]
  );

  const onNodesDelete = useCallback(
    (deletedNodes) => {
      onNodeDelete?.(deletedNodes);
    },
    [onNodeDelete]
  );

  return (
    <div ref={reactFlowWrapper} className="flex-1 h-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onInit={onInit}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onNodeDoubleClick={handleNodeDoubleClick}
        onNodesDelete={onNodesDelete}
        nodeTypes={nodeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        deleteKeyCode={["Backspace", "Delete"]}
        snapToGrid
        snapGrid={[15, 15]}
        className="bg-background"
      >
        <Background variant="dots" gap={20} size={1} color="hsl(var(--border))" />
        <Controls className="!bg-card !border !border-border !shadow-medium !rounded-lg [&_button]:!bg-card [&_button]:!border-border [&_button]:hover:!bg-accent [&_button_svg]:!fill-foreground" />
        <MiniMap
          className="!bg-card !border !border-border !shadow-medium !rounded-lg"
          nodeStrokeColor={(n) => {
            if (n.type === "trigger") return "hsl(var(--chart-1))";
            if (n.type === "action") return "hsl(var(--chart-2))";
            if (n.type === "condition") return "hsl(var(--chart-3))";
            if (n.type === "wait") return "hsl(var(--chart-4))";
            return "hsl(var(--border))";
          }}
          nodeColor="hsl(var(--card))"
          maskColor="hsl(var(--muted) / 0.6)"
        />
        {nodes.length === 0 && (
          <Panel position="top-center" className="!mt-20">
            <div className="bg-card/90 text-card-foreground backdrop-blur border border-border rounded-xl p-8 text-center shadow-medium max-w-md">
              <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                <span className="text-2xl">⚡</span>
              </div>
              <h3 className="font-semibold text-lg mb-2">
                Start Building Your Workflow
              </h3>
              <p className="text-sm text-muted-foreground">
                Drag a <strong>Trigger</strong> from the sidebar to begin.
                Then add <strong>Actions</strong>, <strong>Conditions</strong>,
                and <strong>Wait</strong> nodes to create your automation flow.
              </p>
            </div>
          </Panel>
        )}
      </ReactFlow>
    </div>
  );
};

export default WorkflowCanvas;
