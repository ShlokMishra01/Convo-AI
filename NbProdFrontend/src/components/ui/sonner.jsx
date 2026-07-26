"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner } from "sonner"

const Toaster = ({ ...props }) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme}
      position="top-center"
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:shadow-lg rounded-xl px-5 py-4 min-w-[320px]",
          description: "group-[.toast]:opacity-80 mt-0.5 text-sm",
          actionButton:
            "group-[.toast]:rounded-lg group-[.toast]:text-xs group-[.toast]:font-medium",
          cancelButton:
            "group-[.toast]:rounded-lg group-[.toast]:text-xs",
        }
      }}
      {...props}
    />
  )
}

export { Toaster }
