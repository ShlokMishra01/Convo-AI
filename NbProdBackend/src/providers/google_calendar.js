/**
 * Google Calendar Provider Adapter
 * Creates events via Google Calendar API
 */

const { google } = require('googleapis');

/**
 * Get OAuth2 client with credentials
 */
function getOAuth2Client(credentials) {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CALENDAR_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_CALENDAR_REDIRECT_URL || process.env.GOOGLE_REDIRECT_URL;

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  oauth2Client.setCredentials({
    access_token: credentials.access_token,
    refresh_token: credentials.refresh_token,
    expiry_date: credentials.expires_in
  });
  return oauth2Client;
}

/**
 * Refresh token if expired
 */
async function ensureValidToken(oauth2Client, credentials) {
  if (credentials.expires_in && credentials.expires_in < Date.now() + 5 * 60 * 1000) {
    const { credentials: newCreds } = await oauth2Client.refreshAccessToken();
    return {
      ...credentials,
      access_token: newCreds.access_token,
      refresh_token: newCreds.refresh_token || credentials.refresh_token,
      expires_in: newCreds.expiry_date || Date.now() + 3600 * 1000
    };
  }
  return credentials;
}

/**
 * Test Google Calendar connection
 */
async function testConnection({ credentials }) {
  if (!credentials || !credentials.access_token) {
    return { success: false, message: 'Missing or invalid credentials' };
  }
  try {
    const oauth2Client = getOAuth2Client(credentials);
    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    const res = await calendar.calendarList.list({ maxResults: 1 });
    return {
      success: true,
      message: 'Connection successful'
    };
  } catch (err) {
    console.error('[Google Calendar] testConnection error:', err.message);
    return {
      success: false,
      message: err.message || 'Connection failed'
    };
  }
}

/**
 * Create a calendar event
 * @param {Object} params
 * @param {Object} params.credentials - OAuth credentials
 * @param {string} params.title - Event title
 * @param {string} [params.description] - Event description
 * @param {string} params.startTime - ISO 8601 datetime
 * @param {string} params.endTime - ISO 8601 datetime (or use durationMinutes)
 * @param {number} [params.durationMinutes] - Duration if endTime not provided
 * @param {string} [params.attendeeEmail] - Attendee email
 * @param {string} [params.calendarId] - Calendar ID (default: primary)
 * @param {boolean} [params.createMeetingLink] - Whether to create Google Meet link (default: false)
 */
async function createEvent({ credentials, title, description, startTime, endTime, durationMinutes, attendeeEmail, calendarId = 'primary', createMeetingLink = false, eventId }) {
  if (!credentials || !credentials.access_token) {
    throw new Error('Missing or invalid credentials');
  }
  if (!title || !startTime) {
    throw new Error('Title and startTime are required');
  }

  const oauth2Client = getOAuth2Client(credentials);
  const validCreds = await ensureValidToken(oauth2Client, credentials);
  oauth2Client.setCredentials({
    access_token: validCreds.access_token,
    refresh_token: validCreds.refresh_token,
    expiry_date: validCreds.expires_in
  });

  let end = endTime;
  if (!end && durationMinutes) {
    const start = new Date(startTime);
    end = new Date(start.getTime() + durationMinutes * 60 * 1000).toISOString();
  }
  if (!end) {
    end = new Date(new Date(startTime).getTime() + 60 * 60 * 1000).toISOString();
  }

  const event = {
    summary: title,
    description: description || '',
    start: { dateTime: startTime, timeZone: 'UTC' },
    end: { dateTime: end, timeZone: 'UTC' }
  };
  if (eventId && /^[a-f0-9]{5,1024}$/.test(eventId)) event.id = eventId;

  // Add Google Meet link if requested
  if (createMeetingLink) {
    const crypto = require('crypto');
    event.conferenceData = {
      createRequest: {
        requestId: crypto.randomBytes(16).toString('hex'),
        conferenceSolutionKey: {
          type: 'hangoutsMeet'
        }
      }
    };
  }

  // Add attendees if provided
  if (attendeeEmail) {
    event.attendees = [{ email: attendeeEmail }];
  }

  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  let res;
  try {
    res = await calendar.events.insert({ calendarId, requestBody: event, conferenceDataVersion: createMeetingLink ? 1 : 0 });
  } catch (error) {
    // Calendar action retries reuse the same client-generated event id so a
    // timed-out insert cannot create a duplicate invitation.
    if (error.code !== 409 || !event.id) throw error;
    res = await calendar.events.get({ calendarId, eventId: event.id });
  }

  // Extract meeting link from response
  const meetingLink = res.data.conferenceData?.entryPoints?.find(ep => ep.entryPointType === 'video')?.uri;

  return {
    success: true,
    eventId: res.data.id,
    htmlLink: res.data.htmlLink,
    meetingLink: meetingLink || null,
    start: res.data.start,
    end: res.data.end
  };
}

/**
 * Get a calendar event by ID
 * @param {Object} params
 * @param {Object} params.credentials - OAuth credentials
 * @param {string} params.eventId - Event ID
 * @param {string} [params.calendarId] - Calendar ID (default: primary)
 */
async function getEvent({ credentials, eventId, calendarId = 'primary' }) {
  if (!credentials || !credentials.access_token) {
    throw new Error('Missing or invalid credentials');
  }
  if (!eventId) {
    throw new Error('Event ID is required');
  }

  const oauth2Client = getOAuth2Client(credentials);
  const validCreds = await ensureValidToken(oauth2Client, credentials);
  oauth2Client.setCredentials({
    access_token: validCreds.access_token,
    refresh_token: validCreds.refresh_token,
    expiry_date: validCreds.expires_in
  });

  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  const res = await calendar.events.get({
    calendarId,
    eventId
  });

  return {
    success: true,
    event: res.data
  };
}

/**
 * Update a calendar event
 * @param {Object} params
 * @param {Object} params.credentials - OAuth credentials
 * @param {string} params.eventId - Event ID
 * @param {string} [params.title] - Event title
 * @param {string} [params.description] - Event description
 * @param {string} [params.startTime] - ISO 8601 datetime
 * @param {string} [params.endTime] - ISO 8601 datetime
 * @param {number} [params.durationMinutes] - Duration if endTime not provided
 * @param {string} [params.attendeeEmail] - Attendee email
 * @param {string} [params.location] - Event location
 * @param {boolean} [params.createMeetingLink] - Whether to create Google Meet link
 * @param {string} [params.calendarId] - Calendar ID (default: primary)
 */
async function updateEvent({ 
  credentials, 
  eventId, 
  title, 
  description, 
  startTime, 
  endTime, 
  durationMinutes,
  attendeeEmail,
  location,
  createMeetingLink,
  calendarId = 'primary' 
}) {
  if (!credentials || !credentials.access_token) {
    throw new Error('Missing or invalid credentials');
  }
  if (!eventId) {
    throw new Error('Event ID is required');
  }

  const oauth2Client = getOAuth2Client(credentials);
  const validCreds = await ensureValidToken(oauth2Client, credentials);
  oauth2Client.setCredentials({
    access_token: validCreds.access_token,
    refresh_token: validCreds.refresh_token,
    expiry_date: validCreds.expires_in
  });

  // Get existing event first
  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  const existingEvent = await calendar.events.get({
    calendarId,
    eventId
  });

  // Build update object - only update provided fields
  const updatedEvent = { ...existingEvent.data };

  if (title !== undefined) updatedEvent.summary = title;
  if (description !== undefined) updatedEvent.description = description || '';
  if (location !== undefined) updatedEvent.location = location || '';

  // Update start/end times
  if (startTime) {
    updatedEvent.start = { dateTime: startTime, timeZone: 'UTC' };
    
    // Calculate end time
    let end = endTime;
    if (!end && durationMinutes) {
      const start = new Date(startTime);
      end = new Date(start.getTime() + durationMinutes * 60 * 1000).toISOString();
    }
    if (!end && existingEvent.data.end) {
      // Keep existing end time if duration not provided
      const start = new Date(startTime);
      const oldStart = new Date(existingEvent.data.start.dateTime || existingEvent.data.start.date);
      const oldEnd = new Date(existingEvent.data.end.dateTime || existingEvent.data.end.date);
      const duration = oldEnd - oldStart;
      end = new Date(start.getTime() + duration).toISOString();
    }
    if (!end) {
      end = new Date(new Date(startTime).getTime() + 60 * 60 * 1000).toISOString();
    }
    updatedEvent.end = { dateTime: end, timeZone: 'UTC' };
  }

  // Update attendees
  if (attendeeEmail !== undefined) {
    if (attendeeEmail) {
      updatedEvent.attendees = [{ email: attendeeEmail }];
    } else {
      updatedEvent.attendees = [];
    }
  }

  // Update meeting link
  if (createMeetingLink !== undefined) {
    if (createMeetingLink) {
      const crypto = require('crypto');
      updatedEvent.conferenceData = {
        createRequest: {
          requestId: crypto.randomBytes(16).toString('hex'),
          conferenceSolutionKey: {
            type: 'hangoutsMeet'
          }
        }
      };
    } else {
      // Remove meeting link
      updatedEvent.conferenceData = null;
    }
  }

  // Update the event
  const res = await calendar.events.update({
    calendarId,
    eventId,
    requestBody: updatedEvent,
    conferenceDataVersion: createMeetingLink ? 1 : 0
  });

  // Extract meeting link from response
  const meetingLink = res.data.conferenceData?.entryPoints?.find(ep => ep.entryPointType === 'video')?.uri;

  return {
    success: true,
    eventId: res.data.id,
    htmlLink: res.data.htmlLink,
    meetingLink: meetingLink || null,
    start: res.data.start,
    end: res.data.end
  };
}

/**
 * Delete a calendar event
 * @param {Object} params
 * @param {Object} params.credentials - OAuth credentials
 * @param {string} params.eventId - Event ID
 * @param {string} [params.calendarId] - Calendar ID (default: primary)
 * @param {boolean} [params.sendUpdates] - Send notifications to attendees (default: false)
 */
async function deleteEvent({ credentials, eventId, calendarId = 'primary', sendUpdates = false }) {
  if (!credentials || !credentials.access_token) {
    throw new Error('Missing or invalid credentials');
  }
  if (!eventId) {
    throw new Error('Event ID is required');
  }

  const oauth2Client = getOAuth2Client(credentials);
  const validCreds = await ensureValidToken(oauth2Client, credentials);
  oauth2Client.setCredentials({
    access_token: validCreds.access_token,
    refresh_token: validCreds.refresh_token,
    expiry_date: validCreds.expires_in
  });

  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  await calendar.events.delete({
    calendarId,
    eventId,
    sendUpdates: sendUpdates ? 'all' : 'none'
  });

  return {
    success: true,
    message: 'Event deleted successfully'
  };
}

module.exports = {
  testConnection,
  createEvent,
  getEvent,
  updateEvent,
  deleteEvent,
  getOAuth2Client,
  ensureValidToken
};
