const mongoose = require('mongoose');

/**
 * ProviderConfig Model
 * Stores dynamic field mapping configuration for each communication provider
 * Each provider can have different API structures, so we need flexible mapping
 */
const providerConfigSchema = mongoose.Schema({
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunicationProvider',
    required: true,
    unique: true,
    index: true
  },
  providerName: {
    type: String,
    required: true,
    enum: ['mailchimp', 'sendgrid', 'mailerlite', 'resend', 'postmark', 'mailgun', 
           'gupshup', 'aisensy', 'interakt', 'wati', '360dialog', 'twilio_whatsapp',
           'twilio', 'messagebird', 'vonage', 'plivo']
  },
  
  // Field mappings - maps API fields to lead fields/static values/computed expressions
  fieldMappings: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
    default: {}
  },
  
  // Template parameters mapping
  templateParamsMapping: [{
    position: {
      type: Number,
      required: true
    },
    leadField: {
      type: String,
      required: false  // Can be computed expression
    },
    expression: {
      type: String,  // Template expression like "{{lead.firstName}} {{lead.lastName}}"
      required: false
    },
    transform: {
      type: String,  // Transform function name
      required: false
    },
    transformArgs: [String],  // Arguments for transform function
    defaultValue: mongoose.Schema.Types.Mixed
  }],
  
  // Media configuration
  mediaConfig: {
    enabled: {
      type: Boolean,
      default: false
    },
    structure: {
      url: {
        source: {
          type: String,
          enum: ['lead_field', 'static', 'computed'],
          default: 'lead_field'
        },
        leadField: String,
        staticValue: String,
        expression: String,
        required: {
          type: Boolean,
          default: false
        },
        defaultValue: String
      },
      filename: {
        source: {
          type: String,
          enum: ['lead_field', 'static', 'computed'],
          default: 'lead_field'
        },
        leadField: String,
        staticValue: String,
        expression: String,
        required: {
          type: Boolean,
          default: false
        },
        defaultValue: String
      }
    },
    validation: {
      allowedTypes: [String],  // ['image', 'video', 'document']
      maxSize: {
        type: String,
        default: '10MB'
      },
      requiredFormats: [String]  // ['jpg', 'png', 'mp4', 'pdf']
    }
  },
  
  // Default payload structure (for nested objects like media, tags, etc.)
  defaultPayload: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  
  // Variable extraction rules
  variableExtraction: {
    pattern: {
      type: String,
      default: '{{1}}'  // Pattern for variables in templates
    },
    positionBased: {
      type: Boolean,
      default: true  // true for {{1}}, {{2}} vs named variables
    }
  }
}, {
  timestamps: true
});

// Indexes
providerConfigSchema.index({ providerId: 1 }, { unique: true });
providerConfigSchema.index({ providerName: 1 });

module.exports = mongoose.model('ProviderConfig', providerConfigSchema);
