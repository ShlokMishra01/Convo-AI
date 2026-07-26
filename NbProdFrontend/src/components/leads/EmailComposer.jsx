"use client";
import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/app/allutils/hooks/useApi";
import { toast } from "sonner";

const EmailComposer = ({ leadData, isOpen, onClose, onSend }) => {
  const api = useApi();
  const [isSending, setIsSending] = useState(false);
  const [formData, setFormData] = useState({
    subject: "",
    content: "",
    templateId: "",
  });

  const handleSend = async () => {
    if (!formData.subject || !formData.content) {
      toast.error("Please fill in all required fields");
      return;
    }

    try {
      setIsSending(true);
      // TODO: Implement email sending API call
      // await api.post("/communication/send-email", {
      //   leadId: leadData._id,
      //   to: leadData.email,
      //   subject: formData.subject,
      //   content: formData.content,
      //   templateId: formData.templateId || undefined,
      // });
      
      toast.success("Email sent successfully");
      onSend?.();
      setFormData({ subject: "", content: "", templateId: "" });
    } catch (error) {
      console.error("Error sending email:", error);
      toast.error(error.response?.data?.message || "Failed to send email");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Send Email</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>To</Label>
            <Input value={leadData?.email || ""} disabled />
          </div>
          <div>
            <Label>Subject *</Label>
            <Input
              value={formData.subject}
              onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
              placeholder="Email subject"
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
              value={formData.content}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              placeholder="Email content"
              rows={8}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={isSending}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={isSending}>
              {isSending ? "Sending..." : "Send Email"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default EmailComposer;
