const express = require('express');
const { getCalls, getCallLogs, getcallDetails, getCallRecording, analyzeManualCall, saveManualCall, transcribeManualAudio } = require('../../controllers/callsController');
const tokenHandler = require('../../middlewares/validateTokenHandler');
const multer = require('multer');
const router = express.Router();
const audioUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  cb(null, /^audio\//i.test(file.mimetype) || /\.(mp3|wav|m4a|ogg|webm|mp4)$/i.test(file.originalname));
} });


// This route was mounted without tokenHandler while every sibling had it, so it
// served call records — phone numbers, outcomes, transcript metadata — to
// unauthenticated callers, keyed off a client-supplied `useremail` header.
router.get('', tokenHandler, getCalls);
router.post('/manual/analyze', tokenHandler, analyzeManualCall);
router.post('/manual/save', tokenHandler, saveManualCall);
router.post('/manual/transcribe', tokenHandler, audioUpload.single('audio'), transcribeManualAudio);
router.post('/get-call-logs', tokenHandler, getCallLogs);
router.post('/get-call-analytics', tokenHandler, getcallDetails);
router.get('/:callId/recording', tokenHandler, getCallRecording);

module.exports = router;
