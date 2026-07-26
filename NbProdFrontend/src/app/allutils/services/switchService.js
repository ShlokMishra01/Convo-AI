"use client"
import { toast } from "sonner";
import api from "../lib/api";
import { useAuthStore } from "../store/authStore";
import { useMutation, useQueryClient } from "@tanstack/react-query";

// API calls
const apiCalls = {
  switchAgency: async (agencyId) => 
    api.post("/super-admin/switch-agency", { agencyId }),
  switchAgencyAndUser: async (agencyId, userId) => 
    api.post("/super-admin/switch-agency-user", { agencyId, userId }),
  resetAgencyView: async () => 
    api.post("/super-admin/reset-view"),
  switchUser: async (userId, agencyId) => 
    api.post("/api/agency/switch-user", { userId, agencyId }),
  resetUserView: async () => 
    api.post("/api/agency/reset-view"),
  getAgencyUsers: async () => 
    api.get("/api/agency/users"),
};

// Super Admin - Switch Agency
export const useSwitchAgency = () => {
  const { 
    setToken, 
    setAgency,
    setActiveAgencyId,
    setActiveUserId,
    setCredits
  } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (agencyId) => {
      try {
        const response = await apiCalls.switchAgency(agencyId);
        return response.data;
      } catch (error) {
        throw error;
      }
    },
    onSuccess: (data) => {
      setToken(data.accessToken);
      const agencyId = data.agency?.id || null;
      setActiveAgencyId(agencyId);
      setActiveUserId(null); // Clear activeUserId - always use agency owner when switching to agency
      setAgency(data.agency);
      setCredits(data.agency?.credits || 0);
      
      // Store activeAgencyId in sessionStorage before reload so it persists
      if (agencyId) {
        sessionStorage.setItem('activeAgencyId', agencyId);
      } else {
        sessionStorage.removeItem('activeAgencyId');
      }
      // Clear activeUserId from sessionStorage
      sessionStorage.removeItem('activeUserId');
      
      queryClient.setQueryData(['agency'], data.agency);
      toast.success(`Switched to ${data.agency?.name || 'agency'}`);
      // Full reload — AuthGate + RefreshLogin will reinitialize all state cleanly
      window.location.href = '/dashboard';
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to switch agency");
    },
  });
};

// Super Admin - Reset Agency View
export const useResetAgencyView = () => {
  const { setToken, setAgency, setActiveAgencyId } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      try {
        const response = await apiCalls.resetAgencyView();
        return response.data;
      } catch (error) {
        throw error;
      }
    },
    onSuccess: (data) => {
      setToken(data.accessToken);
      setActiveAgencyId(null);
      setAgency(null);
      
      // Clear activeAgencyId from sessionStorage
      sessionStorage.removeItem('activeAgencyId');
      
      toast.success("Reset to super admin view");
      window.location.href = '/super-admin/dashboard';
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to reset view");
    },
  });
};

// Super Admin - Switch Agency and User (in one go)
export const useSwitchAgencyAndUser = () => {
  const { 
    setToken, 
    setAgency,
    setActiveAgencyId,
    setActiveUserId,
    setCredits
  } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ agencyId, userId }) => {
      try {
        const response = await apiCalls.switchAgencyAndUser(agencyId, userId);
        return response.data;
      } catch (error) {
        throw error;
      }
    },
    onSuccess: (data) => {
      setToken(data.accessToken);
      const agencyId = data.agency?.id || null;
      const userId = data.user?.id || null;
      setActiveAgencyId(agencyId);
      setActiveUserId(userId);
      setAgency(data.agency);
      setCredits(data.agency?.credits || 0);
      
      // Store in sessionStorage for persistence
      if (agencyId) {
        sessionStorage.setItem('activeAgencyId', agencyId);
      } else {
        sessionStorage.removeItem('activeAgencyId');
      }
      if (userId) {
        sessionStorage.setItem('activeUserId', userId);
      } else {
        sessionStorage.removeItem('activeUserId');
      }
      
      queryClient.setQueryData(['agency'], data.agency);
      toast.success(`Switched to ${data.agency?.name || 'agency'} - ${data.user?.email || 'user'}`);
      window.location.reload();
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to switch to agency and user");
    },
  });
};

// Agency Owner or Super Admin - Switch User
export const useSwitchUser = () => {
  const { 
    setToken, 
    setActiveUserId,
    setAgency,
    setActiveAgencyId
  } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, agencyId }) => {
      try {
        // If agencyId is provided (for super admin), include it in the request
        const response = await apiCalls.switchUser(userId, agencyId);
        return response.data;
      } catch (error) {
        throw error;
      }
    },
    onSuccess: (data) => {
      setToken(data.accessToken);
      const switchedUserId = data.user?.id || null;
      setActiveUserId(switchedUserId);
      
      // Store activeUserId in sessionStorage before reload so it persists
      if (switchedUserId) {
        sessionStorage.setItem('activeUserId', switchedUserId);
      } else {
        sessionStorage.removeItem('activeUserId');
      }
      
      if (data.agency) {
        setAgency(data.agency);
      }
      toast.success(`Switched to ${data.user?.email || 'user'}`);
      window.location.reload();
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to switch user");
    },
  });
};

// Agency Owner - Reset User View
export const useResetUserView = () => {
  const { setToken, setActiveUserId, setAgency } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      try {
        const response = await apiCalls.resetUserView();
        return response.data;
      } catch (error) {
        throw error;
      }
    },
    onSuccess: (data) => {
      setToken(data.accessToken);
      setActiveUserId(null);
      
      // Clear activeUserId from sessionStorage
      sessionStorage.removeItem('activeUserId');
      
      if (data.agency) {
        setAgency(data.agency);
      }
      toast.success("Reset to own view");
      window.location.reload();
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to reset view");
    },
  });
};

// Get Agency Users - This is handled by useQuery in team-switcher component

