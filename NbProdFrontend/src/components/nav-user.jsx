"use client"

import {
  BadgeCheck,
  ChevronsUpDown,
  LogOut,
  User,
} from "lucide-react"
import Link from "next/link"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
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
import { useLogout } from "@/app/allutils/services/authService"
import { useRouter } from "next/navigation"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { useBranding } from "@/contexts/BrandingContext"
import { useResetAgencyView } from "@/app/allutils/services/switchService"
import { Home } from "lucide-react"

export function NavUser({ user, isCollapsed: isCollapsedProp }) {
  const { isMobile, state } = useSidebar()
  const router = useRouter()
  const logout = useLogout()
  const { role, isSuperAdmin, activeAgencyId } = useAuthStore()
  const { branding } = useBranding()
  const resetAgencyView = useResetAgencyView()
  
  const isCollapsed = isCollapsedProp ?? (state === "collapsed" && !isMobile)
  
  const handleLogout = async () => {
    await logout.mutateAsync()
    router.push('/login')
  }

  const handleBackToMainAccount = () => {
    resetAgencyView.mutate()
  }

  const getInitials = (email) => {
    if (!email) return "U"
    const parts = email.split("@")[0].split(/[._-]/)
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase()
    }
    return email.substring(0, 2).toUpperCase()
  }

  /*
   * `user.name` is already a display label — both sidebars build it with
   * roleLabel() from @/lib/roles. The old local formatRole() re-title-cased it,
   * which meant a raw role value slipping through would have been rendered as
   * "Agency Owner" instead of "Owner". The label is now used as given.
   */

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size={isCollapsed ? "default" : "lg"}
              className={`rounded-lg transition-all duration-200 bg-sidebar-accent border border-sidebar-border hover:bg-sidebar-accent/80 focus-visible:outline-none ${
                isCollapsed
                  ? "h-10 w-10 p-0 mx-auto justify-center"
                  : "h-12 gap-3 w-full px-3"
              }`}
            >
              <Avatar className={`rounded-lg shadow-sm shrink-0 ${isCollapsed ? "h-7 w-7" : "h-8 w-8"}`}>
                <AvatarImage src={user.avatar} alt={user.name} />
                <AvatarFallback
                  className="rounded-lg text-xs font-bold text-sidebar-primary-foreground bg-sidebar-primary"
                >
                  {getInitials(user.email)}
                </AvatarFallback>
              </Avatar>
              {!isCollapsed && (
                <>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-semibold text-sidebar-foreground">
                      {user.name}
                    </span>
                    <span className="truncate text-[11px] text-sidebar-foreground/60">
                      {user.email}
                    </span>
                  </div>
                  <ChevronsUpDown className="h-4 w-4 text-sidebar-foreground/40" />
                </>
              )}
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-[--radix-dropdown-menu-trigger-width] min-w-52 rounded-lg border border-border shadow-elevated bg-popover p-0 overflow-hidden"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={6}
          >
            {/* Compact header */}
            <div
              className="flex items-center gap-2.5 px-3 py-2.5 border-b border-hairline"
              style={{
                background: "hsl(var(--muted))",
              }}
            >
              <Avatar className="h-7 w-7 rounded-md shadow-sm shrink-0">
                <AvatarImage src={user.avatar} alt={user.name} />
                <AvatarFallback
                  className="rounded-md text-[11px] font-bold text-white"
                  style={{
                    background: "hsl(var(--primary))",
                  }}
                >
                  {getInitials(user.email)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold text-foreground truncate leading-tight">
                  {user.name}
                </p>
                <p className="text-[10px] text-muted-foreground truncate leading-tight">
                  {user.email}
                </p>
              </div>
            </div>

            {/* Menu items */}
            <div className="p-1">
              {isSuperAdmin && activeAgencyId && (
                <DropdownMenuItem
                  onClick={handleBackToMainAccount}
                  className="cursor-pointer rounded-md h-8 gap-2 text-[12px] text-foreground px-2"
                >
                  <Home className="h-3.5 w-3.5 shrink-0 text-primary" />
                  Back to Main Account
                </DropdownMenuItem>
              )}
              {role === "admin" && (
                <Link href="/dashboard/create-account">
                  <DropdownMenuItem className="cursor-pointer rounded-md h-8 gap-2 text-[12px] text-foreground px-2">
                    <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
                    Create Account
                  </DropdownMenuItem>
                </Link>
              )}
              <Link href="/dashboard/account">
                <DropdownMenuItem className="cursor-pointer rounded-md h-8 gap-2 text-[12px] text-foreground px-2">
                  <User className="h-3.5 w-3.5 shrink-0 text-primary" />
                  Account Settings
                </DropdownMenuItem>
              </Link>
            </div>

            <div className="border-t border-hairline p-1">
              <DropdownMenuItem
                onClick={handleLogout}
                className="cursor-pointer rounded-md h-8 gap-2 text-[12px] text-destructive hover:bg-destructive/10 px-2"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                Log out
              </DropdownMenuItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
