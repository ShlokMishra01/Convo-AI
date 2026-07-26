import * as React from "react"
import { cn } from "@/lib/utils"

const PageHeader = React.forwardRef(({ 
  className, 
  title, 
  description, 
  children,
  animate = true,
  ...props 
}, ref) => (
  <div
    ref={ref}
    className={cn(
      "flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6",
      animate && "animate-fadeInUp",
      className
    )}
    {...props}
  >
    <div className="space-y-1">
      <h1 className="text-xl font-bold tracking-tight text-foreground">
        {title}
      </h1>
      {description && (
        <p className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
    </div>
    {children && (
      <div className="flex items-center gap-2 flex-wrap">
        {children}
      </div>
    )}
  </div>
))
PageHeader.displayName = "PageHeader"

export { PageHeader }
