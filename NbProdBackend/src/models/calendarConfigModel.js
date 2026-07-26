const mongoose = require('mongoose');

/**
 * CalendarConfig Model
 * Category-specific calendar configurations (separate from provider-level defaults)
 */
const calendarConfigSchema = new mongoose.Schema({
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
  
  // Category reference (optional - null means default/global config)
  categoryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: false,
    index: true,
    default: null
  },
  
  // Provider reference
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunicationProvider',
    required: true,
    index: true
  },
  
  // Configuration
  useCase: {
    type: String,
    enum: ['meeting', 'appointment', 'booking', 'custom'],
    default: 'custom'
  },
  defaultTitle: {
    type: String,
    default: 'Meeting with {{lead.firstName}}'
  },
  defaultDescription: {
    type: String,
    default: ''
  },
  defaultDurationMinutes: {
    type: Number,
    default: 60
  },
  sendMeetingLink: {
    type: Boolean,
    default: true
  },
  meetingLinkRequired: {
    type: Boolean,
    default: false
  },
  bookingType: {
    type: String,
    enum: ['internal', 'external', 'both'],
    default: 'both'
  },
  defaultStartTimeField: {
    type: String,
    default: 'call_later_datetime'
  },
  defaultAttendeeEmailSource: {
    type: String,
    default: '{{lead.email}}'
  },
  timezone: {
    type: String,
    default: 'UTC'
  },
  reminders: [{
    type: Number
  }],
  
  // Metadata
  isActive: {
    type: Boolean,
    default: true,
    index: true
  }
}, {
  timestamps: true
});

// Indexes
calendarConfigSchema.index({ providerId: 1, categoryId: 1 }, { unique: true });
calendarConfigSchema.index({ userId: 1, providerId: 1 });
calendarConfigSchema.index({ agencyId: 1, providerId: 1 });
calendarConfigSchema.index({ isActive: 1 });

module.exports = mongoose.model('CalendarConfig', calendarConfigSchema);
