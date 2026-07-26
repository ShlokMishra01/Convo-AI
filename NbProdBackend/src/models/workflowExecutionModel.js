const mongoose = require('mongoose');

const workflowExecutionSchema = new mongoose.Schema({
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
  
  // References
  workflowId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Workflow',
    required: true,
    index: true
  },
  workflowName: String,
  leadId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Lead',
    required: true,
    index: true
  },
  
  // Trigger details
  triggeredBy: {
    type: String,
    enum: ['call_outcome', 'lead_stage', 'lead_created', 'lead_updated', 'custom_field_change', 'time_based', 'manual', 'scheduled']
  },
  triggerData: mongoose.Schema.Types.Mixed,
  
  // Execution status
  status: {
    type: String,
    enum: ['pending', 'running', 'completed', 'failed', 'cancelled'],
    default: 'pending',
    index: true
  },
  startedAt: Date,
  completedAt: Date,
  executionTime: Number,
  
  // Condition evaluation
  conditionsEvaluated: Boolean,
  conditionsPassed: Boolean,
  conditionResults: [{
    field: String,
    operator: String,
    expectedValue: mongoose.Schema.Types.Mixed,
    actualValue: mongoose.Schema.Types.Mixed,
    passed: Boolean
  }],
  
  // Action execution details
  actions: [{
    actionId: mongoose.Schema.Types.ObjectId,
    type: String,
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed', 'skipped']
    },
    startedAt: Date,
    completedAt: Date,
    executionTime: Number,
    
    // Results
    success: Boolean,
    result: mongoose.Schema.Types.Mixed,
    error: String,
    
    // Retry tracking
    attempts: {
      type: Number,
      default: 0
    },
    retryHistory: [{
      attemptNumber: Number,
      attemptedAt: Date,
      success: Boolean,
      error: String
    }],
    
    // Message tracking (for email/sms/whatsapp)
    messageId: String,
    sentTo: String,
    providerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommunicationProvider'
    },
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MessageTemplate'
    },
    
    // Delivery tracking (updated by webhooks)
    deliveryStatus: {
      type: String,
      enum: ['sent', 'delivered', 'read', 'failed', 'bounced']
    },
    deliveredAt: Date,
    readAt: Date,
    clickedAt: Date,
    bouncedAt: Date,
    bounceReason: String
  }],
  
  // Error handling
  error: String,
  errorStack: String,
  errorAction: mongoose.Schema.Types.ObjectId,
  
  // Queue info
  scheduledFor: {
    type: Date,
    index: true
  },
  queuedAt: Date
}, {
  timestamps: true
});

// Indexes for performance
workflowExecutionSchema.index({ workflowId: 1, createdAt: -1 });
workflowExecutionSchema.index({ leadId: 1, createdAt: -1 });
workflowExecutionSchema.index({ userId: 1, status: 1, createdAt: -1 });
workflowExecutionSchema.index({ status: 1, scheduledFor: 1 });
workflowExecutionSchema.index({ 'actions.messageId': 1 });

module.exports = mongoose.model('WorkflowExecution', workflowExecutionSchema);
