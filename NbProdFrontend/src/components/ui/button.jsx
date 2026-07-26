import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "font-body inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 active:scale-[0.97]",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-soft hover:shadow-medium hover:brightness-110 hover:-translate-y-px",
        destructive:
          "bg-destructive text-destructive-foreground shadow-soft hover:shadow-medium hover:brightness-110 hover:-translate-y-px",
        outline:
          "border border-input bg-background shadow-xs hover:bg-accent hover:text-accent-foreground hover:border-accent-foreground/20 hover:shadow-soft",
        secondary:
          "bg-secondary text-secondary-foreground shadow-soft hover:shadow-medium hover:brightness-110 hover:-translate-y-px",
        ghost:
          "hover:bg-accent hover:text-accent-foreground",
        link:
          "text-primary underline-offset-4 hover:underline active:scale-100",
        gradient:
          "bg-primary text-primary-foreground shadow-medium hover:shadow-elevated hover:-translate-y-px hover:brightness-110",
        square:
          "border border-input bg-background py-6 !px-4 hover:bg-accent hover:text-accent-foreground hover:border-accent-foreground/20 hover:shadow-soft",
        soft:
          "bg-primary/10 text-primary hover:bg-primary/20 hover:shadow-soft",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        md: "h-9 rounded-md px-5 text-sm",
        lg: "h-11 rounded-lg px-8 text-sm",
        xl: "h-12 rounded-xl px-10 text-base font-semibold",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const Button = React.forwardRef(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button"
  return (
    (<Comp
      className={cn(buttonVariants({ variant, size, className }))}
      ref={ref}
      {...props} />)
  );
})
Button.displayName = "Button"

export { Button, buttonVariants }
