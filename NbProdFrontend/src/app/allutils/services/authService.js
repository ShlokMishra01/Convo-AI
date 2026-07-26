"use client"
import { toast } from "sonner";
import api from "../lib/api";
import { useAuthStore } from "../store/authStore";
import { useMutation, useQueryClient } from "@tanstack/react-query";

// API calls
const apiCalls = {
  login: async (credentials) => api.post("/auth/login", credentials),
  register: async (userData) => api.post("/auth/register", userData),
  logout: async () => api.post("/auth/logout"),
  refresh: async () => {
    if (!shouldAttemptRefresh()) {
      throw new Error('No token available');
    }
    return api.get("/auth/refresh");
  },
};

// Helper function to handle API errors
export const handleApiError = (error) => {
  if (error.response) {
    // The request was made and the server responded with a status code
    // that falls out of the range of 2xx
    if (error.response.status === 401) {
      // Handle unauthorized access
      return {
        message: 'Invalid Password. Please login again.',
        statusCode: error.response.status
      };
    } else {
      return {
        message: error.response.data.message || 'An error occurred',
        statusCode: error.response.status
      };
    }
  } else if (error.request) {
    // The request was made but no response was received
    return {
      message: 'No response received from server',
      statusCode: 0
    };
  } else {
    // Something happened in setting up the request that triggered an Error
    return {
      message: error.message || 'An unexpected error occurred',
      statusCode: 0
    };
  }
};

// React Query hooks
export const useLogin = () => {
  const { 
    setToken, 
    setUser, 
    setRole,
    setAgencyId,
    setActiveAgencyId,
    setActiveUserId,
    setIsSuperAdmin,
    setAgency,
    setCompanyName,
    setCredits 
  } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (credentials) => {
      try {
        // Get current domain and add it to credentials
        const domain = typeof window !== 'undefined' ? window.location.hostname : null;
        const credentialsWithDomain = {
          ...credentials,
          domain: domain
        };
        const response = await apiCalls.login(credentialsWithDomain);
        if (response.status !== 200) {
          throw new Error("Invalid credentials");
        }
        return response.data;
      } catch (error) {
        throw handleApiError(error);
      }
    },
    onSuccess: (response) => {
      document.cookie = 'isLoggedIn=true; path=/; max-age=2592000; SameSite=Lax';
      setToken(response.accessToken);
      setUser(response.user);
      setRole(response.user.role);
      setAgencyId(response.user.agencyId || null);
      setActiveAgencyId(response.user.activeAgencyId || null);
      setActiveUserId(response.user.activeUserId || null);
      setIsSuperAdmin(response.user.isSuperAdmin || false);
      setAgency(response.agency || null);
      setCompanyName(response.user.companyName || response.agency?.name || '');
      setCredits(response.agency?.credits || response.user.credits || 0);
      toast.success("Login successful");
      queryClient.setQueryData(['user'], response.user);
      if (response.agency) {
        queryClient.setQueryData(['agency'], response.agency);
      }
    },
    onError: (error) => {
      if (error.statusCode === 401) {
        toast.error(error.message);
      }
      else if (error.statusCode === 403) {
        toast.error(error.message);
      }
      // Only clear state if it's not a 401 for wrong password
      else {
        setToken(null);
        setUser(null);
        setRole(null);
        setAgencyId(null);
        setActiveAgencyId(null);
        setActiveUserId(null);
        setIsSuperAdmin(false);
        setAgency(null);
        setCompanyName(null);
        setCredits(0);
        queryClient.clear();
        toast.error("Session expired. Please log in again.");
      }
    },
  });
};


/*
 * Sign-up creates a workspace and its owner. It deliberately does not return a
 * session — the previous version read `response.statusCode === 200` and an
 * `accessToken` that the endpoint has never sent, so its onSuccess was dead
 * code. The caller signs in with the same credentials immediately afterwards.
 */
export const useRegister = () => {
  return useMutation({
    mutationFn: async (details) => {
      try {
        const response = await apiCalls.register(details);
        return response.data;
      } catch (error) {
        throw handleApiError(error);
      }
    },
  });
};

export const useLogout = () => {
  const { logout } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      try {
        const response = await apiCalls.logout();
        return response.data;
      } catch (error) {
        throw handleApiError(error);
      }
    },
    onSuccess: () => {
      document.cookie = 'isLoggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
      logout();
      queryClient.removeQueries(['user']);
      queryClient.removeQueries(['agency']);
      queryClient.clear();
      toast.success("Logout successful");
    },
    onError: (error) => {
      document.cookie = 'isLoggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
      logout();
      queryClient.clear();
      toast.error(error.message || "Error during logout");
    }
  });
};

export const useRefreshToken = () => {
  const { 
    setToken, 
    setUser, 
    setRole, 
    logout,
    setAgencyId,
    setActiveAgencyId,
    setActiveUserId,
    setIsSuperAdmin,
    setAgency,
    setCompanyName,
    setCredits 
  } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      try {
        const response = await apiCalls.refresh();
        return response;
      } catch (error) {
        throw handleApiError(error);
      }
    },
    onSuccess: (response) => {
      if (response?.status === 200) {
        setToken(response.data.accessToken);
        setUser(response.data.user);
        setRole(response.data.user.role);
        setAgencyId(response.data.user.agencyId || null);
        setActiveAgencyId(response.data.user.activeAgencyId || null);
        setActiveUserId(response.data.user.activeUserId || null);
        setIsSuperAdmin(response.data.user.isSuperAdmin || false);
        setAgency(response.data.agency || null);
        setCompanyName(response.data.user.companyName || response.data.agency?.name || '');
        setCredits(response.data.agency?.credits || response.data.user.credits || 0);
        queryClient.setQueryData(['user'], response.data.user);
        if (response.data.agency) {
          queryClient.setQueryData(['agency'], response.data.agency);
        }
      } else {
        // Clear all state on failed refresh
        logout();
        queryClient.clear();
      }
    },
    retry: false,
    onError: (error) => {
      // Always clear state on any refresh error
      logout();
      queryClient.clear();
      
      // Don't show error toast for 401s to prevent spam
      if (error.statusCode !== 401) {
        toast.error("Session expired. Please log in again.");
      }
    },
  });
};

// Add a new function to check if we should attempt refresh
export const shouldAttemptRefresh = () => {
  const {token} = useAuthStore();
  // const token = localStorage.getItem('token'); // or however you store your token
  return !!token; // only attempt refresh if we have a token
};
