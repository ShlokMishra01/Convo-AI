"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Plus, Building2, Users, CreditCard,
  ArrowRight, Activity, Zap, ChevronRight, TrendingUp
} from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import api from "@/app/allutils/lib/api"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/ui/empty-state"
import { CreateAgencyDialog } from "@/components/create-agency-dialog"

function AgencyStatusBadge({ agency }) {
  if (agency.isActive === false)
    return <Badge color="red">Deactivated</Badge>
  const map = {
    active:    <Badge color="green">Active</Badge>,
    suspended: <Badge color="red">Suspended</Badge>,
  }
  return map[agency.status] || <Badge color="gray">{agency.status}</Badge>
}

function DashboardSkeleton() {
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="lg:col-span-2 h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  )
}

export default function SuperAdminDashboard() {
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['superAdminAgencies'],
    queryFn: async () => (await api.get("/super-admin/agencies")).data,
  })

  const agencies       = data?.agencies || []
  const totalAgencies  = data?.pagination?.total || 0
  const activeAgencies = agencies.filter(a => a.isActive !== false && a.status === 'active').length
  const totalCredits   = agencies.reduce((sum, a) => sum + (a.credits || 0), 0)
  const totalUsers     = agencies.reduce((sum, a) => sum + (a.userCount || 0), 0)
  const inactiveCount  = totalAgencies - activeAgencies

  if (isLoading) return <DashboardSkeleton />

  const openCreate = () => setCreateOpen(true)

  const stats = [
    { label: "Total Workspaces",  value: totalAgencies,                 sub: `${activeAgencies} active · ${inactiveCount} inactive`, icon: Building2 },
    { label: "Total Users",     value: totalUsers,                    sub: "Across all workspaces",                                   icon: Users },
    { label: "Total Credits",   value: totalCredits.toLocaleString(), sub: "In workspace pools",                                       icon: CreditCard },
    { label: "Active Workspaces", value: activeAgencies,                sub: `${totalAgencies > 0 ? Math.round((activeAgencies/totalAgencies)*100) : 0}% of total`, icon: Activity },
  ]

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="space-y-0.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground">Platform Admin Dashboard</h1>
          <p className="text-sm text-muted-foreground">Manage workspaces, credits and system configuration</p>
        </div>
        <Button onClick={openCreate} className="gap-2 shrink-0">
          <Plus className="h-4 w-4" />
          Create Workspace
        </Button>
      </div>

      {/* ── Stat Cards ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className="rounded-xl border border-border bg-card p-5 animate-fadeInUp"
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{s.label}</p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-foreground">{s.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{s.sub}</p>
              </div>
              <div className="shrink-0 h-9 w-9 rounded-lg flex items-center justify-center bg-muted">
                <s.icon className="h-4 w-4 text-muted-foreground" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Bottom grid ── */}
      <div className="grid gap-4 lg:grid-cols-3">

        {/* Recent workspaces */}
        <div className="lg:col-span-2 rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "200ms" }}>
          <div className="flex items-center justify-between px-5 py-4 border-b border-border/50">
            <div>
              <p className="text-sm font-semibold text-foreground">Recent Workspaces</p>
              <p className="text-xs text-muted-foreground mt-0.5">Latest workspaces on the platform</p>
            </div>
            <button
              onClick={() => router.push('/super-admin/agencies')}
              className="flex items-center gap-1 text-xs font-semibold text-primary hover:opacity-70 transition-opacity"
            >
              View all <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="p-2">
            {agencies.length === 0 ? (
              <div className="py-8">
                <EmptyState
                  icon={Building2}
                  title="No workspaces yet"
                  description="Create your first workspace to get started."
                  actionLabel="Create Workspace"
                  onAction={openCreate}
                />
              </div>
            ) : (
              agencies.slice(0, 6).map((agency, i) => (
                <div
                  key={agency._id}
                  className="group flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-colors animate-fadeInUp hover:bg-accent"
                  style={{ animationDelay: `${250 + i * 40}ms` }}
                  onClick={() => router.push(`/super-admin/agencies/${agency._id}`)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold bg-primary text-primary-foreground"
                    >
                      {agency.name?.charAt(0)?.toUpperCase() || "A"}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{agency.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {agency.email}
                        {agency.domains?.[0]?.domain && <span className="opacity-60"> · {agency.domains[0].domain}</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 pl-2">
                    <div className="text-right hidden sm:block">
                      <p className="text-sm font-semibold text-foreground">{(agency.credits || 0).toLocaleString()}</p>
                      <p className="text-[10px] text-muted-foreground">credits</p>
                    </div>
                    <AgencyStatusBadge agency={agency} />
                    <ArrowRight className="h-3.5 w-3.5 text-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-4">

          {/* System Overview */}
          <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "220ms" }}>
            <div className="px-5 py-4 border-b border-border/50">
              <p className="text-sm font-semibold text-foreground">System Overview</p>
              <p className="text-xs text-muted-foreground mt-0.5">At a glance</p>
            </div>
            <div className="px-4 py-1">
              {[
                { label: "Workspace health",    value: `${totalAgencies > 0 ? Math.round((activeAgencies/totalAgencies)*100) : 0}%`, dot: true },
                { label: "Avg credits",      value: agencies.length > 0 ? Math.round(totalCredits/agencies.length).toLocaleString() : 0 },
                { label: "Avg users/workspace", value: agencies.length > 0 ? (totalUsers/agencies.length).toFixed(1) : 0 },
                { label: "Suspended",        value: agencies.filter(a => a.status === 'suspended').length, danger: true },
              ].map(({ label, value, dot, danger }, i, arr) => (
                <div key={label} className={`flex items-center justify-between py-3 ${i < arr.length - 1 ? "border-b border-border/40" : ""}`}>
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <div className="flex items-center gap-1.5">
                    {dot && <span className="h-1.5 w-1.5 rounded-full bg-success" />}
                    <span className={`text-sm font-semibold ${danger ? "text-destructive" : "text-foreground"}`}>
                      {value}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "250ms" }}>
            <div className="px-5 py-4 border-b border-border/50">
              <p className="text-sm font-semibold text-foreground">Quick Actions</p>
            </div>
            <div className="p-2">
              {[
                { label: "Create New Workspace", icon: Plus,       url: null, action: openCreate },
                { label: "Manage Workspaces",   icon: Building2,  url: '/super-admin/agencies' },
                { label: "Default Schemas",   icon: Zap,        url: '/super-admin/default-schemas' },
                { label: "Platform Branding", icon: TrendingUp, url: '/super-admin/platform-branding' },
              ].map(({ label, icon: Icon, url, action }) => (
                <button
                  key={label}
                  onClick={() => action ? action() : router.push(url)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors group text-left hover:bg-accent"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="h-7 w-7 rounded-md flex items-center justify-center bg-muted">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <span className="text-sm font-medium text-foreground">{label}</span>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors" />
                </button>
              ))}
            </div>
          </div>

        </div>
      </div>

      <CreateAgencyDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  )
}
