import { Skeleton } from "@/components/ui/skeleton"

export default function AnalyticsSkeleton() {
  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex justify-between items-center animate-fadeInUp">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <div className="space-y-1.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-[148px] rounded-lg" />
          <Skeleton className="h-9 w-[164px] rounded-lg" />
        </div>
      </div>

      {/* Headline metrics — one primary, two secondary */}
      <div className="grid gap-4 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="rounded-xl border border-border bg-card p-6 space-y-3">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-12 w-24" />
          <Skeleton className="h-3 w-44" />
        </div>
        {[...Array(2)].map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card p-5 space-y-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>

      {/* Supporting fact strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-px overflow-hidden rounded-xl border border-border bg-border">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="bg-card px-4 py-3 space-y-2">
            <Skeleton className="h-2.5 w-16" />
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-2.5 w-20" />
          </div>
        ))}
      </div>

      {/* Area + Donut charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[...Array(2)].map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-center gap-3">
              <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-48" />
              </div>
            </div>
            <div className="p-5">
              <Skeleton className="h-[240px] w-full rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      {/* Funnel + Hourly */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[...Array(2)].map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-center gap-3">
              <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-44" />
              </div>
            </div>
            <div className="p-5 space-y-3">
              {[...Array(3)].map((_, j) => (
                <div key={j}>
                  <div className="flex justify-between mb-1.5">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                  <Skeleton className="h-7 w-full rounded-md" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[...Array(2)].map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-center gap-3">
              <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-32" />
              </div>
            </div>
            <div className="p-5 space-y-3">
              {[...Array(4)].map((_, j) => (
                <div key={j} className="flex items-center gap-4">
                  <Skeleton className="h-4 w-28 flex-1" />
                  <Skeleton className="h-4 w-8" />
                  <Skeleton className="h-4 w-8" />
                  <Skeleton className="h-4 w-12" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
