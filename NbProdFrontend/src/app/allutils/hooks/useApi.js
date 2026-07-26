"use client";
import { useEffect } from "react";
import { useAuthStore } from "../store/authStore";
import api from "../lib/api";
import { useRouter } from "next/navigation";
import { useRefreshToken } from "../services/authService";

export const useApi = () => {
  const { token, logout } = useAuthStore();
  const router = useRouter();
  const refreshToken = useRefreshToken();

  useEffect(() => {
    const requestInterceptors = api.interceptors.request.use(
      (config) => {
        if (token) {
          config.headers["Authorization"] = `Bearer ${token}`;
        }
        config.headers["Content-Type"] = "application/json";
        return config;
      },
      (error) => Promise.reject(error)
    );

    const responseInterceptors = api.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        // Only attempt refresh if:
        // 1. The error is 401
        // 2. We haven't tried to refresh yet
        // 3. The original request had an Authorization header (meaning it was an authenticated request)
        if (error.response?.status === 401 && 
            !originalRequest._retry && 
            originalRequest.headers["Authorization"]) {
          originalRequest._retry = true;

          try {
            // Attempt to refresh the token
            const response = await refreshToken.mutateAsync();
            
            if (response?.status === 200) {
              // Update the authorization header with the new token
              originalRequest.headers["Authorization"] = `Bearer ${response.data.accessToken}`;
              // Retry the original request
              return api(originalRequest);
            }
          } catch (refreshError) {
            // If refresh token fails, logout the user
            logout();
            router.push('/login');
            return Promise.reject(refreshError);
          }
        }

        return Promise.reject(error);
      }
    );

    return () => {
      api.interceptors.request.eject(requestInterceptors);
      api.interceptors.response.eject(responseInterceptors);
    };
  }, [token, logout, router, refreshToken]);

  return api;
};
