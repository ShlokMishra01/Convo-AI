import React, { memo } from "react";
import { Handle, Position } from "reactflow";
import { Clock, Timer } from "lucide-react";

const WaitNode = memo(({ data, selected }) => {
  const hasDuration = data.waitConfig?.duration > 0;

  const formatDuration = (minutes) => {
    if (!minutes) return "";
    if (minutes < 60) return `${minutes} minute${minutes !== 1 ? "s" : ""}`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours < 24) {
      return mins > 0
        ? `${hours}h ${mins}m`
        : `${hours} hour${hours !== 1 ? "s" : ""}`;
    }
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0
      ? `${days}d ${remHours}h`
      : `${days} day${days !== 1 ? "s" : ""}`;
  };

  return (
    <div
      className={`bg-card text-card-foreground rounded-xl shadow-medium border-2 min-w-[220px] transition-all ${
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
        <div className="p-1.5 bg-chart-4/15 text-chart-4 rounded-lg">
          <Timer className="h-4 w-4" />
        </div>
        <span className="font-semibold text-sm text-foreground">WAIT</span>
      </div>

      {/* Body */}
      <div className="p-4">
        {hasDuration ? (
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-chart-4" />
            <span className="font-medium text-sm">
              {formatDuration(data.waitConfig.duration)}
            </span>
          </div>
        ) : data.waitConfig?.until ? (
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-chart-4" />
            <span className="font-medium text-sm">
              Until: {data.waitConfig.until}
            </span>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Double-click to set duration
          </p>
        )}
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

WaitNode.displayName = "WaitNode";
export default WaitNode;
