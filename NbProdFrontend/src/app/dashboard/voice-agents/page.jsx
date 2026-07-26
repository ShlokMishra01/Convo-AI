"use client"
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ArrowUpDown, Pencil, AlertCircle, Settings, Plus, Trash2, Bot, ExternalLink,
  PhoneIncoming, PhoneOutgoing, Search, ShieldAlert,
} from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import EditCategoryForm from "@/components/EditCategoryForm";
import CategoryConfigDialog from "@/components/CategoryConfigDialog";
import { SummaryStrip, SummaryFact, Callout } from "@/components/ui/settings-section";
import { BOLCHO_LINKS } from "@/lib/links";
import { cn } from "@/lib/utils";
import "./categories.css";

function VoiceAgentsSkeleton() {
  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex justify-between">
        <div className="space-y-2"><Skeleton className="h-7 w-40" /><Skeleton className="h-4 w-72" /></div>
        <Skeleton className="h-9 w-32" />
      </div>
      <Skeleton className="h-[68px] rounded-xl" />
      <Skeleton className="h-9 w-64 rounded-lg" />
      <Skeleton className="h-80 rounded-xl" />
    </div>
  )
}

/* Inline link out to the platform where assistants are built. */
function BolchoLink({ children }) {
  return (
    <a href={BOLCHO_LINKS.assistants} target="_blank" rel="noopener noreferrer"
       className="font-medium text-foreground underline underline-offset-2">
      {children}
    </a>
  );
}

/* A field in the add-agent dialog: label, control, and where to find the value. */
function DialogField({ label, hint, children }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-foreground">{label}</label>
      {children}
      {hint ? <p className="text-[11px] text-muted-foreground leading-relaxed">{hint}</p> : null}
    </div>
  );
}

const VoiceAgentsPage = () => {
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [filters, setFilters] = useState({ search: '' });
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedCategoryForEdit, setSelectedCategoryForEdit] = useState(null);
  const [isConfigDialogOpen, setIsConfigDialogOpen] = useState(false);
  const [selectedCategoryForConfig, setSelectedCategoryForConfig] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [newCategory, setNewCategory] = useState({ category: '', type: 'inbound', assistantId: '', assistantName: '', phoneNumberId: '', industry: 'general' });
  const { role, isSuperAdmin, activeUserId, activeAgencyId } = useAuthStore();
  const api = useApi();
  const router = useRouter();

  const isDenied = role === "agency_user" && !isSuperAdmin;

  useEffect(() => { if (isDenied) router.push("/dashboard"); }, [isDenied, router]);

  /*
   * Every hook below must run on every render. The previous version returned the
   * "Access Denied" panel above this useQuery, so an agency_user rendered fewer
   * hooks than an owner — and a role change mid-session tripped React's
   * "rendered fewer hooks than expected" invariant. The guard is now applied to
   * the output at the end instead, and the query is simply disabled.
   */
  const { data: Categories, error, isLoading, refetch } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId],
    queryFn: async () => { const r = await api.get('/category/get-categories'); return r.data.categories || []; },
    staleTime: 5000,
    enabled: !isDenied && (role === "agency_owner" || isSuperAdmin),
  });

  // Industry presets seed this agent's lead fields and call outcomes.
  const { data: presets = [] } = useQuery({
    queryKey: ["industry-presets"],
    queryFn: async () => (await api.get('/category/industry-presets')).data?.presets || [],
    staleTime: Infinity,
    enabled: !isDenied,
  });

  const handleAddCategory = async () => {
    if (!newCategory.category || !newCategory.type || !newCategory.assistantId || !newCategory.assistantName || !newCategory.phoneNumberId) {
      toast.error("Fill in every field to create the agent"); return;
    }
    setIsSaving(true);
    try {
      await api.post('/category/add-category', { ...newCategory });
      toast.success("Voice agent created"); setIsAddDialogOpen(false);
      setNewCategory({ category: '', type: 'inbound', assistantId: '', assistantName: '', phoneNumberId: '', industry: 'general' });
      refetch();
    } catch (error) { toast.error(error.response?.data?.message || "Could not create the voice agent"); }
    finally { setIsSaving(false); }
  };

  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') direction = 'desc';
    setSortConfig({ key, direction });
  };

  const sortedCategories = React.useMemo(() => {
    if (!Categories) return [];
    const q = filters.search.toLowerCase();
    // Search across the agent name and the assistant name, since users think of
    // agents by either.
    let arr = [...Categories].filter(c =>
      c.category?.toLowerCase().includes(q) || c.assistantName?.toLowerCase().includes(q)
    );
    if (sortConfig.key) arr.sort((a, b) => {
      if (a[sortConfig.key] < b[sortConfig.key]) return sortConfig.direction === 'asc' ? -1 : 1;
      if (a[sortConfig.key] > b[sortConfig.key]) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });
    return arr;
  }, [Categories, sortConfig, filters]);

  const counts = React.useMemo(() => {
    const all = Categories || [];
    return {
      total: all.length,
      inbound: all.filter(c => c.type === 'inbound').length,
      outbound: all.filter(c => c.type !== 'inbound').length,
    };
  }, [Categories]);

  const handleSelectAll = (checked) => setSelectedCategories(checked ? sortedCategories.map(c => c._id) : []);
  const handleSelectCategory = (id) => setSelectedCategories(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const handleDelete = async () => {
    try {
      await api.delete('/category/delete-categories', { data: { categoryIds: selectedCategories } });
      const n = selectedCategories.length;
      setSelectedCategories([]); refetch(); setIsDeleteDialogOpen(false);
      toast.success(n === 1 ? "Voice agent deleted" : `${n} voice agents deleted`);
    } catch (error) { toast.error(error.response?.data?.message || "Could not delete"); }
  };

  const handleEditCategory = async (data) => {
    try {
      await api.patch(`/category/update-category/${selectedCategoryForEdit._id}`, data);
      toast.success("Voice agent updated"); setIsEditDialogOpen(false); setSelectedCategoryForEdit(null); refetch();
    } catch (error) { toast.error(error.response?.data?.message || "Could not update"); }
  };

  if (isDenied) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-6">
        <div className="rounded-xl border border-border bg-card p-8 max-w-md text-center ring-card">
          <ShieldAlert className="h-8 w-8 mx-auto mb-3 text-muted-foreground/50" />
          <p className="text-sm font-semibold text-foreground">You don’t have access to voice agents</p>
          <p className="text-xs text-muted-foreground mt-1">
            Only the workspace owner can create and configure voice agents. Ask your
            owner if you need changes here.
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) return <VoiceAgentsSkeleton />;

  const hasAny = (Categories?.length || 0) > 0;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <Bot className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Voice Agents</h1>
            <p className="text-sm text-muted-foreground">
              The AI agents that call your leads and answer incoming calls.
            </p>
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          {selectedCategories.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setIsDeleteDialogOpen(true)} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
              <Trash2 className="h-3.5 w-3.5" /> Delete {selectedCategories.length}
            </Button>
          )}
          <Button size="sm" onClick={() => setIsAddDialogOpen(true)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" /> New agent
          </Button>
        </div>
      </div>

      {/* Summary */}
      {hasAny && (
        <SummaryStrip className="animate-fadeInUp sm:grid-cols-3" style={{ animationDelay: "50ms" }}>
          <SummaryFact label="Voice agents" value={counts.total} />
          <SummaryFact label="Inbound" value={counts.inbound} hint="answer incoming calls" />
          <SummaryFact label="Outbound" value={counts.outbound} hint="call your leads" />
        </SummaryStrip>
      )}

      {/* Search */}
      {hasAny && (
        <div className="relative max-w-xs animate-fadeInUp" style={{ animationDelay: "80ms" }}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search agents…"
            value={filters.search}
            onChange={e => setFilters(p => ({ ...p, search: e.target.value }))}
            className="h-9 pl-9"
          />
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden ring-card animate-fadeInUp" style={{ animationDelay: "100ms" }}>
        {error ? (
          <div className="text-center py-16 px-6">
            <AlertCircle className="h-8 w-8 mx-auto mb-3 text-destructive/50" />
            <p className="text-sm font-medium text-foreground">Could not load your voice agents</p>
            <p className="text-xs text-muted-foreground mt-1">Check your connection and try again.</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => refetch()}>Retry</Button>
          </div>
        ) : sortedCategories.length === 0 ? (
          <div className="text-center py-16 px-6">
            <Bot className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
            <p className="text-sm font-medium text-foreground">
              {filters.search ? "No agents match that search" : "No voice agents yet"}
            </p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">
              {filters.search
                ? "Try a different name."
                : "Build the assistant on Bolcho AI — its prompt, voice and number — then link it here to start working your leads."}
            </p>
            {!filters.search && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button size="sm" onClick={() => setIsAddDialogOpen(true)} className="gap-1.5">
                  <Plus className="h-3.5 w-3.5" /> Link an agent
                </Button>
                <Button asChild size="sm" variant="outline" className="gap-1.5">
                  <a href={BOLCHO_LINKS.assistants} target="_blank" rel="noopener noreferrer">
                    Build one on Bolcho AI <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-auto max-h-[640px]">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow className="hover:bg-transparent border-b border-hairline">
                  <TableHead className="w-10">
                    <Checkbox
                      aria-label="Select all voice agents"
                      checked={selectedCategories.length === sortedCategories.length && sortedCategories.length > 0}
                      onCheckedChange={handleSelectAll}
                    />
                  </TableHead>
                  <TableHead
                    className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer select-none"
                    onClick={() => handleSort('category')}
                  >
                    <div className="flex items-center gap-1">Agent <ArrowUpDown className="h-3 w-3" /></div>
                  </TableHead>
                  <TableHead className="w-32 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Direction</TableHead>
                  <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Assistant</TableHead>
                  <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Agent ID</TableHead>
                  <TableHead className="w-24 text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedCategories.map(cat => {
                  const inbound = cat.type === 'inbound';
                  return (
                    <TableRow key={cat._id} className="hover:bg-accent/50 transition-colors border-b border-hairline">
                      <TableCell>
                        <Checkbox
                          aria-label={`Select ${cat.category}`}
                          checked={selectedCategories.includes(cat._id)}
                          onCheckedChange={() => handleSelectCategory(cat._id)}
                        />
                      </TableCell>
                      <TableCell className="text-sm font-medium capitalize text-foreground">{cat.category}</TableCell>
                      <TableCell>
                        {/* Icon + text: direction is never conveyed by colour alone. */}
                        <Badge variant="outline" className="gap-1 text-[10px] border-border text-muted-foreground font-normal">
                          {inbound
                            ? <PhoneIncoming className="h-3 w-3" />
                            : <PhoneOutgoing className="h-3 w-3" />}
                          {inbound ? 'Inbound' : 'Outbound'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{cat.assistantName}</TableCell>
                      <TableCell className="text-xs font-mono text-muted-foreground max-w-[220px] truncate" title={cat.assistantId}>
                        {cat.assistantId}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-0.5">
                          <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit agent"
                            onClick={() => { setSelectedCategoryForEdit(cat); setIsEditDialogOpen(true) }}>
                            <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="sr-only">Edit {cat.category}</span>
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" title="Configure agent"
                            onClick={() => { setSelectedCategoryForConfig(cat); setIsConfigDialogOpen(true) }}>
                            <Settings className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="sr-only">Configure {cat.category}</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Create agent */}
      <AlertDialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        {/*
          Capped at 90vh with the body as the only scrolling region.
          Previously the content had no height limit at all: an AlertDialog is
          vertically centred, so once the form grew past the window it ran off
          both edges and the bottom fields — including Phone number ID and the
          Create button — could not be reached on a laptop screen.
        */}
        <AlertDialogContent className="max-w-md max-h-[90vh] flex flex-col gap-0 p-0">
          <AlertDialogHeader className="px-6 pt-6 pb-4 flex-shrink-0 border-b border-border">
            <AlertDialogTitle>New voice agent</AlertDialogTitle>
            <AlertDialogDescription>
              Pair an AI assistant with a phone number. Leads assigned to this agent
              are called by it.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-1 space-y-4 min-h-0">
            {/* The assistant is built on Bolcho AI; this dialog only links it in.
                Saying so up front saves people hunting for IDs they don't have. */}
            <Callout icon={ExternalLink}>
              Build the assistant on{" "}
              <a href={BOLCHO_LINKS.assistants} target="_blank" rel="noopener noreferrer"
                 className="font-medium text-foreground underline underline-offset-2">
                Bolcho AI
              </a>{" "}
              first — its prompt, voice and phone number live there. Copy the IDs it
              gives you into the fields below.
            </Callout>

            <DialogField label="Agent name" hint="How your team will refer to this agent, e.g. “Demo booking”.">
              <Input
                value={newCategory.category}
                onChange={e => setNewCategory(p => ({ ...p, category: e.target.value }))}
                placeholder="Demo booking"
              />
            </DialogField>

            <DialogField
              label="Business type"
              hint={
                presets.find((p) => p.id === newCategory.industry)?.sampleFields?.length
                  ? `Adds fields like ${presets.find((p) => p.id === newCategory.industry).sampleFields.slice(0, 3).join(", ")}. You can change them later.`
                  : "Sets the lead fields and call outcomes this agent starts with."
              }
            >
              <Select value={newCategory.industry} onValueChange={v => setNewCategory(p => ({ ...p, industry: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {presets.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DialogField>

            <DialogField label="Direction" hint="Inbound agents answer calls; outbound agents place them.">
              <Select value={newCategory.type} onValueChange={v => setNewCategory(p => ({ ...p, type: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="inbound">Inbound — answers incoming calls</SelectItem>
                  <SelectItem value="outbound">Outbound — calls your leads</SelectItem>
                </SelectContent>
              </Select>
            </DialogField>

            <DialogField label="Assistant name" hint="As it is named on Bolcho AI.">
              <Input
                value={newCategory.assistantName}
                onChange={e => setNewCategory(p => ({ ...p, assistantName: e.target.value }))}
                placeholder="Booking assistant"
              />
            </DialogField>

            <DialogField
              label="Agent ID"
              hint={<>Copy from your assistant on <BolchoLink>Bolcho AI</BolchoLink>.</>}
            >
              <Input
                className="font-mono text-xs"
                value={newCategory.assistantId}
                onChange={e => setNewCategory(p => ({ ...p, assistantId: e.target.value }))}
                placeholder="e.g. b9d4d8b5-16cd-4b96-af97-1944b8be11bd"
              />
            </DialogField>

            <DialogField
              label="Phone number ID"
              hint={<>The number attached to this assistant on <BolchoLink>Bolcho AI</BolchoLink>.</>}
            >
              <Input
                className="font-mono text-xs"
                value={newCategory.phoneNumberId}
                onChange={e => setNewCategory(p => ({ ...p, phoneNumberId: e.target.value }))}
                placeholder="e.g. f6101898-8605-4064-991d-b9ec268c3665"
              />
            </DialogField>
          </div>

          {/* Stays put while the fields scroll, so Create is always reachable. */}
          <AlertDialogFooter className="px-6 py-4 border-t border-border flex-shrink-0">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleAddCategory(); }} disabled={isSaving}>
              {isSaving ? "Creating…" : "Create agent"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirmation */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {selectedCategories.length === 1 ? "Delete this voice agent?" : `Delete ${selectedCategories.length} voice agents?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. Leads already assigned to
              {selectedCategories.length === 1 ? " this agent" : " these agents"} will
              no longer be called by it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>
              {selectedCategories.length === 1 ? "Delete agent" : "Delete agents"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {isEditDialogOpen && selectedCategoryForEdit && (
        <EditCategoryForm
          isOpen={isEditDialogOpen}
          onClose={() => { setIsEditDialogOpen(false); setSelectedCategoryForEdit(null); }}
          categoryData={selectedCategoryForEdit}
          onSubmit={handleEditCategory}
        />
      )}

      {isConfigDialogOpen && selectedCategoryForConfig && (
        <CategoryConfigDialog
          isOpen={isConfigDialogOpen}
          onClose={() => { setIsConfigDialogOpen(false); setSelectedCategoryForConfig(null); }}
          category={selectedCategoryForConfig}
        />
      )}
    </div>
  )
}

export default VoiceAgentsPage;
