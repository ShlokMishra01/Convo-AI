import React, { memo } from "react";
import { Handle, Position } from "reactflow";
import { Filter, GitBranch } from "lucide-react";

const OPERATOR_LABELS = {
  equals: "=",
  not_equals: "≠",
  contains: "contains",
  not_contains: "not contains",
  greater_than: ">",
  less_than: "<",
  is_empty: "is empty",
  is_not_empty: "is not empty",
  in: "in",
  not_in: "not in",
};

const ConditionNode = memo(({ data, selected }) => {
  const conditions = data.conditions || [];
  const hasConditions = conditions.length > 0;

  return (
    <div
      className={`bg-card text-card-foreground rounded-xl shadow-medium border-2 min-w-[260px] transition-all ${
        selected ? "border-primary" : "border-border"
      }`}
    >
      {/* Target handle (top) */}
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-muted-foreground !border-2 !border-card"
      />

      {/* Header */}
      <div className="bg-muted border-b border-hairline px-4 py-3 rounded-t-lg flex items-center gap-2">
        <div className="p-1.5 bg-chart-3/15 text-chart-3 rounded-lg">
          <GitBranch className="h-4 w-4" />
        </div>
        <span className="font-semibold text-sm text-foreground">CONDITION</span>
      </div>

      {/* Body */}
      <div className="p-4 space-y-2">
        {hasConditions ? (
          <div className="space-y-1.5">
            {conditions.map((cond, idx) => (
              <div
                key={idx}
                className="text-xs bg-muted rounded-lg px-3 py-2 flex items-center gap-1"
              >
                {idx > 0 && (
                  <span className="font-semibold text-chart-3 mr-1">
                    {cond.logicOperator || "AND"}
                  </span>
                )}
                <span className="font-medium">{cond.field}</span>
                <span className="text-muted-foreground">
                  {OPERATOR_LABELS[cond.operator] || cond.operator}
                </span>
                <span className="font-medium">
                  {typeof cond.value === "string" ? `"${cond.value}"` : String(cond.value)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Filter className="h-4 w-4" />
            <span className="italic">No conditions set</span>
          </div>
        )}

        <p className="text-xs text-muted-foreground italic">
          Double-click to configure
        </p>
      </div>

      {/* Source handle (bottom) */}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-muted-foreground !border-2 !border-card"
      />
    </div>
  );
});

ConditionNode.displayName = "ConditionNode";
export default ConditionNode;
