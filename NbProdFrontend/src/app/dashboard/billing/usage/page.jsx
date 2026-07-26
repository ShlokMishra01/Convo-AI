"use client";
import BillingUnavailable from "../_components/billing-unavailable";

export default function UsagePage() {
  return (
    <BillingUnavailable
      title="Usage"
      description="Credits consumed by your voice agents over time."
    />
  );
}
