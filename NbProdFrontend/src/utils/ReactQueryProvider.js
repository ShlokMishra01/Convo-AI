"use client"
import { QueryClientProvider, QueryClient } from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"

// Created outside the component so it's never recreated on re-render
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,      // 5 minutes — don't re-fetch data that's fresh
      gcTime: 1000 * 60 * 10,        // 10 minutes garbage collection
      retry: 1,
      refetchOnWindowFocus: false,   // Prevent duplicate calls on tab focus
      refetchOnReconnect: true,
    },
  },
})

const ReactQueryProvider = ({ children }) => {
  return (
    <QueryClientProvider client={queryClient}>
      {/* Dev only. The floating widget overlays the page and overflows narrow
          viewports, which made it look like a layout bug on mobile. */}
      {process.env.NODE_ENV !== "production" && <ReactQueryDevtools initialIsOpen={false} />}
      {children}
    </QueryClientProvider>
  )
}

export default ReactQueryProvider
