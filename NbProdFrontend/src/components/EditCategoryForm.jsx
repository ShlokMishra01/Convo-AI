"use client"
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import React, { useEffect } from "react";

const EditCategoryForm = ({ isOpen, onClose, onSubmit, categoryData }) => {
  const form = useForm({
    defaultValues: {
      category: categoryData?.category || "",
      type: categoryData?.type || "inbound",
      assistantId: categoryData?.assistantId || "",
      assistantName: categoryData?.assistantName || "",
      phoneNumberId: categoryData?.phoneNumberId || "",
    },
  });

  // Add useEffect to reset form when categoryData changes
  useEffect(() => {
    if (categoryData) {
      form.reset({
        category: categoryData.category || "",
        type: categoryData.type || "inbound",
        assistantId: categoryData.assistantId || "",
        assistantName: categoryData.assistantName || "",
        phoneNumberId: categoryData.phoneNumberId || "",
      });
    }
  }, [categoryData, form]);

  const handleSubmit = async (data) => {
    try {
      await onSubmit(data);
      form.reset();
      onClose();
    } catch (error) {
      toast.error("Failed to update voice agent");
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open, event) => {
      if (!open) {
        form.reset();
        form.clearErrors();
      }
      // Stop event propagation to prevent dropdown from closing
      event?.stopPropagation();
      onClose();
    }}>
      <DialogContent className="h-auto max-h-[90vh] overflow-scroll">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-foreground">Edit Voice Agent</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="category"
              rules={{ required: "Voice agent name is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Voice Agent Name <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      placeholder="Enter the voice agent name"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="type"
              rules={{ required: "Voice agent type is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Voice Agent Type <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select voice agent type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inbound">Inbound</SelectItem>
                        <SelectItem value="outbound">Outbound</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="assistantName"
              rules={{ required: "Agent name is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Agent Name <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      placeholder="Enter the agent name"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="assistantId"
              rules={{ required: "Agent ID is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Agent ID <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      placeholder="Enter the agent ID"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="phoneNumberId"
              rules={{ required: "Phone Number ID is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Phone Number ID <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      placeholder="Enter the phone number ID"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex justify-end gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                Update Category
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default EditCategoryForm;
