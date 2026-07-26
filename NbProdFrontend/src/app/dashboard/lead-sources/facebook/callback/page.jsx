"use client";
/**
 * Facebook OAuth callback redirect shim.
 *
 * The backend handles the full OAuth exchange and redirects to:
 *   /dashboard/lead-sources/facebook?facebook=success
 * or
 *   /dashboard/lead-sources/facebook?facebook=error&message=...
 *
 * This page exists as a safety net in case FACEBOOK_REDIRECT_URI
 * is configured to point here instead of the backend callback.
 * It forwards all query params to the parent page.
 */
import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function FacebookCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const params = new URLSearchParams();

    const fbStatus = searchParams.get("facebook");
    const message = searchParams.get("message");
    const code = searchParams.get("code");
    const error = searchParams.get("error");

    if (fbStatus) {
      // Already processed by backend — just forward params
      params.set("facebook", fbStatus);
      if (message) params.set("message", message);
    } else if (error) {
      // Facebook OAuth error (user denied access, etc.)
      params.set("facebook", "error");
      params.set("message", error);
    } else if (code) {
      // Code received but backend didn't redirect yet — shouldn't happen normally
      // The backend callback at /api/lead-sources/facebook/callback handles this
      params.set("facebook", "error");
      params.set("message", "unexpected_callback_route");
    } else {
      params.set("facebook", "error");
      params.set("message", "unknown");
    }

    router.replace(`/dashboard/lead-sources/facebook?${params.toString()}`);
  }, []);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Completing Facebook connection...</span>
      </div>
    </div>
  );
}
