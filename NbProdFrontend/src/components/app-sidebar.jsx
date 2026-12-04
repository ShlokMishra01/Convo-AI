"use client"
import * as React from "react"
import Link from "next/link"
import {
  LayoutDashboard,
  Users,
  Settings,
  Layers,
  Contact,
  Plug,
  Workflow,
  CalendarDays,
  BarChart3,
  Cable,
  Palette,
  ToggleRight,
  Sparkles,
  MessageSquareText,
  ClipboardCheck,
} from "lucide-react"
import Image from "next/image"
import { BolchoLogo, BolchoMark } from "@/components/BolchoLogo"
import { NavUser } from "@/components/nav-user"
import { TeamSwitcher } from "@/components/team-switcher"
import { AgencySwitcher } from "@/components/agency-switcher"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  SidebarMenu,
  SidebarMenuItem,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenuButton,
  useSidebar
} from "@/components/ui/sidebar"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { useBranding } from "@/contexts/BrandingContext"
import { useQuery } from "@tanstack/react-query"
import { useApi } from "@/app/allutils/hooks/useApi"
import { cn } from "@/lib/utils"
import { roleLabel } from "@/lib/roles"
import { usePathname } from "next/navigation"

const dashboardNavItems = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Conversations", url: "/dashboard/conversations", icon: MessageSquareText },
  { title: "Contacts", url: "/dashboard/contacts", icon: Contact },
  { title: "Actions", url: "/dashboard/actions", icon: ClipboardCheck },
  { title: "Connections", url: "/dashboard/connections", icon: Plug },
  { title: "Leads", url: "/dashboard/leads", icon: Users },
  { title: "Call Intelligence", url: "/dashboard/call-intelligence", icon: Sparkles },
  { title: "Bookings", url: "/dashboard/calendar", icon: CalendarDays },
  { title: "Workflows", url: "/dashboard/workflows", icon: Workflow },
  { title: "Lead Sources", url: "/dashboard/lead-sources", icon: Cable },
  { title: "Integrations", url: "/dashboard/integrations", icon: Plug },
  { title: "Voice Agents", url: "/dashboard/voice-agents", icon: Layers, adminOnly: true },
  { title: "Human Agents", url: "/dashboard/users", icon: Users, adminOnly: true },
]

const superAdminNavItems = [
  { title: "Dashboard", url: "/super-admin/dashboard", icon: LayoutDashboard },
  { title: "Workspaces", url: "/super-admin/agencies", icon: Users },
  { title: "Default Schemas", url: "/super-admin/default-schemas", icon: Settings },
  { title: "Platform Branding", url: "/super-admin/platform-branding", icon: Palette },
  { title: "Platform Features", url: "/super-admin/features", icon: ToggleRight },
]

const bottomNavItems = [
  { title: "Settings", url: "/dashboard/configurations", icon: Settings },
  { title: "Dashboard Settings", url: "/dashboard/settings", icon: BarChart3 },
]

const superAdminBottomNavItems = []

/* The sidebar is no longer tinted per agency. Its palette comes from the
   --sidebar-* tokens in globals.css, which are monochrome and mode-aware. */

export function AppSidebar({ isSideBarOpen, ...props }) {
  const api = useApi()
  const { user, role, isSuperAdmin, activeAgencyId, agency } = useAuthStore()
  const { branding } = useBranding()
  const { state, isMobile } = useSidebar()
  const pathname = usePathname()


  const isSuperAdminMainView = isSuperAdmin && pathname.startsWith("/super-admin") && !activeAgencyId
  const navItems = isSuperAdminMainView ? superAdminNavItems : dashboardNavItems
  const bottomNavItemsToShow = isSuperAdminMainView
    ? superAdminBottomNavItems
    : bottomNavItems.filter(item => {
        if (item.title === "Dashboard Settings") {
          return role === "agency_owner" || isSuperAdmin
        }
        return true
      })

  const fetchAllEmails = async () => {
    try {
      if (role === "super_admin" || role === "agency_owner") {
        const response = await api.get("/auth/get-emails")
        if (response.status === 200) return response.data || {}
      }
      return {}
    } catch (error) {
      return {}
    }
  }

  useQuery({
    queryKey: ["all-emails"],
    queryFn: fetchAllEmails,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    enabled: role === "super_admin" || role === "agency_owner",
  })

  const userData = {
    user: {
      // Was: "Agency Owner", falling through to the RAW role string ("agency_user")
      // for everyone else. Both leaked internal vocabulary into the sidebar.
      name: isSuperAdminMainView ? roleLabel("super_admin") : roleLabel(role),
      email: user?.email,
      avatar: "",
    },
  }

  /*
   * A workspace only wears its own branding when white-label is actually in
   * play — i.e. the hostname-resolved branding belongs to the workspace the
   * user is signed into. Otherwise we show the platform mark.
   */
  const isWhiteLabelled = Boolean(
    branding?.logoUrl && agency?.name && branding?.companyName === agency.name
  )

  const isCollapsed = state === "collapsed" && !isMobile

  const NavItem = ({ item, isActive }) => (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        tooltip={item.title}
        className={cn(
          "h-9 rounded-lg transition-all duration-200 relative",
          isCollapsed ? "w-14 p-0 mx-auto justify-center" : "mx-1.5",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent/60"
        )}
      >
        <Link href={item.url} className={cn(
          "flex items-center",
          isCollapsed ? "justify-center w-full" : "gap-3 px-3"
        )}>
          {/* Active indicator bar */}
          {isActive && !isCollapsed && (
            <div
              className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-sidebar-primary transition-all duration-300"
            />
          )}
          <item.icon
            className={cn(
              "h-[18px] w-[18px] shrink-0 transition-colors duration-200",
              isActive ? "opacity-100" : "opacity-70"
            )}
          />
          {!isCollapsed && (
            <span className={cn(
              "text-[13px] truncate",
              isActive ? "font-semibold" : "font-normal"
            )}>
              {item.title}
            </span>
          )}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )

  return (
    <Sidebar
      collapsible="icon"
      {...props}
      className="border-r border-sidebar-border bg-sidebar"
    >
      {/* Header with Logo */}
      <SidebarHeader className={cn(
        "py-4 border-b border-sidebar-border",
        isCollapsed ? "px-2" : "px-4"
      )}>
        <Link href={isSuperAdminMainView ? "/super-admin/dashboard" : "/dashboard"} className={cn(
          "flex items-center transition-opacity duration-200 hover:opacity-80",
          isCollapsed && "justify-center"
        )}>
          {/*
            Platform logo unless this workspace genuinely has its own.
            `branding` resolves by HOSTNAME, so a custom logo here used to mean
            "whoever owns this domain" — which showed one tenant's logo to
            another. White-label is a Partner-tier capability; while it is off
            every workspace shows the platform mark.
          */}
          {!isCollapsed ? (
            isWhiteLabelled ? (
              <img
                src={branding.logoUrl}
                alt={branding.companyName || "Logo"}
                className="h-8 w-auto object-contain"
              />
            ) : (
              <BolchoLogo size={22} />
            )
          ) : (
            isWhiteLabelled ? (
              <img
                src={branding.logoUrl}
                alt={branding.companyName || "Logo"}
                className="h-8 w-8 object-contain"
              />
            ) : (
              /* Collapsed rail: the brand symbol. */
              <BolchoMark size={26} />
            )
          )}
        </Link>
      </SidebarHeader>

      <SidebarContent className={cn("py-3", isCollapsed ? "px-1" : "px-1.5")}>
        {isSuperAdmin && !isCollapsed && (
          <div className="mb-3 px-2">
            <AgencySwitcher />
          </div>
        )}

        {((role === "agency_owner") || (isSuperAdmin && activeAgencyId)) && !isCollapsed && (
          <div className="mb-3 px-2">
            <TeamSwitcher />
          </div>
        )}

        {!isCollapsed && (
          <p className="px-4 mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Navigation
          </p>
        )}

        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="space-y-0.5">
              {navItems
                .filter(item => {
                  if (isSuperAdminMainView) return true
                  return !item.adminOnly || role === "agency_owner" || isSuperAdmin
                })
                .map((item) => (
                  <NavItem
                    key={item.url}
                    item={item}
                    isActive={pathname === item.url || (item.url !== "/dashboard" && pathname.startsWith(item.url + "/"))}
                  />
                ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <div className="flex-1 min-h-6" />

        {!isCollapsed && bottomNavItemsToShow.length > 0 && (
          <p className="px-4 mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Settings
          </p>
        )}

        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="space-y-0.5">
              {bottomNavItemsToShow.map((item) => (
                <NavItem
                  key={item.url}
                  item={item}
                  isActive={pathname === item.url}
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className={cn(
        "border-t border-sidebar-border",
        isCollapsed ? "p-2" : "p-3"
      )}>
        <NavUser user={userData.user} isCollapsed={isCollapsed} />
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  )
}
