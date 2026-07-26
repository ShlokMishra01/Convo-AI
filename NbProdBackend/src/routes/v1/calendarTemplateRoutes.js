const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const {
  getCalendarTemplatesByCategory,
  getCalendarTemplatesByProvider,
  getCalendarTemplate,
  createCalendarTemplate,
  updateCalendarTemplate,
  deleteCalendarTemplate
} = require('../../controllers/calendarTemplateController');

// All routes are protected
router.get('/category/:categoryId', tokenHandler, getCalendarTemplatesByCategory);
router.get('/provider/:providerId', tokenHandler, getCalendarTemplatesByProvider);
router.get('/:templateId', tokenHandler, getCalendarTemplate);
router.post('/', tokenHandler, createCalendarTemplate);
router.put('/:templateId', tokenHandler, updateCalendarTemplate);
router.delete('/:templateId', tokenHandler, deleteCalendarTemplate);

module.exports = router;
