"use client"
import { useRouter } from "next/navigation"
import { useAuthStore } from "../allutils/store/authStore"
import { useEffect, useState, useRef } from "react"
import { AppSidebar } from "@/components/app-sidebar"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"


export default function SuperAdminLayout({ children }) {
  const router = useRouter()
  const { user, token, isSuperAdmin, role, activeAgencyId } = useAuthStore()
  const [isCheckingAuth, setIsCheckingAuth] = useState(true)
  const [isSideBarOpen, setIsSideBarOpen] = useState(true)
  const [isScrolled, setIsScrolled] = useState(false)
  const mainRef = useRef(null)

  useEffect(() => {
    const checkAuth = setTimeout(() => {
      if (!user && !token) {
        router.push('/login')
      } else if (user && (!isSuperAdmin || role !== 'super_admin')) {
        router.push('/dashboard')
      } else if (user && isSuperAdmin && activeAgencyId) {
        const currentPath = window.location.pathname;
        if (currentPath.startsWith('/super-admin')) {
          router.push('/dashboard')
        }
      }
      setIsCheckingAuth(false);
    }, 500);

    return () => clearTimeout(checkAuth);
  }, [user, token, isSuperAdmin, role, activeAgencyId, router])

  useEffect(() => {
    const mainEl = mainRef.current
    if (!mainEl) return
    const handleScroll = () => setIsScrolled(mainEl.scrollTop > 8)
    mainEl.addEventListener('scroll', handleScroll, { passive: true })
    return () => mainEl.removeEventListener('scroll', handleScroll)
  }, [])

  if (isCheckingAuth && !user && !token) return null
  if (!user || !isSuperAdmin) return null

  return (
    <SidebarProvider>
      <AppSidebar isSideBarOpen={isSideBarOpen} />
      <SidebarInset className="flex flex-col h-svh overflow-hidden">
        {/* Fixed Navbar */}
        <header className={`flex-shrink-0 flex h-12 items-center bg-background border-b border-border/50 transition-shadow duration-300 ${isScrolled ? 'shadow-soft' : ''}`}>
          <div className="flex w-full items-center gap-3 px-4">
            <SidebarTrigger
              className="h-8 w-8 rounded-lg border border-border/60 hover:bg-accent hover:border-border transition-all duration-200"
              onClick={() => setIsSideBarOpen(v => !v)}
            />
            <Separator orientation="vertical" className="h-4 bg-border/40" />
            <span className="text-xs font-semibold text-muted-foreground tracking-wide uppercase">Platform Admin</span>
          </div>
        </header>

        {/* Main Content */}
        <main ref={mainRef} className="flex-1 overflow-y-auto">
          <div className="animate-fadeIn">{children}</div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
