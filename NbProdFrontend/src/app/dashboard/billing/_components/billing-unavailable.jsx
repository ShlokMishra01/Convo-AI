"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Wallet, ArrowRight } from "lucide-react";

/*
 * Every route under /dashboard/billing is currently switched off: the payment
 * integration is commented out in recharge/page.jsx and no billing endpoint is
 * called anywhere in the app, so there is no balance to read and no transaction
 * history to list.
 *
 * The four pages previously rendered a red "Access Restricted — You cannot
 * access this page" card, which reads as "you are not allowed" and leaves the
 * user with nowhere to go. Credits do exist in this product, they are simply
 * administered within the workspace rather than self-served, so this state says that
 * plainly and points at the surfaces that do work.
 */
export default function BillingUnavailable({ title, description }) {
  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3 mb-6 animate-fadeInUp">
        <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <Wallet className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card ring-card px-6 py-14 text-center animate-fadeInUp">
        <Wallet className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
        <p className="text-sm font-medium text-foreground">Self-service billing is turned off</p>
        <p className="text-xs text-muted-foreground mt-1.5 max-w-md mx-auto leading-relaxed">
          Credits are allocated within your workspace rather than bought here.
          Your workspace owner can allocate credits to you, and can see how many are
          left on the Users page.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Button asChild size="sm" className="gap-1.5">
            <Link href="/dashboard/users">
              Go to Users <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/get-help">Contact support</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
