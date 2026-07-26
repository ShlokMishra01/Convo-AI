"use client"

import * as React from "react"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"
import { cn } from "@/lib/utils"
import { useSidebar } from "@/components/ui/sidebar"
import {
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from "@/components/ui/sidebar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function ThemeChanger() {
  const { setTheme, theme } = useTheme()
  const { state, isMobile } = useSidebar()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild className="focus:outline-none focus:ring-0">
        <SidebarMenuItem key='theme' className={cn("rounded-md font-medium hover:text-primary transition text-foreground",
          )}>
          <SidebarMenuButton size='lg' asChild className="cursor-pointer" tooltip='Theme'>
            <div className={cn("flex items-center gap-2.5 p-2.5 text-md rounded-md px-5 font-medium hover:text-primary transition text-foreground w-full",
              state === "collapsed" && !isMobile ? "justify-center" : "")}>
              {theme === 'dark' ? (
                <Moon className="h-5 w-5" />
              ) : (
                <Sun className="h-5 w-5" />
              )}
              <span className={state === "collapsed" && !isMobile ? "hidden" : ""}>Theme</span>
            </div>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem className="cursor-pointer" onClick={() => setTheme("light")}>
          Light
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer" onClick={() => setTheme("dark")}>
          Dark
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
