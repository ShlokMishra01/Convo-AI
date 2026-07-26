"use client"
import { AppSidebar } from "@/components/app-sidebar"
import { TopNav } from "@/components/top-nav"
import { Separator } from "@/components/ui/separator"
import { Menu } from "lucide-react"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { useAuthStore } from "../allutils/store/authStore"
import { useBranding } from "@/contexts/BrandingContext"
import { useState, useEffect, useRef } from "react"
import api from "../allutils/lib/api"
import { useQuery } from "@tanstack/react-query"

/*
 * Navigation layout, being trialled.
 *
 *   "top"     — HubSpot-style horizontal bar (TopNav)
 *   "sidebar" — the original left rail (AppSidebar)
 *
 * Both paths are kept below so switching is this one line. SidebarProvider wraps
 * both because NavUser and the workspace switchers read its context; in the top
 * layout no actual sidebar renders, the provider just supplies that context.
 */
const NAV_STYLE = "top"

export default function DashboardLayout({ children }) {
  const { user, token, agency, activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();
  const { branding, isDefault } = useBranding()
  const [isSideBarOpen, setIsSideBarOpen] = useState(true)
  const [isScrolled, setIsScrolled] = useState(false)
  const mainRef = useRef(null)
  

  // Track scroll for header shadow
  useEffect(() => {
    const mainEl = mainRef.current
    if (!mainEl) return
    const handleScroll = () => setIsScrolled(mainEl.scrollTop > 8)
    mainEl.addEventListener('scroll', handleScroll, { passive: true })
    return () => mainEl.removeEventListener('scroll', handleScroll)
  }, [])

  // Define getUserDetails function before useQuery
  const getUserDetails = async () => {
    try {
      const response = await api.post(`/auth/get-user`, {});
      if (response.status !== 200) {
        throw new Error("Failed to fetch user details");
      }
      return response.data;
    } catch (error) {
      console.error("Error fetching user details:", error);
      return {
        companyName: "",
        credits: 0
      }
    }
  }

  // All hooks must be called before any conditional returns
  const { data: userDetails, isLoading } = useQuery({
    queryKey: ["userDetails", activeUserId],
    queryFn: getUserDetails,
    enabled: !!token,
  });

  const handleSidebarToggle = () => {
    setIsSideBarOpen(!isSideBarOpen)
  }

  if (NAV_STYLE === "top") {
    return (
      <SidebarProvider>
        <div className="flex flex-col w-full h-svh overflow-hidden">
          <TopNav />
          <main ref={mainRef} className="flex-1 overflow-y-auto">
            <div className="animate-fadeIn">{children}</div>
          </main>
        </div>
      </SidebarProvider>
    );
  }

  return (
    <SidebarProvider>
      <AppSidebar isSideBarOpen={isSideBarOpen} />
      <SidebarInset className="flex flex-col h-svh overflow-hidden">
        {/* Fixed Navbar */}
        <header className={`flex-shrink-0 flex h-14 items-center bg-card border-b border-border transition-shadow duration-300 ${isScrolled ? 'shadow-soft' : ''}`}>
          <div className="flex w-full items-center justify-between px-4 lg:px-6">
            {/* Left Section */}
            <div className="flex items-center gap-3">
              <SidebarTrigger 
                className="h-8 w-8 rounded-lg border border-border/60 hover:bg-accent hover:border-border transition-all duration-200 hover:shadow-xs" 
                onClick={handleSidebarToggle}
              >
                <Menu className="h-4 w-4" />
              </SidebarTrigger>
              <Separator orientation="vertical" className="h-5 bg-border/40" />
              <div className="flex items-center gap-2">
                <div
                  className="h-2 w-2 rounded-full bg-success animate-pulse"
                  aria-hidden="true"
                />
                {/*
                  The signed-in user's OWN workspace, from the auth store.
                  `branding` is resolved by HOSTNAME — a white-label lookup — so
                  reading it here made a workspace display whichever tenant owned
                  the domain it happened to be visited on. Your own workspace
                  name is never a function of the URL you typed.
                */}
                <h1 className="text-sm font-semibold text-foreground">
                  {agency?.name || userDetails?.companyName || "Dashboard"}
                </h1>
              </div>
            </div>

            {/*
              A prepaid credit balance used to sit here. On a subscription it
              measured nothing a customer could act on — there is no way to buy
              credits, and calling is now gated by the monthly plan allowance —
              so it was a number that only ever raised questions.
            */}
          </div>
        </header>

        {/* Scrollable Content Area */}
        <main 
          ref={mainRef}
          className="flex-1 overflow-y-auto"
        >
          <div className="animate-fadeIn">
            {children}
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
