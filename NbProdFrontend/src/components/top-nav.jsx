"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard, Users, Settings, Layers, Contact, Plug, Workflow,
  CalendarDays, BarChart3, Cable, Palette, ToggleRight, ChevronDown,
} from "lucide-react"
import { BolchoLogo } from "@/components/BolchoLogo"
import { NavUser } from "@/components/nav-user"
import { TeamSwitcher } from "@/components/team-switcher"
import { AgencySwitcher } from "@/components/agency-switcher"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { useBranding } from "@/contexts/BrandingContext"
import { cn } from "@/lib/utils"
import { roleLabel } from "@/lib/roles"

/*
 * Horizontal top navigation — a HubSpot-style alternative to the left sidebar.
 *
 * This is an experiment, wired in behind the NAV_STYLE switch in the dashboard
 * layout, and the sidebar is left completely intact so reverting is a one-line
 * change. Nav items, active-state logic, the workspace switchers and the user
 * menu are all the same pieces the sidebar uses — only the arrangement differs.
 *
 * ── Grouping ─────────────────────────────────────────────────────────────────
 * Eight flat tabs gave every feature equal billing and read as a scattered list.
 * They are now collapsed into a few grouped menus, the way HubSpot does it:
 * the two daily destinations (Dashboard, Leads) stay as direct links, and the
 * rest live under dropdowns by function. A group with `items` renders a dropdown;
 * each child carries a one-line description so the menu explains itself.
 *
 * A group is admin-only when ALL its children are admin-only (Agents); it then
 * disappears entirely for reps rather than opening to an empty menu. Individual
 * children can also be admin-gated within an otherwise-visible group.
 */

const dashboardNavItems = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Leads", url: "/dashboard/leads", icon: Contact },
  {
    title: "Engage",
    icon: Workflow,
    items: [
      { title: "Bookings", url: "/dashboard/calendar", icon: CalendarDays, desc: "Meetings booked from your calls" },
      { title: "Workflows", url: "/dashboard/workflows", icon: Workflow, desc: "Automate call sequences and follow-ups" },
    ],
  },
  {
    title: "Agents",
    icon: Users,
    adminOnly: true,
    items: [
      { title: "Voice Agents", url: "/dashboard/voice-agents", icon: Layers, adminOnly: true, desc: "Configure your AI callers" },
      { title: "Human Agents", url: "/dashboard/users", icon: Users, adminOnly: true, desc: "Your team and their assigned leads" },
    ],
  },
  {
    title: "Connections",
    icon: Cable,
    items: [
      { title: "Lead Sources", url: "/dashboard/lead-sources", icon: Cable, desc: "Import leads from HubSpot, Zoho, Facebook" },
      { title: "Integrations", url: "/dashboard/integrations", icon: Plug, desc: "Connect the tools your team already uses" },
    ],
  },
]

const superAdminNavItems = [
  { title: "Dashboard", url: "/super-admin/dashboard", icon: LayoutDashboard },
  { title: "Workspaces", url: "/super-admin/agencies", icon: Users },
  { title: "Default Schemas", url: "/super-admin/default-schemas", icon: Settings },
  { title: "Platform Branding", url: "/super-admin/platform-branding", icon: Palette },
  { title: "Platform Features", url: "/super-admin/features", icon: ToggleRight },
]

const settingsNavItems = [
  { title: "Settings", url: "/dashboard/configurations", icon: Settings },
  { title: "Dashboard Settings", url: "/dashboard/settings", icon: BarChart3, ownerOnly: true },
]

/* A single top-level nav item that is a direct link (Dashboard, Leads). */
function NavLink({ item, active }) {
  return (
    <Link
      href={item.url}
      className={cn(
        "relative flex items-center gap-1.5 h-14 px-3 shrink-0 text-[13px] transition-colors",
        active
          ? "text-foreground font-semibold"
          : "text-muted-foreground hover:text-foreground font-normal"
      )}
    >
      <item.icon className={cn("h-[17px] w-[17px] shrink-0", active ? "opacity-100" : "opacity-70")} />
      <span className="whitespace-nowrap">{item.title}</span>
      {active && <span className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-primary" />}
    </Link>
  )
}

/*
 * A grouped nav item (Engage, Agents, Connections) — a dropdown of related
 * destinations. Opens on hover the way HubSpot's menus do, and still opens on
 * click/keyboard for touch and accessibility. The group counts as active when
 * the current page lives under any of its children, so the underline follows you
 * in even though the group itself has no page of its own.
 */
function NavGroup({ item, isActive }) {
  const [open, setOpen] = React.useState(false)
  const groupActive = item.items.some((child) => isActive(child.url))

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <div onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={cn(
              "relative flex items-center gap-1.5 h-14 px-3 shrink-0 text-[13px] transition-colors outline-none",
              groupActive || open
                ? "text-foreground font-semibold"
                : "text-muted-foreground hover:text-foreground font-normal"
            )}
          >
            <item.icon className={cn("h-[17px] w-[17px] shrink-0", groupActive ? "opacity-100" : "opacity-70")} />
            <span className="whitespace-nowrap">{item.title}</span>
            <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 opacity-60 transition-transform", open && "rotate-180")} />
            {groupActive && <span className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-primary" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          sideOffset={0}
          className="w-72 p-1.5"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
        >
          {item.items.map((child) => {
            const childActive = isActive(child.url)
            return (
              <DropdownMenuItem key={child.url} asChild className="cursor-pointer rounded-md p-0">
                <Link href={child.url} className="flex items-start gap-3 px-2.5 py-2">
                  <span
                    className={cn(
                      "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border",
                      childActive ? "border-primary/30 bg-primary/10 text-primary" : "border-border/60 bg-muted/40 text-muted-foreground"
                    )}
                  >
                    <child.icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className={cn("block text-[13px] leading-tight", childActive ? "font-semibold text-foreground" : "font-medium text-foreground")}>
                      {child.title}
                    </span>
                    {child.desc && (
                      <span className="block text-xs text-muted-foreground leading-snug mt-0.5">{child.desc}</span>
                    )}
                  </span>
                </Link>
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </div>
    </DropdownMenu>
  )
}

export function TopNav() {
  const { user, role, isSuperAdmin, activeAgencyId, agency } = useAuthStore()
  const { branding } = useBranding()
  const pathname = usePathname()

  const isSuperAdminMainView =
    isSuperAdmin && pathname.startsWith("/super-admin") && !activeAgencyId

  // One rule for both links and dropdown children — an item is visible unless it
  // is admin-only and the viewer is neither the owner nor a super admin.
  const canSee = (item) =>
    isSuperAdminMainView || !item.adminOnly || role === "agency_owner" || isSuperAdmin

  const navItems = (isSuperAdminMainView ? superAdminNavItems : dashboardNavItems)
    .filter(canSee)
    // Drop children the viewer can't see, then drop any group left empty.
    .map((item) => (item.items ? { ...item, items: item.items.filter(canSee) } : item))
    .filter((item) => !item.items || item.items.length > 0)
  const settingsItems = isSuperAdminMainView
    ? []
    : settingsNavItems.filter((i) => !i.ownerOnly || role === "agency_owner" || isSuperAdmin)

  const isWhiteLabelled = Boolean(
    branding?.logoUrl && agency?.name && branding?.companyName === agency.name
  )

  const isActive = (url) =>
    pathname === url || (url !== "/dashboard" && url !== "/super-admin/dashboard" && pathname.startsWith(url + "/"))

  const userData = {
    name: isSuperAdminMainView ? roleLabel("super_admin") : roleLabel(role),
    email: user?.email,
    avatar: "",
  }

  return (
    <header className="flex-shrink-0 h-14 bg-card border-b border-border">
      <div className="h-full flex items-center gap-2 px-4 lg:px-6">
        {/* Brand */}
        <Link
          href={isSuperAdminMainView ? "/super-admin/dashboard" : "/dashboard"}
          className="flex items-center shrink-0 hover:opacity-80 transition-opacity mr-1"
        >
          {isWhiteLabelled ? (
            <img src={branding.logoUrl} alt={branding.companyName || "Logo"} className="h-7 w-auto object-contain" />
          ) : (
            <BolchoLogo size={20} />
          )}
        </Link>

        {/*
          The nav row scrolls horizontally rather than wrapping, so a narrow
          window never pushes the account controls off-screen. The active item
          carries a bottom border — the HubSpot convention.
        */}
        <nav className="flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto no-scrollbar">
          {navItems.map((item) =>
            item.items ? (
              <NavGroup key={item.title} item={item} isActive={isActive} />
            ) : (
              <NavLink key={item.url} item={item} active={isActive(item.url)} />
            )
          )}
        </nav>

        {/* Right cluster */}
        <div className="flex items-center gap-2 shrink-0 pl-2">
          {isSuperAdmin && (
            <div className="hidden lg:block w-44">
              <AgencySwitcher />
            </div>
          )}
          {((role === "agency_owner") || (isSuperAdmin && activeAgencyId)) && (
            <div className="hidden lg:block w-44">
              <TeamSwitcher />
            </div>
          )}

          {settingsItems.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-lg border border-border/60 hover:bg-accent hover:border-border"
                  aria-label="Settings"
                >
                  <Settings className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {settingsItems.map((item) => (
                  <DropdownMenuItem key={item.url} asChild className="text-sm cursor-pointer">
                    <Link href={item.url} className="flex items-center gap-2">
                      <item.icon className="h-4 w-4 text-muted-foreground" />
                      {item.title}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Compact avatar + account menu, reusing the sidebar's user menu. */}
          <div className="w-auto">
            <NavUser user={userData} isCollapsed />
          </div>
        </div>
      </div>
    </header>
  )
}
