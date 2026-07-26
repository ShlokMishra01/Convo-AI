const mongoose = require('mongoose');

const communicationProviderSchema = new mongoose.Schema({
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
  
  // Provider details
  type: {
    type: String,
    enum: ['email', 'sms', 'whatsapp', 'calendar'],
    required: true,
    index: true
  },
  provider: {
    type: String,
    enum: [
      // Email providers
      'mailchimp', 'mailerlite', 'sendgrid', 'resend', 'postmark', 'mailgun',
      // WhatsApp providers
      'gupshup', 'aisensy', 'interakt', 'wati', '360dialog', 'twilio_whatsapp',
      // SMS providers
      'twilio', 'messagebird', 'vonage', 'plivo',
      // Calendar providers
      'google_calendar', 'calcom'
    ],
    required: true
  },
  displayName: {
    type: String,
    required: true,
    trim: true
  },
  
  // Credentials (stored as encrypted JSON string)
  // The entire credentials object is encrypted as a single string
  credentials: {
    type: String,
    required: true
  },
  
  // Status
  isActive: {
    type: Boolean,
    default: true,
    index: true
  },
  isDefault: {
    type: Boolean,
    default: false,
    index: true
  },
  connectionStatus: {
    type: String,
    enum: ['connected', 'disconnected', 'error'],
    default: 'disconnected'
  },
  lastTestResult: {
    success: Boolean,
    message: String,
    testedAt: Date
  },
  
  // Template cache metadata
  templatesCached: {
    type: Boolean,
    default: false
  },
  lastTemplateFetch: Date,
  templateCount: {
    type: Number,
    default: 0
  },
  
  // Usage tracking
  totalMessagesSent: {
    type: Number,
    default: 0
  },
  lastUsedAt: Date,
  
  // Metadata
  connectedAt: Date,
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  // Calendar-specific metadata
  calendarEmail: {
    type: String,
    trim: true
  },
  calendarMetadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  // Default keyword/tag for booking events (can be overridden by template)
  // Used to filter/identify booking events in Google Calendar
  bookingEventKeyword: {
    type: String,
    default: '[BOOKING]',
    trim: true
  }
}, {
  timestamps: true
});

// Indexes for performance
communicationProviderSchema.index({ agencyId: 1, userId: 1, type: 1 });
communicationProviderSchema.index({ userId: 1, isActive: 1 });
communicationProviderSchema.index({ agencyId: 1, type: 1, isDefault: 1 });

// Ensure only one default provider per type per user
communicationProviderSchema.index(
  { userId: 1, type: 1, isDefault: 1 },
  { 
    unique: true,
    partialFilterExpression: { isDefault: true }
  }
);

module.exports = mongoose.model('CommunicationProvider', communicationProviderSchema);
