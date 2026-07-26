"use client"
import { useState, useMemo } from "react"
import { useRouter } from "next/navigation"
import { roleLabel } from "@/lib/roles"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Plus, Search, Pencil, Trash2, Wallet, Power, PowerOff, Users as UsersIcon,
  MoreHorizontal, Loader2, AlertTriangle,
} from "lucide-react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import api from "@/app/allutils/lib/api"
import { toast } from "sonner"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { SummaryStrip, SummaryFact, Callout } from "@/components/ui/settings-section"

function UsersSkeleton() {
  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      <div className="flex justify-between">
        <div className="space-y-2"><Skeleton className="h-7 w-32" /><Skeleton className="h-4 w-56" /></div>
        <Skeleton className="h-9 w-32" />
      </div>
      <Skeleton className="h-[76px] rounded-xl" />
      <Skeleton className="h-10 w-64 rounded-lg" />
      <Skeleton className="h-96 rounded-xl" />
    </div>
  )
}

/*
 * The backend role enum is super_admin | agency_owner | agency_user. Raw enum
 * values were previously rendered straight into the table ("agency_user"), which
 * is a database detail, not a word a CRM user would recognise.
 */

const formatDate = (value) => {
  if (!value) return "—"
  const d = new Date(value)
  return isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
}

export default function UsersPage() {
  const router = useRouter()
  const { role, isSuperAdmin } = useAuthStore()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState("")
  const [allocateDialogOpen, setAllocateDialogOpen] = useState(false)
  const [selectedUser, setSelectedUser] = useState(null)
  const [allocateAmount, setAllocateAmount] = useState("")
  // Destructive/state-changing actions are confirmed in a named dialog rather
  // than a browser confirm(), so the user reads who they are acting on.
  const [userToDelete, setUserToDelete] = useState(null)
  const [userToToggle, setUserToToggle] = useState(null)

  const isAllowed = role === "agency_owner" || isSuperAdmin

  /*
   * These queries used to sit *below* an early `return` for the unauthorised
   * case, so the hook order changed with `role`. React throws
   * "Rendered fewer hooks than expected" the moment the store hydrates a
   * non-owner role after an owner render (or vice versa on account switch).
   * All hooks now run unconditionally and the gate is applied at render time.
   */
  const { data, isLoading } = useQuery({
    queryKey: ['agencyUsers'],
    queryFn: async () => (await api.get("/api/agency/users")).data,
    enabled: isAllowed,
  })

  const { data: ownerCredits } = useQuery({
    queryKey: ['userDetails', null],
    queryFn: async () => (await api.post("/auth/get-user", {})).data,
    enabled: isAllowed,
  })

  const deleteUser = useMutation({
    mutationFn: async (userId) => (await api.delete(`/api/agency/users/${userId}`)).data,
    onSuccess: () => { toast.success("User deleted"); queryClient.invalidateQueries(['agencyUsers']) },
    onError: (e) => toast.error(e.response?.data?.message || "Failed to delete user"),
  })

  const toggleUserStatus = useMutation({
    mutationFn: async ({ userId, isActive }) => (await api.patch(`/api/agency/users/${userId}/activate`, { isActive })).data,
    onSuccess: (d) => { toast.success(d.message || "Status updated"); queryClient.invalidateQueries(['agencyUsers']) },
    onError: (e) => toast.error(e.response?.data?.message || "Failed to update status"),
  })

  const allocateCredits = useMutation({
    mutationFn: async ({ userId, amount }) => (await api.post(`/api/agency/users/${userId}/allocate-credits`, { amount })).data,
    onSuccess: () => {
      toast.success("Credits allocated")
      queryClient.invalidateQueries(['agencyUsers'])
      queryClient.invalidateQueries(['userDetails'])
      setAllocateDialogOpen(false); setSelectedUser(null); setAllocateAmount("")
    },
    onError: (e) => toast.error(e.response?.data?.message || "Failed to allocate credits"),
  })

  const users = useMemo(() => data?.users || [], [data])

  const filteredUsers = useMemo(() => {
    if (!search.trim()) return users
    const q = search.trim().toLowerCase()
    return users.filter(u =>
      u.email?.toLowerCase().includes(q) ||
      u.firstName?.toLowerCase().includes(q) ||
      u.lastName?.toLowerCase().includes(q)
    )
  }, [users, search])

  const activeCount = useMemo(() => users.filter(u => u.isActive).length, [users])
  const teamCredits = useMemo(
    () => users.reduce((sum, u) => sum + (Number(u.credits) || 0), 0),
    [users]
  )

  const pool = Number(ownerCredits?.credits) || 0
  const amountValue = parseFloat(allocateAmount)
  const amountTooLarge = Number.isFinite(amountValue) && amountValue > pool
  const amountInvalid = !Number.isFinite(amountValue) || amountValue <= 0

  if (!isAllowed) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <p className="text-sm font-semibold text-foreground">Not authorized</p>
          <p className="text-xs text-muted-foreground mt-1">
            Only agency owners can view and manage the users in this workspace.
          </p>
        </div>
      </div>
    )
  }

  if (isLoading) return <UsersSkeleton />

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">

      {/* Header — one primary action */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <UsersIcon className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Human Agents</h1>
            <p className="text-sm text-muted-foreground">
              Everyone who can sign in to this agency workspace.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => router.push('/dashboard/users/create')} className="gap-1.5">
          <Plus className="h-3.5 w-3.5" /> Invite user
        </Button>
      </div>

      {/* Lead with the answer: team size, who is live, where the credits sit */}
      {/* SummaryStrip does not spread arbitrary props, so no style/animationDelay here. */}
      <SummaryStrip className="animate-fadeInUp">
        <SummaryFact
          label="Human agents"
          value={users.length.toLocaleString()}
          hint={users.length === 1 ? "in this agency" : "in this agency"}
        />
        <SummaryFact
          label="Active"
          value={activeCount.toLocaleString()}
          hint={users.length - activeCount > 0 ? `${users.length - activeCount} deactivated` : "all can sign in"}
        />
        <SummaryFact
          label="Your credits"
          value={pool.toLocaleString()}
          hint="available to allocate"
        />
        <SummaryFact
          label="Allocated to team"
          value={teamCredits.toLocaleString()}
          hint="across all users"
        />
      </SummaryStrip>

      {/* Search */}
      <div className="animate-fadeInUp" style={{ animationDelay: "100ms" }}>
        <div className="relative max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search by name or email"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-9"
            aria-label="Search users"
          />
        </div>
      </div>

      {/* Table */}
      <div
        className="rounded-xl border border-border bg-card overflow-hidden ring-card animate-fadeInUp"
        style={{ animationDelay: "150ms" }}
      >
        {filteredUsers.length === 0 ? (
          search ? (
            <div className="text-center py-16 px-6">
              <Search className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
              <p className="text-sm font-medium text-foreground">No users match “{search}”</p>
              <p className="text-xs text-muted-foreground mt-1">
                Search looks at first name, last name and email address.
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => setSearch("")}>
                Clear search
              </Button>
            </div>
          ) : (
            <div className="text-center py-16 px-6">
              <UsersIcon className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
              <p className="text-sm font-medium text-foreground">No users yet</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">
                Invite a teammate to give them their own sign-in, their own share of
                credits and their own view of the leads in this workspace.
              </p>
              <Button size="sm" className="mt-4 gap-1.5" onClick={() => router.push('/dashboard/users/create')}>
                <Plus className="h-3.5 w-3.5" /> Invite user
              </Button>
            </div>
          )
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Name</TableHead>
                <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Email</TableHead>
                <TableHead className="w-32 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Role</TableHead>
                <TableHead className="w-28 text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Credits</TableHead>
                <TableHead className="w-28 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Status</TableHead>
                <TableHead className="w-32 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Added</TableHead>
                <TableHead className="w-12 text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.map(u => {
                const isOwner = u.role === "agency_owner"
                const name = [u.firstName, u.lastName].filter(Boolean).join(" ")
                return (
                  <TableRow key={u._id} className="hover:bg-accent/50 transition-colors border-b border-hairline">
                    <TableCell className="text-sm font-medium text-foreground">
                      {name || <span className="text-muted-foreground">Unnamed user</span>}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground font-mono text-xs">{u.email}</TableCell>
                    <TableCell>
                      <Badge variant={isOwner ? "soft" : "outline"} className="text-[10px] px-1.5 py-0">
                        {roleLabel(u.role)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right text-sm font-semibold text-foreground tabular-nums">
                      {(Number(u.credits) || 0).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      {u.isActive ? (
                        <Badge variant="success" className="text-[10px] px-1.5 py-0">Active</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-muted-foreground">Deactivated</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {formatDate(u.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      {/*
                        Four ghost icon buttons per row read as a puzzle. A single
                        menu with worded items says what each action does.
                      */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground"
                            aria-label={`Actions for ${name || u.email}`}
                          >
                            <MoreHorizontal className="h-3.5 w-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem
                            className="gap-2 text-[12px]"
                            onSelect={() => router.push(`/dashboard/users/${u._id}/edit`)}
                          >
                            <Pencil className="h-3.5 w-3.5 shrink-0" /> Edit user
                          </DropdownMenuItem>

                          {!isOwner && (
                            <DropdownMenuItem
                              className="gap-2 text-[12px]"
                              disabled={pool <= 0}
                              onSelect={() => { setSelectedUser(u); setAllocateAmount(""); setAllocateDialogOpen(true) }}
                            >
                              <Wallet className="h-3.5 w-3.5 shrink-0" />
                              {pool <= 0 ? "No credits to allocate" : "Allocate credits"}
                            </DropdownMenuItem>
                          )}

                          {!isOwner && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="gap-2 text-[12px]"
                                disabled={toggleUserStatus.isPending}
                                onSelect={() => setUserToToggle(u)}
                              >
                                {u.isActive
                                  ? <><PowerOff className="h-3.5 w-3.5 shrink-0" /> Deactivate user</>
                                  : <><Power className="h-3.5 w-3.5 shrink-0" /> Activate user</>}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="gap-2 text-[12px] text-destructive focus:text-destructive"
                                onSelect={() => setUserToDelete(u)}
                              >
                                <Trash2 className="h-3.5 w-3.5 shrink-0" /> Delete user
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* ── Allocate credits ─────────────────────────────────── */}
      <Dialog open={allocateDialogOpen} onOpenChange={setAllocateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Allocate credits</DialogTitle>
            <DialogDescription>
              Move credits from your agency pool to{" "}
              {[selectedUser?.firstName, selectedUser?.lastName].filter(Boolean).join(" ") || selectedUser?.email}.
              They are deducted from your balance immediately.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <SummaryStrip className="grid-cols-2 sm:grid-cols-2">
              <SummaryFact label="Your pool" value={pool.toLocaleString()} hint="available now" />
              <SummaryFact
                label="Their balance"
                value={(Number(selectedUser?.credits) || 0).toLocaleString()}
                hint="before this transfer"
              />
            </SummaryStrip>

            <div className="space-y-1.5">
              <Label htmlFor="allocateAmount" className="text-xs font-medium">Credits to transfer</Label>
              <Input
                id="allocateAmount"
                type="number"
                min="1"
                max={pool || undefined}
                value={allocateAmount}
                onChange={e => setAllocateAmount(e.target.value)}
                placeholder="0"
                className="h-9 text-right tabular-nums"
              />
              {amountTooLarge ? (
                <Callout tone="destructive" icon={AlertTriangle}>
                  You only have {pool.toLocaleString()} credits to give.
                </Callout>
              ) : (
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Maximum {pool.toLocaleString()}
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAllocateDialogOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => allocateCredits.mutate({ userId: selectedUser._id, amount: amountValue })}
              disabled={amountInvalid || amountTooLarge || allocateCredits.isPending}
            >
              {allocateCredits.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {allocateCredits.isPending ? "Transferring…" : "Transfer credits"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Activate / deactivate ────────────────────────────── */}
      <AlertDialog open={!!userToToggle} onOpenChange={(open) => !open && setUserToToggle(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {userToToggle?.isActive ? "Deactivate" : "Activate"}{" "}
              {[userToToggle?.firstName, userToToggle?.lastName].filter(Boolean).join(" ") || userToToggle?.email}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {userToToggle?.isActive
                ? "They will be signed out and will not be able to sign in again. Their campaigns and workflows stop running until they are reactivated."
                : "They will be able to sign in again, and their campaigns and workflows will resume."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                toggleUserStatus.mutate({ userId: userToToggle._id, isActive: !userToToggle.isActive })
                setUserToToggle(null)
              }}
            >
              {userToToggle?.isActive ? "Deactivate user" : "Activate user"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Delete ───────────────────────────────────────────── */}
      <AlertDialog open={!!userToDelete} onOpenChange={(open) => !open && setUserToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {[userToDelete?.firstName, userToDelete?.lastName].filter(Boolean).join(" ") || userToDelete?.email}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-mono text-xs text-foreground">{userToDelete?.email}</span> will
              lose access immediately and their remaining{" "}
              <span className="tabular-nums">{(Number(userToDelete?.credits) || 0).toLocaleString()}</span>{" "}
              credits will not be returned to your pool. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { deleteUser.mutate(userToDelete._id); setUserToDelete(null) }}
            >
              Delete user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
