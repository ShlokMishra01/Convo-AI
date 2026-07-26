const express = require("express");
const {getAssistants}=require("../../controllers/vapiController")
const {createBroadcast,checkUniqueBroadcastName, getBroadcasts, createOneCall, getCallLogs, getAnalytics, getCallAnalytics}=require("../../controllers/broadcastController")
const tokenHandler=require("../../middlewares/validateTokenHandler")
const router = express.Router();

router.post("/get-assistants", tokenHandler, getAssistants);
router.post("/create-broadcast", tokenHandler ,createBroadcast);
router.post('/check-broadcast',tokenHandler,checkUniqueBroadcastName),
router.post('/get-broadcast',tokenHandler,getBroadcasts),
router.post('/create-call',tokenHandler,createOneCall),
router.post('/get-call-logs',tokenHandler,getCallLogs),
router.post('/get-call-analytics',tokenHandler,getCallAnalytics),
router.post('/get-analytics',tokenHandler,getAnalytics),

module.exports = router;
