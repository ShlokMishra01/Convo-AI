const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const {
  getDashboardSettings,
  updateDashboardSettings
} = require('../../controllers/dashboardSettingsController');

// All routes are protected
router.use(tokenHandler);

// Dashboard settings routes
router.get('/settings', getDashboardSettings);
router.post('/settings', updateDashboardSettings);

module.exports = router;
