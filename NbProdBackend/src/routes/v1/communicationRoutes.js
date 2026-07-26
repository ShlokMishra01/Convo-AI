const tokenHandler = require("../../middlewares/validateTokenHandler");
const express = require("express");
const router = express.Router();
const {
  initiateAuth,
  handleCallback,
  sendEmail,
  //   checkStatus,
  //   fetchContacts,
  //   disconnect,
} = require("../../controllers/googleController");

router.post("/google/initiate-auth", tokenHandler, initiateAuth);
router.post("/google/callback", tokenHandler, handleCallback);
router.post("/google/send-email", tokenHandler, sendEmail);
// router.get('/google/status', tokenHandler, checkStatus);

module.exports = router;
