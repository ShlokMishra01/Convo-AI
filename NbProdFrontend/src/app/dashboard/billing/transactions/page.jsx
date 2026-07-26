"use client";
import BillingUnavailable from "../_components/billing-unavailable";

export default function TransactionsPage() {
  return (
    <BillingUnavailable
      title="Transactions"
      description="A record of every credit added to or spent from this workspace."
    />
  );
}
