"use client";
import React from "react";
import { Button } from "@/components/ui/button";
import { OutcomeBadge } from "@/components/ui/outcome-badge";
import {
  Edit, MoreVertical, Trash2, ArrowLeft, Phone, Mail, Ban,
} from "lucide-react";
import { useRouter } from "next/navigation";
import EditLeadForm from "@/components/editleadform";
import { useState, useRef, useEffect } from "react";
import { useApi } from "@/app/allutils/hooks/useApi";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// Stage is functional state — mapped onto the state tokens. Every pill also
// renders its stage label, so state is never conveyed by color alone.
const STAGE_TOKENS = {
  New:        "info",
  Assigned:   "muted-foreground",
  processing: "warning",
  Completed:  "success",
  DND:        "destructive",
};

function stagePillStyle(stage) {
  const token = STAGE_TOKENS[stage] || "muted-foreground";
  return {
    backgroundColor: `hsl(var(--${token}) / 0.10)`,
    borderColor: `hsl(var(--${token}) / 0.35)`,
    color: `hsl(var(--${token}))`,
  };
}

const LeadHeader = ({ leadData, categoryMap, outcomes = [], onUpdate }) => {
  const router = useRouter();
  const api = useApi();

  const [isEditOpen,   setIsEditOpen]   = useState(false);
  const [isDeleting,   setIsDeleting]   = useState(false);
  const [isMenuOpen,   setIsMenuOpen]   = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setIsMenuOpen(false);
    };
    if (isMenuOpen) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isMenuOpen]);

  const leadName = `${leadData?.firstName || ""} ${leadData?.lastName || ""}`.trim() || "Unnamed Lead";

  /*
   * This previously showed a confirm() and then only navigated back to the
   * list — the lead was never deleted, so the user was told nothing and left
   * believing it was gone. It now calls the same endpoint the leads list uses.
   */
  const handleDelete = async () => {
    if (!leadData?._id) return;
    try {
      setIsDeleting(true);
      await api.delete("/lead/delete-leads", { data: { leadIds: [leadData._id] } });
      toast.success("Lead deleted");
      setIsDeleteOpen(false);
      router.push("/dashboard/leads");
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not delete this lead");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="border-b bg-card sticky top-0 z-10 shadow-xs">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-3">
        <div className="flex items-center justify-between gap-4">

          {/* Left: Back + Lead name */}
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={() => router.back()}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>

            {/* Avatar initial */}
            <div className="hidden sm:flex shrink-0 h-9 w-9 rounded-lg items-center justify-center text-sm font-bold bg-muted text-foreground">
              {leadName.charAt(0).toUpperCase()}
            </div>

            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-foreground truncate">{leadName}</h1>
              {/*
                Who this lead is, at a glance: where they sit in the pipeline and
                how to reach them, without scrolling to the sidebar cards.
              */}
              <div className="flex items-center gap-x-3 gap-y-1 mt-1 flex-wrap">
                {leadData?.leadStage && (
                  <span
                    className="inline-flex items-center text-[11px] font-semibold rounded-full px-2.5 py-0.5 border whitespace-nowrap"
                    style={stagePillStyle(leadData.leadStage)}
                  >
                    {leadData.leadStage}
                  </span>
                )}
                {leadData?.finalOutcome && (
                  <OutcomeBadge value={leadData.finalOutcome} outcomes={outcomes} />
                )}
                {leadData?.isDnd && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2.5 py-0.5 border whitespace-nowrap bg-destructive/10 border-destructive/35 text-destructive">
                    <Ban className="h-3 w-3" />
                    Do Not Call
                  </span>
                )}
                {leadData?.phone && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Phone className="h-3 w-3" />
                    <span className="font-mono tabular-nums">{leadData.phone}</span>
                  </span>
                )}
                {leadData?.email && (
                  <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                    <Mail className="h-3 w-3 shrink-0" />
                    <span className="truncate max-w-[220px]">{leadData.email}</span>
                  </span>
                )}
                {leadData?.category && categoryMap?.[leadData.category] && (
                  <span className="hidden lg:inline-flex items-center text-xs text-muted-foreground">
                    {categoryMap[leadData.category]}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Actions — calling is the job this page exists for. */}
          <div className="flex items-center gap-2 shrink-0">
            {leadData?.phone && !leadData?.isDnd && (
              <Button
                size="sm"
                className="gap-1.5"
                onClick={() => window.open(`tel:${leadData.phone}`, "_self")}
              >
                <Phone className="h-3.5 w-3.5" />
                Call
              </Button>
            )}
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setIsEditOpen(true)}>
              <Edit className="h-3.5 w-3.5" />
              Edit
            </Button>

            <div className="relative" ref={menuRef}>
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setIsMenuOpen(p => !p)}>
                <MoreVertical className="h-4 w-4" />
              </Button>
              {isMenuOpen && (
                <div className="absolute right-0 mt-1 w-44 rounded-xl border border-border bg-card shadow-lg z-50 py-1 overflow-hidden animate-fadeInUp">
                  <button
                    className="w-full px-4 py-2 text-left text-sm text-foreground hover:bg-muted/40 flex items-center gap-2 transition-colors"
                    onClick={() => { setIsEditOpen(true); setIsMenuOpen(false); }}
                  >
                    <Edit className="h-3.5 w-3.5 text-muted-foreground" />
                    Edit Lead
                  </button>
                  <div className="border-t border-border/50 my-0.5" />
                  <button
                    className="w-full px-4 py-2 text-left text-sm text-destructive hover:bg-destructive/5 flex items-center gap-2 transition-colors"
                    onClick={() => { setIsDeleteOpen(true); setIsMenuOpen(false); }}
                    disabled={isDeleting}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete lead
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this lead?</AlertDialogTitle>
            <AlertDialogDescription>
              {leadName} and all associated call history will be permanently
              removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleDelete(); }}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Deleting…" : "Delete lead"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {isEditOpen && (
        <EditLeadForm
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          onSubmit={() => { setIsEditOpen(false); onUpdate?.(); }}
          leadData={leadData}
        />
      )}
    </div>
  );
};

export default LeadHeader;
