import * as React from "react"
import { cn } from "@/lib/utils"
import { InboxIcon } from "lucide-react"
import { Button } from "./button"

function EmptyState({
  icon,
  title = "No data yet",
  description = "There's nothing to display at the moment.",
  actionLabel,
  onAction,
  className,
  ...props
}) {
  const Icon = icon || InboxIcon

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center py-12 px-6 text-center",
        className
      )}
      {...props}
    >
      <div className="relative mb-4">
        <div className="w-16 h-16 rounded-2xl bg-muted/80 flex items-center justify-center animate-float">
          <Icon className="h-7 w-7 text-muted-foreground/60" />
        </div>
        {/* Decorative ring */}
        <div className="absolute inset-0 -m-1 rounded-2xl border-2 border-dashed border-muted-foreground/10" />
      </div>

      <h3 className="text-sm font-semibold text-foreground mb-1">
        {title}
      </h3>
      <p className="text-xs text-muted-foreground max-w-[240px] leading-relaxed">
        {description}
      </p>

      {actionLabel && onAction && (
        <Button
          variant="soft"
          size="sm"
          onClick={onAction}
          className="mt-4"
        >
          {actionLabel}
        </Button>
      )}
    </div>
  )
}

export { EmptyState }
