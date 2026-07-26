"use client"

import { ChevronRight } from "lucide-react";
import Link from "next/link";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { cn } from "@/lib/utils";
import { usePathname } from "next/navigation";

export function NavMain({items}) {
  const pathname = usePathname();
  const { state, isMobile } = useSidebar();
  return (
    <SidebarGroup>
      <SidebarGroupContent>
      <SidebarMenu>
        {items.map((item) => {
          return (
            <Collapsible
              key={item.title}
              asChild
              defaultOpen={item.isActive}
              className="group/collapsible">
              <SidebarMenuItem className={cn("rounded-md font-medium hover:text-primary transition text-foreground",)}>
                <CollapsibleTrigger asChild>
                  <SidebarMenuButton size='lg' className='flex p-4 ml-[0.12rem] justify-around' tooltip={item.title}>
                    {item.icon && <item.icon />}
                    <span className={state === "collapsed" && !isMobile ? "hidden" : ""}>{item.title}</span>
                    {state != "collapsed" && !isMobile && <ChevronRight
                      className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />}
                  </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarMenuSub>
                    {item.items?.map((subItem) => {
                      const isActive = pathname === subItem.url;
                      return (
                        <SidebarMenuSubItem key={subItem.title} className={cn("rounded-md font-medium hover:text-primary transition text-foreground",
                          isActive && "bg-accent text-accent-foreground shadow-soft",)}>
                          <SidebarMenuSubButton asChild >
                            <Link href={subItem.url}>
                              <span className={state === "collapsed" && !isMobile ? "hidden" : ""}>{subItem.title}</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      )
                    })}
                  </SidebarMenuSub>
                </CollapsibleContent>
              </SidebarMenuItem>
            </Collapsible>
          )
        })}
        </SidebarMenu>
        </SidebarGroupContent>
    </SidebarGroup>
  );
}
