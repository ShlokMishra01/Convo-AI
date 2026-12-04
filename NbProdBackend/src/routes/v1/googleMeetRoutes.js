const express = require("express");
const tokenHandler = require("../../middlewares/validateTokenHandler");
const { upload } = require("../../controllers/conversationAgentController");
const { status, sync, startCapture, uploadChunk, completeCapture } = require("../../controllers/googleMeetController");
const router = express.Router();

router.get("/status", tokenHandler, status);
router.post("/sync", tokenHandler, sync);
router.post("/capture/start", tokenHandler, startCapture);
router.post("/capture/:id/chunk", tokenHandler, upload, uploadChunk);
router.post("/capture/:id/complete", tokenHandler, completeCapture);

module.exports = router;
