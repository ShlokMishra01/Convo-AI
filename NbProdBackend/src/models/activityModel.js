const mongoose = require('mongoose');

const activitySchema = new mongoose.Schema({
    // Multi-tenancy
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    agencyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Agency',
        index: true
    },
    authorName: {
        type: String,
    },
    leadId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lead',
        required: true,
        index: true
    },
    
    // Activity classification
    activityType: {
        type: String,
        required: true,
        index: true
    },
    activityCategory: {
        type: String,
        enum: ['communication', 'system', 'manual', 'workflow'],
        required: true,
        index: true
    },
    activitySubType: {
        type: String,
        // Examples: 'email_sent', 'email_received', 'whatsapp_sent', 'call_made', 
        // 'stage_changed', 'field_updated', 'workflow_triggered', 'workflow_completed'
        index: true
    },
    
    // Activity details
    activityTitle: {
        type: String,
    },
    description: {
        type: String, // Rich description for display
    },
    
    // Rich metadata for different activity types
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        // Structure varies by activity type:
        // Email: { to, from, subject, templateName, providerName, messageId }
        // WhatsApp: { to, templateName, providerName, messageId }
        // Call: { duration, outcome, recordingUrl, transcript }
        // Stage: { from, to, reason }
        // Field: { field, oldValue, newValue }
        // Workflow: { workflowName, triggerType, actionCount, status }
    },
    
    // Status tracking
    status: {
        type: String,
        enum: ['success', 'failed', 'pending', 'delivered', 'read', 'bounced'],
        default: 'success'
    },
    
    // Related entities
    relatedEntityId: {
        type: mongoose.Schema.Types.ObjectId,
        // Can reference: WorkflowExecution, Call, MessageTemplate, etc.
        index: true
    },
    relatedEntityType: {
        type: String,
        enum: ['workflow_execution', 'call', 'template', 'provider', null],
    },
    
    // UI helpers
    icon: {
        type: String, // Icon name for UI (e.g., 'mail', 'phone', 'message-square', 'refresh-cw')
    },
    color: {
        type: String, // Color code for UI (e.g., '#3b82f6' for blue)
    },
    
    // System vs manual
    isSystemGenerated: {
        type: Boolean,
        default: false,
        index: true
    },
    
    // Legacy data field (for backward compatibility)
    data: {
        type: Object,
    },
    
    // Performed by (can be system or user)
    performedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        // If null, it's system-generated
    },
    
    // Error tracking
    error: {
        type: String,
    },
    errorDetails: {
        type: Object,
    },
}, { 
    timestamps: true 
}); 

// Indexes for performance
activitySchema.index({ leadId: 1, createdAt: -1 });
activitySchema.index({ leadId: 1, activityCategory: 1, createdAt: -1 });
activitySchema.index({ leadId: 1, activityType: 1, createdAt: -1 });
activitySchema.index({ user: 1, createdAt: -1 });
activitySchema.index({ agencyId: 1, createdAt: -1 });
activitySchema.index({ isSystemGenerated: 1, createdAt: -1 });

module.exports = mongoose.model('Activity', activitySchema);