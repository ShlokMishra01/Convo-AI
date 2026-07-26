"use client";
import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import {
  User as UserIcon, Lock, KeyRound, Building2, Loader2, Save,
  ShieldCheck, ShieldAlert, AlertTriangle, Info, Sparkles, Trash2,
} from "lucide-react";
import {
  SettingsSection, SettingRow, Callout, SettingsNav,
} from "@/components/ui/settings-section";
import { BOLCHO_LINKS } from "@/lib/links";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

function AccountSkeleton() {
  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <div className="space-y-2"><Skeleton className="h-7 w-40" /><Skeleton className="h-4 w-72" /></div>
      <Skeleton className="h-56 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}

const AccountPage = () => {
  const { role, activeUserId, activeAgencyId, agencyId, isSuperAdmin } = useAuthStore();
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [lastName, setLastName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [newAgencyToken, setNewAgencyToken] = useState("");
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [newAiKey, setNewAiKey] = useState("");
  const api = useApi();
  const queryClient = useQueryClient();

  const isAgencyAdmin = role === "agency_owner" || isSuperAdmin;
  // Renaming the workspace is the owner's call — see the Company name row below.
  const isWorkspaceOwner = role === "agency_owner";

  const [savingProfile, setSavingProfile] = useState(false);
  const handleSaveProfile = async () => {
    /*
     * The previous version also sent volaToken/costFactor behind a
     * `role === "admin"` check. There is no "admin" role — the enum is
     * super_admin | agency_owner | agency_user — so that branch was dead and the
     * fields it guarded never rendered. The API key now lives in its own section
     * with a dedicated endpoint, and the rate is agency-level and read-only here.
     */
    setSavingProfile(true);
    try {
      const response = await api.post("/auth/update-user", {
        companyName, firstName, lastName,
      });
      if (response.status !== 200) throw new Error("Failed to update user details");
      queryClient.invalidateQueries(["User-details"]);
      /*
       * The header reads the agency name from the store, which is otherwise only
       * populated at login — without this the rename does not appear until the
       * user signs out and back in.
       */
      const renamedAgency = response.data?.agency;
      if (renamedAgency?.name) {
        const { agency, setAgency, setCompanyName } = useAuthStore.getState();
        setAgency({ ...(agency || {}), name: renamedAgency.name });
        setCompanyName(renamedAgency.name);
      }
      toast.success("Profile updated");
      return response.data || {};
    } catch (error) {
      toast.error("Could not update your profile");
      return {};
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!newPassword || !confirmPassword || !currentPassword) {
      setPasswordError("Fill in your current password and both new password fields.");
      return;
    } else if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    } else if (newPassword === currentPassword) {
      setPasswordError("Your new password must be different from your current one.");
      return;
    } else {
      setPasswordError("");
    }

    try {
      const response = await api.post("/auth/update-password", {
        oldPassword: currentPassword, newPassword,
      });
      if (response.status !== 200) {
        setPasswordError("Failed to update your password.");
        return;
      }
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setPasswordError("");
      toast.success("Password changed");
      return response.data || {};
    } catch (error) {
      setPasswordError(error?.response?.data?.message || "Failed to update your password.");
      return {};
    }
  };

  const fetchUser = async () => {
    try {
      const response = await api.post("/auth/get-user", {});
      if (response.status !== 200) throw new Error("Failed to fetch user details");
      return response.data || {};
    } catch (error) {
      return {};
    }
  };

  const { data: User, isLoading } = useQuery({
    queryKey: ["User-details", activeUserId, activeAgencyId, role, isSuperAdmin],
    queryFn: fetchUser,
    staleTime: 5 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

  useEffect(() => {
    if (User) {
      setCompanyName(User.companyName || "");
      setEmail(User.email || "");
      setFirstName(User.firstName || "");
      setLastName(User.lastName || "");
    }
  }, [User]);

  const fetchAgencyDetails = async () => {
    try {
      const response = await api.get("/api/agency/details");
      return response.data?.agency || {};
    } catch (error) {
      return {};
    }
  };

  const effectiveAgencyId = isSuperAdmin ? activeAgencyId : agencyId;

  const { data: agencyDetails, isLoading: agencyLoading } = useQuery({
    queryKey: ["Agency-details", effectiveAgencyId],
    queryFn: fetchAgencyDetails,
    enabled: !!effectiveAgencyId && isAgencyAdmin,
  });

  const updateAgencyTokenMutation = useMutation({
    mutationFn: async (token) => (await api.put("/api/agency/calling-token", { token })).data,
    onSuccess: () => {
      queryClient.invalidateQueries(["Agency-details"]);
      toast.success("API key updated");
      setNewAgencyToken("");
    },
    onError: (error) => {
      toast.error(error?.response?.data?.message || "Failed to update the API key");
    },
  });

  // ── AI Analysis (OpenAI) key ──────────────────────────────────────────────
  const { data: aiKey, isLoading: aiKeyLoading } = useQuery({
    queryKey: ["ai-key", effectiveAgencyId],
    queryFn: async () => (await api.get("/api/agency/ai-key")).data,
    enabled: !!effectiveAgencyId && isAgencyAdmin,
  });

  const updateAiKeyMutation = useMutation({
    mutationFn: async (apiKey) => (await api.put("/api/agency/ai-key", { apiKey })).data,
    onSuccess: () => {
      queryClient.invalidateQueries(["ai-key"]);
      toast.success("OpenAI API key saved");
      setNewAiKey("");
    },
    onError: (error) => {
      toast.error(error?.response?.data?.message || "Failed to save the OpenAI key");
    },
  });

  const removeAiKeyMutation = useMutation({
    mutationFn: async () => (await api.delete("/api/agency/ai-key")).data,
    onSuccess: () => {
      queryClient.invalidateQueries(["ai-key"]);
      toast.success("OpenAI API key removed");
    },
    onError: (error) => {
      toast.error(error?.response?.data?.message || "Failed to remove the OpenAI key");
    },
  });

  if (isLoading) return <AccountSkeleton />;

  const token = agencyDetails?.callingToken;
  const hasToken = Boolean(token?.hasToken);
  const canEditToken = Boolean(token?.canEdit);
  // The API returns the key already masked (last 4 visible); the full value is
  // never sent back, so there is nothing to reveal or copy.
  const maskedToken = token?.maskedToken;

  const SECTIONS = [
    { id: "profile", label: "Profile", icon: UserIcon },
    { id: "password", label: "Password", icon: Lock },
    ...(isAgencyAdmin ? [
      { id: "api-key", label: "API Key", icon: KeyRound },
      { id: "ai-analysis", label: "AI Analysis", icon: Sparkles },
      { id: "agency", label: "Workspace", icon: Building2 },
    ] : []),
  ];

  return (
    <div className="p-6 pb-16 max-w-6xl mx-auto">

      <div className="flex items-center gap-3 mb-6 animate-fadeInUp">
        <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <UserIcon className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Account</h1>
          <p className="text-sm text-muted-foreground">Your profile, sign-in details and workspace credentials.</p>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[190px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-20"><SettingsNav sections={SECTIONS} /></div>
        </aside>

        <div className="min-w-0 space-y-8">

          {/* ── Profile ───────────────────────────────────────── */}
          <SettingsSection
            id="profile"
            title="Profile"
            description="How your name appears to teammates across the workspace."
            className="animate-fadeInUp"
          >
            <SettingRow label="First name" htmlFor="firstName" control={
              <Input id="firstName" className="w-64" value={firstName || ""} onChange={(e) => setFirstName(e.target.value)} />
            } />
            <SettingRow label="Last name" htmlFor="lastName" control={
              <Input id="lastName" className="w-64" value={lastName || ""} onChange={(e) => setLastName(e.target.value)} />
            } />
            {/*
              Read-only for members: only the owner's edit renames the workspace,
              so letting a member type here would save without changing anything
              they can see.
            */}
            <SettingRow
              label="Company name"
              htmlFor="companyName"
              description={
                isWorkspaceOwner
                  ? "Shown in the header and on anything your workspace sends out."
                  : "Only the workspace owner can change this."
              }
              control={
                <Input
                  id="companyName"
                  className="w-64"
                  value={companyName || ""}
                  disabled={!isWorkspaceOwner}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
              }
            />
            <SettingRow
              label="Email address"
              description="Used to sign in. Contact your administrator to change it."
              control={<Input className="w-64" value={email || ""} disabled />}
            />
            <div className="flex justify-end px-5 py-3.5">
              <Button size="sm" onClick={handleSaveProfile} disabled={savingProfile} className="gap-1.5">
                {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {savingProfile ? "Saving…" : "Save profile"}
              </Button>
            </div>
          </SettingsSection>

          {/* ── Password ──────────────────────────────────────── */}
          <SettingsSection
            id="password"
            title="Password"
            description="Change the password you use to sign in."
            className="animate-fadeInUp"
          >
            <SettingRow label="Current password" htmlFor="currentPassword" control={
              <Input id="currentPassword" type="password" autoComplete="current-password" className="w-64"
                value={currentPassword || ""} onChange={(e) => setCurrentPassword(e.target.value)} />
            } />
            <SettingRow label="New password" htmlFor="newPassword" control={
              <Input id="newPassword" type="password" autoComplete="new-password" className="w-64"
                value={newPassword || ""} onChange={(e) => setNewPassword(e.target.value)} />
            } />
            <SettingRow label="Confirm new password" htmlFor="confirmPassword" control={
              <Input id="confirmPassword" type="password" autoComplete="new-password" className="w-64"
                value={confirmPassword || ""} onChange={(e) => setConfirmPassword(e.target.value)} />
            } />
            {passwordError && (
              <div className="px-5 py-3.5 border-b border-hairline">
                <Callout tone="destructive" icon={AlertTriangle}>{passwordError}</Callout>
              </div>
            )}
            <div className="flex justify-end px-5 py-3.5">
              <Button size="sm" onClick={handleChangePassword} className="gap-1.5">
                <Lock className="h-3.5 w-3.5" /> Change password
              </Button>
            </div>
          </SettingsSection>

          {isAgencyAdmin && (
            <>
              {/* ── API Key ───────────────────────────────────── */}
              <SettingsSection
                id="api-key"
                title="API Key"
                description="Authenticates the outbound calls your voice agents place. Without a valid key, no calls can be made."
                className="animate-fadeInUp"
              >
                {/* Status + the key itself, given the room it deserves */}
                <div className="px-5 py-5 border-b border-hairline">
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div className="flex items-center gap-2">
                      {hasToken ? (
                        <>
                          <ShieldCheck className="h-4 w-4 text-success shrink-0" />
                          <span className="text-sm font-medium text-foreground">Key active</span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-4 w-4 text-warning shrink-0" />
                          <span className="text-sm font-medium text-foreground">No key configured</span>
                        </>
                      )}
                    </div>
                  </div>

                  {agencyLoading ? (
                    <Skeleton className="h-12 w-full rounded-lg" />
                  ) : hasToken ? (
                    <div className="rounded-lg border border-border bg-muted px-4 py-3">
                      <p className="font-mono text-sm text-foreground tracking-wide break-all">
                        {maskedToken || "••••••••••••"}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border bg-muted/40 px-4 py-6 text-center">
                      <p className="text-sm text-foreground font-medium">Calling is not enabled yet</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Get a key from your{" "}
                        <a href={BOLCHO_LINKS.apiKeys} target="_blank" rel="noopener noreferrer"
                           className="font-medium text-foreground underline underline-offset-2">Bolcho AI account</a>{" "}
                        and add it below to start placing calls.
                      </p>
                    </div>
                  )}

                  <div className="mt-3">
                    <Callout icon={Info}>
                      For security the full key is never shown again after it is saved — only the
                      last four characters. If you have lost it, replace it with a new one.
                    </Callout>
                  </div>
                </div>

                {canEditToken ? (
                  <SettingRow
                    stacked
                    label={hasToken ? "Replace key" : "Add key"}
                    description={
                      hasToken
                        ? "Paste a new key to replace the current one. Calls in progress are unaffected; new calls use the new key immediately."
                        : <>Get it from your <a href={BOLCHO_LINKS.apiKeys} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-2">Bolcho AI account</a>.</>
                    }
                    control={
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          type="password"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={hasToken ? "Paste a new API key" : "Paste your API key"}
                          className="w-full sm:w-96 font-mono"
                          value={newAgencyToken}
                          onChange={(e) => setNewAgencyToken(e.target.value)}
                        />
                        <Button
                          size="sm"
                          onClick={() => hasToken ? setConfirmRotate(true) : updateAgencyTokenMutation.mutate(newAgencyToken)}
                          disabled={updateAgencyTokenMutation.isPending || !newAgencyToken.trim()}
                          className="gap-1.5"
                        >
                          {updateAgencyTokenMutation.isPending
                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            : <KeyRound className="h-3.5 w-3.5" />}
                          {updateAgencyTokenMutation.isPending
                            ? "Saving…"
                            : hasToken ? "Replace key" : "Save key"}
                        </Button>
                      </div>
                    }
                  />
                ) : (
                  <div className="px-5 py-4">
                    <Callout tone="warning" icon={AlertTriangle}>
                      Your super administrator has locked API key changes for this workspace.
                      Contact them to update it.
                    </Callout>
                  </div>
                )}
              </SettingsSection>

              {/* ── AI Analysis (OpenAI) ──────────────────────── */}
              <SettingsSection
                id="ai-analysis"
                title="AI Analysis"
                description="After each call, the CRM uses OpenAI to write a summary, detect the outcome, and extract structured data. Add your own OpenAI API key to power this."
                className="animate-fadeInUp"
              >
                <div className="px-5 py-5 border-b border-hairline">
                  <div className="flex items-center gap-2 mb-3">
                    {aiKey?.hasWorkspaceKey ? (
                      <>
                        <ShieldCheck className="h-4 w-4 text-success shrink-0" />
                        <span className="text-sm font-medium text-foreground">Using this workspace&rsquo;s key</span>
                      </>
                    ) : aiKey?.envFallbackAvailable ? (
                      <>
                        <ShieldCheck className="h-4 w-4 text-success shrink-0" />
                        <span className="text-sm font-medium text-foreground">Using the server default key</span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-4 w-4 text-warning shrink-0" />
                        <span className="text-sm font-medium text-foreground">No key configured</span>
                      </>
                    )}
                  </div>

                  {aiKeyLoading ? (
                    <Skeleton className="h-12 w-full rounded-lg" />
                  ) : aiKey?.hasWorkspaceKey ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted px-4 py-3">
                      <p className="font-mono text-sm text-foreground tracking-wide break-all">
                        {aiKey.maskedKey || "sk-••••"}
                      </p>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="gap-1.5 text-muted-foreground hover:text-destructive"
                        onClick={() => removeAiKeyMutation.mutate()}
                        disabled={removeAiKeyMutation.isPending}
                      >
                        {removeAiKeyMutation.isPending
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <Trash2 className="h-3.5 w-3.5" />}
                        Remove
                      </Button>
                    </div>
                  ) : aiKey?.envFallbackAvailable ? (
                    <div className="rounded-lg border border-dashed border-border bg-muted/40 px-4 py-4 text-sm text-muted-foreground">
                      Call analysis is already working using a server-wide key set by whoever
                      runs this deployment. Add a key below only if you want this workspace to
                      bill against its own OpenAI account instead.
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border bg-muted/40 px-4 py-6 text-center">
                      <p className="text-sm text-foreground font-medium">Call analysis is off</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Add an{" "}
                        <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer"
                           className="font-medium text-foreground underline underline-offset-2">OpenAI API key</a>{" "}
                        to turn on summaries, outcomes, and structured data after each call.
                      </p>
                    </div>
                  )}

                  <div className="mt-3">
                    <Callout icon={Info}>
                      Your key is encrypted before it is stored and never shown again in full —
                      only the first and last few characters. You are billed by OpenAI directly
                      for usage.
                    </Callout>
                  </div>
                </div>

                <SettingRow
                  stacked
                  label={aiKey?.hasWorkspaceKey ? "Replace key" : "Add key"}
                  description={
                    <>Create one at <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-2">platform.openai.com/api-keys</a>. It starts with <span className="font-mono">sk-</span>.</>
                  }
                  control={
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="sk-…"
                        className="w-full sm:w-96 font-mono"
                        value={newAiKey}
                        onChange={(e) => setNewAiKey(e.target.value)}
                      />
                      <Button
                        size="sm"
                        onClick={() => updateAiKeyMutation.mutate(newAiKey.trim())}
                        disabled={updateAiKeyMutation.isPending || !newAiKey.trim()}
                        className="gap-1.5"
                      >
                        {updateAiKeyMutation.isPending
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <KeyRound className="h-3.5 w-3.5" />}
                        {updateAiKeyMutation.isPending
                          ? "Saving…"
                          : aiKey?.hasWorkspaceKey ? "Replace key" : "Save key"}
                      </Button>
                    </div>
                  }
                />
              </SettingsSection>

              {/* ── Workspace ─────────────────────────────────── */}
              <SettingsSection
                id="agency"
                title="Workspace"
                description="Billing and identity for this workspace. Managed by your super administrator."
                className="animate-fadeInUp"
              >
                <SettingRow
                  label="Workspace name"
                  control={<Input className="w-64" value={agencyDetails?.name || ""} disabled />}
                />
                <SettingRow
                  label="Rate per minute"
                  description="Credits deducted for each minute of connected call time."
                  control={
                    <Input
                      className="w-64 text-right tabular-nums"
                      value={agencyDetails?.costFactor ?? ""}
                      disabled
                    />
                  }
                />
              </SettingsSection>
            </>
          )}
        </div>
      </div>

      {/* Replacing a working key can stop calling — worth a confirmation. */}
      <AlertDialog open={confirmRotate} onOpenChange={setConfirmRotate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the API key?</AlertDialogTitle>
            <AlertDialogDescription>
              Your agents will immediately start using the new key for outbound calls.
              If it is not valid, calling will stop until a working key is saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { updateAgencyTokenMutation.mutate(newAgencyToken); setConfirmRotate(false); }}
            >
              Replace key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AccountPage;
