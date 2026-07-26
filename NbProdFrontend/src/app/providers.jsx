"use client"

import { ThemeProvider } from "../utils/ThemeProvide"
import ReactQueryProvider from "@/utils/ReactQueryProvider"
import { BrandingProvider } from "@/contexts/BrandingContext"
import RefreshLogin from "@/utils/RefreshLogin"
import DynamicTitle from "@/components/DynamicTitle"
import { Toaster } from "@/components/ui/sonner"
import AuthGate from "@/components/AuthGate"

/**
 * All client-side providers, lifted out of the root layout.
 *
 * The layout has to be a SERVER component for Next's metadata API to work at
 * all — a `"use client"` root layout cannot export `metadata`, which is why the
 * whole site previously had one hardcoded `<title>` and no per-page tags.
 */
export default function Providers({ children }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      forcedTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      <ReactQueryProvider>
        <BrandingProvider>
          <DynamicTitle />
          <Toaster />
          <RefreshLogin />
          <AuthGate>{children}</AuthGate>
        </BrandingProvider>
      </ReactQueryProvider>
    </ThemeProvider>
  )
}
