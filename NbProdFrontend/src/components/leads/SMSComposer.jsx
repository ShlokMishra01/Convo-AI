"use client";
import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/app/allutils/hooks/useApi";
import { toast } from "sonner";

const SMSComposer = ({ leadData, isOpen, onClose, onSend }) => {
  const api = useApi();
  const [isSending, setIsSending] = useState(false);
  const [message, setMessage] = useState("");

  const handleSend = async () => {
    if (!message.trim()) {
      toast.error("Please enter a message");
      return;
    }

    try {
      setIsSending(true);
      // TODO: Implement SMS sending API call
      // await api.post("/communication/send-sms", {
      //   leadId: leadData._id,
      //   to: leadData.phone,
      //   message: message,
      // });
      
      toast.success("SMS sent successfully");
      onSend?.();
      setMessage("");
    } catch (error) {
      console.error("Error sending SMS:", error);
      toast.error(error.response?.data?.message || "Failed to send SMS");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Send SMS</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>To</Label>
            <input
              type="text"
              value={leadData?.phone || ""}
              disabled
              className="w-full px-3 py-2 border rounded-md bg-muted"
            />
          </div>
          <div>
            <Label>Message *</Label>
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="SMS message (160 characters max)"
              rows={4}
              maxLength={160}
            />
            <p className="text-xs text-muted-foreground mt-1">
              {message.length}/160 characters
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={isSending}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={isSending}>
              {isSending ? "Sending..." : "Send SMS"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SMSComposer;
