"use client"
import * as React from "react"
import { useState } from "react"
import Link from "next/link"
import {
  FaTachometerAlt,
  FaBuilding, FaToggleOn } from "react-icons/fa";
import Image from "next/image"
import bolchoLogo from "../../public/bolcho-crm.png"
import { BolchoLogo, BolchoMark } from "@/components/BolchoLogo"
import { NavUser } from "@/components/nav-user"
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
import { ThemeChanger } from "@/utils/ThemeChanger"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { useTheme } from "next-themes"
import { cn } from "@/lib/utils";
import { usePathname } from "next/navigation";
import { AgencySwitcher } from "@/components/agency-switcher"
import { roleLabel } from "@/lib/roles"

const superAdminNavItems = [
  {
    name: "Dashboard",
    url: "/super-admin/dashboard",
    icon: FaTachometerAlt,
  },
  {
    name: "Workspaces",
    url: "/super-admin/agencies",
    icon: FaBuilding,
  },
  {
    name: "Platform Features",
    url: "/super-admin/features",
    icon: FaToggleOn,
  },
];

export function SuperAdminSidebar({
  isSideBarOpen,
  ...props
}) {
  const { user, role } = useAuthStore();
  const { theme } = useTheme();
  const pathname = usePathname();
  const { state, isMobile } = useSidebar();

  const userData = {
    user: {
      name: roleLabel(role),
      email: user?.email,
      avatar: "",
    },
  };

  const iconColor = "text-foreground";
  // One wordmark for both themes. It is solid black, so if dark mode is ever
  // enabled this needs a light variant.
  const defaultLogo = bolchoLogo;

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/super-admin/dashboard">
                {isSideBarOpen ? (
                  <BolchoLogo size={22} />
                ) : (
                  <BolchoMark size={26} />
                )}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <div className="flex flex-col h-full justify-between">
          <div>
            {/* Workspace switcher */}
            {state !== "collapsed" && !isMobile && (
              <div className="mb-4 px-2">
                <AgencySwitcher />
              </div>
            )}
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {superAdminNavItems.map((item) => {
                    const fullhref = `${item.url}`;
                    const isActive = pathname === fullhref || pathname.startsWith(fullhref + "/");
                    return (
                      <SidebarMenuItem
                        key={item.name}
                        className={cn(
                          "rounded-md font-medium hover:text-primary transition text-foreground",
                          isActive && "bg-accent text-primary shadow-xs hover:opacity-100"
                        )}
                      >
                        <SidebarMenuButton size="lg" asChild tooltip={item.name}>
                          <Link key={item.url} href={item.url}>
                            <div
                              className={cn(
                                "flex items-center gap-2.5 p-2.5 text-md rounded-md font-medium hover:text-primary transition text-foreground"
                              )}
                            >
                              {item.icon && (
                                <item.icon className={`${iconColor} w-4 h-4`} />
                              )}
                              <span
                                className={
                                  state === "collapsed" && !isMobile ? "hidden" : ""
                                }
                              >
                                {item.name}
                              </span>
                            </div>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </div>
        </div>
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={userData.user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

