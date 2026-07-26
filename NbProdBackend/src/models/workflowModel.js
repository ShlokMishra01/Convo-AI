const mongoose = require('mongoose');

const workflowSchema = new mongoose.Schema({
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
  
  // Basic info
  name: {
    type: String,
    required: true,
    trim: true
  },
  description: String,
  
  // Lead Category - workflow is scoped to a specific category
  categoryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: true,
    index: true
  },
  
  category: {
    type: String,
    enum: ['lead_nurturing', 'follow_up', 'notification', 'custom'],
    default: 'custom'
  },
  
  // React Flow canvas data (visual builder state)
  canvasData: {
    type: mongoose.Schema.Types.Mixed,
    default: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }
  },
  
  // Status
  isActive: {
    type: Boolean,
    default: false,
    index: true
  },
  isDraft: {
    type: Boolean,
    default: true
  },
  
  // Trigger configuration
  trigger: {
    type: {
      type: String,
      enum: ['call_outcome', 'lead_stage', 'lead_created', 'lead_updated', 'custom_field_change', 'time_based', 'manual'],
      required: true,
      index: true
    },
    
    // For call_outcome trigger
    callOutcome: [String],
    
    // For lead_stage trigger
    leadStage: [String],
    
    // For lead_created trigger
    leadSource: [String],
    
    // For custom_field_change trigger
    customField: {
      field: String,
      operator: String,
      value: mongoose.Schema.Types.Mixed
    },
    
    // For time_based trigger
    timeConfig: {
      delay: Number,
      specificTime: String,
      days: [String],
      timezone: String
    },
    
    // Category filter (optional)
    categories: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category'
    }]
  },
  
  // Conditions (must be true for workflow to execute)
  conditions: [{
    field: String,
    operator: {
      type: String,
      enum: ['equals', 'not_equals', 'contains', 'not_contains', 'greater_than', 'less_than', 'is_empty', 'is_not_empty', 'in', 'not_in']
    },
    value: mongoose.Schema.Types.Mixed,
    logicOperator: {
      type: String,
      enum: ['AND', 'OR'],
      default: 'AND'
    }
  }],
  
  // Actions to execute
  actions: [{
    type: {
      type: String,
      enum: ['send_email', 'send_sms', 'send_whatsapp', 'update_lead', 'add_tag', 'remove_tag', 'change_stage', 'add_note', 'if_else', 'create_task', 'webhook', 'wait', 'create_calendar_event'],
      required: true
    },
    order: {
      type: Number,
      required: true
    },
    
    // For send_email/sms/whatsapp
    providerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommunicationProvider'
    },
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MessageTemplate'
    },
    
    // Variable mapping
    variableMapping: [{
      templateVariable: String,
      leadField: String,
      defaultValue: String,
      transform: {
        type: String,
        enum: ['none', 'uppercase', 'lowercase', 'capitalize', 'date_format']
      }
    }],
    
    // For send_email specific
    emailConfig: {
      to: String,
      customEmail: String,
      cc: [String],
      bcc: [String],
      replyTo: String
    },
    
    // For send_sms/whatsapp specific
    phoneConfig: {
      to: String,
      customPhone: String
    },
    
    // For update_lead
    leadUpdate: {
      field: String,
      value: mongoose.Schema.Types.Mixed,
      operation: {
        type: String,
        enum: ['set', 'append', 'increment']
      }
    },
    
    // For webhook
    webhookConfig: {
      url: String,
      method: {
        type: String,
        enum: ['POST', 'GET', 'PUT', 'PATCH']
      },
      headers: mongoose.Schema.Types.Mixed,
      body: mongoose.Schema.Types.Mixed,
      authentication: {
        type: {
          type: String,
          enum: ['none', 'bearer', 'basic', 'api_key']
        },
        credentials: mongoose.Schema.Types.Mixed
      }
    },
    
    // For wait
    waitConfig: {
      duration: Number,
      until: String,
      time: String
    },
    
    // For create_calendar_event
    calendarConfig: {
      providerId: { type: mongoose.Schema.Types.ObjectId, ref: 'CommunicationProvider' },
      // Link to reusable calendar template (Google Calendar integration)
      templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'CalendarTemplate' },
      // Optional overrides (we typically rely on the template now)
      title: String,
      description: String,
      startTime: String,
      endTime: String,
      durationMinutes: Number,
      attendeeEmail: String,
      timezone: String,
      // Booking settings
      sendMeetingLink: Boolean,
      isInternalBooking: Boolean
    },
    
    // For remove_tag / add_tag with config
    tagConfig: {
      tag: String
    },

    // For change_stage
    stageConfig: {
      stage: String,
      subStage: String
    },

    // For add_note
    noteConfig: {
      text: String
    },

    // For if_else branching
    ifElseConfig: {
      conditions: [{
        field: String,
        operator: {
          type: String,
          enum: ['equals', 'not_equals', 'contains', 'not_contains', 'greater_than', 'less_than', 'is_empty', 'is_not_empty', 'in', 'not_in']
        },
        value: mongoose.Schema.Types.Mixed,
        logicOperator: {
          type: String,
          enum: ['AND', 'OR'],
          default: 'AND'
        }
      }],
      thenActions: [mongoose.Schema.Types.Mixed],
      elseActions: [mongoose.Schema.Types.Mixed]
    },

    // Delay before this action
    delay: {
      type: Number,
      default: 0
    },
    
    // Retry configuration
    retryOnFailure: {
      type: Boolean,
      default: true
    },
    maxRetries: {
      type: Number,
      default: 3
    },
    retryDelay: {
      type: Number,
      default: 1
    },
    
    // Conditional execution
    executeIf: [{
      field: String,
      operator: String,
      value: mongoose.Schema.Types.Mixed
    }]
  }],
  
  // Workflow settings
  settings: {
    stopOnError: {
      type: Boolean,
      default: false
    },
    allowMultipleTriggers: {
      type: Boolean,
      default: true
    },
    cooldownPeriod: {
      type: Number,
      default: 0
    },
    maxExecutionsPerLead: {
      type: Number,
      default: 0
    },
    excludeDnd: {
      type: Boolean,
      default: true
    },
    businessHoursOnly: {
      type: Boolean,
      default: false
    },
    timezone: {
      type: String,
      default: 'Asia/Kolkata'
    }
  },
  
  // Analytics
  stats: {
    totalTriggers: {
      type: Number,
      default: 0
    },
    successfulExecutions: {
      type: Number,
      default: 0
    },
    failedExecutions: {
      type: Number,
      default: 0
    },
    lastTriggered: Date,
    averageExecutionTime: {
      type: Number,
      default: 0
    },
    actionStats: [{
      actionId: mongoose.Schema.Types.ObjectId,
      sent: Number,
      failed: Number,
      opened: Number,
      clicked: Number
    }]
  },
  
  // Version control
  version: {
    type: Number,
    default: 1
  },
  publishedVersion: Number,
  lastPublishedAt: Date,
  
  // Template/Sharing
  isTemplate: {
    type: Boolean,
    default: false
  },
  templateCategory: String,
  clonedFrom: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Workflow'
  },
  
  // Metadata
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  lastModifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Indexes for performance
workflowSchema.index({ userId: 1, isActive: 1 });
workflowSchema.index({ agencyId: 1, isActive: 1 });
workflowSchema.index({ 'trigger.type': 1, isActive: 1 });
workflowSchema.index({ 'trigger.callOutcome': 1, isActive: 1 });
workflowSchema.index({ userId: 1, isActive: 1, 'trigger.categories': 1 });
workflowSchema.index({ categoryId: 1, isActive: 1 });

module.exports = mongoose.model('Workflow', workflowSchema);
