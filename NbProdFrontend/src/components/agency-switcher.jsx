"use client"

import * as React from "react"
import { ChevronsUpDown, Check, RotateCcw, Building2 } from "lucide-react"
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
import { useSwitchAgency, useResetAgencyView } from "@/app/allutils/services/switchService"
import api from "@/app/allutils/lib/api"
import { cn } from "@/lib/utils"

export function AgencySwitcher() {
  const { isSuperAdmin, activeAgencyId, agency } = useAuthStore()
  const { isMobile, state } = useSidebar()
  const switchAgency = useSwitchAgency()
  const resetAgencyView = useResetAgencyView()

  const isCollapsed = state === "collapsed" && !isMobile

  // Fetch all workspaces
  const { data: agenciesData, isLoading, error } = useQuery({
    queryKey: ['superAdminAgencies'],
    queryFn: async () => {
      const response = await api.get("/super-admin/agencies")
      return response.data
    },
    enabled: isSuperAdmin,
    retry: 1,
  })

  const agencies = agenciesData?.agencies || []
  const activeAgency = agency || agencies.find(a => a._id === activeAgencyId) || null

  const handleAgencySwitch = async (agencyId) => {
    if (agencyId === activeAgencyId) {
      resetAgencyView.mutate()
    } else {
      switchAgency.mutate(agencyId)
    }
  }

  if (!isSuperAdmin) return null

  if (isLoading) {
    return (
      <div className="h-12 rounded-xl animate-pulse bg-sidebar-accent" />
    )
  }

  const getInitials = (name) => {
    if (!name) return "A"
    return name.charAt(0).toUpperCase()
  }

  if (error || !agencies || agencies.length === 0) {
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
                  {activeAgency ? getInitials(activeAgency.name) : <Building2 className="h-4 w-4" />}
                </div>
                {!isCollapsed && (
                  <>
                    <div className="grid flex-1 text-left leading-tight">
                      <span className="truncate text-sm font-semibold text-sidebar-foreground">
                        {activeAgency ? activeAgency.name : 'Main Account'}
                      </span>
                      <span className="truncate text-[11px] text-sidebar-foreground/60">
                        {activeAgency ? 'Workspace View' : 'Platform Admin'}
                      </span>
                    </div>
                    <ChevronsUpDown className="h-4 w-4 text-sidebar-foreground/40" />
                  </>
                )}
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="w-[--radix-dropdown-menu-trigger-width] min-w-52 rounded-lg border border-border shadow-elevated bg-popover text-popover-foreground p-0 overflow-hidden"
              align="start"
              side={isMobile ? "bottom" : "right"}
              sideOffset={6}
            >
              <div className="px-3 py-1.5 border-b border-hairline">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Switch Workspace</p>
              </div>
              <div className="p-3">
                <p className="text-[12px] text-muted-foreground text-center">No workspaces available</p>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    )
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
                {activeAgency ? getInitials(activeAgency.name) : <Building2 className="h-4 w-4" />}
              </div>
              {!isCollapsed && (
                <>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-semibold text-sidebar-foreground">
                      {activeAgency ? activeAgency.name : 'Main Account'}
                    </span>
                    <span className="truncate text-[11px] text-sidebar-foreground/60">
                      {activeAgency ? 'Workspace View' : 'Platform Admin'}
                    </span>
                  </div>
                  <ChevronsUpDown className="h-4 w-4 text-sidebar-foreground/40" />
                </>
              )}
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-[--radix-dropdown-menu-trigger-width] min-w-52 rounded-lg border border-border shadow-elevated bg-popover text-popover-foreground p-0 overflow-hidden"
            align="start"
            side={isMobile ? "bottom" : "right"}
            sideOffset={6}
          >
            <div className="px-3 py-1.5 border-b border-hairline">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Switch Workspace</p>
            </div>
            <div className="p-1 space-y-px max-h-[60vh] overflow-y-auto">
              {/* Main Account Option */}
              <DropdownMenuItem
                onClick={() => resetAgencyView.mutate()}
                className={cn(
                  "gap-2 px-2 py-1.5 cursor-pointer rounded-md transition-all",
                  !activeAgencyId && "bg-accent"
                )}
              >
                <div
                  className={cn(
                    "flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold shrink-0",
                    !activeAgencyId
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  <Building2 className="h-3.5 w-3.5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-medium truncate text-foreground">Main Account</p>
                  <p className="text-[10px] text-muted-foreground truncate leading-tight">Platform Admin</p>
                </div>
                {!activeAgencyId && (
                  <Check className="h-3 w-3 shrink-0 text-primary" />
                )}
              </DropdownMenuItem>

              {/* Workspace options */}
              {agencies.map((agencyItem) => {
                const isSelected = activeAgencyId === agencyItem._id
                return (
                  <DropdownMenuItem
                    key={agencyItem._id}
                    onClick={() => handleAgencySwitch(agencyItem._id)}
                    className={cn(
                      "gap-2 px-2 py-1.5 cursor-pointer rounded-md transition-all",
                      isSelected && "bg-accent"
                    )}
                  >
                    <div
                      className={cn(
                        "flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold shrink-0",
                        isSelected
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {getInitials(agencyItem.name)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[12px] font-medium truncate text-foreground">
                        {agencyItem.name}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate leading-tight">{agencyItem.email}</p>
                    </div>
                    {isSelected && (
                      <Check className="h-3 w-3 shrink-0 text-primary" />
                    )}
                  </DropdownMenuItem>
                )
              })}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
