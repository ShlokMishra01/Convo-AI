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
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import React, { useEffect } from "react";

const EditLeadForm = ({ isOpen, onClose, onSubmit, leadData }) => {
  const form = useForm({
    defaultValues: {
      firstName: leadData?.firstName || "",
      lastName: leadData?.lastName || "",
      email: leadData?.email || "",
      phone: leadData?.phone || "",
      city: leadData?.city || "",
      country: leadData?.country || "",
      leadSource: leadData?.leadSource || "",
      category: leadData?.category || "",
      leadStage: leadData?.leadStage || "",
      productName: leadData?.productName || "",
      productId: leadData?.productId || "",
    },
  });

  // Add useEffect to reset form when leadData changes
  useEffect(() => {
    if (leadData) {
      form.reset({
        firstName: leadData.firstName || "",
        lastName: leadData.lastName || "",
        email: leadData.email || "",
        phone: leadData.phone || "",
        city: leadData.city || "",
        country: leadData.country || "",
        leadSource: leadData.leadSource || "",
        category: leadData.category || "",
        leadStage: leadData.leadStage || "",
        productName: leadData.productName || "",
        productId: leadData.productId || "",
      });
    }
  }, [leadData, form]);

  const api = useApi();
  const { activeUserId, activeAgencyId } = useAuthStore();

  const { data: categories = [], isLoading: isCategoriesLoading } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId],
    queryFn: async () => {
      try {
        const response = await api.get('/category/get-categories');
        return response.data.categories || [];
      } catch (error) {
        toast.error("Failed to fetch voice agents");
        return [];
      }
    },
    enabled: isOpen
  });

  const handleSubmit = async (data) => {
    try {
      await onSubmit(data);
      form.reset();
      onClose();
    } catch (error) {
      toast.error("Failed to update lead");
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
          <DialogTitle>Edit Lead</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="category"
              rules={{ required: "Voice Agent is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Voice Agent</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a voice agent" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent className="cursor-pointer">
                      {categories.map((category) => (
                        <SelectItem key={category._id} value={category._id} className="cursor-pointer border-b  py-2 px-4 hover:bg-primary/5">
                        {category.category}
                      </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="firstName"
              rules={{ required: "First name is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>First Name</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Last Name</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              rules={{ 
                required: "Email is required",
                pattern: {
                  value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                  message: "Invalid email address"
                }
              }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input {...field} type="email" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="phone"
              rules={{ required: "Phone number is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Phone Number</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="city"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>City</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="country"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Country</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="leadSource"
              rules={{ required: "Lead source is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Lead Source</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="leadStage"
              rules={{ required: "Lead stage is required" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Lead Stage</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a lead stage" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="New">New</SelectItem>
                      <SelectItem value="Assigned">Assigned</SelectItem>
                      <SelectItem value="processing">In-Progress</SelectItem>
                      <SelectItem value="Completed">Completed</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="productName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Product Name</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="productId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Product ID</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="w-full">Update Lead</Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
};

export default EditLeadForm; 