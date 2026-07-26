const express = require('express');
const { getCalls, getCallLogs, getcallDetails, getCallRecording } = require('../../controllers/callsController');
const tokenHandler = require('../../middlewares/validateTokenHandler');
const router = express.Router();


// This route was mounted without tokenHandler while every sibling had it, so it
// served call records — phone numbers, outcomes, transcript metadata — to
// unauthenticated callers, keyed off a client-supplied `useremail` header.
router.get('', tokenHandler, getCalls);
router.post('/get-call-logs', tokenHandler, getCallLogs);
router.post('/get-call-analytics', tokenHandler, getcallDetails);
router.get('/:callId/recording', tokenHandler, getCallRecording);

module.exports = router;