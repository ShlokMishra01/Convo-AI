"use client"
import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/app/allutils/store/authStore';
import { useQueryClient } from '@tanstack/react-query';
import api from '@/app/allutils/lib/api';

/*
 * Pages that must render without a session. When the refresh call fails this
 * component hard-redirects to /login, which previously happened on EVERY path
 * except /login itself — so signup, password reset and the marketing page all
 * bounced. Anything public belongs in this list.
 */
const PUBLIC_PATHS = ['/login', '/register', '/pricing', '/docs', '/forgot-password', '/reset-password'];

const isPublicPath = () =>
  PUBLIC_PATHS.some(
    (p) => window.location.pathname === p || window.location.pathname.startsWith(`${p}/`)
  ) || window.location.pathname === '/';

const RefreshLogin = () => {
  const {
    setToken,
    setUser,
    setRole,
    setAgencyId,
    setActiveAgencyId,
    setActiveUserId,
    setIsSuperAdmin,
    setAgency,
    setIsAuthReady,
    logout
  } = useAuthStore();
  const queryClient = useQueryClient();
  const hasRefreshed = useRef(false);

  useEffect(() => {
    // Prevent multiple refreshes
    if (hasRefreshed.current) {
      return;
    }

    const refresh = async () => {
      // Public pages should not make an unauthenticated refresh request on a
      // fresh visit. Successful logins set this non-HttpOnly hint alongside
      // the backend's refresh cookie; protected pages still validate through
      // the server regardless of this hint.
      const hasSessionHint = document.cookie
        .split(';')
        .some((cookie) => cookie.trim() === 'isLoggedIn=true');
      if (isPublicPath() && !hasSessionHint) {
        setIsAuthReady(true);
        return;
      }

      try {
        // Call refresh endpoint - it will use the httpOnly cookie automatically
        // The cookie check happens on the backend, so we just try the request
        // Route is mounted at /auth, so endpoint is /auth/refresh
        // Domain is automatically added via API interceptor
        const response = await api.get("/auth/refresh");
        
        if (response.status === 200 && response.data) {
          hasRefreshed.current = true;
          document.cookie = 'isLoggedIn=true; path=/; max-age=2592000; SameSite=Lax';

          // Update token and user data
          setToken(response.data.accessToken);
          setUser(response.data.user);
          setRole(response.data.user.role);
          setAgencyId(response.data.user.agencyId || null);
          
          // Check sessionStorage first (this is the source of truth after switching)
          const storedActiveAgencyId = sessionStorage.getItem('activeAgencyId');
          const storedActiveUserId = sessionStorage.getItem('activeUserId');
          
          // Set activeAgencyId and activeUserId from token or sessionStorage
          let activeAgencyId = response.data.user.activeAgencyId || storedActiveAgencyId || null;
          let activeUserId = response.data.user.activeUserId || storedActiveUserId || null;
          
          // For super admin: restore activeAgencyId if stored but not in token
          if (response.data.user.isSuperAdmin && storedActiveAgencyId && !response.data.user.activeAgencyId) {
            try {
              // Call switch endpoint to restore the activeAgencyId in the token
              const switchResponse = await api.post("/super-admin/switch-agency", { agencyId: storedActiveAgencyId });
              if (switchResponse.status === 200 && switchResponse.data) {
                // Update with the new token that includes activeAgencyId
                setToken(switchResponse.data.accessToken);
                activeAgencyId = switchResponse.data.agency?.id || storedActiveAgencyId;
                setAgency(switchResponse.data.agency);
              }
            } catch (switchError) {
              // If switch fails (agency might not exist anymore), clear stored value
              console.warn("Failed to restore switched agency view:", switchError);
              sessionStorage.removeItem('activeAgencyId');
              activeAgencyId = null;
            }
          }
          
          // For agency owner or super admin: restore activeUserId if stored but not in token
          if (storedActiveUserId && !response.data.user.activeUserId && (response.data.user.role === 'agency_owner' || response.data.user.isSuperAdmin)) {
            try {
              // Call switch endpoint to restore the activeUserId in the token
              const switchResponse = await api.post("/api/agency/switch-user", { 
                userId: storedActiveUserId,
                agencyId: response.data.user.isSuperAdmin && activeAgencyId ? activeAgencyId : undefined
              });
              if (switchResponse.status === 200 && switchResponse.data) {
                // Update with the new token that includes activeUserId
                setToken(switchResponse.data.accessToken);
                activeUserId = switchResponse.data.user?.id || storedActiveUserId;
                if (switchResponse.data.agency) {
                  setAgency(switchResponse.data.agency);
                }
              }
            } catch (switchError) {
              // If switch fails (user might not exist anymore), clear stored value
              console.warn("Failed to restore switched user view:", switchError);
              sessionStorage.removeItem('activeUserId');
              activeUserId = null;
            }
          }
          
          setActiveAgencyId(activeAgencyId);
          setActiveUserId(activeUserId);
          
          setIsSuperAdmin(response.data.user.isSuperAdmin || false);
          if (!response.data.agency && activeAgencyId) {
            // Agency should be set from switch call above, but if not, fetch it
            // This is handled by the switch endpoint response
          } else if (response.data.agency) {
            setAgency(response.data.agency);
          }
          
          // Update React Query cache
          queryClient.setQueryData(['user'], response.data.user);
          if (response.data.agency) {
            queryClient.setQueryData(['agency'], response.data.agency);
          }
          
          // Redirect logic: If super admin has activeAgencyId, redirect to dashboard
          // Only redirect if we're on super-admin pages (not already on dashboard)
          if (response.data.user.isSuperAdmin && activeAgencyId) {
            const currentPath = window.location.pathname;
            if (currentPath.startsWith('/super-admin')) {
              // Use setTimeout to avoid interfering with current render
              setTimeout(() => {
                window.location.href = '/dashboard';
              }, 100);
              return;
            }
          }
        } else {
          // No valid session
          document.cookie = 'isLoggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
          sessionStorage.removeItem('activeUserId');
          sessionStorage.removeItem('activeAgencyId');
          logout();
          queryClient.clear();
          if (!isPublicPath()) {
            window.location.replace('/login');
            return;
          }
        }
      } catch (error) {
        document.cookie = 'isLoggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
        sessionStorage.removeItem('activeUserId');
        sessionStorage.removeItem('activeAgencyId');
        logout();
        queryClient.clear();
        if (!isPublicPath()) {
          window.location.replace('/login');
          return;
        }
      } finally {
        setIsAuthReady(true);
      }
    };
    
    // Validate an existing session on mount (only once).
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty dependency array - only run once on mount

  return null;
};

export default RefreshLogin;
