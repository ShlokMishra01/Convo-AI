"use client"
import { useLocalization } from "@/hooks/useLocalization"
import { formatCurrency } from "@/utils/localization"

/**
 * Reusable component to display currency amounts
 * Automatically formats based on user/agency localization settings
 */
export const CurrencyDisplay = ({ amount, className = "" }) => {
  const { settings } = useLocalization()
  const formatted = formatCurrency(amount, settings)
  
  return <span className={className}>{formatted}</span>
}
