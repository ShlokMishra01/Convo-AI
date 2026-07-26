"use client";
import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi } from "@/app/allutils/hooks/useApi";
import { toast } from "sonner";

/*
 * Logging a call a person made by hand.
 *
 * Not every workspace runs voice agents — a team may simply want the CRM, dial
 * from their own phone and write down what happened. Those calls land in the
 * same activity timeline as agent calls so a lead's history reads as one story
 * regardless of who did the talking.
 *
 * What deliberately does NOT happen: no transcript, no recording, no AI
 * analysis, and no charge against the monthly analysed-calls allowance. The
 * outcome is whatever the person selects — there is nothing to infer it from,
 * and guessing would put invented data in the record.
 */

const CALL_RESULTS = [
  { value: "connected",   label: "Connected" },
  { value: "no_answer",   label: "No answer" },
  { value: "voicemail",   label: "Voicemail left" },
  { value: "busy",        label: "Busy" },
  { value: "wrong_number",label: "Wrong number" },
];

const LogCallComposer = ({ leadData, isOpen, onClose, onSend, outcomes = [] }) => {
  const api = useApi();
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState("connected");
  const [outcome, setOutcome] = useState("");
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");

  const reset = () => {
    setResult("connected");
    setOutcome("");
    setDuration("");
    setNotes("");
  };

  const handleSave = async () => {
    if (!notes.trim()) {
      toast.error("Add notes describing the call");
      return;
    }
    const mins = duration === "" ? null : Number(duration);
    if (mins !== null && (!Number.isFinite(mins) || mins < 0)) {
      toast.error("Duration must be a number of minutes");
      return;
    }

    const resultLabel = CALL_RESULTS.find((r) => r.value === result)?.label || result;

    try {
      setIsSaving(true);
      await api.post("/lead/log-activity", {
        leadId: leadData._id,
        activityType: "MANUAL_CALL",
        activityTitle: `Call logged — ${resultLabel}`,
        description: notes.trim(),
        activityCategory: "manual",
        activitySubType: "manual_call",
        metadata: {
          result,
          outcome: outcome || null,
          durationMinutes: mins,
          // Marks this as human work, so reporting can separate it from agent
          // calls rather than inflating agent performance with manual dials.
          loggedManually: true,
        },
      });

      toast.success("Call logged");
      onSend?.();
      reset();
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not log that call");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg">Log a call</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Record a call you made manually. It appears in this lead&rsquo;s timeline
            alongside AI calls.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Call result</Label>
            <Select value={result} onValueChange={setResult}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CALL_RESULTS.map((r) => (
                  <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/*
            Only offered when they actually spoke to someone — an outcome like
            "Meeting Booked" is meaningless against an unanswered call.
          */}
          {result === "connected" && outcomes.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Outcome</Label>
              <Select value={outcome} onValueChange={setOutcome}>
                <SelectTrigger className="h-9 text-sm">
                  <SelectValue placeholder="Optional" />
                </SelectTrigger>
                <SelectContent>
                  {outcomes.map((o) => (
                    <SelectItem key={o.internalName} value={o.internalName}>
                      {o.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="call-duration">
              Duration in minutes <span className="text-muted-foreground/60">(optional)</span>
            </Label>
            <Input
              id="call-duration"
              type="number"
              min="0"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="e.g. 4"
              className="h-9 text-sm w-32"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="call-notes">
              Call notes <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="call-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Asked for pricing on 20 seats. Wants to reconnect after their board meeting on Thursday."
              rows={5}
              className="text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? "Saving…" : "Log call"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default LogCallComposer;
