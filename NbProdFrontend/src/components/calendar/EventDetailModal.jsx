"use client";

import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Calendar as CalendarIcon,
  Clock,
  Mail,
  MapPin,
  Video,
  Save,
  X,
  Trash2,
  Loader2,
  Edit2
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function EventDetailModal({ 
  event, 
  booking, 
  open, 
  onOpenChange,
  onEventUpdated,
  onEventDeleted 
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    startTime: '',
    endTime: '',
    durationMinutes: 60,
    attendeeEmail: '',
    location: '',
    createMeetingLink: false
  });

  // Load event details when modal opens
  useEffect(() => {
    if (open && event?.eventId && !isEditing) {
      loadEventDetails();
    } else if (booking) {
      // Initialize from booking data
      const bookingDate = booking.lastBookingDetails?.eventDateTime;
      if (bookingDate) {
        try {
          const start = parseISO(bookingDate);
          const duration = booking.lastBookingDetails?.durationMinutes || 60;
          const end = new Date(start.getTime() + duration * 60 * 1000);
          
          setFormData({
            title: booking.name || '',
            description: '',
            startTime: format(start, "yyyy-MM-dd'T'HH:mm"),
            endTime: format(end, "yyyy-MM-dd'T'HH:mm"),
            durationMinutes: duration,
            attendeeEmail: booking.email || '',
            location: '',
            createMeetingLink: false
          });
        } catch (e) {
          console.error('Error parsing booking date:', e);
        }
      }
    }
  }, [open, event, booking, isEditing]);

  const loadEventDetails = async () => {
    if (!event?.eventId) return;
    
    try {
      const res = await api.get(`/api/integrations/calendar/google/events/${event.eventId}`);
      const eventData = res.data.event;
      
      if (eventData) {
        const start = eventData.start?.dateTime ? parseISO(eventData.start.dateTime) : new Date();
        const end = eventData.end?.dateTime ? parseISO(eventData.end.dateTime) : new Date();
        const duration = Math.round((end - start) / (1000 * 60));
        
        setFormData({
          title: eventData.summary || '',
          description: eventData.description || '',
          startTime: format(start, "yyyy-MM-dd'T'HH:mm"),
          endTime: format(end, "yyyy-MM-dd'T'HH:mm"),
          durationMinutes: duration,
          attendeeEmail: eventData.attendees?.[0]?.email || '',
          location: eventData.location || '',
          createMeetingLink: !!eventData.conferenceData
        });
      }
    } catch (error) {
      console.error('Error loading event details:', error);
      toast.error('Failed to load event details');
    }
  };

  const updateMutation = useMutation({
    mutationFn: async (data) => {
      const res = await api.put(`/api/integrations/calendar/google/events/${event?.eventId || booking?.lastBookingDetails?.eventId}`, data);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Event updated successfully');
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ["bookings-for-range"] });
      queryClient.invalidateQueries({ queryKey: ["calendar-embed-url"] });
      if (onEventUpdated) onEventUpdated();
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Failed to update event');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const eventId = event?.eventId || booking?.lastBookingDetails?.eventId;
      const res = await api.delete(`/api/integrations/calendar/google/events/${eventId}`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Event deleted successfully');
      setShowDeleteConfirm(false);
      // Invalidate queries to refresh data
      queryClient.invalidateQueries({ queryKey: ["bookings-for-range"] });
      queryClient.invalidateQueries({ queryKey: ["calendar-embed-url"] });
      // Call callback to refresh parent component
      if (onEventDeleted) {
        onEventDeleted();
      }
      // Close modal after a short delay to allow callback to execute
      setTimeout(() => {
        onOpenChange(false);
      }, 100);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Failed to delete event');
      setShowDeleteConfirm(false);
    }
  });

  const handleSave = () => {
    if (!formData.title.trim()) {
      toast.error('Event title is required');
      return;
    }

    const startISO = new Date(formData.startTime).toISOString();
    const endISO = formData.endTime 
      ? new Date(formData.endTime).toISOString()
      : new Date(new Date(formData.startTime).getTime() + formData.durationMinutes * 60 * 1000).toISOString();

    updateMutation.mutate({
      title: formData.title,
      description: formData.description,
      startTime: startISO,
      endTime: endISO,
      durationMinutes: formData.durationMinutes,
      attendeeEmail: formData.attendeeEmail || undefined,
      location: formData.location || undefined,
      createMeetingLink: formData.createMeetingLink
    });
  };

  const handleDelete = () => {
    setShowDeleteConfirm(true);
  };

  const confirmDelete = () => {
    deleteMutation.mutate();
  };

  const handleStartTimeChange = (value) => {
    setFormData(prev => {
      const newStart = new Date(value);
      const oldStart = prev.startTime ? new Date(prev.startTime) : new Date();
      const duration = prev.endTime && prev.startTime
        ? new Date(prev.endTime) - new Date(prev.startTime)
        : prev.durationMinutes * 60 * 1000;
      const newEnd = new Date(newStart.getTime() + duration);
      
      return {
        ...prev,
        startTime: value,
        endTime: format(newEnd, "yyyy-MM-dd'T'HH:mm"),
        durationMinutes: Math.round(duration / (1000 * 60))
      };
    });
  };

  const handleDurationChange = (minutes) => {
    setFormData(prev => {
      const start = prev.startTime ? new Date(prev.startTime) : new Date();
      const end = new Date(start.getTime() + minutes * 60 * 1000);
      return {
        ...prev,
        durationMinutes: minutes,
        endTime: format(end, "yyyy-MM-dd'T'HH:mm")
      };
    });
  };

  if (!open) return null;

  const eventId = event?.eventId || booking?.lastBookingDetails?.eventId;
  const hasEventId = !!eventId;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>{isEditing ? 'Edit Event' : 'Event Details'}</span>
              {!isEditing && hasEventId && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsEditing(true)}
                  >
                    <Edit2 className="h-4 w-4 mr-2" />
                    Edit
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleDelete}
                    disabled={deleteMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete
                  </Button>
                </div>
              )}
            </DialogTitle>
            <DialogDescription>
              {isEditing 
                ? 'Update event details. Changes will be saved to Google Calendar.'
                : 'View event information from Google Calendar.'
              }
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {!hasEventId && (
              <Alert>
                <AlertDescription>
                  This booking doesn't have a linked Google Calendar event. You can create one from the workflow.
                </AlertDescription>
              </Alert>
            )}

            {/* Title */}
            <div className="space-y-2">
              <Label>Event Title *</Label>
              {isEditing ? (
                <Input
                  value={formData.title}
                  onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                  placeholder="Event title"
                />
              ) : (
                <div className="p-2 bg-muted rounded-md">
                  {formData.title || booking?.name || 'No title'}
                </div>
              )}
            </div>

            {/* Description */}
            <div className="space-y-2">
              <Label>Description</Label>
              {isEditing ? (
                <Textarea
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Event description"
                  rows={3}
                />
              ) : (
                <div className="p-2 bg-muted rounded-md min-h-[60px]">
                  {formData.description || 'No description'}
                </div>
              )}
            </div>

            {/* Date & Time */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Start Date & Time *</Label>
                {isEditing ? (
                  <Input
                    type="datetime-local"
                    value={formData.startTime}
                    onChange={(e) => handleStartTimeChange(e.target.value)}
                  />
                ) : (
                  <div className="p-2 bg-muted rounded-md flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                    {formData.startTime 
                      ? format(new Date(formData.startTime), 'MMM d, yyyy • h:mm a')
                      : booking?.lastBookingDetails?.eventDateTime
                      ? format(parseISO(booking.lastBookingDetails.eventDateTime), 'MMM d, yyyy • h:mm a')
                      : 'No date set'
                    }
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label>Duration (minutes)</Label>
                {isEditing ? (
                  <Input
                    type="number"
                    value={formData.durationMinutes}
                    onChange={(e) => handleDurationChange(parseInt(e.target.value) || 60)}
                    min={1}
                  />
                ) : (
                  <div className="p-2 bg-muted rounded-md flex items-center gap-2">
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    {formData.durationMinutes || 60} minutes
                  </div>
                )}
              </div>
            </div>

            {/* End Time (read-only when editing) */}
            {isEditing && (
              <div className="space-y-2">
                <Label>End Date & Time</Label>
                <Input
                  type="datetime-local"
                  value={formData.endTime}
                  onChange={(e) => setFormData(prev => ({ ...prev, endTime: e.target.value }))}
                />
              </div>
            )}

            {/* Attendee Email */}
            <div className="space-y-2">
              <Label>Attendee Email</Label>
              {isEditing ? (
                <Input
                  type="email"
                  value={formData.attendeeEmail}
                  onChange={(e) => setFormData(prev => ({ ...prev, attendeeEmail: e.target.value }))}
                  placeholder="attendee@example.com"
                />
              ) : (
                <div className="p-2 bg-muted rounded-md flex items-center gap-2">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  {formData.attendeeEmail || booking?.email || 'No attendee'}
                </div>
              )}
            </div>

            {/* Location */}
            <div className="space-y-2">
              <Label>Location</Label>
              {isEditing ? (
                <Input
                  value={formData.location}
                  onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                  placeholder="Event location"
                />
              ) : (
                <div className="p-2 bg-muted rounded-md flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  {formData.location || 'No location'}
                </div>
              )}
            </div>

            {/* Meeting Link */}
            {isEditing && (
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="meetingLink"
                  checked={formData.createMeetingLink}
                  onChange={(e) => setFormData(prev => ({ ...prev, createMeetingLink: e.target.checked }))}
                  className="rounded"
                />
                <Label htmlFor="meetingLink" className="flex items-center gap-2 cursor-pointer">
                  <Video className="h-4 w-4" />
                  Create Google Meet link
                </Label>
              </div>
            )}
          </div>

          <DialogFooter>
            {isEditing ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setIsEditing(false);
                    if (event?.eventId) loadEventDetails();
                  }}
                  disabled={updateMutation.isPending}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSave}
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-2" />
                      Save Changes
                    </>
                  )}
                </Button>
              </>
            ) : (
              <Button onClick={() => onOpenChange(false)}>
                Close
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Event</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this event from Google Calendar? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Delete Event'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
