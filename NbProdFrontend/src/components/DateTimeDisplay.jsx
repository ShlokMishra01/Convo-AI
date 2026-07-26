"use client"
import { useLocalization } from "@/hooks/useLocalization"
import { formatDate, formatTime, formatDateTime } from "@/utils/localization"

/**
 * Reusable component to display dates
 * Automatically formats based on user/agency localization settings
 */
export const DateDisplay = ({ date, className = "" }) => {
  const { settings } = useLocalization()
  const formatted = formatDate(date, settings)
  
  return <span className={className}>{formatted}</span>
}

/**
 * Reusable component to display times
 * Automatically formats based on user/agency localization settings
 */
export const TimeDisplay = ({ date, className = "" }) => {
  const { settings } = useLocalization()
  const formatted = formatTime(date, settings)
  
  return <span className={className}>{formatted}</span>
}

/**
 * Reusable component to display date and time together
 * Automatically formats based on user/agency localization settings
 */
export const DateTimeDisplay = ({ date, className = "" }) => {
  const { settings } = useLocalization()
  const formatted = formatDateTime(date, settings)
  
  return <span className={className}>{formatted}</span>
}
