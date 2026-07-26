"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/ui/empty-state"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog"
import {
  Plus, Search, Building2, LogIn, Power, PowerOff,
  Trash2, MoreHorizontal, AlertTriangle,
} from "lucide-react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import api from "@/app/allutils/lib/api"
import { toast } from "sonner"
import { useSwitchAgency } from "@/app/allutils/services/switchService"
import { CreateAgencyDialog } from "@/components/create-agency-dialog"
import { cn } from "@/lib/utils"

const STATUS_FILTERS = [
  { label: "All", value: "" },
  { label: "Active", value: "active" },
  { label: "Suspended", value: "suspended" },
]

function AgenciesSkeleton() {
  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="flex gap-3">
        <Skeleton className="h-9 flex-1 rounded-lg" />
        <Skeleton className="h-9 w-56 rounded-lg" />
      </div>
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-4 border-b border-border/40 last:border-0">
            <Skeleton className="h-9 w-9 rounded-lg shrink-0" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-72" />
            </div>
            <Skeleton className="h-4 w-16 hidden md:block" />
            <Skeleton className="h-4 w-16 hidden md:block" />
            <Skeleton className="h-7 w-7 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function AgenciesPage() {
  const router = useRouter()
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [createOpen, setCreateOpen] = useState(false)
  const switchAgency = useSwitchAgency()
  const queryClient = useQueryClient()

  // Confirmation dialog state
  const [toggleConfirm, setToggleConfirm] = useState(null)   // { agency }
  const [deleteConfirm, setDeleteConfirm] = useState(null)   // { id, name }
  const [isDeleting, setIsDeleting] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['superAdminAgencies', search, statusFilter],
    queryFn: async () => {
      const params = new URLSearchParams()
      if (search) params.append('search', search)
      if (statusFilter) params.append('status', statusFilter)
      params.append('limit', '100')
      return (await api.get(`/super-admin/agencies?${params.toString()}`)).data
    },
  })

  const agencies = data?.agencies || []
  const total = data?.pagination?.total || 0
  const activeCount = agencies.filter(a => a.status === "active").length

  const toggleStatus = useMutation({
    mutationFn: async ({ id, isActive }) =>
      (await api.patch(`/super-admin/agencies/${id}/activate`, { isActive })).data,
    onSuccess: (d) => {
      const userMsg = d.affectedUsers ? ` · ${d.affectedUsers} user${d.affectedUsers !== 1 ? 's' : ''} updated` : ''
      toast.success((d.message || "Status updated") + userMsg)
      queryClient.invalidateQueries(['superAdminAgencies'])
      setToggleConfirm(null)   // close dialog only after success
    },
    onError: (e) => {
      toast.error(e.response?.data?.message || "Failed")
      // keep dialog open on error
    },
  })

  const handleConfirmToggle = () => {
    if (!toggleConfirm) return
    const next = toggleConfirm.agency.isActive !== false ? false : true
    toggleStatus.mutate({ id: toggleConfirm.agency._id, isActive: next })
  }

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return
    setIsDeleting(true)
    try {
      await api.delete(`/super-admin/agencies/${deleteConfirm.id}`)
      toast.success("Workspace deleted")
      queryClient.invalidateQueries(['superAdminAgencies'])
      setDeleteConfirm(null)   // close dialog only after success
    } catch (e) {
      toast.error(e.response?.data?.message || "Failed")
      // keep dialog open on error
    } finally {
      setIsDeleting(false)
    }
  }

  const statusBadge = (agency) => {
    if (agency.isActive === false)
      return <Badge variant="destructive" className="text-[10px]">Deactivated</Badge>
    const variants = { active: "success", suspended: "destructive" }
    return <Badge variant={variants[agency.status] || "outline"} className="text-[10px] capitalize">{agency.status}</Badge>
  }

  if (isLoading) return <AgenciesSkeleton />

  const deactivating = toggleConfirm && toggleConfirm.agency.isActive !== false

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 bg-muted">
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Workspaces</h1>
            <p className="text-sm text-muted-foreground">{total} total · {activeCount} active</p>
          </div>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5 shrink-0">
          <Plus className="h-3.5 w-3.5" /> Create Workspace
        </Button>
      </div>

      {/* ── Search & Filter ── */}
      <div className="flex items-center gap-3 animate-fadeInUp" style={{ animationDelay: "50ms" }}>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search workspaces..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
        <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1 shrink-0">
          {STATUS_FILTERS.map(f => (
            <button
              key={f.value}
              onClick={() => setStatusFilter(f.value)}
              className={cn(
                "px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap",
                statusFilter === f.value
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Workspace list ── */}
      <div
        className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp"
        style={{ animationDelay: "100ms" }}
      >
        <div className="px-5 py-3 border-b border-border/50 flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">All Workspaces</p>
          <span className="text-xs text-muted-foreground">{agencies.length} {agencies.length === 1 ? "workspace" : "workspaces"}</span>
        </div>

        {agencies.length === 0 ? (
          <div className="py-16">
            <EmptyState
              icon={Building2}
              title="No workspaces found"
              description={search ? "Try adjusting your search" : "Create your first workspace to get started."}
              actionLabel={!search ? "Create Workspace" : undefined}
              onAction={!search ? () => setCreateOpen(true) : undefined}
            />
          </div>
        ) : (
          <div className="divide-y divide-border/40">
            {agencies.map((agency, i) => (
              <div
                key={agency._id}
                className="group flex items-center gap-4 px-5 py-3.5 transition-colors cursor-pointer animate-fadeInUp hover:bg-accent"
                style={{ animationDelay: `${120 + i * 30}ms` }}
                onClick={() => router.push(`/super-admin/agencies/${agency._id}`)}
              >
                {/* Avatar */}
                <div
                  className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold bg-primary text-primary-foreground"
                >
                  {agency.name?.charAt(0)?.toUpperCase() || "A"}
                </div>

                {/* Info */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium text-foreground truncate">{agency.name}</p>
                    {statusBadge(agency)}
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {agency.email}
                    {agency.domains?.[0]?.domain && (
                      <span className="opacity-60"> · {agency.domains[0].domain}</span>
                    )}
                  </p>
                </div>

                {/* Stats */}
                <div className="hidden md:flex items-center gap-6 shrink-0">
                  <div className="text-center">
                    <p className="text-sm font-semibold text-foreground tabular-nums">
                      {(agency.credits || 0).toLocaleString()}
                    </p>
                    <p className="text-[10px] text-muted-foreground">credits</p>
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-semibold text-foreground tabular-nums">
                      {agency.userCount || 0}
                    </p>
                    <p className="text-[10px] text-muted-foreground">users</p>
                  </div>
                </div>

                {/* 3-dot menu */}
                <div className="shrink-0" onClick={e => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity data-[state=open]:opacity-100"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem
                        className="gap-2 text-sm cursor-pointer"
                        onClick={() => router.push(`/super-admin/agencies/${agency._id}`)}
                      >
                        <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                        View Details
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="gap-2 text-sm cursor-pointer"
                        onClick={() => switchAgency.mutate(agency._id)}
                        disabled={switchAgency.isPending || agency.isActive === false}
                      >
                        <LogIn className="h-3.5 w-3.5 text-muted-foreground" />
                        Switch to Workspace
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="gap-2 text-sm cursor-pointer"
                        onClick={() => setToggleConfirm({ agency })}
                        disabled={toggleStatus.isPending}
                      >
                        {agency.isActive !== false
                          ? <><PowerOff className="h-3.5 w-3.5 text-muted-foreground" /> Deactivate</>
                          : <><Power className="h-3.5 w-3.5 text-muted-foreground" /> Activate</>
                        }
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="gap-2 text-sm cursor-pointer text-destructive focus:text-destructive"
                        onClick={() => setDeleteConfirm({ id: agency._id, name: agency.name })}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Workspace
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <CreateAgencyDialog open={createOpen} onOpenChange={setCreateOpen} />

      {/* ── Activate / Deactivate Confirmation ── */}
      <AlertDialog open={!!toggleConfirm} onOpenChange={(v) => { if (!v && !toggleStatus.isPending) setToggleConfirm(null) }}>
        <AlertDialogContent className="max-w-md p-0 gap-0 overflow-hidden">
          <AlertDialogTitle className="sr-only">
            {deactivating ? "Deactivate Workspace" : "Activate Workspace"}
          </AlertDialogTitle>
          <div className="flex">
            {/* Left sidebar */}
            <div className="w-48 shrink-0 border-r border-border/50 bg-muted/30 flex flex-col items-start p-5 gap-3">
              <div
                className={`h-9 w-9 rounded-lg flex items-center justify-center ${deactivating ? "bg-warning/15" : "bg-success/15"}`}
              >
                {deactivating
                  ? <PowerOff className="h-4 w-4 text-warning" />
                  : <Power className="h-4 w-4 text-success" />
                }
              </div>
              <div>
                <p className="text-sm font-bold text-foreground leading-tight">
                  {deactivating ? "Deactivate" : "Activate"}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Workspace access control</p>
              </div>
            </div>

            {/* Right content */}
            <div className="flex-1 flex flex-col">
              <div className="px-5 pt-5 pb-4 space-y-2">
                <p className="text-sm font-semibold text-foreground">
                  {deactivating ? "Deactivate this workspace?" : "Activate this workspace?"}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {deactivating
                    ? <>All users in <span className="font-medium text-foreground">{toggleConfirm?.agency.name}</span> will immediately lose access to the platform.</>
                    : <>Users in <span className="font-medium text-foreground">{toggleConfirm?.agency.name}</span> will regain full access to the platform.</>
                  }
                </p>
                {deactivating && (
                  <div className="flex items-start gap-2 rounded-lg bg-warning/10 border border-warning/30 px-3 py-2">
                    <span className="text-warning mt-0.5 shrink-0">⚠</span>
                    <p className="text-[11px] text-warning leading-relaxed">
                      All <span className="font-semibold">users</span> in this workspace will also be deactivated and won't be able to log in.
                    </p>
                  </div>
                )}
              </div>
              <div className="px-5 py-4 border-t border-border/50 flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setToggleConfirm(null)}
                  disabled={toggleStatus.isPending}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className={deactivating
                    ? "bg-warning text-warning-foreground hover:bg-warning/90"
                    : "bg-success text-success-foreground hover:bg-success/90"
                  }
                  onClick={handleConfirmToggle}
                  disabled={toggleStatus.isPending}
                >
                  {toggleStatus.isPending
                    ? "Updating..."
                    : deactivating ? "Yes, Deactivate" : "Yes, Activate"
                  }
                </Button>
              </div>
            </div>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Delete Confirmation ── */}
      <AlertDialog open={!!deleteConfirm} onOpenChange={(v) => { if (!v && !isDeleting) setDeleteConfirm(null) }}>
        <AlertDialogContent className="max-w-md p-0 gap-0 overflow-hidden">
          <AlertDialogTitle className="sr-only">Delete Workspace</AlertDialogTitle>
          <div className="flex">
            {/* Left sidebar */}
            <div className="w-48 shrink-0 border-r border-border/50 bg-muted/30 flex flex-col items-start p-5 gap-3">
              <div className="h-9 w-9 rounded-lg flex items-center justify-center bg-destructive/10">
                <Trash2 className="h-4 w-4 text-destructive" />
              </div>
              <div>
                <p className="text-sm font-bold text-foreground leading-tight">Delete Workspace</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Permanent action</p>
              </div>
            </div>

            {/* Right content */}
            <div className="flex-1 flex flex-col">
              <div className="px-5 pt-5 pb-4">
                <p className="text-sm font-semibold text-foreground">Are you sure?</p>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  <span className="font-medium text-foreground">{deleteConfirm?.name}</span> and all associated users, leads, and data will be permanently removed. This cannot be undone.
                </p>
              </div>
              <div className="px-5 py-4 border-t border-border/50 flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteConfirm(null)}
                  disabled={isDeleting}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                >
                  {isDeleting ? "Deleting..." : "Delete Workspace"}
                </Button>
              </div>
            </div>
          </div>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  )
}
