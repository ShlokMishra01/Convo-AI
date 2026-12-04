/**
 * Calendar Service
 * Creates calendar events via connected providers (Google Calendar, etc.)
 */

const CommunicationProvider = require('../models/communicationProviderModel');
const { decrypt } = require('../utils/encryption');
const { resolveTemplate } = require('./variableResolver');

/**
 * Create a calendar event using the specified provider
 * @param {Object} params
 * @param {string} params.userId - User ID (owner of the calendar connection)
 * @param {string} params.providerId - CommunicationProvider ID (type: calendar)
 * @param {string} [params.title] - Event title (supports {{lead.firstName}} etc.)
 * @param {string} [params.description] - Event description
 * @param {string} [params.startTime] - ISO 8601 datetime or variable template
 * @param {string} [params.endTime] - ISO 8601 datetime
 * @param {number} [params.durationMinutes] - Duration in minutes
 * @param {string} [params.attendeeEmail] - Attendee email (supports variables)
 * @param {Object} params.context - { lead, user, context } for variable resolution
 * @param {boolean} [params.sendMeetingLink] - Whether to send meeting link
 * @param {boolean} [params.isInternalBooking] - true = internal (no link/email), false = external
 */
async function createEvent({ 
  userId, 
  providerId, 
  title, 
  description, 
  startTime, 
  endTime, 
  durationMinutes, 
  attendeeEmail, 
  context,
  sendMeetingLink = undefined,
  isInternalBooking = undefined,
  eventKeyword = undefined,
  idempotencyEventId = undefined
}) {
  const provider = await CommunicationProvider.findOne({
    _id: providerId,
    userId,
    type: 'calendar',
    isActive: true
  });

  if (!provider) {
    throw new Error('Calendar provider not found or inactive');
  }

  const encrypted = provider.credentials;
  if (!encrypted) {
    throw new Error('Calendar provider has no credentials');
  }

  let credentials;
  try {
    credentials = JSON.parse(decrypt(encrypted));
  } catch (e) {
    throw new Error('Failed to decrypt calendar credentials');
  }

  // Determine final configuration (workflow config with system defaults as fallback)
  const finalConfig = {
    title: title || 'Meeting with {{lead.firstName}}',
    description: description || '',
    durationMinutes: durationMinutes || 60,
    sendMeetingLink: sendMeetingLink !== undefined ? sendMeetingLink : true, // Default true
    isInternalBooking: isInternalBooking !== undefined ? isInternalBooking : false, // Default external
    startTimeField: startTime || 'call_later_datetime',
    attendeeEmailSource: attendeeEmail || '{{lead.email}}'
  };

  // Get keyword from parameter, provider, or use default
  let keywordToUse = eventKeyword || provider.bookingEventKeyword || '[BOOKING]';
  
  // Resolve templates
  let resolvedTitle = resolveTemplate(finalConfig.title, context);
  const resolvedDesc = resolveTemplate(finalConfig.description, context);
  
  // Add keyword prefix to title if not already present and keyword is configured
  if (keywordToUse && keywordToUse.trim() && !resolvedTitle.includes(keywordToUse)) {
    resolvedTitle = `${keywordToUse} ${resolvedTitle}`;
  }
  const resolvedAttendee = finalConfig.isInternalBooking 
    ? null 
    : resolveTemplate(finalConfig.attendeeEmailSource, context);

  // Resolve start time: template variable first, then direct structuredData field
  const structuredData = context.context?.structuredData || {};
  let resolvedStart = resolveTemplate(finalConfig.startTimeField, context);

  // If template didn't resolve, try direct field access from structuredData
  if (!resolvedStart || resolvedStart.trim() === '') {
    resolvedStart = structuredData[finalConfig.startTimeField] || '';
  }

  // Validate it's a parseable date
  if (resolvedStart && !isNaN(new Date(resolvedStart).getTime())) {
    resolvedStart = new Date(resolvedStart).toISOString();
  } else {
    resolvedStart = '';
  }

  const resolvedEnd = resolveTemplate(endTime || '', context);

  // Log resolution for debugging
  console.log('[CalendarService] Configuration:', {
    workflowConfig: {
      title,
      startTime,
      sendMeetingLink,
      isInternalBooking
    },
    finalConfig: {
      sendMeetingLink: finalConfig.sendMeetingLink,
      isInternalBooking: finalConfig.isInternalBooking
    },
    resolvedStartTime: resolvedStart,
    structuredDataKeys: structuredData ? Object.keys(structuredData) : []
  });

  if (!resolvedStart || resolvedStart.trim() === '') {
    throw new Error(`startTime is required and must resolve to a valid datetime. Original: "${finalConfig.startTimeField}", Resolved: "${resolvedStart}". Available structuredData keys: ${structuredData ? Object.keys(structuredData).join(', ') : 'none'}`);
  }

  const adapter = require(`../providers/${provider.provider}`);
  if (!adapter.createEvent) {
    throw new Error(`Provider ${provider.provider} does not support createEvent`);
  }

  // Calculate end time if not provided
  let finalEndTime = resolvedEnd;
  if (!finalEndTime) {
    const startDate = new Date(resolvedStart);
    startDate.setMinutes(startDate.getMinutes() + finalConfig.durationMinutes);
    finalEndTime = startDate.toISOString();
  }

  const result = await adapter.createEvent({
    credentials,
    title: resolvedTitle,
    description: resolvedDesc,
    startTime: resolvedStart,
    endTime: finalEndTime,
    durationMinutes: finalConfig.durationMinutes,
    attendeeEmail: resolvedAttendee || undefined,
    createMeetingLink: finalConfig.sendMeetingLink && !finalConfig.isInternalBooking,
    eventId: idempotencyEventId,
  });

  // Include resolved start time for updating lead's lastBookingDetails
  return {
    ...result,
    resolvedStartTime: resolvedStart
  };
}

module.exports = {
  createEvent
};
