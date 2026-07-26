"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { toast } from "sonner";
import { ArrowLeft, UserPlus, Loader2, AlertTriangle, Info } from "lucide-react";
import { SettingsSection, SettingRow, Callout } from "@/components/ui/settings-section";
import { cn } from "@/lib/utils";
import { roleLabel } from "@/lib/roles";

/*
 * The backend role enum is super_admin | agency_owner | agency_user.
 *
 * This form previously offered "Admin" and "Member" and posted those strings
 * as `role`. Neither is a value the backend recognises, so any account created
 * here came out with an unusable role. The options below are the real enum.
 */
const ROLE_OPTIONS = [
  {
    value: "agency_owner",
    label: roleLabel("agency_owner"),
    hint: "Full control: can invite users, allocate credits and manage the API key.",
  },
  {
    value: "agency_user",
    label: roleLabel("agency_user"),
    hint: "Works leads and runs campaigns with the credits they are allocated.",
  },
];

export default function CreateAccountPage() {
  const api = useApi();
  const router = useRouter();
  const { role, isSuperAdmin } = useAuthStore();

  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [accountRole, setAccountRole] = useState("agency_user");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isAllowed = isSuperAdmin || role === "agency_owner";

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!firstName.trim() || !lastName.trim()) {
      setError("Enter both a first and last name."); return;
    }
    if (!/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email)) {
      setError("Enter a valid email address."); return;
    }
    if (password.length < 6) {
      setError("The password must be at least 6 characters."); return;
    }
    setError("");
    setSubmitting(true);

    try {
      const response = await api.post("/auth/register", {
        companyName, firstName, lastName, email, password, role: accountRole,
      });
      if (response.status !== 200) throw new Error("Failed to create account");
      toast.success("Account created");
      router.push("/dashboard");
    } catch (err) {
      // The old handler read error.response.data.message unguarded, so a network
      // failure (no `response` at all) threw a second time inside the catch and
      // surfaced nothing to the user.
      const message = err?.response?.data?.message || "Could not create the account.";
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  /*
   * The unauthorised case used to call router.push() straight from the render
   * body, which mutates the router while React is rendering — Next logs
   * "Cannot update a component while rendering a different component" and the
   * form flashes on screen before the redirect. It is now a plain rendered
   * state, consistent with the rest of the users area.
   */
  if (!isAllowed) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <p className="text-sm font-semibold text-foreground">Not authorized</p>
          <p className="text-xs text-muted-foreground mt-1">
            Only workspace owners can create accounts.
          </p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => router.push("/dashboard")}>
            Back to dashboard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 pb-16 max-w-3xl mx-auto">

      <div className="flex items-center gap-3 mb-6 animate-fadeInUp">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0"
          onClick={() => router.push("/dashboard")}
          aria-label="Back to dashboard"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Create account</h1>
          <p className="text-sm text-muted-foreground">
            Register a new sign-in and the company it belongs to.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">

        <SettingsSection
          id="details"
          title="Account details"
          description="The person who will sign in, and the company they represent."
          className="animate-fadeInUp"
        >
          <SettingRow
            label="First name"
            htmlFor="firstName"
            control={
              <Input
                id="firstName"
                className="w-64"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Jane"
              />
            }
          />
          <SettingRow
            label="Last name"
            htmlFor="lastName"
            control={
              <Input
                id="lastName"
                className="w-64"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Doe"
              />
            }
          />
          <SettingRow
            label="Company name"
            description="Optional. Shown on this account's dashboard."
            htmlFor="companyName"
            control={
              <Input
                id="companyName"
                className="w-64"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Acme Ltd"
              />
            }
          />
          <SettingRow
            label="Email address"
            description="They sign in with this address."
            htmlFor="email"
            control={
              <Input
                id="email"
                type="email"
                autoComplete="off"
                className="w-64 font-mono text-xs"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jane@acme.com"
              />
            }
          />
          <SettingRow
            label="Temporary password"
            description="At least 6 characters. Share it with them directly; they can change it from their account page."
            htmlFor="password"
            control={
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                className="w-64"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            }
          />
        </SettingsSection>

        <SettingsSection
          id="role"
          title="Role"
          description="What this account is allowed to do once it signs in."
          className="animate-fadeInUp"
        >
          {ROLE_OPTIONS.map((option) => {
            const selected = accountRole === option.value;
            return (
              <label
                key={option.value}
                htmlFor={`role-${option.value}`}
                className={cn(
                  "flex items-start gap-3 px-5 py-3.5 border-b border-hairline last:border-b-0 cursor-pointer transition-colors",
                  selected ? "bg-accent/60" : "hover:bg-accent/30"
                )}
              >
                <input
                  id={`role-${option.value}`}
                  type="radio"
                  name="accountRole"
                  value={option.value}
                  checked={selected}
                  onChange={(e) => setAccountRole(e.target.value)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary cursor-pointer"
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-none text-foreground">
                    {option.label}
                  </span>
                  <span className="block text-xs text-muted-foreground mt-1 leading-relaxed">
                    {option.hint}
                  </span>
                </span>
              </label>
            );
          })}
        </SettingsSection>

        <Callout icon={Info}>
          To add a teammate to <em>your</em> workspace, use{" "}
          <strong className="text-foreground">Users → Invite user</strong> instead — it also sets
          their rate per minute and their credit allocation.
        </Callout>

        {error && (
          <Callout tone="destructive" icon={AlertTriangle}>{error}</Callout>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => router.push("/dashboard")}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={submitting} className="gap-1.5">
            {submitting
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <UserPlus className="h-3.5 w-3.5" />}
            {submitting ? "Creating…" : "Create account"}
          </Button>
        </div>
      </form>
    </div>
  );
}
