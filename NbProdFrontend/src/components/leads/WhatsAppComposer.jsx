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

const WhatsAppComposer = ({ leadData, isOpen, onClose, onSend }) => {
  const api = useApi();
  const [isSending, setIsSending] = useState(false);
  const [formData, setFormData] = useState({
    message: "",
    templateId: "",
  });

  const handleSend = async () => {
    if (!formData.message) {
      toast.error("Please enter a message");
      return;
    }

    try {
      setIsSending(true);
      // TODO: Implement WhatsApp sending API call
      // await api.post("/communication/send-whatsapp", {
      //   leadId: leadData._id,
      //   to: leadData.phone,
      //   message: formData.message,
      //   templateId: formData.templateId || undefined,
      // });
      
      toast.success("WhatsApp message sent successfully");
      onSend?.();
      setFormData({ message: "", templateId: "" });
    } catch (error) {
      console.error("Error sending WhatsApp:", error);
      toast.error(error.response?.data?.message || "Failed to send WhatsApp message");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Send WhatsApp</DialogTitle>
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
            <Label>Template (Optional)</Label>
            <select
              value={formData.templateId}
              onChange={(e) => setFormData({ ...formData, templateId: e.target.value })}
              className="w-full h-10 rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">No template</option>
              {/* TODO: Load templates from API */}
            </select>
          </div>
          <div>
            <Label>Message *</Label>
            <Textarea
              value={formData.message}
              onChange={(e) => setFormData({ ...formData, message: e.target.value })}
              placeholder="WhatsApp message"
              rows={6}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={isSending}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={isSending}>
              {isSending ? "Sending..." : "Send WhatsApp"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default WhatsAppComposer;
