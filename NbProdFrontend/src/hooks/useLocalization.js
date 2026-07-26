"use client"
import { useQuery } from "@tanstack/react-query"
import { useAuthStore } from "@/app/allutils/store/authStore"
import { useApi } from "@/app/allutils/hooks/useApi"
import { getLocalizationSettings } from "@/utils/localization"

/**
 * Hook to get localization settings for the current user
 * Returns settings with priority: user > agency > default
 */
export const useLocalization = () => {
  const { token, activeUserId, role, isSuperAdmin } = useAuthStore()
  const api = useApi()

  // Determine if we should fetch agency details (only for agency_owner and super_admin)
  const shouldFetchAgencyDetails = (role === "agency_owner" || isSuperAdmin) && !!token

  // Fetch current user details to get localization settings
  const { data: userDetails } = useQuery({
    queryKey: ['userDetails', activeUserId, token],
    queryFn: async () => {
      try {
        const response = await api.post("/auth/get-user", {})
        return response.data
      } catch (error) {
        console.error("Error fetching user details:", error)
        return null
      }
    },
    enabled: !!token,
  })

  // Fetch agency details only for agency_owner and super_admin
  // Agency users don't need this - they already have all settings in their user model
  const { data: agencyData } = useQuery({
    queryKey: ['agencyDetails'],
    queryFn: async () => {
      try {
        const response = await api.get("/api/agency/details")
        return response.data
      } catch (error) {
        // Don't log error for agency_user - it's expected to fail
        if (role !== "agency_user") {
          console.error("Error fetching agency details:", error)
        }
        return null
      }
    },
    enabled: shouldFetchAgencyDetails,
  })

  // User's localization is always saved in the user model (inherited from agency when created)
  // So we can use it directly - it already has the correct values
  // Fallback to agency settings only if user doesn't have localization (for old users)
  const userSettings = userDetails?.localization || {}
  const agencySettings = agencyData?.agency?.settings || {}

  // Use user's localization if available (it already includes inherited agency values)
  // Otherwise fall back to agency settings for backward compatibility (only for agency_owner/super_admin)
  const settings = Object.keys(userSettings).length > 0
    ? getLocalizationSettings(userSettings, {}) // User has localization - use it directly
    : shouldFetchAgencyDetails
      ? getLocalizationSettings({}, agencySettings) // Fallback to agency for old users without localization
      : getLocalizationSettings({}, {}) // For agency_user without localization, use defaults

  return {
    settings,
    isLoading: !userDetails && (shouldFetchAgencyDetails ? !agencyData : false),
  }
}
