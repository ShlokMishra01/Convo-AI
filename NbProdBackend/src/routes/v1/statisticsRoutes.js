const express = require('express');
const tokenHandler = require('../../middlewares/validateTokenHandler');
const { getAdvancedAnalytics } = require('../../controllers/statisticsController');
const router = express.Router();

router.post('/advanced', tokenHandler, getAdvancedAnalytics);

module.exports = router; 