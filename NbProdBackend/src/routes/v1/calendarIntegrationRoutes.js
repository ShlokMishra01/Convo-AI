const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const {
  authorizeGoogleCalendar,
  handleGoogleCalendarCallback,
  getCalendarEmbedUrl,
  getCalendarList,
  getCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent
} = require('../../controllers/calendarIntegrationController');

// Protected - initiate OAuth
router.post('/google/authorize', tokenHandler, authorizeGoogleCalendar);

// Protected - get calendar embed URL
router.get('/google/embed-url', tokenHandler, getCalendarEmbedUrl);

// Protected - get list of user's calendars
router.get('/google/calendars', tokenHandler, getCalendarList);

// Protected - event management
router.get('/google/events/:eventId', tokenHandler, getCalendarEvent);
router.put('/google/events/:eventId', tokenHandler, updateCalendarEvent);
router.delete('/google/events/:eventId', tokenHandler, deleteCalendarEvent);

// Unprotected - OAuth callback (Google redirects here, no token)
router.get('/google/callback', handleGoogleCalendarCallback);

module.exports = router;
