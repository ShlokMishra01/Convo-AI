import * as React from "react"
import { cn } from "@/lib/utils"

function StatCard({
  label,
  value,
  icon,
  description,
  trend,
  trendValue,
  primaryColor,
  highlight = false,
  className,
  delay = 0,
  ...props
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card p-5 animate-fadeInUp",
        className
      )}
      style={{ animationDelay: `${delay}ms` }}
      {...props}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            {label}
          </p>
          <p
            className={cn("mt-2 text-3xl font-bold tracking-tight", !highlight && "text-foreground")}
            style={highlight && primaryColor ? { color: primaryColor } : {}}
          >
            {value}
          </p>
          {description && (
            <p className="mt-1 text-xs text-muted-foreground">{description}</p>
          )}
        </div>
        {icon && (
          <div
            className="shrink-0 h-9 w-9 rounded-lg flex items-center justify-center"
            style={{ backgroundColor: primaryColor ? `${primaryColor}15` : "hsl(var(--accent))" }}
          >
            <div style={{ color: primaryColor || "hsl(var(--accent-foreground))" }}>
              {icon}
            </div>
          </div>
        )}
      </div>
      {trend && (
        <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-border/40">
          <span
            className={cn(
              "text-xs font-semibold",
              trend === "up" ? "text-success" : "text-destructive"
            )}
          >
            {trend === "up" ? "↑" : "↓"} {trendValue}
          </span>
          <span className="text-xs text-muted-foreground">vs last period</span>
        </div>
      )}
    </div>
  )
}

function MetricCard({
  title,
  value,
  icon,
  description,
  primaryColor,
  className,
  delay = 0,
  ...props
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card p-5 animate-fadeInUp",
        className
      )}
      style={{ animationDelay: `${delay}ms` }}
      {...props}
    >
      <div className="flex items-center gap-3.5">
        {icon && (
          <div
            className="flex items-center justify-center w-10 h-10 rounded-xl shrink-0"
            style={{ backgroundColor: primaryColor ? `${primaryColor}15` : "hsl(var(--accent))" }}
          >
            <div style={{ color: primaryColor || "hsl(var(--accent-foreground))" }}>
              {icon}
            </div>
          </div>
        )}
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground truncate">{title}</p>
          <p className="text-lg font-bold text-foreground tracking-tight mt-0.5">{value}</p>
          {description && (
            <p className="text-[11px] text-muted-foreground mt-0.5">{description}</p>
          )}
        </div>
      </div>
    </div>
  )
}

export { StatCard, MetricCard }
