"use client";
import { useForm } from "react-hook-form";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PhoneInput } from "@/components/ui/phone-input";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Loader2, AlertTriangle, PhoneCall, Check } from "lucide-react";

/*
 * Add a lead.
 *
 * This was one tall scrolling column of full-width inputs, opening on a
 * required "Voice Agent" dropdown — a routing decision asked before the
 * person's name. The rewrite groups the form the way someone actually thinks
 * about it: who is this, where did they come from, who deals with them.
 *
 * Two things it used to get factually wrong, both fixed here:
 *
 *   - Email was required. The Lead model does not require it, and a calling CRM
 *     is exactly where a phone-only lead is normal — a name and a number off a
 *     trade-show badge was rejected for want of an address nobody had.
 *   - Lead Source was a free-text box, but the field is an enum of twelve
 *     values. Typing "Facebook Ads" produced a lead the database would not
 *     accept. It is now a picker of the real values.
 *
 * The addition worth having is the duplicate check: the database enforces one
 * lead per number per voice agent with a unique index, so a repeat number used
 * to fail on submit after everything had been typed. It now warns while the
 * number is still being entered, and says who already owns it.
 */

/*
 * The stored enum, under the names these channels actually go by. Values must
 * match the Lead model exactly.
 *
 * An earlier pass wrote these conversationally — "Added by hand", "Somewhere
 * else" — which reads as amateur on a sales tool. Removing developer jargon
 * does not mean writing like a consumer app; a rep picking a source expects
 * "Manual entry" and "CSV import", the terms every other CRM uses.
 */
const LEAD_SOURCES = [
  { value: "manual",     label: "Manual entry" },
  { value: "csv",        label: "CSV import" },
  { value: "webhook",    label: "Web form" },
  { value: "facebook",   label: "Facebook Lead Ads" },
  { value: "google_ads", label: "Google Ads" },
  { value: "indiamart",  label: "IndiaMART" },
  { value: "justdial",   label: "JustDial" },
  { value: "hubspot",    label: "HubSpot" },
  { value: "salesforce", label: "Salesforce" },
  { value: "zoho",       label: "Zoho CRM" },
  { value: "api",        label: "API" },
  { value: "other",      label: "Other" },
];

/* Fields the calling machinery owns — never asked for on a create form. */
const SYSTEM_FIELDS = [
  "leadStage", "currentStatus", "finalOutcome", "callStatus", "callOutcome",
  "queueStatus", "subStage", "totalAttempts", "attempt", "attempts",
];

/* Contact details belong together at the top, whatever order the schema lists them in. */
const CONTACT_FIELDS = ["firstName", "lastName", "phone", "email"];

const AddLeadForm = ({ isOpen, onClose, onSubmit, selectedCategoryId, fieldSchema = [] }) => {
  const [phoneDialCode, setPhoneDialCode] = useState("+91");
  const [submitting, setSubmitting] = useState(false);
  const api = useApi();
  const { activeUserId, activeAgencyId } = useAuthStore();

  const buildDefaultValues = () => {
    const defaults = { category: selectedCategoryId || "", assignedTo: "", leadSource: "manual" };
    if (fieldSchema && fieldSchema.length > 0) {
      fieldSchema.forEach((f) => { defaults[f.fieldName] = ""; });
      defaults.leadSource = "manual";
    } else {
      Object.assign(defaults, {
        firstName: "", lastName: "", email: "", phone: "", city: "", country: "",
      });
    }
    return defaults;
  };

  const form = useForm({ defaultValues: buildDefaultValues(), mode: "onBlur" });

  useEffect(() => {
    if (isOpen) form.reset(buildDefaultValues());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategoryId, fieldSchema, isOpen]);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId],
    queryFn: async () => {
      try {
        return (await api.get("/category/get-categories")).data.categories || [];
      } catch {
        toast.error("Could not load your voice agents");
        return [];
      }
    },
    enabled: isOpen,
  });

  const { data: team = [] } = useQuery({
    queryKey: ["agencyUsers"],
    queryFn: async () => {
      try {
        return (await api.get("/api/agency/users")).data;
      } catch {
        return [];
      }
    },
    /*
     * The Human Agents page caches the raw `{ users: [...] }` object under this
     * same key, so whichever query populates the shared cache first decides the
     * shape everyone else reads. `select` normalises to an array HERE without
     * touching the cache, so this component always gets an array no matter who
     * fetched — that shared-cache shape clash was crashing Add Lead with
     * "team.map is not a function".
     */
    select: (d) => (Array.isArray(d) ? d : d?.users || []),
    enabled: isOpen,
    staleTime: 60_000,
  });

  const phone = form.watch("phone");
  const categoryId = selectedCategoryId || form.watch("category");

  /*
   * Duplicate lookup, debounced. Deliberately does not block submitting: the
   * server holds the real constraint, and a lookup that fails or races should
   * never stop someone entering a legitimate lead.
   */
  const [duplicate, setDuplicate] = useState(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const digits = String(phone || "").replace(/\D/g, "");
    if (digits.length < 7 || !isOpen) { setDuplicate(null); return; }

    let cancelled = false;
    setChecking(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/lead/get-leads", {
          params: { search: digits, limit: 3, ...(categoryId ? { category: categoryId } : {}) },
        });
        if (cancelled) return;
        const hit = (res.data?.leads || []).find(
          (l) => String(l.phone || "").replace(/\D/g, "").endsWith(digits.slice(-10))
        );
        setDuplicate(hit || null);
      } catch {
        if (!cancelled) setDuplicate(null);
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 450);

    return () => { cancelled = true; clearTimeout(t); };
  }, [phone, categoryId, isOpen]);

  const activeAgent = categories.find((c) => c._id === categoryId);

  const handleSubmit = async (data) => {
    setSubmitting(true);
    try {
      const digits = String(data.phone || "").replace(/\s+/g, "");
      const payload = {
        ...data,
        category: selectedCategoryId || data.category,
        phone: data.phone ? `${phoneDialCode}${digits}` : data.phone,
      };
      // "__none" is the placeholder value; Radix Select cannot hold an empty one.
      if (!payload.assignedTo || payload.assignedTo === "__none") delete payload.assignedTo;

      await onSubmit(payload);
      form.reset();
      onClose();
    } catch (error) {
      // Previously `toast.error(error.response)`, which rendered "[object Object]".
      toast.error(
        error?.response?.data?.message || error?.message || "Could not add lead"
      );
    } finally {
      setSubmitting(false);
    }
  };

  /* Schema-driven fields, split so contact details lead and the rest follow. */
  const schemaFields = useMemo(
    () => (fieldSchema || []).filter((f) => !SYSTEM_FIELDS.includes(f.fieldName)),
    [fieldSchema]
  );
  const contactSchema = schemaFields.filter((f) => CONTACT_FIELDS.includes(f.fieldName));
  const otherSchema = schemaFields.filter(
    (f) => !CONTACT_FIELDS.includes(f.fieldName) && f.fieldName !== "leadSource"
  );
  const usingSchema = schemaFields.length > 0;

  const renderSchemaField = (field) => {
    const { fieldName, fieldType } = field;
    const displayName = field.displayName || fieldName;
    const rules = {};
    if (field.isRequired) rules.required = `${displayName} is required`;
    if (fieldType === "email") {
      rules.pattern = {
        value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
        message: "Enter a valid email address",
      };
    }

    if (fieldType === "phone") {
      return (
        <FormField key={fieldName} control={form.control} name={fieldName} rules={rules}
          render={({ field: f }) => (
            <FormItem className="col-span-2">
              <FieldLabel required={field.isRequired}>{displayName}</FieldLabel>
              <FormControl>
                <PhoneInput
                  value={f.value}
                  onChange={f.onChange}
                  dialCode={phoneDialCode}
                  onDialCodeChange={(code) => { setPhoneDialCode(code); form.setValue("phoneDialCode", code); }}
                />
              </FormControl>
              <DuplicateNotice duplicate={duplicate} checking={checking} value={f.value} />
              <FormMessage />
            </FormItem>
          )} />
      );
    }

    if (fieldType === "select" && field.options?.length) {
      return (
        <FormField key={fieldName} control={form.control} name={fieldName} rules={rules}
          render={({ field: f }) => (
            <FormItem>
              <FieldLabel required={field.isRequired}>{displayName}</FieldLabel>
              <Select onValueChange={f.onChange} value={f.value || ""}>
                <FormControl>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select" /></SelectTrigger>
                </FormControl>
                <SelectContent>
                  {field.options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )} />
      );
    }

    return (
      <FormField key={fieldName} control={form.control} name={fieldName} rules={rules}
        render={({ field: f }) => (
          <FormItem>
            <FieldLabel required={field.isRequired}>{displayName}</FieldLabel>
            <FormControl>
              {fieldType === "boolean" ? (
                <div className="h-9 flex items-center">
                  <Switch checked={!!f.value} onCheckedChange={f.onChange} />
                </div>
              ) : (
                <Input {...f} className="h-9"
                  type={fieldType === "email" ? "email" : fieldType === "number" ? "number" : fieldType === "date" ? "date" : "text"} />
              )}
            </FormControl>
            <FormMessage />
          </FormItem>
        )} />
    );
  };

  return (
    <Dialog
      open={isOpen}
      modal
      onOpenChange={(open) => { if (!open) { form.reset(); form.clearErrors(); onClose(); } }}
    >
      <DialogContent className="max-w-2xl max-h-[92vh] p-0 flex flex-col gap-0">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-border flex-shrink-0">
          <DialogTitle className="text-lg font-bold">Add a lead</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            A phone number is the only requirement.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">

              {/* ── Who ─────────────────────────────────────────────────── */}
              <Section title="Contact details">
                <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                  {usingSchema ? (
                    contactSchema.map(renderSchemaField)
                  ) : (
                    <>
                      <FormField control={form.control} name="firstName"
                        rules={{ required: "First name is required" }}
                        render={({ field }) => (
                          <FormItem>
                            <FieldLabel required>First name</FieldLabel>
                            <FormControl><Input {...field} className="h-9" autoFocus placeholder="Priya" /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                      <FormField control={form.control} name="lastName"
                        render={({ field }) => (
                          <FormItem>
                            <FieldLabel>Last name</FieldLabel>
                            <FormControl><Input {...field} className="h-9" placeholder="Sharma" /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                      <FormField control={form.control} name="phone"
                        rules={{
                          required: "Phone number is required",
                          validate: (v) =>
                            String(v || "").replace(/\D/g, "").length >= 7 ||
                            "That number is too short",
                        }}
                        render={({ field }) => (
                          <FormItem className="col-span-2">
                            <FieldLabel required>Phone number</FieldLabel>
                            <FormControl>
                              <PhoneInput
                                value={field.value}
                                onChange={field.onChange}
                                dialCode={phoneDialCode}
                                onDialCodeChange={(code) => { setPhoneDialCode(code); form.setValue("phoneDialCode", code); }}
                              />
                            </FormControl>
                            <DuplicateNotice duplicate={duplicate} checking={checking} value={field.value} />
                            <FormMessage />
                          </FormItem>
                        )} />
                      {/*
                        Optional, matching the data model. It was required here
                        for no reason the database shares.
                      */}
                      <FormField control={form.control} name="email"
                        rules={{
                          pattern: {
                            value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                            message: "Enter a valid email address",
                          },
                        }}
                        render={({ field }) => (
                          <FormItem className="col-span-2">
                            <FieldLabel hint="Optional">Email</FieldLabel>
                            <FormControl><Input {...field} type="email" className="h-9" placeholder="priya@company.com" /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                    </>
                  )}
                </div>
              </Section>

              {/* ── Where from ──────────────────────────────────────────── */}
              <Section title="Source">
                <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                  <FormField control={form.control} name="leadSource"
                    render={({ field }) => (
                      <FormItem>
                        <FieldLabel>Lead source</FieldLabel>
                        <Select onValueChange={field.onChange} value={field.value || "manual"}>
                          <FormControl>
                            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {LEAD_SOURCES.map((s) => (
                              <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                  {usingSchema
                    ? otherSchema.map(renderSchemaField)
                    : (
                      <>
                        <FormField control={form.control} name="city"
                          render={({ field }) => (
                            <FormItem>
                              <FieldLabel>City</FieldLabel>
                              <FormControl><Input {...field} className="h-9" placeholder="Bengaluru" /></FormControl>
                            </FormItem>
                          )} />
                        <FormField control={form.control} name="country"
                          render={({ field }) => (
                            <FormItem>
                              <FieldLabel>Country</FieldLabel>
                              <FormControl><Input {...field} className="h-9" placeholder="India" /></FormControl>
                            </FormItem>
                          )} />
                      </>
                    )}
                </div>
              </Section>

              {/* ── Who handles it ──────────────────────────────────────── */}
              <Section title="Assignment">
                <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                  {!selectedCategoryId && (
                    <FormField control={form.control} name="category"
                      rules={{ required: "Select a voice agent" }}
                      render={({ field }) => (
                        <FormItem>
                          <FieldLabel required>Voice agent</FieldLabel>
                          <Select onValueChange={field.onChange} value={field.value || ""}>
                            <FormControl>
                              <SelectTrigger className="h-9"><SelectValue placeholder="Select a voice agent" /></SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {categories.map((c) => (
                                <SelectItem key={c._id} value={c._id}>{c.category}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />
                  )}

                  {/* Assigning here saves opening the lead again just to hand it over. */}
                  <FormField control={form.control} name="assignedTo"
                    render={({ field }) => (
                      <FormItem>
                        <FieldLabel hint="Optional">Assign to</FieldLabel>
                        <Select onValueChange={field.onChange} value={field.value || "__none"}>
                          <FormControl>
                            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="__none">Unassigned</SelectItem>
                            {team.map((u) => (
                              <SelectItem key={u._id} value={u._id}>
                                {[u.firstName, u.lastName].filter(Boolean).join(" ") || u.email}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                </div>
              </Section>
            </div>

            {/*
              States what pressing the button will actually cause, rather than
              leaving the person to find out from the leads table afterwards.
            */}
            <div className="px-6 py-3.5 border-t border-border flex-shrink-0 flex items-center justify-between gap-4 bg-muted/20">
              <p className="text-xs text-muted-foreground flex items-center gap-1.5 min-w-0">
                <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {activeAgent
                    ? <>Queued for <strong className="text-foreground font-medium">{activeAgent.category}</strong> to call</>
                    : "Select a voice agent to queue this lead for calling"}
                </span>
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={submitting}>
                  {submitting
                    ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Adding…</>
                    : "Add lead"}
                </Button>
              </div>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

// ── Building blocks ────────────────────────────────────────────────────────────

function Section({ title, children }) {
  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function FieldLabel({ children, required, hint }) {
  return (
    <FormLabel className="text-xs text-muted-foreground font-normal flex items-center gap-1.5">
      {children}
      {required && <span className="text-destructive">*</span>}
      {hint && <span className="text-muted-foreground/60">· {hint}</span>}
    </FormLabel>
  );
}

/**
 * Warns about a number already on file.
 *
 * Advisory, not blocking — the same person legitimately appears twice across
 * different voice agents, and the database is the thing that actually enforces
 * uniqueness. The point is to say so before the form is submitted rather than
 * after.
 */
function DuplicateNotice({ duplicate, checking, value }) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 7) return null;

  if (checking) {
    return (
      <p className="text-xs text-muted-foreground flex items-center gap-1.5 pt-0.5">
        <Loader2 className="h-3 w-3 animate-spin" />
        Checking for duplicates…
      </p>
    );
  }

  if (!duplicate) {
    return (
      <p className="text-xs text-muted-foreground flex items-center gap-1.5 pt-0.5">
        <Check className="h-3 w-3" />
        No duplicate found.
      </p>
    );
  }

  const name = [duplicate.firstName, duplicate.lastName].filter(Boolean).join(" ") || "An existing lead";
  const owner = duplicate.assignedTo && typeof duplicate.assignedTo === "object"
    ? [duplicate.assignedTo.firstName, duplicate.assignedTo.lastName].filter(Boolean).join(" ")
      || duplicate.assignedTo.email
    : null;

  return (
    <div className={cn(
      "flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 mt-1"
    )}>
      <AlertTriangle className="h-3.5 w-3.5 text-warning shrink-0 mt-0.5" />
      <p className="text-xs text-foreground leading-relaxed">
        <strong className="font-medium">{name}</strong> already has this number
        {owner ? <> — assigned to {owner}</> : <> and is unassigned</>}.
        {" "}
        <span className="text-muted-foreground">
          Duplicates are rejected for the same voice agent.
        </span>
      </p>
    </div>
  );
}

export default AddLeadForm;
