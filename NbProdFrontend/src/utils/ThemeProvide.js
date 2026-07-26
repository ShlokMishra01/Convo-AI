"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"
import { Dialog } from "@/components/ui/dialog"

export function ThemeProvider({
  children,
  ...props
})
{
  return <NextThemesProvider {...props}><Dialog>{children}</Dialog></NextThemesProvider>
}
