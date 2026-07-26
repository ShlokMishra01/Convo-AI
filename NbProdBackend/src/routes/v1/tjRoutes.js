const express = require('express');
const { addLead, getcallDetails } = require('../../controllers/tjController.js');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler.js');
const { getCallLogs } = require('../../controllers/tjController.js');

router.post("/leads/create-lead", addLead);

// router.post('/get-call-logs', tokenHandler, getCallLogs);
// router.post('/get-call-analytics', tokenHandler, getcallDetails);

module.exports = router;
