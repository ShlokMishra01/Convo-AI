"use client"
import AdvancedAnalytics from "@/components/AdvancedAnalytics"
import OnboardingChecklist from "@/components/OnboardingChecklist"

export default function Page() {
  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Renders only while a workspace still has required setup outstanding. */}
      <OnboardingChecklist />
      <AdvancedAnalytics />
    </div>
  )
}
