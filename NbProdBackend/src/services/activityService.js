/**
 * Activity Service
 * Centralized service for logging all activities related to leads
 * Provides a unified interface for creating activities with proper categorization
 */

const Activity = require('../models/activityModel');
const User = require('../models/userModel');
const Lead = require('../models/leadModel');

/**
 * Activity type definitions with metadata
 */
const ACTIVITY_TYPES = {
  // Communication activities
  EMAIL_SENT: {
    category: 'communication',
    subType: 'email_sent',
    icon: 'mail',
    color: '#3b82f6', // blue
    defaultTitle: 'Email sent'
  },
  EMAIL_RECEIVED: {
    category: 'communication',
    subType: 'email_received',
    icon: 'mail',
    color: '#10b981', // green
    defaultTitle: 'Email received'
  },
  WHATSAPP_SENT: {
    category: 'communication',
    subType: 'whatsapp_sent',
    icon: 'message-square',
    color: '#25d366', // WhatsApp green
    defaultTitle: 'WhatsApp sent'
  },
  WHATSAPP_RECEIVED: {
    category: 'communication',
    subType: 'whatsapp_received',
    icon: 'message-square',
    color: '#10b981',
    defaultTitle: 'WhatsApp received'
  },
  SMS_SENT: {
    category: 'communication',
    subType: 'sms_sent',
    icon: 'message-circle',
    color: '#6366f1', // indigo
    defaultTitle: 'SMS sent'
  },
  SMS_RECEIVED: {
    category: 'communication',
    subType: 'sms_received',
    icon: 'message-circle',
    color: '#10b981',
    defaultTitle: 'SMS received'
  },
  CALL_MADE: {
    category: 'communication',
    subType: 'call_made',
    icon: 'phone',
    color: '#8b5cf6', // purple
    defaultTitle: 'Call made'
  },
  CALL_RECEIVED: {
    category: 'communication',
    subType: 'call_received',
    icon: 'phone',
    color: '#10b981',
    defaultTitle: 'Call received'
  },
  
  // System activities
  LEAD_CREATED: {
    category: 'system',
    subType: 'lead_created',
    icon: 'user-plus',
    color: '#10b981',
    defaultTitle: 'Lead created'
  },
  LEAD_UPDATED: {
    category: 'system',
    subType: 'lead_updated',
    icon: 'edit',
    color: '#f59e0b', // amber
    defaultTitle: 'Lead updated'
  },
  LEAD_DELETED: {
    category: 'system',
    subType: 'lead_deleted',
    icon: 'trash-2',
    color: '#ef4444', // red
    defaultTitle: 'Lead deleted'
  },
  STAGE_CHANGED: {
    category: 'system',
    subType: 'stage_changed',
    icon: 'refresh-cw',
    color: '#6366f1',
    defaultTitle: 'Stage changed'
  },
  FIELD_UPDATED: {
    category: 'system',
    subType: 'field_updated',
    icon: 'edit',
    color: '#f59e0b',
    defaultTitle: 'Field updated'
  },
  LEAD_ASSIGNED: {
    category: 'system',
    subType: 'lead_assigned',
    icon: 'user-check',
    color: '#6366f1',
    defaultTitle: 'Lead assigned'
  },
  LEAD_ADDED_TO_QUEUE: {
    category: 'system',
    subType: 'lead_added_to_queue',
    icon: 'list',
    color: '#8b5cf6',
    defaultTitle: 'Lead added to queue'
  },
  LEAD_REMOVED_FROM_QUEUE: {
    category: 'system',
    subType: 'lead_removed_from_queue',
    icon: 'list-x',
    color: '#f59e0b',
    defaultTitle: 'Lead removed from queue'
  },
  LEAD_COMPLETED: {
    category: 'system',
    subType: 'lead_completed',
    icon: 'check-circle',
    color: '#10b981',
    defaultTitle: 'Lead completed'
  },
  OUTCOME_SET: {
    category: 'system',
    subType: 'outcome_set',
    icon: 'target',
    color: '#8b5cf6',
    defaultTitle: 'Outcome set'
  },
  
  // Workflow activities
  WORKFLOW_TRIGGERED: {
    category: 'workflow',
    subType: 'workflow_triggered',
    icon: 'zap',
    color: '#f59e0b',
    defaultTitle: 'Workflow triggered'
  },
  WORKFLOW_ACTION_EXECUTED: {
    category: 'workflow',
    subType: 'workflow_action_executed',
    icon: 'play',
    color: '#3b82f6',
    defaultTitle: 'Workflow action executed'
  },
  WORKFLOW_COMPLETED: {
    category: 'workflow',
    subType: 'workflow_completed',
    icon: 'check-circle',
    color: '#10b981',
    defaultTitle: 'Workflow completed'
  },
  WORKFLOW_FAILED: {
    category: 'workflow',
    subType: 'workflow_failed',
    icon: 'x-circle',
    color: '#ef4444',
    defaultTitle: 'Workflow failed'
  },
  
  // Manual activities (legacy support)
  MANUAL_NOTE: {
    category: 'manual',
    subType: 'manual_note',
    icon: 'sticky-note',
    color: '#f59e0b',
    defaultTitle: 'Note added'
  },
  MANUAL_EMAIL: {
    category: 'manual',
    subType: 'manual_email',
    icon: 'mail',
    color: '#3b82f6',
    defaultTitle: 'Email logged'
  },
  MANUAL_CALL: {
    category: 'manual',
    subType: 'manual_call',
    icon: 'phone',
    color: '#8b5cf6',
    defaultTitle: 'Call logged'
  },
  // Who is working a lead is part of its story — a rep looking at a stalled
  // lead needs to see it sat unassigned for a week, or bounced between three
  // people, without leaving the timeline.
  LEAD_ASSIGNED: {
    category: 'system',
    subType: 'lead_assigned',
    icon: 'user-plus',
    color: '#0ea5e9',
    defaultTitle: 'Lead assigned'
  },
  LEAD_UNASSIGNED: {
    category: 'system',
    subType: 'lead_unassigned',
    icon: 'user-minus',
    color: '#64748b',
    defaultTitle: 'Lead unassigned'
  },
  LEAD_BULK_UPDATED: {
    category: 'system',
    subType: 'lead_bulk_updated',
    icon: 'edit',
    color: '#64748b',
    defaultTitle: 'Lead updated'
  },
  MANUAL_WHATSAPP: {
    category: 'manual',
    subType: 'manual_whatsapp',
    icon: 'message-square',
    color: '#25d366',
    defaultTitle: 'WhatsApp logged'
  },
  MANUAL_MEETING: {
    category: 'manual',
    subType: 'manual_meeting',
    icon: 'calendar',
    color: '#6366f1',
    defaultTitle: 'Meeting scheduled'
  }
};

/**
 * Create an activity
 * @param {Object} params - Activity parameters
 * @param {String} params.leadId - Lead ID (required)
 * @param {String} params.activityType - Activity type key from ACTIVITY_TYPES (required)
 * @param {String} params.userId - User ID (required)
 * @param {String} params.agencyId - Agency ID (optional, will be fetched from lead if not provided)
 * @param {String} params.title - Custom title (optional)
 * @param {String} params.description - Description (optional)
 * @param {Object} params.metadata - Rich metadata (optional)
 * @param {String} params.status - Status (optional, default: 'success')
 * @param {String} params.relatedEntityId - Related entity ID (optional)
 * @param {String} params.relatedEntityType - Related entity type (optional)
 * @param {Boolean} params.isSystemGenerated - Is system generated (optional, default: true)
 * @param {String} params.performedBy - User ID who performed (optional, defaults to userId)
 * @param {String} params.error - Error message (optional)
 * @param {Object} params.errorDetails - Error details (optional)
 * @returns {Promise<Object>} Created activity
 */
async function createActivity(params) {
  const {
    leadId,
    activityType,
    userId,
    agencyId,
    title,
    description,
    metadata,
    status = 'success',
    relatedEntityId,
    relatedEntityType,
    isSystemGenerated = true,
    performedBy,
    error,
    errorDetails
  } = params;

  // Validate required fields
  if (!leadId || !activityType || !userId) {
    throw new Error('leadId, activityType, and userId are required');
  }

  // Get activity type definition
  const typeDef = ACTIVITY_TYPES[activityType];
  if (!typeDef) {
    throw new Error(`Unknown activity type: ${activityType}`);
  }

  // Fetch lead to get agencyId if not provided
  let finalAgencyId = agencyId;
  if (!finalAgencyId) {
    const lead = await Lead.findById(leadId).select('agencyId user');
    if (!lead) {
      throw new Error(`Lead not found: ${leadId}`);
    }
    finalAgencyId = lead.agencyId;
    
    // Validate userId matches lead's user
    if (lead.user && lead.user.toString() !== userId.toString()) {
      console.warn(`[ActivityService] User ID mismatch: userId ${userId} does not match lead.user ${lead.user}`);
    }
  }

  // Fetch user for authorName
  let authorName = null;
  let finalPerformedBy = performedBy || userId;
  
  try {
    const user = await User.findById(finalPerformedBy).select('firstName lastName');
    if (user) {
      authorName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'System';
    }
  } catch (err) {
    console.warn(`[ActivityService] Failed to fetch user ${finalPerformedBy}:`, err.message);
    authorName = 'System';
  }

  // Build activity data
  const activityData = {
    user: userId,
    agencyId: finalAgencyId,
    leadId,
    activityType: activityType,
    activityCategory: typeDef.category,
    activitySubType: typeDef.subType,
    activityTitle: title || typeDef.defaultTitle,
    description: description || null,
    metadata: metadata || {},
    status: error ? 'failed' : status,
    icon: typeDef.icon,
    color: typeDef.color,
    isSystemGenerated,
    performedBy: finalPerformedBy,
    authorName: authorName || 'System',
    relatedEntityId: relatedEntityId && /^[a-fA-F0-9]{24}$/.test(relatedEntityId.toString()) ? relatedEntityId : null,
    relatedEntityType: relatedEntityId && /^[a-fA-F0-9]{24}$/.test(relatedEntityId.toString()) ? relatedEntityType : null,
    error: error || null,
    errorDetails: errorDetails || null,
    // Legacy data field for backward compatibility
    data: metadata || {}
  };

  try {
    const activity = await Activity.create(activityData);
    console.log(`[ActivityService] Created activity: ${activityType} for lead ${leadId}`);
    return activity;
  } catch (error) {
    console.error(`[ActivityService] Failed to create activity:`, error);
    throw error;
  }
}

/**
 * Create email sent activity
 * @param {Object} params
 */
async function logEmailSent(params) {
  const {
    leadId,
    userId,
    agencyId,
    to,
    from,
    subject,
    templateName,
    templateId,
    providerName,
    providerId,
    messageId,
    workflowExecutionId,
    status = 'success',
    error
  } = params;

  const metadata = {
    to,
    from,
    subject,
    templateName: templateName || null,
    templateId: templateId ? templateId.toString() : null,
    providerName: providerName || null,
    providerId: providerId ? providerId.toString() : null,
    messageId: messageId || null
  };

  const description = `Email sent to ${to}${subject ? `: "${subject}"` : ''}${templateName ? ` using template "${templateName}"` : ''}`;

  return createActivity({
    leadId,
    activityType: 'EMAIL_SENT',
    userId,
    agencyId,
    title: `Email sent to ${to}`,
    description,
    metadata,
    status,
    relatedEntityId: workflowExecutionId,
    relatedEntityType: workflowExecutionId ? 'workflow_execution' : null,
    error,
    isSystemGenerated: true
  });
}

/**
 * Create WhatsApp sent activity
 * @param {Object} params
 */
async function logWhatsAppSent(params) {
  const {
    leadId,
    userId,
    agencyId,
    to,
    templateName,
    templateId,
    providerName,
    providerId,
    messageId,
    workflowExecutionId,
    status = 'success',
    error
  } = params;

  const metadata = {
    to,
    templateName: templateName || null,
    templateId: templateId ? templateId.toString() : null,
    providerName: providerName || null,
    providerId: providerId ? providerId.toString() : null,
    messageId: messageId || null
  };

  const description = `WhatsApp sent to ${to}${templateName ? ` using template "${templateName}"` : ''}`;

  return createActivity({
    leadId,
    activityType: 'WHATSAPP_SENT',
    userId,
    agencyId,
    title: `WhatsApp sent to ${to}`,
    description,
    metadata,
    status,
    relatedEntityId: workflowExecutionId,
    relatedEntityType: workflowExecutionId ? 'workflow_execution' : null,
    error,
    isSystemGenerated: true
  });
}

/**
 * Create SMS sent activity
 * @param {Object} params
 */
async function logSMSSent(params) {
  const {
    leadId,
    userId,
    agencyId,
    to,
    message,
    providerName,
    providerId,
    messageId,
    workflowExecutionId,
    status = 'success',
    error
  } = params;

  const metadata = {
    to,
    message: message ? (message.length > 100 ? message.substring(0, 100) + '...' : message) : null,
    providerName: providerName || null,
    providerId: providerId ? providerId.toString() : null,
    messageId: messageId || null
  };

  const description = `SMS sent to ${to}`;

  return createActivity({
    leadId,
    activityType: 'SMS_SENT',
    userId,
    agencyId,
    title: `SMS sent to ${to}`,
    description,
    metadata,
    status,
    relatedEntityId: workflowExecutionId,
    relatedEntityType: workflowExecutionId ? 'workflow_execution' : null,
    error,
    isSystemGenerated: true
  });
}

/**
 * Create call activity
 * @param {Object} params
 */
async function logCall(params) {
  const {
    leadId,
    userId,
    agencyId,
    duration,
    outcome,
    recordingUrl,
    transcript,
      summary,
      provider,
    callId,
    status = 'success',
    error
  } = params;

  const metadata = {
    duration,
    outcome,
    recordingUrl: recordingUrl || null,
    transcript: transcript || null,
      summary: summary || null,
      aiProvider: provider || null,
    callId: callId || null
  };

  const description = summary
    ? String(summary).slice(0, 1000)
    : `Call completed${duration ? ` (${duration})` : ''}${outcome ? ` - ${outcome}` : ''}`;

  return createActivity({
    leadId,
    activityType: 'CALL_MADE',
    userId,
    agencyId,
    title: `Call made${outcome ? ` - ${outcome}` : ''}`,
    description,
    metadata,
    status,
    relatedEntityId: callId && /^[a-fA-F0-9]{24}$/.test(callId) ? callId : null,
    relatedEntityType: callId ? 'call' : null,
    error,
    isSystemGenerated: true
  });
}

/**
 * Create stage change activity
 * @param {Object} params
 */
async function logStageChange(params) {
  const {
    leadId,
    userId,
    agencyId,
    fromStage,
    toStage,
    reason,
    isSystemGenerated = true
  } = params;

  const metadata = {
    from: fromStage,
    to: toStage,
    reason: reason || null
  };

  const description = `Stage changed from "${fromStage}" to "${toStage}"${reason ? ` - ${reason}` : ''}`;

  return createActivity({
    leadId,
    activityType: 'STAGE_CHANGED',
    userId,
    agencyId,
    title: `Stage changed to ${toStage}`,
    description,
    metadata,
    isSystemGenerated
  });
}

/**
 * Create workflow triggered activity
 * @param {Object} params
 */
async function logWorkflowTriggered(params) {
  const {
    leadId,
    userId,
    agencyId,
    workflowName,
    workflowId,
    triggerType,
    workflowExecutionId
  } = params;

  const metadata = {
    workflowName,
    workflowId: workflowId ? workflowId.toString() : null,
    triggerType
  };

  const description = `Workflow "${workflowName}" triggered by ${triggerType}`;

  return createActivity({
    leadId,
    activityType: 'WORKFLOW_TRIGGERED',
    userId,
    agencyId,
    title: `Workflow triggered: ${workflowName}`,
    description,
    metadata,
    relatedEntityId: workflowExecutionId,
    relatedEntityType: 'workflow_execution',
    isSystemGenerated: true
  });
}

/**
 * Create workflow completed activity
 * @param {Object} params
 */
async function logWorkflowCompleted(params) {
  const {
    leadId,
    userId,
    agencyId,
    workflowName,
    workflowId,
    workflowExecutionId,
    actionCount,
    successCount,
    failureCount,
    status = 'success',
    error
  } = params;

  const metadata = {
    workflowName,
    workflowId: workflowId ? workflowId.toString() : null,
    actionCount,
    successCount,
    failureCount
  };

  const description = `Workflow "${workflowName}" completed: ${successCount}/${actionCount} actions succeeded`;

  return createActivity({
    leadId,
    activityType: status === 'success' ? 'WORKFLOW_COMPLETED' : 'WORKFLOW_FAILED',
    userId,
    agencyId,
    title: `Workflow ${status === 'success' ? 'completed' : 'failed'}: ${workflowName}`,
    description,
    metadata,
    status,
    relatedEntityId: workflowExecutionId,
    relatedEntityType: 'workflow_execution',
    error,
    isSystemGenerated: true
  });
}

/**
 * Create lead created activity
 * @param {Object} params
 */
async function logLeadCreated(params) {
  const {
    leadId,
    userId,
    agencyId,
    leadSource,
    leadSourceDetail,
    isSystemGenerated = true
  } = params;

  const metadata = {
    leadSource: leadSource || null,
    leadSourceDetail: leadSourceDetail || null
  };

  // Build a descriptive title based on source
  let title = 'Lead created';
  let description = 'New lead created';

  if (leadSource === 'hubspot') {
    title = 'Lead imported from HubSpot';
    description = leadSourceDetail
      ? `Synced from HubSpot — ${leadSourceDetail}`
      : 'Synced from HubSpot';
  } else if (leadSource === 'csv' || leadSource === 'excel' || leadSource === 'bulk_upload') {
    title = 'Lead imported via file upload';
    description = leadSourceDetail
      ? `Uploaded from ${leadSourceDetail}`
      : 'Imported via CSV/Excel upload';
  } else if (leadSource === 'facebook') {
    title = 'Lead imported from Facebook';
    description = leadSourceDetail
      ? `Facebook lead from ${leadSourceDetail}`
      : 'Synced from Facebook Lead Ads';
  } else if (leadSource === 'api') {
    title = 'Lead added via API';
    description = leadSourceDetail || 'Created through external API';
  } else if (leadSource === 'manual') {
    title = 'Lead created manually';
    description = leadSourceDetail || 'Manually added by user';
  } else if (leadSource) {
    title = `Lead imported from ${leadSource}`;
    description = leadSourceDetail || `New lead from ${leadSource}`;
  }

  return createActivity({
    leadId,
    activityType: 'LEAD_CREATED',
    userId,
    agencyId,
    title,
    description,
    metadata,
    isSystemGenerated
  });
}

/**
 * Create field updated activity
 * @param {Object} params
 */
async function logFieldUpdated(params) {
  const {
    leadId,
    userId,
    agencyId,
    field,
    oldValue,
    newValue,
    isSystemGenerated = false
  } = params;

  const metadata = {
    field,
    oldValue,
    newValue
  };

  return createActivity({
    leadId,
    activityType: 'FIELD_UPDATED',
    userId,
    agencyId,
    title: `Field updated: ${field}`,
    description: `${field} changed from "${oldValue}" to "${newValue}"`,
    metadata,
    isSystemGenerated
  });
}

module.exports = {
  createActivity,
  logEmailSent,
  logWhatsAppSent,
  logSMSSent,
  logCall,
  logStageChange,
  logWorkflowTriggered,
  logWorkflowCompleted,
  logLeadCreated,
  logFieldUpdated,
  ACTIVITY_TYPES
};
