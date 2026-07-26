import axios from "axios";

// Backend origin. Driven by NEXT_PUBLIC_API_URL so every deployment points at
// its own backend; falls back to localhost for development and local Docker.
// NOTE: NEXT_PUBLIC_* values are baked in at build time — set it before
// `npm run build` (or pass it as a Docker build arg) for a real domain deploy.
const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3500',
  withCredentials: true
})

// Lazy import auth store to avoid circular dependencies
let authStore = null;
const getAuthStore = () => {
  if (!authStore) {
    authStore = require('../store/authStore').useAuthStore;
  }
  return authStore;
};

// Request interceptor to add Authorization header and domain
api.interceptors.request.use(
  (config) => {
    try {
      const store = getAuthStore();
      const token = store.getState().token;
      if (token) {
        config.headers["Authorization"] = `Bearer ${token}`;
      }
    } catch (error) {
      // If store is not available, continue without token
      console.warn("Auth store not available for API request");
    }
    
    // Check if data is FormData (for file uploads)
    const isFormData = config.data instanceof FormData;
    
    // Add domain to request body for endpoints that need it (login, logout, refresh)
    // Also add Origin header for backend to detect domain
    if (typeof window !== 'undefined') {
      const domain = window.location.hostname;
      // NOTE: Origin is a forbidden header — browsers set it themselves and
      // block any attempt to write it, which logged an error on every request.
      // The backend reads the real Origin, so nothing is lost by not setting it.
      
      // For POST/PUT requests, add domain to body if it exists and data is not FormData
      if ((config.method === 'post' || config.method === 'put') && config.data && !isFormData) {
        // Only add if not already present (to avoid overwriting explicit domain)
        if (!config.data.domain) {
          config.data = { ...config.data, domain };
        }
      }
    }
    
    // Only set Content-Type for non-FormData requests
    // FormData requests need to let axios set the Content-Type with boundary automatically
    if (!isFormData) {
      config.headers["Content-Type"] = "application/json";
    } else {
      // Ensure Content-Type is not set for FormData - let axios handle it with boundary
      delete config.headers["Content-Type"];
    }
    
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Only attempt refresh if:
    // 1. The error is 401
    // 2. We haven't tried to refresh yet
    // 3. The original request had an Authorization header
    if (error.response?.status === 401 && 
        !originalRequest._retry && 
        originalRequest.headers["Authorization"]) {
      originalRequest._retry = true;

      try {
        // Try to refresh token
        const refreshResponse = await api.get("/auth/refresh");
        if (refreshResponse.status === 200) {
          // Update token in store
          const store = getAuthStore();
          store.getState().setToken(refreshResponse.data.accessToken);
          
          // Update the authorization header with the new token
          originalRequest.headers["Authorization"] = `Bearer ${refreshResponse.data.accessToken}`;
          // Retry the original request
          return api(originalRequest);
        }
      } catch (refreshError) {
        // If refresh fails, logout
        const store = getAuthStore();
        store.getState().logout();
        // Redirect to login will be handled by the component
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default api
