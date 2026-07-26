"use client";
import React, { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { toast } from "sonner";
import { CheckCircle2, Clock, Webhook, Code2, Cable } from "lucide-react";
import { cn } from "@/lib/utils";
import Image from "next/image";

/*
 * The catalogue.
 *
 * `built` means the integration exists in this codebase. Whether it can
 * actually be USED also depends on the deployment holding credentials for it,
 * which the server reports from /api/lead-sources/catalog — a hardcoded
 * `available` flag drifted from reality in both directions: Zoho shipped
 * complete and still read "Coming Soon", while HubSpot and Facebook offered a
 * Connect button on deployments with no API keys, so connecting just failed.
 */
const LEAD_SOURCE_PROVIDERS = [
  { id: "hubspot", name: "HubSpot", description: "Import contacts and lists from HubSpot CRM", icon: "/integration/HubSpot Icon.png", built: true, category: "CRM" },
  { id: "zoho", name: "Zoho CRM", description: "Import leads from Zoho CRM", icon: "/integration/Zoho Icon.png", built: true, category: "CRM" },
  { id: "salesforce", name: "Salesforce", description: "Sync leads from Salesforce CRM", icon: "/integration/Salesforce Icon.png", built: false, category: "CRM" },
  { id: "facebook", name: "Facebook Lead Ads", description: "Auto-import leads from Facebook lead forms", icon: "/integration/Facebook Icon.png", built: true, category: "Ads" },
  { id: "google_ads", name: "Google Ads", description: "Import leads from Google Ads lead forms", icon: "/integration/Alphabet (Google) Icon.png", built: false, category: "Ads" },
  { id: "indiamart", name: "IndiaMART", description: "Auto-import buyer leads from IndiaMART", icon: "/integration/IndiaMART Icon.png", built: false, category: "Marketplace" },
  { id: "justdial", name: "JustDial", description: "Import leads from JustDial", icon: "/integration/JUST DIAL LTD Icon.png", built: false, category: "Marketplace" },
  { id: "webhook", name: "Webhook", description: "Receive leads via custom webhook URL", icon: null, built: true, category: "Custom" },
  { id: "api", name: "REST API", description: "Push leads via our REST API", icon: null, built: false, category: "Custom" },
];

const CATEGORY_FILTERS = [
  { value: "all", label: "All" },
  { value: "CRM", label: "CRM" },
  { value: "Ads", label: "Ads" },
  { value: "Marketplace", label: "Marketplace" },
  { value: "Custom", label: "Custom" },
];

const ProviderIcon = ({ provider }) => {
  const [imageError, setImageError] = useState(false);
  if (provider.icon && !imageError) {
    return (
      <div className="flex items-center justify-center rounded-xl bg-card border border-border overflow-hidden" style={{ width: 40, height: 40 }}>
        <Image src={provider.icon} alt={provider.name} width={40} height={40} className="object-contain p-1 rounded-xl" onError={() => setImageError(true)} unoptimized />
      </div>
    );
  }
  return (
    <div className="flex items-center justify-center rounded-xl bg-foreground/90 border border-border overflow-hidden" style={{ width: 40, height: 40 }}>
      {provider.id === "webhook" ? <Webhook className="w-5 h-5 text-background" /> : <Code2 className="w-5 h-5 text-background" />}
    </div>
  );
};

export default function LeadSourcesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const api = useApi();
  const { token } = useAuthStore();
  const [selectedCategory, setSelectedCategory] = useState("all");

  const toastShown = useRef(false);
  useEffect(() => {
    if (toastShown.current) return;
    const hubspotStatus = searchParams.get("hubspot");
    if (hubspotStatus === "success") { toastShown.current = true; toast.success("HubSpot connected!"); router.replace("/dashboard/lead-sources", { scroll: false }); }
    else if (hubspotStatus === "error") { toastShown.current = true; toast.error(`HubSpot failed: ${searchParams.get("message") || "Connection failed"}`); router.replace("/dashboard/lead-sources", { scroll: false }); }
  }, [searchParams]);

  const { data: hubspotStatus } = useQuery({ queryKey: ["hubspot-status"], queryFn: async () => (await api.get("/api/lead-sources/hubspot/status")).data, enabled: !!token, retry: false });
  const { data: facebookStatus } = useQuery({ queryKey: ["facebook-status"], queryFn: async () => (await api.get("/api/lead-sources/facebook/status")).data, enabled: !!token, retry: false });
  const { data: webhookStatus } = useQuery({ queryKey: ["webhook-status"], queryFn: async () => (await api.get("/api/lead-sources/webhook/status")).data, enabled: !!token, retry: false });

  /*
   * Which providers this deployment actually holds credentials for. A built
   * integration with no API keys cannot be connected, and offering a Connect
   * button that always fails is worse than saying so.
   */
  const { data: catalog } = useQuery({
    queryKey: ["lead-source-catalog"],
    queryFn: async () => (await api.get("/api/lead-sources/catalog")).data,
    enabled: !!token,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const catalogById = React.useMemo(() => {
    const map = {};
    (catalog?.providers || []).forEach((p) => { map[p.id] = p; });
    return map;
  }, [catalog]);

  /**
   * Three states, not two:
   *   "ready"      built and configured — can be connected
   *   "setup"      built but this deployment has no credentials for it
   *   "planned"    not implemented yet
   */
  const providerState = (provider) => {
    if (!provider.built) return "planned";
    // Until the catalogue loads, assume a built provider is usable rather than
    // flashing every card into a disabled state on each page load.
    if (!catalog) return "ready";
    return catalogById[provider.id]?.configured ? "ready" : "setup";
  };

  const getProviderStatus = (id) => {
    if (id === "hubspot" && hubspotStatus?.connected) return "connected";
    if (id === "facebook" && facebookStatus?.connected) return "connected";
    if (id === "webhook" && webhookStatus?.connected) return "connected";
    return null;
  };

  const connectedCount = LEAD_SOURCE_PROVIDERS.filter(p => getProviderStatus(p.id) === "connected").length;
  const categories = [...new Set(LEAD_SOURCE_PROVIDERS.map(p => p.category))];
  const visibleCategories = selectedCategory === "all" ? categories : categories.filter(c => c === selectedCategory);

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">

      {/* Header */}
      <div className="animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <Cable className="h-4 w-4 text-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Lead Sources</h1>
            <p className="text-sm text-muted-foreground">Connect platforms to auto-import leads · {connectedCount} connected</p>
          </div>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1 w-fit animate-fadeInUp" style={{ animationDelay: "50ms" }}>
        {CATEGORY_FILTERS.map(f => (
          <button key={f.value} onClick={() => setSelectedCategory(f.value)}
            className={cn("px-3.5 py-1.5 text-xs font-medium rounded-md transition-all",
              selectedCategory === f.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}>
            {f.label}
          </button>
        ))}
      </div>

      {/* Provider grid by category */}
      <div className="space-y-6 animate-fadeInUp" style={{ animationDelay: "100ms" }}>
        {visibleCategories.map(category => (
          <section key={category}>
            <div className="flex items-center gap-2 mb-3">
              <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider">{category}</h2>
              <span className="text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded-full">
                {LEAD_SOURCE_PROVIDERS.filter(p => p.category === category).length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {LEAD_SOURCE_PROVIDERS.filter(p => p.category === category).map(provider => {
                const isConnected = getProviderStatus(provider.id) === "connected";
                const state = providerState(provider);
                const openable = state === "ready";
                // "setup" is still a live integration — only the deployment's
                // API keys are absent. Keep it at full strength and clickable so
                // it does not read as unbuilt.
                const isReal = state !== "planned";
                return (
                  <div key={provider.id} onClick={() => isReal && router.push(`/dashboard/lead-sources/${provider.id}`)}
                    className={cn(
                      "rounded-xl border border-border bg-card p-4 flex flex-col transition-all duration-200",
                      isReal ? "cursor-pointer hover:shadow-sm hover:border-border/80" : "opacity-60 cursor-default"
                    )}>
                    <div className="flex items-start justify-between mb-3">
                      <ProviderIcon provider={provider} />
                      {isConnected ? (
                        <span className="text-[10px] font-medium flex items-center gap-1 text-success">
                          <CheckCircle2 className="h-3 w-3" /> Connected
                        </span>
                      ) : state === "planned" ? (
                        <Badge variant="outline" className="text-[10px] text-muted-foreground"><Clock className="h-2.5 w-2.5 mr-0.5" /> Soon</Badge>
                      ) : state === "setup" ? (
                        <Badge variant="outline" className="text-[10px] border-primary/40 text-primary">Available</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] border-primary/40 text-primary">Available</Badge>
                      )}
                    </div>
                    <h3 className={cn("text-sm font-semibold mb-0.5", isReal ? "text-foreground" : "text-muted-foreground")}>{provider.name}</h3>
                    <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2 mb-3 min-h-[2rem]">{provider.description}</p>
                    <div className="mt-auto">
                      {isConnected ? (
                        <button className="w-full h-8 text-xs font-medium text-foreground bg-muted/30 border border-border rounded-lg hover:bg-muted/50 transition-colors">View Details</button>
                      ) : state === "planned" ? (
                        <button disabled className="w-full h-8 text-xs font-medium text-muted-foreground bg-muted/20 border border-border rounded-lg cursor-not-allowed">
                          <Clock className="h-3 w-3 inline mr-1" /> Coming Soon
                        </button>
                      ) : state === "setup" ? (
                        /*
                          Still a real button. The keys are the operator's to add
                          (they are platform-level, not per-workspace), so the
                          missing variable names go in the tooltip rather than
                          shouting at a customer who cannot act on them.
                        */
                        <button title={`Set on the server: ${(catalogById[provider.id]?.missing || []).join(", ")}`}
                          className="w-full h-8 text-xs font-medium rounded-lg border-2 border-primary text-primary bg-transparent transition-colors hover:bg-accent">
                          Set up
                        </button>
                      ) : (
                        <button className="w-full h-8 text-xs font-medium rounded-lg border-2 border-primary text-primary bg-transparent transition-colors hover:bg-accent">
                          Connect
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
