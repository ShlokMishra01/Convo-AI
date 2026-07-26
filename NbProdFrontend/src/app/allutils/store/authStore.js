import { create } from "zustand";
import {devtools} from "zustand/middleware"
export const useAuthStore = create()(
    devtools(
    (set)=>({
        token:null,
        user:null,
        role:null,
        agencyId: null,
        activeAgencyId: null,
        activeUserId: null,
        isSuperAdmin: false,
        agency: null,
        companyName: null,
        credits: 0,
        isAuthReady: false,
        setIsAuthReady: (isAuthReady) => set({ isAuthReady }, false, 'setIsAuthReady'),
        setToken:(token)=>set({token},false,'setToken'),
        setUser: (user) => set({ user }, false, 'setUser'),
        setRole: (role) => set({ role }, false, 'setRole'),
        setAgencyId: (agencyId) => set({ agencyId }, false, 'setAgencyId'),
        setActiveAgencyId: (activeAgencyId) => set({ activeAgencyId }, false, 'setActiveAgencyId'),
        setActiveUserId: (activeUserId) => set({ activeUserId }, false, 'setActiveUserId'),
        setIsSuperAdmin: (isSuperAdmin) => set({ isSuperAdmin }, false, 'setIsSuperAdmin'),
        setAgency: (agency) => set({ agency }, false, 'setAgency'),
        setCompanyName: (companyName) => set({ companyName }, false, 'setCompanyName'),
        setCredits: (credits) => set({ credits }, false, 'setCredits'),
        logout: () => set({
            token: null,
            user: null,
            role: null,
            agencyId: null,
            activeAgencyId: null,
            activeUserId: null,
            isSuperAdmin: false,
            agency: null,
            companyName: null,
            credits: 0,
            isAuthReady: true,
        }, false, 'logout'),
    }),
    {
        name: 'Zola Store',
        enabled: process.env.NODE_ENV === 'development',
      }
    )
)