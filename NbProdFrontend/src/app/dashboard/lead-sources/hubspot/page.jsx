"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  Loader2,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ScrollText,
  Trash2,
  Unplug,
  XCircle,
} from "lucide-react";
import SyncConfigDialog from "@/components/lead-sources/SyncConfigDialog";
import SyncLogViewer from "@/components/lead-sources/SyncLogViewer";

export default function HubSpotDashboard() {
  const router = useRouter();
  const api = useApi();
  const queryClient = useQueryClient();
  const { token } = useAuthStore();

  const [showAddConfig, setShowAddConfig] = useState(false);
  const [editingConfig, setEditingConfig] = useState(null);
  const [disconnectAlert, setDisconnectAlert] = useState(false);
  const [privateToken, setPrivateToken] = useState("");
  const [deleteConfigId, setDeleteConfigId] = useState(null);
  const [logsConfig, setLogsConfig] = useState(null); // { _id, name }
  const [logsPage, setLogsPage] = useState(1);

  // --- Queries ---

  /*
   * Whether "Sign in with HubSpot" can work on this deployment. Without the
   * platform OAuth app the button used to error on click — with the private app
   * token box right above it, that was a landmine, so it is hidden unless OAuth
   * is actually configured.
   */
  const { data: catalogData } = useQuery({
    queryKey: ["lead-source-catalog"],
    queryFn: async () => (await api.get("/api/lead-sources/catalog")).data,
    enabled: !!token,
    staleTime: 5 * 60 * 1000,
  });
  const oauthAvailable = (catalogData?.providers || []).find((p) => p.id === "hubspot")?.oauthConfigured ?? false;

  const { data: statusData, isLoading: statusLoading } = useQuery({
    queryKey: ["hubspot-status"],
    queryFn: async () => {
      const res = await api.get("/api/lead-sources/hubspot/status");
      return res.data;
    },
    enabled: !!token,
  });

  const connected = statusData?.connected;
  const connection = statusData?.connection;

  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const res = await api.get("/category/get-categories");
      return res.data;
    },
    enabled: !!token,
  });

  const { data: listsData, isLoading: listsLoading } = useQuery({
    queryKey: ["hubspot-lists"],
    queryFn: async () => {
      const res = await api.get("/api/lead-sources/hubspot/lists");
      return res.data;
    },
    enabled: !!token && !!connected,
  });

  const { data: logsData, isLoading: logsLoading } = useQuery({
    queryKey: ["hubspot-logs", logsConfig?._id, logsPage],
    queryFn: async () => {
      const res = await api.get(
        `/api/lead-sources/hubspot/sync-configs/${logsConfig._id}/logs?page=${logsPage}`
      );
      return res.data;
    },
    enabled: !!logsConfig?._id,
  });

  // Parse lists into a flat array with listId, name, size
  const hubspotLists = (listsData?.lists || []).map((l) => ({
    listId: l.listId || l.hs_list_id || l.id || String(l.listId),
    name: l.name,
    size: l.hs_list_size || l.size || null,
  }));

  const categories = categoriesData?.categories || categoriesData || [];
  const syncConfigs = connection?.syncConfigs || [];

  // --- Mutations ---

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post("/api/lead-sources/hubspot/authorize", {
        frontendOrigin: window.location.origin,
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (data.authUrl) {
        window.location.href = data.authUrl;
      }
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to initiate connection");
    },
  });

  /*
   * The paste-a-token path.
   *
   * OAuth (above) needs a developer app the platform registers; a private app
   * token is created by the user inside their own HubSpot and needs no platform
   * setup at all — which is why this works even when HUBSPOT_CLIENT_ID is unset.
   */
  const connectTokenMutation = useMutation({
    mutationFn: (token) =>
      api.post("/api/lead-sources/hubspot/connect-token", { token }).then((r) => r.data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["hubspot-status"] });
      toast.success(data?.message || "HubSpot connected");
      setPrivateToken("");
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Could not connect with that token");
    },
  });

  /*
   * One-click import. The full wizard stays available for power users; this is
   * the default path — pick a voice agent, everything else is a sensible
   * default built server-side, and leads start flowing immediately.
   */
  const [quickCategory, setQuickCategory] = useState("");
  const quickImportMutation = useMutation({
    mutationFn: (categoryId) =>
      api.post("/api/lead-sources/hubspot/quick-import", { categoryId }).then((r) => r.data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["hubspot-status"] });
      toast.success(data?.message || "Import started");
      setQuickCategory("");
    },
    onError: (err) => {
      // A non-standard phone field can't be auto-mapped — send them to the wizard.
      if (err.response?.data?.code === "PHONE_UNMAPPABLE") {
        toast.error(err.response.data.message);
        setShowAddConfig(true);
        return;
      }
      toast.error(err.response?.data?.message || "Could not start the import");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () => api.post("/api/lead-sources/hubspot/disconnect"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hubspot-status"] });
      toast.success("HubSpot disconnected");
      setDisconnectAlert(false);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Disconnect failed");
    },
  });

  const createConfigMutation = useMutation({
    mutationFn: (data) => api.post("/api/lead-sources/hubspot/sync-configs", data),
    onSuccess: async (res) => {
      queryClient.invalidateQueries({ queryKey: ["hubspot-status"] });
      setShowAddConfig(false);
      const newConfigId = res.data?.syncConfig?._id;
      if (newConfigId) {
        try {
          await api.post(`/api/lead-sources/hubspot/sync-configs/${newConfigId}/sync-now`);
          toast.success("Sync config created — sync started!");
        } catch {
          toast.success("Sync config created. Start sync manually when ready.");
        }
      } else {
        toast.success("Sync config created");
      }
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to create sync config");
    },
  });

  const updateConfigMutation = useMutation({
    mutationFn: ({ id, data }) =>
      api.put(`/api/lead-sources/hubspot/sync-configs/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hubspot-status"] });
      toast.success("Sync config updated");
      setEditingConfig(null);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to update sync config");
    },
  });

  const deleteConfigMutation = useMutation({
    mutationFn: (id) =>
      api.delete(`/api/lead-sources/hubspot/sync-configs/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hubspot-status"] });
      toast.success("Sync config deleted");
      setDeleteConfigId(null);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to delete sync config");
    },
  });

  const syncNowMutation = useMutation({
    mutationFn: (syncConfigId) =>
      api.post(
        `/api/lead-sources/hubspot/sync-configs/${syncConfigId}/sync-now`
      ),
    onSuccess: () => {
      toast.success("Sync job queued — leads will be imported shortly");
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to start sync");
    },
  });

  const toggleConfigMutation = useMutation({
    mutationFn: ({ id, isActive }) =>
      api.put(`/api/lead-sources/hubspot/sync-configs/${id}`, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hubspot-status"] });
    },
  });

  // --- Handlers ---

  const handleSaveConfig = async (configData) => {
    if (editingConfig) {
      await updateConfigMutation.mutateAsync({
        id: editingConfig._id,
        data: configData,
      });
    } else {
      await createConfigMutation.mutateAsync(configData);
    }
  };

  const getCategoryName = (categoryId) => {
    const cat = categories.find(
      (c) => c._id === categoryId || c._id?.toString() === categoryId?.toString()
    );
    return cat?.category || cat?.name || "Unknown";
  };

  // --- Render ---

  if (statusLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push("/dashboard/lead-sources")}
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-card border border-border overflow-hidden">
              <Image src="/integration/HubSpot Icon.png" alt="HubSpot" width={40} height={40} className="object-contain p-1 rounded-xl" unoptimized />
            </div>
            <div>
              <h1 className="text-xl font-semibold">HubSpot Integration</h1>
              {connected && connection?.portalId && (
                <p className="text-xs text-muted-foreground">
                  Portal: {connection.portalId}
                </p>
              )}
            </div>
          </div>
        </div>
        {connected && (
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="text-success border-success/30 bg-success/10"
            >
              <Check className="w-3 h-3 mr-1" />
              Connected
            </Badge>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive/80"
              onClick={() => setDisconnectAlert(true)}
            >
              <Unplug className="w-4 h-4 mr-1" />
              Disconnect
            </Button>
          </div>
        )}
      </div>

      {/* Not Connected State */}
      {!connected && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 space-y-4">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center bg-card border border-border overflow-hidden">
              <Image src="/integration/HubSpot Icon.png" alt="HubSpot" width={64} height={64} className="object-contain p-1.5 rounded-2xl" unoptimized />
            </div>
            <div className="text-center">
              <h2 className="text-lg font-medium">Connect HubSpot</h2>
              <p className="text-sm text-muted-foreground mt-1 max-w-md">
                {oauthAvailable
                  ? "Sign in with HubSpot and pick a voice agent — your contacts import automatically."
                  : "Import your HubSpot contacts as leads for your voice agents."}
              </p>
            </div>

            {/*
              When the platform OAuth app exists, "Sign in with HubSpot" is the
              whole story — one click, no credentials, exactly the simple sign-up
              a customer expects. The private-app token is then just an advanced
              escape hatch, tucked behind a disclosure.

              When it does NOT exist (this deployment has no HubSpot app yet), the
              sign-in button cannot work, so the token box is shown outright as
              the only path that functions — rather than a button that errors.
            */}
            <div className="w-full max-w-md space-y-3">
              {oauthAvailable ? (
                <>
                  <Button
                    onClick={() => connectMutation.mutate()}
                    disabled={connectMutation.isPending}
                    className="w-full bg-[#ff7a59] hover:bg-[#ff6a45]"
                  >
                    {connectMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    Sign in with HubSpot
                  </Button>
                  <TokenDisclosure
                    privateToken={privateToken}
                    setPrivateToken={setPrivateToken}
                    connectTokenMutation={connectTokenMutation}
                  />
                </>
              ) : (
                <TokenBox
                  privateToken={privateToken}
                  setPrivateToken={setPrivateToken}
                  connectTokenMutation={connectTokenMutation}
                />
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Connected State */}
      {connected && (
        <>
          {/* Stats Bar */}
          <div className="grid grid-cols-3 gap-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Total Imported</p>
                <p className="text-2xl font-semibold">
                  {connection?.totalLeadsImported || 0}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Sync Configs</p>
                <p className="text-2xl font-semibold">{syncConfigs.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Last Activity</p>
                <p className="text-sm font-medium">
                  {connection?.lastActivityAt
                    ? new Date(connection.lastActivityAt).toLocaleDateString()
                    : "Never"}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Sync Configs */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-medium">Sync Configurations</h2>
              <Button size="sm" onClick={() => setShowAddConfig(true)}>
                <Plus className="w-4 h-4 mr-1" />
                Add Sync Config
              </Button>
            </div>

            {syncConfigs.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                  <RefreshCw className="w-10 h-10 text-muted-foreground mb-3" />
                  <h3 className="font-medium">Import your HubSpot contacts</h3>
                  <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                    Choose which voice agent should call them. We import all your
                    contacts, match the fields automatically, and keep pulling in
                    new ones. You can fine-tune any of this afterwards.
                  </p>

                  <div className="mt-5 flex flex-col sm:flex-row items-center gap-2 w-full max-w-sm">
                    <Select value={quickCategory} onValueChange={setQuickCategory}>
                      <SelectTrigger className="h-9 flex-1">
                        <SelectValue placeholder="Choose a voice agent" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c._id} value={c._id}>{c.category || c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      className="h-9 shrink-0 w-full sm:w-auto"
                      disabled={!quickCategory || quickImportMutation.isPending}
                      onClick={() => quickImportMutation.mutate(quickCategory)}
                    >
                      {quickImportMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                      Start importing
                    </Button>
                  </div>

                  {/* The wizard remains for lists, filters and per-field control. */}
                  <button
                    onClick={() => setShowAddConfig(true)}
                    className="mt-4 text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
                  >
                    Advanced setup — pick a specific list and map fields
                  </button>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {syncConfigs.map((sc) => (
                  <SyncConfigCard
                    key={sc._id}
                    config={sc}
                    categoryName={getCategoryName(sc.categoryId)}
                    onSyncNow={() => syncNowMutation.mutate(sc._id)}
                    syncing={syncNowMutation.isPending}
                    onEdit={() => setEditingConfig(sc)}
                    onDelete={() => setDeleteConfigId(sc._id)}
                    onViewLogs={() => {
                      setLogsConfig({ _id: sc._id, name: sc.name });
                      setLogsPage(1);
                    }}
                    onToggleActive={(val) =>
                      toggleConfigMutation.mutate({ id: sc._id, isActive: val })
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Dialogs */}
      <SyncConfigDialog
        open={showAddConfig || !!editingConfig}
        onOpenChange={(open) => {
          if (!open) {
            setShowAddConfig(false);
            setEditingConfig(null);
          }
        }}
        onSave={handleSaveConfig}
        editConfig={editingConfig}
        categories={Array.isArray(categories) ? categories : []}
        hubspotLists={hubspotLists}
        listsLoading={listsLoading}
        saving={createConfigMutation.isPending || updateConfigMutation.isPending}
      />

      <SyncLogViewer
        open={!!logsConfig}
        onOpenChange={(open) => !open && setLogsConfig(null)}
        runs={logsData?.runs || []}
        totalRuns={logsData?.totalRuns || 0}
        page={logsPage}
        onPageChange={setLogsPage}
        loading={logsLoading}
        configName={logsConfig?.name || ""}
      />

      {/* Disconnect Alert */}
      <AlertDialog open={disconnectAlert} onOpenChange={setDisconnectAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect HubSpot?</AlertDialogTitle>
            <AlertDialogDescription>
              This will deactivate all sync configurations and remove your HubSpot
              credentials. Previously imported leads will not be affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => disconnectMutation.mutate()}
              disabled={disconnectMutation.isPending}
            >
              {disconnectMutation.isPending ? "Disconnecting..." : "Disconnect"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Config Alert */}
      <AlertDialog
        open={!!deleteConfigId}
        onOpenChange={(open) => !open && setDeleteConfigId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Sync Config?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove this sync configuration. Previously imported leads
              will not be affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => deleteConfigMutation.mutate(deleteConfigId)}
              disabled={deleteConfigMutation.isPending}
            >
              {deleteConfigMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// --- Private-app token entry ---

/** The full token card — shown outright when OAuth sign-in is unavailable. */
function TokenBox({ privateToken, setPrivateToken, connectTokenMutation }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3 text-left">
      <div className="space-y-1">
        <p className="text-sm font-medium">Connect with a private app token</p>
        <p className="text-xs text-muted-foreground">
          In HubSpot: <span className="text-foreground">Settings › Integrations › Private Apps › Create</span>,
          grant CRM read scopes, then copy the token (it begins with{" "}
          <code className="text-foreground">pat-</code>).
        </p>
      </div>
      <div className="flex gap-2">
        <Input
          type="password"
          value={privateToken}
          onChange={(e) => setPrivateToken(e.target.value)}
          placeholder="pat-na1-…"
          className="h-9 font-mono text-xs"
          onKeyDown={(e) => {
            if (e.key === "Enter" && privateToken.trim()) connectTokenMutation.mutate(privateToken.trim());
          }}
        />
        <Button
          onClick={() => connectTokenMutation.mutate(privateToken.trim())}
          disabled={!privateToken.trim() || connectTokenMutation.isPending}
          className="bg-[#ff7a59] hover:bg-[#ff6a45] shrink-0"
        >
          {connectTokenMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Connect
        </Button>
      </div>
    </div>
  );
}

/** Same box, collapsed behind an "advanced" link — used when OAuth is primary. */
function TokenDisclosure(props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pt-1">
      <button
        onClick={() => setOpen((o) => !o)}
        className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
      >
        {open ? "Hide" : "Use a private app token instead"}
      </button>
      {open && (
        <div className="mt-3">
          <TokenBox {...props} />
        </div>
      )}
    </div>
  );
}

// --- SyncConfigCard Component ---

function SyncConfigCard({
  config,
  categoryName,
  onSyncNow,
  syncing,
  onEdit,
  onDelete,
  onViewLogs,
  onToggleActive,
}) {
  const statusColor = {
    success: "text-success bg-success/10 border-success/20",
    partial: "text-warning bg-warning/10 border-warning/20",
    failed: "text-destructive bg-destructive/10 border-destructive/20",
  };

  return (
    <Card
      className={`${
        config.isActive
          ? ""
          : "opacity-60 border-dashed"
      }`}
    >
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="space-y-1 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="font-medium text-sm">{config.name}</h3>
              <Badge
                variant="outline"
                className={`text-xs ${config.isActive ? "text-success border-success/30" : "text-muted-foreground border-border"}`}
              >
                {config.isActive ? "Active" : "Paused"}
              </Badge>
              {config.lastSyncStatus && (
                <Badge
                  variant="outline"
                  className={`text-xs ${statusColor[config.lastSyncStatus] || ""}`}
                >
                  {config.lastSyncStatus}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {config.externalSourceName || config.sourceType} → {categoryName}
            </p>
            <div className="flex items-center gap-4 text-xs text-muted-foreground mt-1">
              <span>Mode: {config.syncMode}</span>
              <span>{config.totalLeadsSynced || 0} synced</span>
              {config.lastSyncAt && (
                <span>
                  Last sync:{" "}
                  {new Date(config.lastSyncAt).toLocaleString()}
                </span>
              )}
            </div>
            {config.syncProgress?.status === "running" && (
              <div className="flex items-center gap-2 mt-1.5">
                <Loader2 className="w-3 h-3 animate-spin text-primary" />
                <span className="text-xs text-primary font-medium">
                  Syncing... {config.syncProgress.processed} processed
                  {config.syncProgress.synced > 0 && ` · ${config.syncProgress.synced} synced`}
                  {config.syncProgress.duplicates > 0 && ` · ${config.syncProgress.duplicates} skipped`}
                </span>
              </div>
            )}
            {config.lastError?.message && (
              <p className="text-xs text-destructive mt-1 flex items-center gap-1">
                <XCircle className="w-3 h-3" />
                {config.lastError.message}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={onSyncNow}
              disabled={syncing || !config.isActive}
              className="h-8"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span className="ml-1">Sync Now</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                  <MoreVertical className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={onEdit}>
                  <Pencil className="w-3.5 h-3.5 mr-2" />
                  Edit Mapping
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onViewLogs}>
                  <ScrollText className="w-3.5 h-3.5 mr-2" />
                  View Logs
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onToggleActive(!config.isActive)}
                >
                  {config.isActive ? (
                    <>
                      <Pause className="w-3.5 h-3.5 mr-2" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 mr-2" />
                      Resume
                    </>
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={onDelete}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-2" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
