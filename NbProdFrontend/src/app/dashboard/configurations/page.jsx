"use client";
import { Form, FormControl, FormField, FormItem } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import api from "@/app/allutils/lib/api";
import Papa from "papaparse";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState, useMemo } from "react";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { useLocalization } from "@/hooks/useLocalization";
import { Switch } from "@/components/ui/switch";
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
    Check, FileIcon, Settings, Clock, Bell, ShieldBan, Phone, RefreshCw, Save,
    Upload, Loader2, AlertTriangle, Undo2, Trash2,
} from "lucide-react";
import { CustomSelect } from "@/components/ui/custom-select"
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsSection, SettingRow, Callout, SettingsNav, SummaryStrip, SummaryFact } from "@/components/ui/settings-section";

function ConfigSkeleton() {
  return (
    <div className="p-6 space-y-5 max-w-4xl mx-auto">
      <div className="space-y-2"><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-80" /></div>
      <Skeleton className="h-72 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  )
}

/*
 * The backend's retry ladder. Step 1 is whatever the "new lead" action says;
 * steps 2..6 are fixed server-side. Kept as data so the timeline below can be
 * derived rather than hand-written — the previous version hardcoded all six
 * steps as static text, so it claimed six retries even when the account was
 * configured for three.
 */
const FIRST_ATTEMPT_LABEL = {
    immediate: "Immediately",
    "5min": "After 5 minutes",
    "10min": "After 10 minutes",
    "30min": "After 30 minutes",
    dda: "Not called automatically",
};
const RETRY_LADDER = ["After 5 minutes", "After 3 hours", "Next day", "Following day", "After 3 days"];

const ordinal = (n) => {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/**
 * Derived view of when each attempt fires.
 *
 * Laid out as a horizontal track so the whole ladder reads as one sequence at a
 * glance — the earlier vertical list in a grey box grew taller as you raised the
 * attempt count and buried the rest of the section.
 */
function RetryTimeline({ newLeadAction, maxAttempts }) {
    const steps = useMemo(() => {
        const total = Math.max(1, parseInt(maxAttempts, 10) || 1);
        const first = FIRST_ATTEMPT_LABEL[newLeadAction] ?? FIRST_ATTEMPT_LABEL.immediate;
        return Array.from({ length: total }, (_, i) => ({
            n: i + 1,
            when: i === 0 ? first : (RETRY_LADDER[i - 1] ?? "After 3 days"),
        }));
    }, [newLeadAction, maxAttempts]);

    if (newLeadAction === "dda") {
        return (
            <Callout>
                New leads are not called automatically. Attempts only run when a call is
                started manually or by a workflow.
            </Callout>
        );
    }

    return (
        <ol className="flex gap-0 overflow-x-auto pb-1">
            {steps.map((step, i) => (
                <li key={step.n} className="relative flex-1 min-w-[104px] pr-3 last:pr-0">
                    {/* rail: runs behind the marker, stops at the last step */}
                    <div className="flex items-center gap-2">
                        <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-card text-[10px] font-semibold tabular-nums text-muted-foreground">
                            {step.n}
                        </span>
                        {i < steps.length - 1 && (
                            <span aria-hidden="true" className="h-px flex-1 bg-border" />
                        )}
                    </div>
                    <p className="mt-2 text-[11px] font-medium text-foreground">
                        {ordinal(step.n)} attempt
                    </p>
                    <p className="text-[11px] text-muted-foreground leading-snug">{step.when}</p>
                </li>
            ))}
        </ol>
    );
}

const ConfigPage = () => {
    const { token, user, activeUserId, activeAgencyId } = useAuthStore();
    const { settings: localizationSettings } = useLocalization();
    const queryClient = useQueryClient();
    const [numberToRemove, setNumberToRemove] = useState(null);
    const [contacts, setContacts] = useState([]);
    const fileInputRef = React.useRef(null);

    const handleRemoveContacts = () => { setContacts([]); if (fileInputRef.current) fileInputRef.current.value = ''; };

    const addBulkDND = async (contacts) => {
        if (!contacts || contacts.length === 0) return;
        try {
            await api.post('/lead/add-bulk-dnd', { phoneNumbers: contacts });
            toast.success("Numbers added to the Do Not Call list");
            queryClient.invalidateQueries(['dndNumbers']);
        } catch { toast.error("Could not add the numbers"); }
    }

    const handleFileChange = (event) => {
        const file = event.target.files[0];
        if (file) {
          Papa.parse(file, {
            header: true, skipEmptyLines: true,
            complete: (results) => setContacts(results.data.map(row => row["Phone numbers"]).filter(Boolean)),
            error: () => toast.error("Failed to parse CSV file"),
          });
        }
    };

    const fetchConfig = async () => {
        try { return (await api.get('/configurations')).data; }
        catch { return { newLeadAction: "immediate", maxAttempts: "3", retryInterval: "fifteensec", callFreqCap: "5", maxConcurrentCalls: "1", holidayCall: "true", startTime: "09:00", endTime: "18:00" }; }
    }

    const fetchDndNumbers = async () => {
        try {
            const response = await api.get('/lead/get-dnd-numbers')
            if (response.status !== 200) throw new Error(response.data.message);
            return response.data.dndListedNumbers || [];
        } catch (error) { return []; }
    }

    const { data: dndNumbers = [], isLoading: dndLoading } = useQuery({
        queryKey: ['dndNumbers', activeUserId, activeAgencyId],
        queryFn: fetchDndNumbers,
    });

    useEffect(() => { queryClient.invalidateQueries(['dndNumbers']); }, [activeUserId, activeAgencyId]);

    const { data: config, isLoading, error } = useQuery({
        queryKey: ['configurations', activeUserId, activeAgencyId],
        queryFn: fetchConfig,
    });

    const form = useForm({
        defaultValues: {
            newLeadAction: "immediate", maxAttempts: "3", retryInterval: "fifteensec",
            callFreqCap: "5", maxConcurrentCalls: "1", holidayCall: "true", startTime: "09:00", endTime: "18:00",
            emailSummary: true, emailLeadStatus: true
        }
    });

    /*
     * The saved server state, kept so "Discard" can return to it. form.reset()
     * with no argument falls back to the hardcoded defaultValues above, which
     * would silently replace the account's saved settings with stock ones.
     */
    const savedValues = useMemo(() => (config ? {
        newLeadAction: config.newLeadAction || "immediate",
        maxAttempts: config.maxAttempts?.toString() || "3",
        retryInterval: config.retryInterval || "fifteensec",
        callFreqCap: config.callFreqCap?.toString() || "5",
        maxConcurrentCalls: config.maxConcurrentCalls?.toString() || "1",
        holidayCall: config.holidayCall?.toString() || "true",
        startTime: config.startTime || "09:00",
        endTime: config.endTime || "18:00",
        emailSummary: config.systemNotification?.emailSummary ?? true,
        emailLeadStatus: config.systemNotification?.emailLeadStatus ?? true,
    } : null), [config]);

    useEffect(() => { if (savedValues) form.reset(savedValues); }, [savedValues]);

    const updateConfigMutation = useMutation({
        mutationFn: async (data) => (await api.put('/configurations', {
            ...data,
            maxAttempts: parseInt(data.maxAttempts),
            callFreqCap: parseInt(data.callFreqCap),
            maxConcurrentCalls: Math.max(1, parseInt(data.maxConcurrentCalls) || 1),
            holidayCall: data.holidayCall === "true",
            systemNotification: { emailSummary: data.emailSummary, emailLeadStatus: data.emailLeadStatus }
        })).data,
        onSuccess: (_res, submitted) => {
            queryClient.invalidateQueries(['configurations']);
            form.reset(submitted); // clears the dirty state against what we just saved
            toast.success("Settings updated");
        },
        onError: () => toast.error("Could not save your settings"),
    });

    const removeDndMutation = useMutation({
        mutationFn: async (phoneNumber) => (await api.delete('/lead/remove-from-dnd', { data: { phoneNumber } })).data,
        onSuccess: () => { queryClient.invalidateQueries(['dndNumbers']); toast.success("Number removed from the Do Not Call list"); },
        onError: () => toast.error("Could not remove the number"),
    });

    const confirmRemoveDnd = () => { if (numberToRemove) { removeDndMutation.mutate(numberToRemove); setNumberToRemove(null); } };

    const newLeadOptions = [
        { value: "immediate", label: "Call immediately (default)" }, { value: "5min", label: "Call after 5 mins" },
        { value: "10min", label: "Call after 10 mins" }, { value: "30min", label: "Call after 30 mins" },
        { value: "dda", label: "Don't do anything" }
    ];
    const maxAttemptsOptions = [
        { value: "1", label: "1 attempt" }, { value: "3", label: "3 attempts" },
        { value: "5", label: "5 attempts" }, { value: "6", label: "6 attempts (default)" },
        { value: "7", label: "7 attempts" }, { value: "10", label: "10 attempts" }
    ];

    const watched = form.watch();
    const concurrency = parseInt(watched.maxConcurrentCalls, 10) || 1;
    const timezone = localizationSettings?.timezone || 'UTC';
    // An end at or before the start would leave no callable window at all.
    const invalidWindow = Boolean(
        watched.startTime && watched.endTime && watched.endTime <= watched.startTime
    );
    const isDirty = form.formState.isDirty;

    if (isLoading) return <ConfigSkeleton />;
    if (error || !config) return (
      <div className="p-6 flex items-center justify-center min-h-[400px]">
        <p className="text-sm text-muted-foreground">Unable to load settings.</p>
      </div>
    );

    const timeInputClass = "w-full bg-background px-3 py-2 rounded-lg border border-border text-sm focus:outline-none focus:ring-2 focus:ring-ring";

    const SECTIONS = [
        { id: "call-handling", label: "Call handling", icon: Phone },
        { id: "calling-window", label: "Calling window", icon: Clock },
        { id: "notifications", label: "Notifications", icon: Bell },
        { id: "dnd", label: "Do Not Call", icon: ShieldBan },
    ];

    // Summary reads from the working values, so an edit is reflected before saving.
    const attemptsN = parseInt(watched.maxAttempts, 10) || 1;
    const firstCall = FIRST_ATTEMPT_LABEL[watched.newLeadAction] ?? "Immediately";

    return (
        <div className="p-6 pb-28 max-w-6xl mx-auto">

            {/* Header */}
            <div className="flex items-center gap-3 mb-6 animate-fadeInUp">
                <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <Settings className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                    <h1 className="text-xl font-bold tracking-tight text-foreground">Settings</h1>
                    <p className="text-sm text-muted-foreground">How this account places and retries calls.</p>
                </div>
            </div>

            <div className="grid gap-8 lg:grid-cols-[190px_minmax(0,1fr)]">

                {/* Section rail */}
                <aside className="hidden lg:block">
                    <div className="sticky top-20">
                        <SettingsNav sections={SECTIONS} />
                    </div>
                </aside>

                <div className="min-w-0 space-y-8">

                    {/* Live summary of the effective configuration */}
                    <SummaryStrip className="animate-fadeInUp">
                        <SummaryFact
                            label="First call"
                            value={watched.newLeadAction === "dda" ? "Manual only" : firstCall}
                        />
                        <SummaryFact
                            label="Attempts"
                            value={`${attemptsN} per lead`}
                            hint={watched.newLeadAction === "dda" ? "when started manually" : undefined}
                        />
                        <SummaryFact
                            label="Window"
                            value={`${watched.startTime}–${watched.endTime}`}
                            hint={timezone}
                        />
                        <SummaryFact
                            label="Concurrency"
                            value={`${concurrency} ${concurrency === 1 ? "call" : "calls"}`}
                            hint={watched.holidayCall === "true" ? "incl. weekends" : "weekdays only"}
                        />
                    </SummaryStrip>

            <Form {...form}>
                <form onSubmit={form.handleSubmit(data => updateConfigMutation.mutate(data))} className="space-y-8">

                    {/* ── Call handling ─────────────────────────────────── */}
                    <SettingsSection
                        id="call-handling"
                        title="Call handling"
                        description="What happens when a lead arrives, and how hard we try to reach them."
                        className="animate-fadeInUp"
                        style={{ animationDelay: "50ms" }}
                    >
                        <FormField control={form.control} name="newLeadAction" render={({ field }) => (
                            <SettingRow
                                label="New lead added"
                                description="What happens the moment a lead enters the system."
                                control={
                                    <CustomSelect
                                        options={newLeadOptions}
                                        value={field.value}
                                        onChange={field.onChange}
                                        className="w-64"
                                    />
                                }
                            />
                        )} />

                        <FormField control={form.control} name="maxAttempts" render={({ field }) => (
                            <SettingRow
                                label="Call attempts"
                                description="How many times a lead is called before we stop trying."
                                control={
                                    <CustomSelect
                                        options={maxAttemptsOptions}
                                        value={field.value}
                                        onChange={field.onChange}
                                        className="w-64"
                                    />
                                }
                            />
                        )} />

                        <FormField control={form.control} name="maxConcurrentCalls" render={({ field }) => (
                            <SettingRow
                                label="Concurrent calls"
                                description="How many calls this account can run at the same time."
                                htmlFor="maxConcurrentCalls"
                                control={
                                    <FormControl>
                                        <input
                                            id="maxConcurrentCalls"
                                            type="number"
                                            min={1}
                                            step={1}
                                            value={field.value}
                                            onChange={(e) => field.onChange(e.target.value.replace(/[^0-9]/g, ''))}
                                            onBlur={() => {
                                                const n = parseInt(field.value, 10);
                                                field.onChange(Number.isFinite(n) && n >= 1 ? String(n) : "1");
                                            }}
                                            className="w-24 bg-background px-3 py-2 rounded-lg border border-border text-sm text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
                                        />
                                    </FormControl>
                                }
                            />
                        )} />

                        {concurrency > 1 && (
                            <div className="px-5 py-4 border-b border-hairline">
                                <Callout tone="warning" icon={AlertTriangle}>
                                    Your calling channel must support {concurrency} simultaneous calls.
                                    Anything above its limit will fail rather than queue.
                                </Callout>
                            </div>
                        )}

                        <SettingRow
                            stacked
                            label="Retry schedule"
                            description={
                                watched.newLeadAction === "dda"
                                    ? "Derived from your settings above."
                                    : `Derived from the settings above — ${watched.maxAttempts} ${parseInt(watched.maxAttempts, 10) === 1 ? "attempt" : "attempts"} per lead.`
                            }
                            control={
                                <div className="rounded-lg border border-border bg-muted/40 p-4">
                                    <RetryTimeline
                                        newLeadAction={watched.newLeadAction}
                                        maxAttempts={watched.maxAttempts}
                                    />
                                </div>
                            }
                        />

                        <FormField control={form.control} name="holidayCall" render={({ field }) => (
                            <SettingRow
                                label="Call on weekends & holidays"
                                description="When off, leads are held until the next working day."
                                control={
                                    <Switch
                                        checked={field.value === "true"}
                                        onCheckedChange={(on) => field.onChange(on ? "true" : "false")}
                                        aria-label="Call on weekends and holidays"
                                    />
                                }
                            />
                        )} />
                    </SettingsSection>

                    {/* ── Calling window ────────────────────────────────── */}
                    <SettingsSection
                        id="calling-window"
                        title="Calling window"
                        description={`Calls are only placed inside this window. Times are in ${timezone}.`}
                        className="animate-fadeInUp"
                        style={{ animationDelay: "100ms" }}
                    >
                        <SettingRow
                            stacked
                            label="Active hours"
                            description="Outside these hours, leads wait in the queue."
                            control={
                                <div className="space-y-3">
                                    <div className="grid grid-cols-2 gap-3 max-w-sm">
                                        <FormField control={form.control} name="startTime" render={({ field }) => (
                                            <FormItem className="space-y-1.5">
                                                <span className="block text-[11px] font-medium text-muted-foreground">Start</span>
                                                <DatePicker
                                                    selected={field.value ? new Date(`2000-01-01T${field.value}`) : null}
                                                    onChange={date => field.onChange(date ? date.toTimeString().slice(0, 5) : '')}
                                                    showTimeSelect showTimeSelectOnly timeIntervals={15} timeCaption="Time" dateFormat="HH:mm"
                                                    portalId="datepicker-portal"
                                                    popperProps={{ strategy: "fixed" }}
                                                    className={timeInputClass}
                                                    placeholderText="Start"
                                                />
                                            </FormItem>
                                        )} />
                                        <FormField control={form.control} name="endTime" render={({ field }) => (
                                            <FormItem className="space-y-1.5">
                                                <span className="block text-[11px] font-medium text-muted-foreground">End</span>
                                                <DatePicker
                                                    selected={field.value ? new Date(`2000-01-01T${field.value}`) : null}
                                                    onChange={date => field.onChange(date ? date.toTimeString().slice(0, 5) : '')}
                                                    showTimeSelect showTimeSelectOnly timeIntervals={15} timeCaption="Time" dateFormat="HH:mm"
                                                    portalId="datepicker-portal"
                                                    popperProps={{ strategy: "fixed" }}
                                                    className={cn(timeInputClass, invalidWindow && "border-destructive focus:ring-destructive")}
                                                    placeholderText="End"
                                                />
                                            </FormItem>
                                        )} />
                                    </div>
                                    {invalidWindow && (
                                        <Callout tone="destructive" icon={AlertTriangle}>
                                            The end time must be after the start time, otherwise no calls can be placed.
                                        </Callout>
                                    )}
                                </div>
                            }
                        />
                    </SettingsSection>

                    {/* ── Notifications ─────────────────────────────────── */}
                    <SettingsSection
                        id="notifications"
                        title="Notifications"
                        description="Email updates sent to your account."
                        className="animate-fadeInUp"
                        style={{ animationDelay: "150ms" }}
                    >
                        <FormField control={form.control} name="emailSummary" render={({ field }) => (
                            <SettingRow
                                label="Daily summary"
                                description="One email each evening covering the day's lead activity."
                                control={
                                    <FormControl>
                                        <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Daily summary email" />
                                    </FormControl>
                                }
                            />
                        )} />
                        <FormField control={form.control} name="emailLeadStatus" render={({ field }) => (
                            <SettingRow
                                label="Lead status updates"
                                description="An email whenever a lead moves to a new status."
                                control={
                                    <FormControl>
                                        <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Lead status update emails" />
                                    </FormControl>
                                }
                            />
                        )} />
                    </SettingsSection>

                    {/*
                      Sticky action bar — appears only when there is something to save,
                      so the page stays quiet at rest and the affordance is always in
                      reach no matter how far down the user has scrolled.
                    */}
                    {isDirty && (
                        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border glass">
                            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
                                <p className="text-xs text-muted-foreground">You have unsaved changes.</p>
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="ghost"
                                        type="button"
                                        size="sm"
                                        onClick={() => savedValues && form.reset(savedValues)}
                                        className="gap-1.5"
                                    >
                                        <RefreshCw className="h-3.5 w-3.5" /> Discard
                                    </Button>
                                    <Button
                                        type="submit"
                                        size="sm"
                                        disabled={updateConfigMutation.isPending || invalidWindow}
                                        className="gap-1.5"
                                    >
                                        {updateConfigMutation.isPending
                                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            : <Save className="h-3.5 w-3.5" />}
                                        {updateConfigMutation.isPending ? "Saving…" : "Save changes"}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}
                </form>
            </Form>

            {/* ── Do Not Call ───────────────────────────────────────── */}
            <SettingsSection
                id="dnd"
                title="Do Not Call"
                description={
                    dndNumbers.length > 0
                        ? `${dndNumbers.length} ${dndNumbers.length === 1 ? "number is" : "numbers are"} excluded from all calling.`
                        : "Numbers on this list are never called."
                }
                className="animate-fadeInUp"
                style={{ animationDelay: "200ms" }}
                action={
                    <>
                        <input type="file" accept=".csv" onChange={handleFileChange} className="hidden" id="csv-upload" ref={fileInputRef} />
                        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => fileInputRef.current?.click()}>
                            <Upload className="h-3.5 w-3.5" /> Import CSV
                        </Button>
                    </>
                }
            >
                {/* Pending import bar */}
                {contacts.length > 0 && (
                    <div className="px-5 py-3 flex items-center justify-between gap-4 border-b border-hairline bg-muted/40">
                        <div className="flex items-center gap-2 min-w-0">
                            <FileIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <span className="text-xs text-muted-foreground truncate">
                                <strong className="text-foreground tabular-nums">{contacts.length}</strong>
                                {contacts.length === 1 ? " number" : " numbers"} ready to import
                            </span>
                        </div>
                        <div className="flex gap-2 shrink-0">
                            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={handleRemoveContacts}>
                                Cancel
                            </Button>
                            <Button size="sm" className="h-7 text-xs gap-1" onClick={() => { addBulkDND(contacts); handleRemoveContacts(); }}>
                                <Check className="h-3 w-3" /> Add to list
                            </Button>
                        </div>
                    </div>
                )}

                {dndLoading ? (
                    <div className="flex items-center justify-center py-12">
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                ) : dndNumbers.length > 0 ? (
                    <Table>
                        <TableHeader>
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Phone number</TableHead>
                                <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Status</TableHead>
                                <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Added</TableHead>
                                <TableHead className="w-28 text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Action</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {dndNumbers.map((number, index) => (
                                <TableRow key={index} className="hover:bg-accent/50 transition-colors border-b border-hairline">
                                    <TableCell className="text-sm font-mono text-foreground">{number.phoneNumber}</TableCell>
                                    <TableCell>
                                        <Badge variant="destructive" className="text-[10px] px-1.5 py-0">Do Not Call</Badge>
                                    </TableCell>
                                    <TableCell className="text-xs text-muted-foreground">{new Date(number.updatedAt).toLocaleDateString()}</TableCell>
                                    <TableCell className="text-right">
                                        {/*
                                          This removes the number from the Do Not Call list, i.e. allows calls again.
                                          It previously rendered a bare check icon, which read as
                                          "confirm" rather than "undo".
                                        */}
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                                            onClick={() => setNumberToRemove(number.phoneNumber)}
                                        >
                                            <Undo2 className="h-3.5 w-3.5" /> Allow
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                ) : (
                    <div className="text-center py-12 px-5">
                        <ShieldBan className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
                        <p className="text-sm font-medium text-foreground">No numbers on the list</p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                            Import a CSV with a <span className="font-mono text-foreground">Phone numbers</span> column
                            to exclude specific numbers from all calling.
                        </p>
                    </div>
                )}
            </SettingsSection>

                </div>{/* content column */}
            </div>{/* rail + content grid */}

            {/* Allow-calls confirmation */}
            <AlertDialog open={!!numberToRemove} onOpenChange={() => setNumberToRemove(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Allow calls to this number?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {numberToRemove} will be removed from the Do Not Call list and can be
                            called again by campaigns and workflows.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={confirmRemoveDnd}>Allow calls</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

export default ConfigPage;
