"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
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
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FlaskConical,
  Loader2,
  MoreVertical,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ScrollText,
  Shield,
  Trash2,
  Webhook,
  XCircle,
} from "lucide-react";
import SyncLogViewer from "@/components/lead-sources/SyncLogViewer";

// ─── Small helpers ────────────────────────────────────────────────────────────

function useCopy() {
  const [copied, setCopied] = useState(null);
  const copy = (text, key) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    });
  };
  return { copy, copied };
}

function CopyButton({ text, id, copy, copied, className = "" }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={`h-7 w-7 shrink-0 ${className}`}
      onClick={() => copy(text, id)}
    >
      {copied === id ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-success" />
      ) : (
        <Copy className="w-3.5 h-3.5 text-muted-foreground" />
      )}
    </Button>
  );
}

function SyncStatusBadge({ status }) {
  if (!status) return null;
  const map = {
    success: { label: "Success", cls: "text-success border-success/30 bg-success/10" },
    partial: { label: "Partial", cls: "text-warning border-warning/30 bg-warning/10" },
    failed: { label: "Failed", cls: "text-destructive border-destructive/30 bg-destructive/10" },
    completed_with_errors: { label: "Partial", cls: "text-warning border-warning/30 bg-warning/10" },
  };
  const s = map[status] || { label: status, cls: "" };
  return (
    <Badge variant="outline" className={`text-xs ${s.cls}`}>
      {s.label}
    </Badge>
  );
}

// ─── Payload format options ───────────────────────────────────────────────────

const PAYLOAD_FORMATS = [
  {
    value: "flat",
    label: "Single lead",
    sublabel: "Most common",
    description: "Your tool sends one lead per request, directly in the body.",
    usedBy: "IndiaMart, JustDial, Google Forms",
    needsPath: false,
  },
  {
    value: "nested",
    label: "Lead inside a wrapper",
    sublabel: "",
    description: 'Your tool wraps the lead under a key like "data" or "lead".',
    usedBy: "Zapier, Make (Integromat), custom webhooks",
    needsPath: true,
    pathPlaceholder: "data",
    pathHint: 'Type the key name — e.g. "data" if the lead is at { "data": { ... } }',
  },
  {
    value: "array",
    label: "Multiple leads at once",
    sublabel: "",
    description: "Your tool sends several leads in one request inside a list.",
    usedBy: "Bulk exports, nightly batch jobs",
    needsPath: true,
    pathPlaceholder: "leads",
    pathHint: 'Type the key name — e.g. "leads" if the list is at { "leads": [ ... ] }',
  },
];

// ─── Sample JSON generator ────────────────────────────────────────────────────

const FIELD_TYPE_EXAMPLES = {
  text: "Sample text",
  email: "john@example.com",
  phone: "9876543210",
  number: 42,
  date: "2025-01-15",
  datetime: "2025-01-15T10:30:00",
  boolean: true,
  textarea: "Some notes here",
  select: (f) => f.options?.[0] ?? "option1",
  multiselect: (f) => [f.options?.[0] ?? "option1"],
  greet: "Hello",
};

function buildSampleLead(fields = []) {
  const obj = {};
  for (const f of fields) {
    if (!f.isVisible) continue;
    const val = FIELD_TYPE_EXAMPLES[f.fieldType];
    obj[f.fieldName] = typeof val === "function" ? val(f) : (val ?? "value");
  }
  return obj;
}

function buildSampleJson(fields, payloadFormat, dataPath) {
  const lead = buildSampleLead(fields);
  if (payloadFormat === "flat") return JSON.stringify(lead, null, 2);
  const path = dataPath?.trim() || (payloadFormat === "array" ? "leads" : "data");
  if (payloadFormat === "nested") {
    return JSON.stringify({ event: "new_lead", [path]: lead }, null, 2);
  }
  // array
  const lead2 = {};
  for (const k of Object.keys(lead)) lead2[k] = lead[k]; // shallow clone for second entry
  return JSON.stringify({ [path]: [lead, lead2] }, null, 2);
}

// ─── Create dialog ────────────────────────────────────────────────────────────

function CreateWebhookDialog({ open, onOpenChange, categories, onSuccess }) {
  const api = useApi();
  const { copy, copied } = useCopy();
  const [form, setForm] = useState({ name: "", categoryId: "", payloadFormat: "flat", dataPath: "" });
  const [saving, setSaving] = useState(false);

  const selectedFormat = PAYLOAD_FORMATS.find((f) => f.value === form.payloadFormat);

  // Fetch schema when a category is chosen
  const { data: schemaData, isLoading: schemaLoading } = useQuery({
    queryKey: ["field-schema", form.categoryId],
    queryFn: async () => {
      const res = await api.get(`/api/field-schema/category/${form.categoryId}`);
      return res.data;
    },
    enabled: !!form.categoryId,
    staleTime: 60_000,
  });

  // Exclude system-managed fields — these are set internally and should not be sent by external tools
  const SYSTEM_FIELDS = new Set(["leadStage", "currentStatus", "finalOutcome", "attempt"]);
  const schemaFields = (schemaData?.schema || []).filter(
    (f) => f.isVisible !== false && !SYSTEM_FIELDS.has(f.fieldName)
  );
  const requiredFields = schemaFields.filter((f) => f.isRequired);
  const optionalFields = schemaFields.filter((f) => !f.isRequired);
  const sampleJson = schemaFields.length > 0
    ? buildSampleJson(schemaFields, form.payloadFormat, form.dataPath)
    : null;

  const handleCreate = async () => {
    if (!form.categoryId) { toast.error("Please select a voice agent"); return; }
    if (selectedFormat?.needsPath && !form.dataPath.trim()) {
      toast.error("Please enter the data path for this format");
      return;
    }
    setSaving(true);
    try {
      const res = await api.post("/api/lead-sources/webhook/create", {
        name: form.name || undefined,
        categoryId: form.categoryId,
        payloadFormat: form.payloadFormat,
        dataPath: form.dataPath.trim() || undefined,
      });
      onSuccess(res.data);
      onOpenChange(false);
      setForm({ name: "", categoryId: "", payloadFormat: "flat", dataPath: "" });
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to create webhook");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create Webhook Endpoint</DialogTitle>
          <DialogDescription>
            We'll generate a unique URL. Paste it into IndiaMart, JustDial, Zapier, or any
            other tool — and leads will flow in automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-2">

          {/* Step 1 — Name */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepBadge n={1} />
              <Label className="font-medium">Name this webhook</Label>
            </div>
            <Input
              placeholder="e.g. IndiaMart Leads, JustDial, Zapier"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="ml-7"
            />
            <p className="text-xs text-muted-foreground ml-7">
              Helps you identify which source this URL belongs to.
            </p>
          </div>

          {/* Step 2 — Voice Agent + live schema */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepBadge n={2} />
              <Label className="font-medium">
                Where should leads go? <span className="text-destructive">*</span>
              </Label>
            </div>
            <div className="ml-7 space-y-3">
              <Select
                value={form.categoryId}
                onValueChange={(v) => setForm((f) => ({ ...f, categoryId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose a voice agent…" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c._id} value={c._id}>
                      {c.category || c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Schema preview — appears after category is picked */}
              {form.categoryId && (
                <div className="rounded-lg border bg-muted/20 overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/40">
                    <p className="text-xs font-semibold text-foreground">
                      Fields your tool must send
                    </p>
                    {schemaData?.useDefault && (
                      <Badge variant="outline" className="text-xs text-muted-foreground">
                        Default schema
                      </Badge>
                    )}
                    {schemaLoading && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                    )}
                  </div>

                  {!schemaLoading && schemaFields.length > 0 && (
                    <div className="divide-y">
                      {/* Required */}
                      {requiredFields.length > 0 && (
                        <div className="px-3 py-2 space-y-1.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-destructive">
                            Required
                          </p>
                          {requiredFields.map((f) => (
                            <SchemaFieldRow key={f.fieldName} field={f} />
                          ))}
                        </div>
                      )}
                      {/* Optional */}
                      {optionalFields.length > 0 && (
                        <div className="px-3 py-2 space-y-1.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Optional
                          </p>
                          {optionalFields.map((f) => (
                            <SchemaFieldRow key={f.fieldName} field={f} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Step 3 — Payload format */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepBadge n={3} />
              <div>
                <Label className="font-medium">How does your tool send the data?</Label>
                <p className="text-xs text-muted-foreground">
                  Not sure? Pick "Single lead" — it works for most tools.
                </p>
              </div>
            </div>

            <div className="ml-7 grid gap-2">
              {PAYLOAD_FORMATS.map((fmt) => {
                const active = form.payloadFormat === fmt.value;
                return (
                  <button
                    key={fmt.value}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, payloadFormat: fmt.value, dataPath: "" }))}
                    className={`w-full text-left rounded-lg border-2 p-3 transition-all ${
                      active
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-muted-foreground/40 hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`text-sm font-semibold ${active ? "text-primary" : ""}`}>
                            {fmt.label}
                          </span>
                          {fmt.sublabel && (
                            <Badge variant="secondary" className="text-xs py-0 px-1.5">
                              {fmt.sublabel}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{fmt.description}</p>
                        <p className="text-xs text-muted-foreground/60 mt-0.5">
                          Used by: {fmt.usedBy}
                        </p>
                      </div>
                      <div className={`w-4 h-4 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center ${
                        active ? "border-primary bg-primary" : "border-muted-foreground/40"
                      }`}>
                        {active && <div className="w-1.5 h-1.5 rounded-full bg-primary-foreground" />}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Data path input for nested / array */}
            {selectedFormat?.needsPath && (
              <div className="ml-7 rounded-lg border border-border bg-muted/40 p-3 space-y-2">
                <p className="text-xs font-medium text-foreground">
                  Which key holds the lead data?
                </p>
                <Input
                  placeholder={selectedFormat.pathPlaceholder}
                  value={form.dataPath}
                  onChange={(e) => setForm((f) => ({ ...f, dataPath: e.target.value }))}
                  className="bg-background h-8 text-sm"
                />
                <p className="text-xs text-muted-foreground">{selectedFormat.pathHint}</p>
              </div>
            )}
          </div>

          {/* Live sample payload — shown once category + format are chosen */}
          {form.categoryId && sampleJson && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <StepBadge n={4} />
                <div>
                  <Label className="font-medium">Your tool should POST exactly this</Label>
                  <p className="text-xs text-muted-foreground">
                    This is generated from your category's field schema. Copy it into your tool.
                  </p>
                </div>
              </div>
              <div className="ml-7 rounded-lg border overflow-hidden">
                <div className="flex items-center justify-between px-3 py-1.5 bg-muted/50 border-b">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Sample JSON payload
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs gap-1"
                    onClick={() => copy(sampleJson, "sample")}
                  >
                    {copied === "sample" ? (
                      <><CheckCircle2 className="w-3 h-3 text-success" /> Copied</>
                    ) : (
                      <><Copy className="w-3 h-3" /> Copy</>
                    )}
                  </Button>
                </div>
                <pre className="text-[11px] leading-relaxed font-mono px-4 py-3 bg-muted text-foreground overflow-x-auto max-h-52">
                  {sampleJson}
                </pre>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleCreate} disabled={saving}>
            {saving
              ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
              : <Webhook className="w-4 h-4 mr-2" />}
            Generate Webhook URL
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Schema field row ─────────────────────────────────────────────────────────

const FIELD_TYPE_BADGE = "bg-muted text-muted-foreground border-border";

function SchemaFieldRow({ field }) {
  const typeCls = FIELD_TYPE_BADGE;
  const exampleVal = FIELD_TYPE_EXAMPLES[field.fieldType];
  const example = typeof exampleVal === "function" ? exampleVal(field) : exampleVal;

  return (
    <div className="flex items-center gap-2 py-0.5">
      {/* Field name — what to send as the JSON key */}
      <code className="text-xs font-mono font-semibold text-foreground min-w-[120px] shrink-0">
        {field.fieldName}
      </code>
      {/* Type badge */}
      <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0 ${typeCls}`}>
        {field.fieldType}
      </span>
      {/* Display name */}
      <span className="text-xs text-muted-foreground truncate flex-1">
        {field.displayName}
      </span>
      {/* Example value */}
      <code className="text-[10px] text-muted-foreground/70 shrink-0 hidden sm:block">
        e.g. {JSON.stringify(example)}
      </code>
    </div>
  );
}

// ─── Signing instructions ─────────────────────────────────────────────────────

const SIGNING_TABS = [
  {
    id: "nodejs",
    label: "Node.js",
    code: (url) => `const crypto = require("crypto");

const secret = "YOUR_WEBHOOK_SECRET";
const body = JSON.stringify({ firstName: "John", phone: "9876543210" });

const sig = "sha256=" + crypto
  .createHmac("sha256", secret)
  .update(body)
  .digest("hex");

fetch("${url}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Webhook-Signature": sig,
  },
  body,
});`,
  },
  {
    id: "python",
    label: "Python",
    code: (url) => `import hmac, hashlib, json, requests

secret = b"YOUR_WEBHOOK_SECRET"
body = json.dumps({"firstName": "John", "phone": "9876543210"})

sig = "sha256=" + hmac.new(secret, body.encode(), hashlib.sha256).hexdigest()

requests.post(
    "${url}",
    headers={"Content-Type": "application/json", "X-Webhook-Signature": sig},
    data=body,
)`,
  },
  {
    id: "curl",
    label: "cURL",
    code: (url) => `SECRET="YOUR_WEBHOOK_SECRET"
BODY='{"firstName":"John","phone":"9876543210"}'

curl -X POST "${url}" \\
  -H "Content-Type: application/json" \\
  -H "X-Webhook-Signature: sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $2}')" \\
  -d "$BODY"`,
  },
];

function SigningInstructions({ url }) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("nodejs");
  const { copy, copied } = useCopy();
  const active = SIGNING_TABS.find((t) => t.id === activeTab);
  const code = active?.code(url) ?? "";

  return (
    <div className="border rounded-lg overflow-hidden">
      <button
        type="button"
        className="w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-muted/50 transition-colors"
        onClick={() => setOpen((v) => !v)}
      >
        <div className="flex items-center gap-2 text-xs font-medium">
          <Code2 className="w-3.5 h-3.5 text-muted-foreground" />
          How to sign requests
          <span className="text-muted-foreground font-normal">— share with your developer</span>
        </div>
        <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t px-3 pb-3 pt-2 space-y-2 bg-muted/20">
          <p className="text-xs text-muted-foreground">
            The <strong>secret</strong> is the signing key — never send it as the header directly.
            Compute <code className="bg-muted px-1 rounded text-[11px]">HMAC-SHA256(requestBody, secret)</code> and send the result in <code className="bg-muted px-1 rounded text-[11px]">X-Webhook-Signature</code>.
          </p>

          {/* Tab bar */}
          <div className="flex gap-1">
            {SIGNING_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`text-xs px-2.5 py-1 rounded-md font-medium transition-colors ${
                  activeTab === t.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/80"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Code block */}
          <div className="relative rounded-md overflow-hidden border">
            <pre className="bg-muted text-foreground text-[11px] leading-relaxed p-3 overflow-x-auto whitespace-pre">
              {code}
            </pre>
            <button
              type="button"
              onClick={() => copy(code, "sigcode")}
              className="absolute top-2 right-2 bg-card hover:bg-accent text-muted-foreground rounded p-1 transition-colors"
            >
              {copied === "sigcode"
                ? <Check className="w-3 h-3 text-success" />
                : <Copy className="w-3 h-3" />}
            </button>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Replace <code className="bg-muted px-1 rounded">YOUR_WEBHOOK_SECRET</code> with the secret shown when you created or rotated this endpoint.
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Step badge ───────────────────────────────────────────────────────────────

function StepBadge({ n }) {
  return (
    <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs font-bold shrink-0">
      {n}
    </span>
  );
}

// ─── Created dialog (shows the URL + secret once) ────────────────────────────

function CreatedDialog({ open, onOpenChange, data }) {
  const { copy, copied } = useCopy();
  const [showSecret, setShowSecret] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);

  if (!data) return null;

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(data.webhookUrl).then(() => {
      setUrlCopied(true);
      setTimeout(() => setUrlCopied(false), 2500);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogTitle className="sr-only">Your webhook is ready</DialogTitle>
        {/* Success banner */}
        <div className="flex flex-col items-center py-5 gap-2 border-b">
          <div className="w-12 h-12 rounded-full bg-success/10 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-success" />
          </div>
          <h2 className="text-lg font-semibold">Your webhook is ready!</h2>
          <p className="text-sm text-muted-foreground text-center max-w-sm">
            Copy the URL and paste it into your tool. Save the secret somewhere safe — we won't show it again.
          </p>
        </div>

        <div className="space-y-4 py-3">
          {/* Webhook URL */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Webhook URL
              </Label>
              <span className="text-xs text-muted-foreground">Paste this into your tool</span>
            </div>
            <div className="flex items-stretch gap-0 rounded-lg overflow-hidden border">
              <div className="flex-1 bg-muted px-3 py-2.5 overflow-hidden">
                <code className="text-xs break-all leading-relaxed">{data.webhookUrl}</code>
              </div>
              <button
                type="button"
                onClick={handleCopyUrl}
                className={`shrink-0 px-4 flex flex-col items-center justify-center gap-0.5 text-xs font-medium border-l transition-colors ${
                  urlCopied
                    ? "bg-success/10 text-success border-success/20"
                    : "bg-card hover:bg-accent text-muted-foreground"
                }`}
              >
                {urlCopied ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* HMAC Secret */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Signing Secret
              </Label>
              <Badge variant="outline" className="text-xs text-warning border-warning/30 bg-warning/10">
                Shown once — save it now
              </Badge>
            </div>
            <div className="flex items-stretch gap-0 rounded-lg overflow-hidden border border-warning/30">
              <div className="flex-1 bg-warning/10 px-3 py-2.5 font-mono overflow-hidden">
                <code className="text-xs break-all">
                  {showSecret ? data.webhookSecret : "•".repeat(40)}
                </code>
              </div>
              <div className="flex shrink-0 border-l border-warning/30">
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="px-3 hover:bg-warning/10 text-muted-foreground transition-colors"
                  title={showSecret ? "Hide" : "Reveal"}
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => copy(data.webhookSecret, "secret")}
                  className="px-3 hover:bg-warning/10 border-l border-warning/30 text-muted-foreground transition-colors"
                  title="Copy secret"
                >
                  {copied === "secret" ? (
                    <CheckCircle2 className="w-4 h-4 text-success" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Optional but recommended — your tool uses this to sign requests so we know they're genuine.
              You can skip it if your tool doesn't support signatures.
            </p>
          </div>

          {/* What's next */}
          <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
            <p className="text-xs font-semibold text-foreground">Next steps</p>
            <ol className="space-y-1.5 text-xs text-muted-foreground list-none">
              <li className="flex items-start gap-2">
                <span className="mt-0.5 w-4 h-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold shrink-0">1</span>
                Paste the webhook URL into your tool (IndiaMart, JustDial, Zapier, etc.)
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 w-4 h-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold shrink-0">2</span>
                Optionally configure the signing secret in your tool for security
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 w-4 h-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold shrink-0">3</span>
                Send a test lead — use the "Test Payload" option on the endpoint card to verify the mapping
              </li>
            </ol>
          </div>
        </div>

        <DialogFooter>
          <Button className="w-full" onClick={() => onOpenChange(false)}>
            <Check className="w-4 h-4 mr-2" />
            Done — I've saved my secret
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Test dialog ──────────────────────────────────────────────────────────────

const SYSTEM_FIELDS_SET = new Set(["leadStage", "currentStatus", "finalOutcome", "attempt"]);

function TestDialog({ open, onOpenChange, endpoint }) {
  const api = useApi();
  const { copy, copied } = useCopy();
  const [payload, setPayload] = useState("");
  const [result, setResult] = useState(null);
  const [testing, setTesting] = useState(false);

  // Fetch the category schema so we can auto-generate the payload
  const { data: schemaData, isLoading: schemaLoading } = useQuery({
    queryKey: ["field-schema", endpoint?.categoryId],
    queryFn: async () => {
      const res = await api.get(`/api/field-schema/category/${endpoint.categoryId}`);
      return res.data;
    },
    enabled: !!endpoint?.categoryId,
    staleTime: 60_000,
  });

  // Build the sample JSON once the schema loads — pre-populate the textarea
  const schemaFields = (schemaData?.schema || []).filter(
    (f) => f.isVisible !== false && !SYSTEM_FIELDS_SET.has(f.fieldName)
  );

  // Initialise payload from schema (once, when it first loads)
  React.useEffect(() => {
    if (schemaFields.length > 0 && !payload) {
      const { payloadFormat, dataPath } = endpoint?.fieldMapping || {};
      setPayload(buildSampleJson(schemaFields, payloadFormat || "flat", dataPath || ""));
    }
  }, [schemaFields.length]);

  // Reset when dialog closes
  React.useEffect(() => {
    if (!open) { setPayload(""); setResult(null); }
  }, [open]);

  const handleTest = async () => {
    let parsed;
    try { parsed = JSON.parse(payload); }
    catch { toast.error("Invalid JSON — check for missing quotes or commas"); return; }

    setTesting(true);
    setResult(null);
    try {
      const res = await api.post(
        `/api/lead-sources/webhook/${endpoint._id}/test`,
        { samplePayload: parsed }
      );
      setResult(res.data);
      // Show success toast — only warn if there are actual ⚠️ warnings
      const warnings = (res.data.notes || []).filter(n => n.startsWith('⚠'));
      if (res.data.valid) {
        if (warnings.length === 0) {
          toast.success(`Mapping looks good — ${res.data.leadsExtracted} lead(s) extracted successfully`);
        } else {
          toast.warning(`${res.data.leadsExtracted} lead(s) extracted, but ${warnings.length} field warning(s) found`);
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Test failed");
    } finally {
      setTesting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Test Webhook — Dry Run</DialogTitle>
          <DialogDescription>
            This sends your payload through the mapping pipeline and shows the result.
            No lead is created.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Payload editor */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Payload to test
              </Label>
              {schemaLoading && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Loader2 className="w-3 h-3 animate-spin" /> Loading schema…
                </span>
              )}
              {payload && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs gap-1"
                  onClick={() => copy(payload, "testpayload")}
                >
                  {copied === "testpayload"
                    ? <><CheckCircle2 className="w-3 h-3 text-success" /> Copied</>
                    : <><Copy className="w-3 h-3" /> Copy</>}
                </Button>
              )}
            </div>
            <div className="rounded-lg border overflow-hidden">
              <Textarea
                className="font-mono text-xs min-h-36 resize-y rounded-none border-0 focus-visible:ring-0 bg-muted text-foreground placeholder:text-muted-foreground"
                placeholder={schemaLoading ? "Loading fields…" : "Paste your JSON here"}
                value={payload}
                onChange={(e) => { setPayload(e.target.value); setResult(null); }}
                spellCheck={false}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Pre-filled from your category's field schema. Edit any values you like.
            </p>
          </div>

          {/* Result */}
          {result && (
            <div className={`rounded-lg border overflow-hidden text-xs ${
              result.valid ? "border-success/30" : "border-destructive/30"
            }`}>
              {/* Header */}
              <div className={`flex items-center gap-2 px-3 py-2 font-medium ${
                result.valid ? "bg-success/10 text-success border-b border-success/20" : "bg-destructive/10 text-destructive"
              }`}>
                {result.valid
                  ? <><CheckCircle2 className="w-4 h-4" /> {result.leadsExtracted} lead(s) extracted — mapping looks good</>
                  : <><XCircle className="w-4 h-4" /> {result.error}</>
                }
              </div>

              {result.valid && (
                <div className="p-3 space-y-3 bg-card">
                  {/* Field mapping table */}
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                      How fields were mapped
                    </p>
                    <div className="rounded-md border divide-y text-xs overflow-hidden">
                      {Object.entries(result.mappedResult).map(([crmField, value]) => (
                        <div key={crmField} className="flex items-center px-3 py-1.5 gap-3">
                          <code className="font-semibold text-foreground min-w-[100px] shrink-0">{crmField}</code>
                          <span className="text-muted-foreground">←</span>
                          <code className="text-primary truncate">{JSON.stringify(value)}</code>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Notes: info vs warnings */}
                  {result.notes?.length > 0 && (
                    <div className="space-y-1">
                      {result.notes.map((n, i) => {
                        const isInfo = n.startsWith('ℹ');
                        return (
                          <div
                            key={i}
                            className={`flex items-start gap-1.5 rounded px-2.5 py-1.5 text-xs border ${
                              isInfo
                                ? 'text-info bg-info/10 border-info/20'
                                : 'text-warning bg-warning/10 border-warning/20'
                            }`}
                          >
                            <span className="shrink-0 mt-0.5">{isInfo ? 'ℹ️' : '⚠️'}</span>
                            <span>{n.replace(/^[ℹ️⚠️\s]+/, '')}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={handleTest} disabled={testing || !payload.trim()}>
            {testing
              ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
              : <FlaskConical className="w-4 h-4 mr-2" />}
            Run Test
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Secret dialog (after regeneration) ──────────────────────────────────────

function NewSecretDialog({ open, onOpenChange, secret }) {
  const { copy, copied } = useCopy();
  const [showSecret, setShowSecret] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New HMAC Secret</DialogTitle>
          <DialogDescription>Copy it now — it will not be shown again.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5 py-2">
          <div className="flex items-center gap-1 bg-muted rounded-md px-3 py-2">
            <code className="text-xs flex-1 break-all font-mono">
              {showSecret ? secret : "•".repeat(32)}
            </code>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0"
              onClick={() => setShowSecret((v) => !v)}
            >
              {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </Button>
            <CopyButton text={secret} id="newsecret" copy={copy} copied={copied} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function WebhookDashboard() {
  const router = useRouter();
  const api = useApi();
  const queryClient = useQueryClient();
  const { token } = useAuthStore();
  const { copy, copied } = useCopy();

  const [showCreate, setShowCreate] = useState(false);
  const [createdData, setCreatedData] = useState(null);
  const [showCreated, setShowCreated] = useState(false);
  const [deleteId, setDeleteId] = useState(null);
  const [logsConfig, setLogsConfig] = useState(null);
  const [logsPage, setLogsPage] = useState(1);
  const [testEndpoint, setTestEndpoint] = useState(null);
  const [newSecret, setNewSecret] = useState(null);
  const [showNewSecret, setShowNewSecret] = useState(false);

  // ── Queries ──────────────────────────────────────────────────────────────────

  const { data: statusData, isLoading: statusLoading } = useQuery({
    queryKey: ["webhook-status"],
    queryFn: async () => {
      const res = await api.get("/api/lead-sources/webhook/status");
      return res.data;
    },
    enabled: !!token,
  });

  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const res = await api.get("/category/get-categories");
      return res.data;
    },
    enabled: !!token,
  });

  const { data: logsData, isLoading: logsLoading } = useQuery({
    queryKey: ["webhook-logs", logsConfig?._id, logsPage],
    queryFn: async () => {
      const res = await api.get(
        `/api/lead-sources/webhook/${logsConfig._id}/logs?page=${logsPage}`
      );
      return res.data;
    },
    enabled: !!logsConfig?._id,
  });

  const endpoints = statusData?.endpoints || [];
  const categories = categoriesData?.categories || categoriesData || [];

  // ── Mutations ─────────────────────────────────────────────────────────────────

  const toggleMutation = useMutation({
    mutationFn: (syncConfigId) =>
      api.post(`/api/lead-sources/webhook/${syncConfigId}/toggle`),
    onSuccess: (res) => {
      queryClient.refetchQueries({ queryKey: ["webhook-status"] });
      toast.success(res.data.isActive ? "Webhook resumed — leads will be accepted" : "Webhook paused — leads will be rejected");
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Toggle failed");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (syncConfigId) =>
      api.delete(`/api/lead-sources/webhook/${syncConfigId}`),
    onSuccess: () => {
      queryClient.refetchQueries({ queryKey: ["webhook-status"] });
      toast.success("Webhook deleted");
      setDeleteId(null);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Delete failed");
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: ({ syncConfigId, data }) =>
      api.put(`/api/lead-sources/webhook/${syncConfigId}/update`, data),
    onSuccess: () => {
      queryClient.refetchQueries({ queryKey: ["webhook-status"] });
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Update failed");
    },
  });

  const regenerateMutation = useMutation({
    mutationFn: (syncConfigId) =>
      api.post(`/api/lead-sources/webhook/${syncConfigId}/regenerate-secret`),
    onSuccess: (res) => {
      setNewSecret(res.data.webhookSecret);
      setShowNewSecret(true);
      toast.success("Secret regenerated");
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Regenerate failed");
    },
  });

  // ── Handlers ─────────────────────────────────────────────────────────────────

  const handleCreated = (data) => {
    queryClient.invalidateQueries({ queryKey: ["webhook-status"] });
    setCreatedData(data);
    setShowCreated(true);
    toast.success("Webhook created");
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
            <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-foreground/90">
              <Webhook className="w-5 h-5 text-background" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Custom Webhooks</h1>
              <p className="text-xs text-muted-foreground">
                Receive leads from any third-party system via POST requests
              </p>
            </div>
          </div>
        </div>

        <Button size="sm" onClick={() => setShowCreate(true)}>
          <Plus className="w-4 h-4 mr-1" />
          New Webhook
        </Button>
      </div>

      {/* Stats */}
      {endpoints.length > 0 && (
        <div className="grid grid-cols-3 gap-4">
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">Endpoints</p>
              <p className="text-2xl font-bold mt-1">{endpoints.length}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">Total Ingested</p>
              <p className="text-2xl font-bold mt-1">
                {endpoints
                  .reduce((sum, e) => sum + (e.totalLeadsSynced || 0), 0)
                  .toLocaleString()}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">Active</p>
              <p className="text-2xl font-bold mt-1">
                {endpoints.filter((e) => e.isActive).length}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Empty state */}
      {endpoints.length === 0 && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="w-16 h-16 rounded-2xl bg-foreground/90 flex items-center justify-center">
              <Webhook className="w-8 h-8 text-background" />
            </div>
            <div className="text-center">
              <h2 className="text-lg font-semibold">No webhook endpoints yet</h2>
              <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                Create a webhook URL and paste it into IndiaMart, JustDial, Zapier, or any
                third-party tool that supports webhooks.
              </p>
            </div>
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Create First Webhook
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Endpoint cards */}
      {endpoints.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold">Endpoints</h2>
          {endpoints.map((ep) => (
            <Card key={ep._id} className={!ep.isActive ? "opacity-60" : ""}>
              <CardContent className="pt-4 space-y-3">
                {/* Top row */}
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{ep.name}</span>
                      <Badge
                        variant="outline"
                        className={
                          ep.isActive
                            ? "text-success border-success/30 bg-success/10 text-xs"
                            : "text-muted-foreground border-border text-xs"
                        }
                      >
                        {ep.isActive ? "Active" : "Paused"}
                      </Badge>
                      <SyncStatusBadge status={ep.lastSyncStatus} />
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Voice Agent: <span className="font-medium">{getCategoryName(ep.categoryId)}</span>
                      {ep.fieldMapping?.payloadFormat && ep.fieldMapping.payloadFormat !== "flat" && (
                        <> &middot; Format: <span className="font-medium">{ep.fieldMapping.payloadFormat}</span></>
                      )}
                    </p>
                    <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                      <span>{ep.totalLeadsSynced || 0} ingested</span>
                      <span>{ep.totalLeadsSkipped || 0} duplicates</span>
                      <span>{ep.totalLeadsFailed || 0} failed</span>
                      {ep.lastSyncAt && (
                        <span>Last: {new Date(ep.lastSyncAt).toLocaleString()}</span>
                      )}
                    </div>
                    {ep.lastError?.message && ep.lastSyncStatus === "failed" && (
                      <p className="text-xs text-destructive mt-1 truncate">
                        Error: {ep.lastError.message}
                      </p>
                    )}
                  </div>

                  {/* Actions menu */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                        <MoreVertical className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => {
                          setLogsConfig(ep);
                          setLogsPage(1);
                        }}
                      >
                        <ScrollText className="w-4 h-4 mr-2" />
                        View Logs
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setTestEndpoint(ep)}>
                        <FlaskConical className="w-4 h-4 mr-2" />
                        Test Payload
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => toggleMutation.mutate(ep._id)}
                        disabled={toggleMutation.isPending}
                      >
                        {toggleMutation.isPending ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            {ep.isActive ? "Pausing…" : "Resuming…"}
                          </>
                        ) : ep.isActive ? (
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
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => regenerateMutation.mutate(ep._id)}
                        disabled={regenerateMutation.isPending}
                      >
                        <RefreshCw className="w-4 h-4 mr-2" />
                        Regenerate Secret
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-destructive"
                        onClick={() => setDeleteId(ep._id)}
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <Separator />

                {/* Webhook URL row */}
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    Webhook URL
                  </p>
                  <div className="flex items-center gap-1 bg-muted rounded-md px-3 py-1.5">
                    <code className="text-xs flex-1 truncate">{ep.webhookUrl}</code>
                    <CopyButton
                      text={ep.webhookUrl}
                      id={`url-${ep._id}`}
                      copy={copy}
                      copied={copied}
                    />
                  </div>
                  {/* Security toggle */}
                  <div className="flex items-center justify-between pt-1">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-muted-foreground" />
                        <span className="text-xs font-medium">Require signature</span>
                        <Badge
                          variant="outline"
                          className={`text-[10px] py-0 px-1.5 ${
                            ep.requireSignature !== false
                              ? "text-success border-success/30 bg-success/10"
                              : "text-warning border-warning/30 bg-warning/10"
                          }`}
                        >
                          {ep.requireSignature !== false ? "Enforced" : "Optional"}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {ep.requireSignature !== false
                          ? "Requests without a valid x-webhook-signature header are rejected."
                          : "Requests without a signature are accepted. Turn on for production."}
                      </p>
                    </div>
                    <Switch
                      checked={ep.requireSignature !== false}
                      onCheckedChange={(checked) =>
                        updateSettingsMutation.mutate({
                          syncConfigId: ep._id,
                          data: { requireSignature: checked },
                        })
                      }
                      disabled={updateSettingsMutation.isPending}
                    />
                  </div>
                </div>

                {/* How to sign requests */}
                <SigningInstructions url={ep.webhookUrl} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ── Dialogs ── */}

      <CreateWebhookDialog
        open={showCreate}
        onOpenChange={setShowCreate}
        categories={categories}
        onSuccess={handleCreated}
      />

      <CreatedDialog
        open={showCreated}
        onOpenChange={setShowCreated}
        data={createdData}
      />

      {testEndpoint && (
        <TestDialog
          open={!!testEndpoint}
          onOpenChange={(v) => { if (!v) setTestEndpoint(null); }}
          endpoint={testEndpoint}
        />
      )}

      <NewSecretDialog
        open={showNewSecret}
        onOpenChange={setShowNewSecret}
        secret={newSecret}
      />

      {logsConfig && (
        <SyncLogViewer
          open={!!logsConfig}
          onOpenChange={(v) => { if (!v) setLogsConfig(null); }}
          configName={logsConfig.name}
          runs={logsData?.runs || []}
          totalRuns={logsData?.total || 0}
          loading={logsLoading}
          page={logsPage}
          onPageChange={setLogsPage}
        />
      )}

      <AlertDialog
        open={!!deleteId}
        onOpenChange={(v) => { if (!v) setDeleteId(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete webhook endpoint?</AlertDialogTitle>
            <AlertDialogDescription>
              Any third-party tool posting to this URL will receive 404. Existing imported
              leads are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => deleteMutation.mutate(deleteId)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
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
