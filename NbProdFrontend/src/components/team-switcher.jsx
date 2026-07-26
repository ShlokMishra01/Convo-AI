"use client"

import * as React from "react"
import { ChevronsUpDown, Check, RotateCcw } from "lucide-react"
import { useQuery } from "@tanstack/react-query"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { useSwitchUser, useResetUserView, useSwitchAgencyAndUser } from "@/app/allutils/services/switchService"
import { useBranding } from "@/contexts/BrandingContext"
import { roleLabel } from "@/lib/roles"
import api from "@/app/allutils/lib/api"

// Helper to create lighter color

export function TeamSwitcher() {
  const { role, agencyId, activeAgencyId, activeUserId, isSuperAdmin } = useAuthStore()
  const { isMobile, state } = useSidebar()
  const switchUser = useSwitchUser()
  const switchAgencyAndUser = useSwitchAgencyAndUser()
  const resetUserView = useResetUserView()
  const { branding } = useBranding()

  const isCollapsed = state === "collapsed" && !isMobile

  const targetAgencyId = isSuperAdmin ? activeAgencyId : agencyId

  const { data: usersData, isLoading, error } = useQuery({
    queryKey: ['agencyUsers', targetAgencyId],
    queryFn: async () => {
      const response = await api.get("/api/agency/users")
      return response.data
    },
    enabled: (role === "agency_owner" || isSuperAdmin) && !!targetAgencyId,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    retry: 1,
  })

  const users = usersData?.users || []
  const activeUser = users.find(u => u._id === activeUserId) || users[0] || null

  const handleUserSwitch = async (userId, userAgencyId) => {
    if (userId === activeUserId) {
      resetUserView.mutate()
    } else {
      if (isSuperAdmin && userAgencyId && userAgencyId !== targetAgencyId) {
        switchAgencyAndUser.mutate({ agencyId: userAgencyId, userId })
      } else {
        switchUser.mutate({ userId, agencyId: isSuperAdmin ? targetAgencyId : undefined })
      }
    }
  }

  if (role !== "agency_owner" && !isSuperAdmin) return null
  if (!targetAgencyId) return null

  if (isLoading) {
    return (
      <div className="h-12 rounded-xl animate-pulse bg-sidebar-accent" />
    )
  }

  if (error || !users || users.length === 0 || !activeUser) return null

  const getInitials = (email) => {
    if (!email) return "U"
    return email.charAt(0).toUpperCase()
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="h-12 gap-3 rounded-xl transition-all duration-200 w-full px-3 bg-sidebar-accent border border-sidebar-border hover:bg-sidebar-accent/80 focus-visible:outline-none"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground text-sm font-bold shadow-sm shrink-0">
                {getInitials(activeUser?.email)}
              </div>
              {!isCollapsed && (
                <>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-semibold text-sidebar-foreground">
                      {activeUser?.email?.split('@')[0] || 'User'}
                    </span>
                    {/* Was rendering the raw stored role ("agency owner"). */}
                    <span className="truncate text-[11px] text-sidebar-foreground/60">
                      {roleLabel(activeUser?.role)}
                    </span>
                  </div>
                  <ChevronsUpDown className="h-4 w-4 text-sidebar-foreground/40" />
                </>
              )}
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-[--radix-dropdown-menu-trigger-width] min-w-52 rounded-lg border border-border shadow-elevated bg-popover p-0 overflow-hidden"
            align="start"
            side={isMobile ? "bottom" : "right"}
            sideOffset={6}
          >
            <div className="px-3 py-1.5 border-b border-hairline">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Switch User View</p>
            </div>
            <div className="p-1 space-y-px">
              {users.map((user) => {
                const isSelected = activeUserId === user._id
                return (
                  <DropdownMenuItem
                    key={user._id}
                    onClick={() => handleUserSwitch(user._id, user.agencyId || targetAgencyId)}
                    className="gap-2 px-2 py-1.5 cursor-pointer rounded-md transition-all"
                    style={isSelected ? { background: "hsl(var(--accent))" } : undefined}
                  >
                    <div
                      className="flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold shrink-0"
                      style={{
                        background: isSelected
                          ? "hsl(var(--primary))"
                          : "hsl(var(--muted-foreground))",
                        color: "hsl(var(--primary-foreground))",
                      }}
                    >
                      {getInitials(user.email)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[12px] font-medium truncate text-foreground">
                        {user.email?.split('@')[0]}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate leading-tight">{user.email}</p>
                    </div>
                    {isSelected && (
                      <Check className="h-3 w-3 shrink-0 text-primary" />
                    )}
                  </DropdownMenuItem>
                )
              })}
            </div>
            {activeUserId && (
              <>
                <div className="border-t border-hairline p-1">
                  <DropdownMenuItem
                    onClick={() => resetUserView.mutate()}
                    className="gap-2 px-2 h-8 cursor-pointer rounded-md text-[12px] text-muted-foreground hover:bg-accent"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset to own view
                  </DropdownMenuItem>
                </div>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
