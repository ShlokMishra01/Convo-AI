const mongoose = require('mongoose');

const messageTemplateSchema = new mongoose.Schema({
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
  
  // Category reference (for dynamic lead schema)
  categoryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: false,
    index: true
  },
  
  // Provider reference
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunicationProvider',
    required: true,
    index: true
  },
  providerType: {
    type: String,
    enum: ['email', 'sms', 'whatsapp'],
    required: true,
    index: true
  },
  providerName: {
    type: String,
    required: true
  },
  
  // Template details from provider
  externalTemplateId: {
    type: String,
    required: true
  },
  templateName: {
    type: String,
    required: true,
    trim: true
  },
  templateContent: String,
  subject: String, // For email templates
  thumbnail: String, // Template preview image URL
  
  // WhatsApp specific
  status: {
    type: String,
    enum: ['approved', 'pending', 'rejected', 'active'],
    default: 'active'
  },
  category: {
    type: String,
    enum: ['marketing', 'transactional', 'utility', 'authentication']
  },
  language: {
    type: String,
    default: 'en'
  },
  
  // Variables/Parameters
  variables: [{
    name: String,
    position: Number,
    type: {
      type: String,
      enum: ['text', 'number', 'date', 'url', 'image', 'video', 'document']
    },
    required: Boolean,
    example: String
  }],
  
  // Header (for WhatsApp)
  header: {
    type: {
      type: String,
      enum: ['text', 'image', 'video', 'document', 'none']
    },
    content: String,
    hasVariable: Boolean
  },
  
  // Footer (for WhatsApp)
  footer: String,
  
  // Buttons (for WhatsApp)
  buttons: [{
    type: {
      type: String,
      enum: ['quick_reply', 'url', 'phone_number']
    },
    text: String,
    url: String,
    phoneNumber: String
  }],
  
  // Cache metadata
  fetchedAt: Date,
  lastUpdatedAt: Date,
  isActive: {
    type: Boolean,
    default: true,
    index: true
  },
  // Manual template flag - for templates added manually (e.g., AiSensy campaigns)
  manuallyAdded: {
    type: Boolean,
    default: false,
    index: true
  },
  
  // Usage tracking
  usedInWorkflows: {
    type: Number,
    default: 0
  },
  totalSent: {
    type: Number,
    default: 0
  },
  lastUsedAt: Date,
  
  // Campaign/Template-specific configuration
  // Field mappings and media config for this specific template/campaign
  campaignConfig: {
    // Destination mapping (for AiSensy destination/phone field)
    destinationMapping: {
      leadField: {
        type: String,
        default: 'phone'
      },
      defaultValue: {
        type: String,
        default: ''
      }
    },
    
    // Source mapping (for AiSensy source field)
    sourceMapping: {
      staticValue: {
        type: String,
        default: 'workflow'
      }
    },
    
    // UserName mapping (for AiSensy userName field)
    userNameMapping: {
      leadField: {
        type: String,
        required: false
      },
      expression: {
        type: String,  // Template expression like "{{lead.firstName}} {{lead.lastName}}"
        required: false
      },
      transform: {
        type: String,
        required: false
      },
      transformArgs: [String],
      defaultValue: {
        type: String,
        default: 'Customer'
      }
    },
    
    // Field mappings for template parameters
    templateParamsMapping: [{
      position: {
        type: Number,
        required: true
      },
      leadField: {
        type: String,
        required: false
      },
      expression: {
        type: String,  // Template expression like "{{lead.firstName}} {{lead.lastName}}"
        required: false
      },
      transform: {
        type: String,
        required: false
      },
      transformArgs: [String],
      defaultValue: mongoose.Schema.Types.Mixed
    }],
    
    // Media configuration
    mediaConfig: {
      enabled: {
        type: Boolean,
        default: false
      },
      source: {
        type: String,
        enum: ['static', 'lead_field', 'template_header'],
        default: 'static'
      },
      // If source is 'static'
      staticMedia: {
        url: String,
        filename: String,
        type: {
          type: String,
          enum: ['image', 'video', 'document']
        }
      },
      // If source is 'lead_field'
      leadFieldMapping: {
        urlField: String,
        filenameField: String
      },
      // If source is 'template_header'
      useTemplateHeader: {
        type: Boolean,
        default: false
      }
    },
    
    // Email-specific mappings (for Mailchimp and other email providers)
    toMapping: {
      leadField: {
        type: String,
        default: 'email'
      },
      defaultValue: {
        type: String,
        default: ''
      }
    },
    
    fromMapping: {
      staticValue: {
        type: String,
        default: ''
      }
    },
    
    subjectMapping: {
      leadField: {
        type: String,
        required: false
      },
      expression: {
        type: String,
        required: false
      },
      staticValue: {
        type: String,
        required: false
      },
      transform: {
        type: String,
        required: false
      },
      transformArgs: [String],
      defaultValue: {
        type: String,
        default: ''
      }
    },
    
    // Merge fields mapping (for Mailchimp merge tags like *|FNAME|*, *|LNAME|*)
    mergeFieldsMapping: [{
      mergeTag: {
        type: String,
        required: true  // Mailchimp merge tag like FNAME, LNAME, EMAIL
      },
      leadField: {
        type: String,
        required: false
      },
      expression: {
        type: String,
        required: false
      },
      transform: {
        type: String,
        required: false
      },
      transformArgs: [String],
      defaultValue: mongoose.Schema.Types.Mixed
    }]
  }
}, {
  timestamps: true
});

// Indexes for performance
messageTemplateSchema.index({ userId: 1, providerId: 1 });
messageTemplateSchema.index({ providerId: 1, isActive: 1 });
messageTemplateSchema.index({ userId: 1, providerType: 1, isActive: 1 });
messageTemplateSchema.index({ externalTemplateId: 1, providerId: 1 }, { unique: true });

module.exports = mongoose.model('MessageTemplate', messageTemplateSchema);
