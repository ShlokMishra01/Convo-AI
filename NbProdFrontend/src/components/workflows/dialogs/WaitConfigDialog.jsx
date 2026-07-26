"use client";
import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Clock } from "lucide-react";

const WaitConfigDialog = ({ open, onOpenChange, node, onSave }) => {
  const [waitType, setWaitType] = useState("duration");
  const [duration, setDuration] = useState(0);
  const [durationUnit, setDurationUnit] = useState("minutes");
  const [specificTime, setSpecificTime] = useState("");

  useEffect(() => {
    if (node?.data?.waitConfig) {
      const wc = node.data.waitConfig;
      if (wc.duration > 0) {
        setWaitType("duration");
        // Convert minutes to appropriate unit
        if (wc.duration >= 1440) {
          setDuration(Math.floor(wc.duration / 1440));
          setDurationUnit("days");
        } else if (wc.duration >= 60) {
          setDuration(Math.floor(wc.duration / 60));
          setDurationUnit("hours");
        } else {
          setDuration(wc.duration);
          setDurationUnit("minutes");
        }
      } else if (wc.until || wc.time) {
        setWaitType("until");
        setSpecificTime(wc.time || wc.until || "");
      }
    }
  }, [node]);

  const handleSave = () => {
    let waitConfig = {};

    if (waitType === "duration") {
      let minutes = duration;
      if (durationUnit === "hours") minutes = duration * 60;
      if (durationUnit === "days") minutes = duration * 1440;
      waitConfig = { duration: minutes, until: "", time: "" };
    } else {
      waitConfig = { duration: 0, until: specificTime, time: specificTime };
    }

    onSave?.(node.id, { waitConfig });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-chart-4" />
            Configure Wait
          </DialogTitle>
          <DialogDescription>
            Set how long to wait before the next action
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>Wait Type</Label>
            <Select value={waitType} onValueChange={setWaitType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="duration">Wait for duration</SelectItem>
                <SelectItem value="until">Wait until specific time</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {waitType === "duration" ? (
            <div className="flex gap-3">
              <div className="flex-1 space-y-2">
                <Label>Duration</Label>
                <Input
                  type="number"
                  min="0"
                  value={duration}
                  onChange={(e) => setDuration(parseInt(e.target.value) || 0)}
                />
              </div>
              <div className="w-[120px] space-y-2">
                <Label>Unit</Label>
                <Select value={durationUnit} onValueChange={setDurationUnit}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minutes">Minutes</SelectItem>
                    <SelectItem value="hours">Hours</SelectItem>
                    <SelectItem value="days">Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <Label>Time</Label>
              <Input
                type="time"
                value={specificTime}
                onChange={(e) => setSpecificTime(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                The workflow will wait until this time on the same day or next day
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default WaitConfigDialog;
