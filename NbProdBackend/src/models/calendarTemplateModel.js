const mongoose = require('mongoose');

/**
 * CalendarTemplate Model
 * Category-specific calendar event templates for easy workflow configuration
 */
const calendarTemplateSchema = new mongoose.Schema({
  // Multi-tenancy
  agencyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agency',
    required: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  
  // Category reference (required - templates are category-specific)
  categoryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: true,
    index: true
  },
  
  // Provider reference (which calendar to use)
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunicationProvider',
    required: true,
    index: true
  },
  
  // Template details
  templateName: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    default: ''
  },
  
  // Event configuration
  title: {
    type: String,
    required: true,
    default: 'Meeting with {{lead.firstName}}'
  },
  // Keyword/tag to identify booking events (e.g., "[BOOKING]", "[NEOBOUND]", category name)
  // This helps filter events in Google Calendar to show only booking-related events
  eventKeyword: {
    type: String,
    default: '[BOOKING]',
    trim: true
  },
  eventDescription: {
    type: String,
    default: ''
  },
  durationMinutes: {
    type: Number,
    default: 60,
    min: 1
  },
  
  // Start time configuration
  startTimeField: {
    type: String,
    required: true,
    default: 'call_later_datetime'
  },
  // Variable template for start time (e.g., "{{context.structuredData.reservation_time}}")
  startTimeTemplate: {
    type: String,
    default: ''
  },
  
  // Meeting link settings
  sendMeetingLink: {
    type: Boolean,
    default: true
  },
  
  // Booking type
  isInternalBooking: {
    type: Boolean,
    default: false
  },
  
  // Attendee configuration
  attendeeEmailSource: {
    type: String,
    default: '{{lead.email}}'
  },
  
  // Status
  isActive: {
    type: Boolean,
    default: true,
    index: true
  },
  
  // Usage tracking
  usedInWorkflows: {
    type: Number,
    default: 0
  },
  lastUsedAt: Date,
  
  // Metadata
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Indexes for performance
calendarTemplateSchema.index({ categoryId: 1, providerId: 1 });
calendarTemplateSchema.index({ userId: 1, categoryId: 1 });
calendarTemplateSchema.index({ agencyId: 1, categoryId: 1 });
calendarTemplateSchema.index({ isActive: 1 });

// Ensure unique template name per category and provider
calendarTemplateSchema.index(
  { categoryId: 1, providerId: 1, templateName: 1 },
  { unique: true }
);

module.exports = mongoose.model('CalendarTemplate', calendarTemplateSchema);
