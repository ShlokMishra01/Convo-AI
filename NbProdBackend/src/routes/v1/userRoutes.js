const express = require("express");
const tokenHandler = require("../../middlewares/validateTokenHandler.js");

const {
registerUser,
  loginUser,
  currentUser,
  logoutUser,
  refresh,
  checkEmail,
  sendResetOTP,
  verifyResetOTP,
  resetPassword,
  getUser,
  updateUser,
  updatePassword,
  getAllUserEmails,
  updateActiveEmail
} = require("../../controllers/userController.js");

const router = express.Router();

router.post("/register", registerUser);
router.post("/login", loginUser);
router.post("/logout", logoutUser);

// router.get("/current", tokenHandler, currentUser);
router.get("/refresh", refresh);
router.get("/get-emails", tokenHandler, getAllUserEmails);
router.post("/check-email", checkEmail);
router.post("/send-reset-otp", sendResetOTP);
router.post("/verify-reset-otp", verifyResetOTP);
router.post("/reset-password", resetPassword);
router.post("/get-user", tokenHandler, getUser);
router.post("/update-user", tokenHandler, updateUser);
router.post("/update-password", tokenHandler, updatePassword);
router.post("/update-active-email", tokenHandler, updateActiveEmail);

module.exports = router;
