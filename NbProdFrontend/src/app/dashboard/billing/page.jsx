"use client";
import BillingUnavailable from "./_components/billing-unavailable";

export default function BillingPage() {
  return (
    <BillingUnavailable
      title="Billing"
      description="Credits, invoices and payment for this workspace."
    />
  );
}
