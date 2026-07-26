"use client";
import React, { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
  AlertTriangle,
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
  Zap,
} from "lucide-react";
import FacebookSyncConfigDialog from "@/components/lead-sources/FacebookSyncConfigDialog";
import SyncLogViewer from "@/components/lead-sources/SyncLogViewer";

// ─── Status badge helper ──────────────────────────────────────────────────────

function SyncStatusBadge({ status }) {
  if (!status) return null;
  const map = {
    success: { label: "Success", cls: "text-success border-success/30 bg-success/10" },
    partial: { label: "Partial", cls: "text-warning border-warning/30 bg-warning/10" },
    failed: { label: "Failed", cls: "text-destructive border-destructive/30 bg-destructive/10" },
    in_progress: { label: "Syncing…", cls: "text-info border-info/30 bg-info/10" },
  };
  const s = map[status] || { label: status, cls: "" };
  return (
    <Badge variant="outline" className={`text-xs ${s.cls}`}>
      {s.label}
    </Badge>
  );
}

// ─── Sync progress bar ────────────────────────────────────────────────────────

function SyncProgressBar({ progress }) {
  if (!progress || progress.status !== "running") return null;
  const pct =
    progress.processed > 0
      ? Math.round((progress.synced / progress.processed) * 100)
      : 0;
  return (
    <div className="mt-2 space-y-1">
      <div className="w-full bg-muted rounded-full h-1.5">
        <div
          className="bg-primary h-1.5 rounded-full transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {progress.synced} synced · {progress.duplicates} dupes · {progress.failed} failed
      </p>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function FacebookDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const api = useApi();
  const queryClient = useQueryClient();
  const { token } = useAuthStore();

  const [showAddConfig, setShowAddConfig] = useState(false);
  // Quick-import selection: page → form → voice agent.
  const [quick, setQuick] = useState({ pageId: "", formId: "", categoryId: "" });
  const [editingConfig, setEditingConfig] = useState(null);
  const [disconnectAlert, setDisconnectAlert] = useState(false);
  const [deleteConfigId, setDeleteConfigId] = useState(null);
  const [logsConfig, setLogsConfig] = useState(null);
  const [logsPage, setLogsPage] = useState(1);

  // Handle OAuth callback params (?facebook=success / ?facebook=error)
  useEffect(() => {
    const status = searchParams.get("facebook");
    const message = searchParams.get("message");
    if (status === "success") {
      toast.success("Facebook connected successfully");
      queryClient.invalidateQueries({ queryKey: ["facebook-status"] });
      router.replace("/dashboard/lead-sources/facebook");
    } else if (status === "error") {
      toast.error(
        message
          ? decodeURIComponent(message)
          : "Failed to connect Facebook"
      );
      router.replace("/dashboard/lead-sources/facebook");
    }
  }, [searchParams]);

  // ── Queries ──────────────────────────────────────────────────────────────────

  const { data: statusData, isLoading: statusLoading } = useQuery({
    queryKey: ["facebook-status"],
    queryFn: async () => {
      const res = await api.get("/api/lead-sources/facebook/status");
      return res.data;
    },
    enabled: !!token,
    refetchInterval: (data) => {
      // Poll every 3s while any sync config is running
      const configs = data?.connection?.syncConfigs || [];
      const anyRunning = configs.some((sc) => sc.syncProgress?.status === "running");
      return anyRunning ? 3000 : false;
    },
  });

  const connected = statusData?.connected;
  const connection = statusData?.connection;
  const tokenWarning = statusData?.tokenWarning;

  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const res = await api.get("/category/get-categories");
      return res.data;
    },
    enabled: !!token,
  });

  const { data: pagesData, isLoading: pagesLoading } = useQuery({
    queryKey: ["facebook-pages"],
    queryFn: async () => {
      const res = await api.get("/api/lead-sources/facebook/pages");
      return res.data;
    },
    enabled: !!token && !!connected,
  });

  // Forms on the page chosen for quick-import.
  const { data: quickFormsData, isLoading: quickFormsLoading } = useQuery({
    queryKey: ["facebook-forms", quick.pageId],
    queryFn: async () => {
      const res = await api.get(`/api/lead-sources/facebook/pages/${quick.pageId}/forms`);
      return res.data;
    },
    enabled: !!token && !!connected && !!quick.pageId,
  });

  const { data: logsData, isLoading: logsLoading } = useQuery({
    queryKey: ["facebook-logs", logsConfig?._id, logsPage],
    queryFn: async () => {
      const res = await api.get(
        `/api/lead-sources/facebook/sync-configs/${logsConfig._id}/logs?page=${logsPage}`
      );
      return res.data;
    },
    enabled: !!logsConfig?._id,
  });

  const categories = categoriesData?.categories || categoriesData || [];
  const pages = pagesData?.pages || [];
  const syncConfigs = connection?.syncConfigs || [];

  // ── Mutations ─────────────────────────────────────────────────────────────────

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post("/api/lead-sources/facebook/authorize", {
        frontendOrigin: window.location.origin,
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (data.authUrl) window.location.href = data.authUrl;
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to initiate connection");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () => api.post("/api/lead-sources/facebook/disconnect"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["facebook-status"] });
      toast.success("Facebook disconnected");
      setDisconnectAlert(false);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Disconnect failed");
    },
  });

  /*
   * One-click import. Facebook leads live per form, so unlike HubSpot this still
   * needs a page + form — but nothing else. Field mapping, webhook subscription,
   * polling and the first pull are all handled server-side.
   */
  const quickImportMutation = useMutation({
    mutationFn: (body) =>
      api.post("/api/lead-sources/facebook/quick-import", body).then((r) => r.data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["facebook-status"] });
      toast.success(data?.message || "Import started");
      setQuick({ pageId: "", formId: "", categoryId: "" });
    },
    onError: (err) => {
      // A form with no phone question can't be auto-mapped — send them to the wizard.
      if (err.response?.data?.code === "PHONE_UNMAPPABLE") {
        toast.error(err.response.data.message);
        setEditingConfig(null);
        setShowAddConfig(true);
        return;
      }
      toast.error(err.response?.data?.message || "Could not start the import");
    },
  });

  const createConfigMutation = useMutation({
    mutationFn: (data) => api.post("/api/lead-sources/facebook/sync-configs", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["facebook-status"] });
      toast.success("Sync config created");
      setShowAddConfig(false);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to create sync config");
    },
  });

  const updateConfigMutation = useMutation({
    mutationFn: ({ id, data }) =>
      api.put(`/api/lead-sources/facebook/sync-configs/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["facebook-status"] });
      toast.success("Sync config updated");
      setEditingConfig(null);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to update sync config");
    },
  });

  const deleteConfigMutation = useMutation({
    mutationFn: (id) =>
      api.delete(`/api/lead-sources/facebook/sync-configs/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["facebook-status"] });
      toast.success("Sync config deleted");
      setDeleteConfigId(null);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to delete sync config");
    },
  });

  const syncNowMutation = useMutation({
    mutationFn: (syncConfigId) =>
      api.post(`/api/lead-sources/facebook/sync-configs/${syncConfigId}/sync-now`),
    onSuccess: () => {
      toast.success("Sync job queued — leads will be imported shortly");
      setTimeout(
        () => queryClient.invalidateQueries({ queryKey: ["facebook-status"] }),
        1500
      );
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to start sync");
    },
  });

  const toggleConfigMutation = useMutation({
    mutationFn: ({ id, isActive }) =>
      api.put(`/api/lead-sources/facebook/sync-configs/${id}`, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["facebook-status"] });
    },
  });

  // ── Handlers ─────────────────────────────────────────────────────────────────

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

  // ── Loading ────────────────────────────────────────────────────────────────────

  if (statusLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────────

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
              <Image src="/integration/Facebook Icon.png" alt="Facebook" width={40} height={40} className="object-contain p-1 rounded-xl" unoptimized />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Facebook Lead Ads</h1>
              {connected && (
                <p className="text-xs text-muted-foreground">
                  {syncConfigs.length} sync config{syncConfigs.length !== 1 ? "s" : ""}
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

      {/* Token expiry warning */}
      {connected && tokenWarning?.warning && (
        <Alert className="border-warning/30 bg-warning/10">
          <AlertTriangle className="w-4 h-4 text-warning" />
          <AlertDescription className="text-warning">
            Your Facebook token expires in{" "}
            <strong>{tokenWarning.daysRemaining} day(s)</strong>. Please reconnect
            before it expires to avoid sync interruptions.
            <Button
              size="sm"
              variant="outline"
              className="ml-3 h-7 text-xs border-warning/40 text-warning hover:bg-warning/20"
              onClick={() => connectMutation.mutate()}
              disabled={connectMutation.isPending}
            >
              {connectMutation.isPending ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                "Reconnect Now"
              )}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Token expired / error state */}
      {connection?.status === "error" && (
        <Alert className="border-destructive/30 bg-destructive/10">
          <XCircle className="w-4 h-4 text-destructive" />
          <AlertDescription className="text-destructive">
            Your Facebook token has expired. All syncs are paused. Please reconnect.
            <Button
              size="sm"
              variant="outline"
              className="ml-3 h-7 text-xs border-destructive/40 text-destructive hover:bg-destructive/20"
              onClick={() => connectMutation.mutate()}
              disabled={connectMutation.isPending}
            >
              {connectMutation.isPending ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                "Reconnect"
              )}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Not connected state */}
      {!connected && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center bg-card border border-border overflow-hidden">
              <Image src="/integration/Facebook Icon.png" alt="Facebook" width={64} height={64} className="object-contain p-1.5 rounded-2xl" unoptimized />
            </div>
            <div className="text-center">
              <h2 className="text-lg font-semibold">Connect Facebook Lead Ads</h2>
              <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                Import leads from your Facebook lead gen forms directly into your CRM categories.
              </p>
            </div>
            <Button
              onClick={() => connectMutation.mutate()}
              disabled={connectMutation.isPending}
              className="bg-[#1877f2] hover:bg-[#166fe5]"
            >
              {connectMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4 mr-2 fill-white">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
              )}
              Connect with Facebook
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Connected state */}
      {connected && (
        <>
          {/* Stats */}
          <div className="grid grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Total Imported</p>
                <p className="text-2xl font-bold mt-1">
                  {connection.totalLeadsImported?.toLocaleString() || 0}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Sync Configs</p>
                <p className="text-2xl font-bold mt-1">{syncConfigs.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Last Activity</p>
                <p className="text-sm font-medium mt-1">
                  {connection.lastActivityAt
                    ? new Date(connection.lastActivityAt).toLocaleDateString()
                    : "—"}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Sync configs list */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Sync Configurations</h2>
              <Button
                size="sm"
                onClick={() => {
                  setEditingConfig(null);
                  setShowAddConfig(true);
                }}
              >
                <Plus className="w-4 h-4 mr-1" />
                Add Config
              </Button>
            </div>

            {syncConfigs.length === 0 ? (
              /*
                One-click import. Facebook leads are per-form, so this asks for a
                page and form — but nothing more. Field mapping, the leadgen
                webhook subscription, polling and the first pull all happen
                server-side. The 4-step wizard stays available for custom mapping.
              */
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center py-10 gap-3">
                  <Zap className="w-8 h-8 text-muted-foreground" />
                  <div className="text-center">
                    <p className="text-sm font-medium">Start importing leads</p>
                    <p className="text-xs text-muted-foreground max-w-sm">
                      Pick a lead form and which voice agent should call the people who
                      submit it. New leads arrive in real time.
                    </p>
                  </div>

                  <div className="w-full max-w-md space-y-2 mt-2">
                    <Select
                      value={quick.pageId}
                      onValueChange={(v) => setQuick({ pageId: v, formId: "", categoryId: quick.categoryId })}
                      disabled={pagesLoading || pages.length === 0}
                    >
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue placeholder={pagesLoading ? "Loading pages…" : "Facebook page"} />
                      </SelectTrigger>
                      <SelectContent>
                        {pages.map((pg) => (
                          <SelectItem key={pg.id} value={pg.id}>{pg.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={quick.formId}
                      onValueChange={(v) => setQuick((q) => ({ ...q, formId: v }))}
                      disabled={!quick.pageId || quickFormsLoading}
                    >
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue placeholder={
                          !quick.pageId ? "Lead form" : quickFormsLoading ? "Loading forms…" : "Lead form"
                        } />
                      </SelectTrigger>
                      <SelectContent>
                        {(quickFormsData?.forms || []).map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.name}{typeof f.leads_count === "number" ? ` · ${f.leads_count} leads` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={quick.categoryId}
                      onValueChange={(v) => setQuick((q) => ({ ...q, categoryId: v }))}
                    >
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue placeholder="Voice agent to call them" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c._id} value={c._id}>{c.category || c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Button
                      className="w-full"
                      disabled={!quick.pageId || !quick.formId || !quick.categoryId || quickImportMutation.isPending}
                      onClick={() => {
                        const form = (quickFormsData?.forms || []).find((f) => f.id === quick.formId);
                        quickImportMutation.mutate({ ...quick, formName: form?.name });
                      }}
                    >
                      {quickImportMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                      Start importing
                    </Button>
                  </div>

                  <button
                    onClick={() => { setEditingConfig(null); setShowAddConfig(true); }}
                    className="mt-1 text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
                  >
                    Advanced setup — map fields yourself
                  </button>
                </CardContent>
              </Card>
            ) : (
              syncConfigs.map((sc) => (
                <Card
                  key={sc._id}
                  className={`${!sc.isActive ? "opacity-60" : ""}`}
                >
                  <CardContent className="pt-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm truncate">
                            {sc.name}
                          </span>
                          <Badge
                            variant="outline"
                            className={
                              sc.isActive
                                ? "text-success border-success/30 bg-success/10 text-xs"
                                : "text-muted-foreground border-border text-xs"
                            }
                          >
                            {sc.isActive ? "Active" : "Paused"}
                          </Badge>
                          <SyncStatusBadge status={sc.lastSyncStatus} />
                        </div>

                        <p className="text-xs text-muted-foreground mt-1">
                          <span className="font-medium">
                            {sc.externalSourceName || sc.externalSourceId}
                          </span>
                          {" → "}
                          <span>{getCategoryName(sc.categoryId)}</span>
                        </p>

                        <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                          <span>
                            {sc.syncMode === "polling"
                              ? `Polling every ${sc.pollingInterval}m`
                              : "Manual sync"}
                          </span>
                          <span>{sc.totalLeadsSynced || 0} synced</span>
                          {sc.lastSyncAt && (
                            <span>
                              Last:{" "}
                              {new Date(sc.lastSyncAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>

                        <SyncProgressBar progress={sc.syncProgress} />

                        {sc.lastError?.message &&
                          sc.lastSyncStatus === "failed" && (
                            <p className="text-xs text-destructive mt-1.5 truncate">
                              Error: {sc.lastError.message}
                            </p>
                          )}
                      </div>

                      {/* Actions */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreVertical className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => syncNowMutation.mutate(sc._id)}
                            disabled={syncNowMutation.isPending}
                          >
                            <RefreshCw className="w-4 h-4 mr-2" />
                            Sync Now
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              setEditingConfig(sc);
                              setShowAddConfig(true);
                            }}
                          >
                            <Pencil className="w-4 h-4 mr-2" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              setLogsConfig(sc);
                              setLogsPage(1);
                            }}
                          >
                            <ScrollText className="w-4 h-4 mr-2" />
                            View Logs
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              toggleConfigMutation.mutate({
                                id: sc._id,
                                isActive: !sc.isActive,
                              })
                            }
                          >
                            {sc.isActive ? (
                              <>
                                <Pause className="w-4 h-4 mr-2" />
                                Pause
                              </>
                            ) : (
                              <>
                                <Play className="w-4 h-4 mr-2" />
                                Resume
                              </>
                            )}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => setDeleteConfigId(sc._id)}
                          >
                            <Trash2 className="w-4 h-4 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </>
      )}

      {/* ── Dialogs ── */}

      <FacebookSyncConfigDialog
        open={showAddConfig}
        onOpenChange={(v) => {
          setShowAddConfig(v);
          if (!v) setEditingConfig(null);
        }}
        onSave={handleSaveConfig}
        editConfig={editingConfig}
        categories={categories}
        pages={pages}
        saving={
          createConfigMutation.isPending || updateConfigMutation.isPending
        }
      />

      {logsConfig && (
        <SyncLogViewer
          open={!!logsConfig}
          onOpenChange={(v) => {
            if (!v) setLogsConfig(null);
          }}
          configName={logsConfig.name}
          logsData={logsData}
          logsLoading={logsLoading}
          page={logsPage}
          onPageChange={setLogsPage}
        />
      )}

      <AlertDialog open={disconnectAlert} onOpenChange={setDisconnectAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Facebook?</AlertDialogTitle>
            <AlertDialogDescription>
              All sync configs will be paused. Your imported leads will remain.
              You can reconnect at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => disconnectMutation.mutate()}
              disabled={disconnectMutation.isPending}
            >
              {disconnectMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Disconnect"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!deleteConfigId}
        onOpenChange={(v) => !v && setDeleteConfigId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete sync config?</AlertDialogTitle>
            <AlertDialogDescription>
              This will stop syncing leads from this form. Existing imported leads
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
              {deleteConfigMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
