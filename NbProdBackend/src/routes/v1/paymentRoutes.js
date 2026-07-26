const express = require("express");
const router = express.Router();
const { createOrder, getWallet, verifyPayment, paymentSuccess, getTransactions } = require("../../controllers/paymentController");
const tokenHandler = require("../../middlewares/validateTokenHandler");



router.get("/get-wallet", tokenHandler, getWallet);
router.post("/create-order",tokenHandler, createOrder);
router.post("/verify-payment", tokenHandler, verifyPayment);
router.get("/payment-success", tokenHandler, paymentSuccess);
router.get("/get-transactions", tokenHandler, getTransactions);

module.exports = router;