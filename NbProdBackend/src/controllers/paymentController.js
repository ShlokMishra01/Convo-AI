const asyncHandler = require("express-async-handler");
const Razorpay = require("razorpay");
const User = require("../models/userModel");
const { validateWebhookSignature } = require('razorpay/dist/utils/razorpay-utils');
const Transaction = require("../models/transactionModel");

// Initialize Razorpay only if credentials are provided
let razorpay = null;
if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
}
  

const getWallet = asyncHandler(async (req, res) => {
    let { email, role } = req.body.user;
    if (role === "admin") {
        email = req.headers.useremail || email;
    }
    const user = await User.findOne({ email });
    // console.log(user)
    if (!user) {
        return res.status(401).json({ message: "User not found" });
    }
    const credits = user.credits;
    // console.log(credits);
    return res.json({ credits });
});

const createOrder = asyncHandler(async (req, res) => {
    if (!razorpay) {
        return res.status(503).json({ message: 'Payment service not configured. Please contact administrator.' });
    }
    
    try {
        const { email, role } = req.body.user;
        console.log(email, role);
        if(role === "admin"){
            email = req.headers.userEmail;
        }
        const { amount, currency} = req.body;
        console.log(amount, currency);
        const options = {
            amount: amount * 100, 
            currency,
        };
  
        const order = await razorpay.orders.create(options);
        console.log(order);
      return res.json({orderId: order.id, amount: amount, currency: currency}).status(200); 
    } catch (error) {
      console.error(error);
      res.status(500).send('Error creating order');
    }
});

const paymentSuccess = asyncHandler(async (req, res) => {
    res.redirect("https://www.google.com");
});
  
const verifyPayment = asyncHandler(async (req, res) => {
    if (!razorpay) {
        return res.status(503).json({ message: 'Payment service not configured. Please contact administrator.' });
    }
    
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount, currency } = req.body;
    const email = req.body.user.email;
    const role = req.body.user.role;
    if(role === "admin"){
        email = req.headers.userEmail;
    }
    const user = await User.findOne({ email });
    if (!user) {
        return res.status(401).json({ message: "User not found" });
    }
    
    const secret = razorpay.key_secret;
    const body = razorpay_order_id + '|' + razorpay_payment_id;
  
    try {
        const isValidSignature = Razorpay.validateWebhookSignature(body, razorpay_signature, secret);
        const transaction = new Transaction({
            user: user._id,
            amount: amount,
            currency: currency,
            status: "pending",
            orderId: razorpay_order_id,
            transactionId: razorpay_payment_id,
        });
        await transaction.save();
        console.log(isValidSignature);
        if (isValidSignature) {
            user.credits += amount;
            transaction.status = "success";
            await transaction.save();
            user.isActive = true;
            await user.save();
            return res.json({ message: "Credits added successfully" }).status(200);
        } else {
            transaction.status = "failed";
            await transaction.save();
            return res.status(400).json({ status: 'verification_failed' });
        }
    } catch (error) {
      console.error(error);
      res.status(500).json({ status: 'error', message: 'Error verifying payment' });
    }
});
  
const getTransactions = asyncHandler(async (req, res) => {
    let { email, role } = req.body.user;
    if(role === "admin"){
        email = req.headers.useremail;
    }
    try {
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(401).json({ message: "User not found" });
        }
        const transactions = await Transaction.find({ user: user._id });
        return res.json({ transactions }).status(200);
    } catch (error) {
        console.error(error);
        res.status(500).json({ status: 'error', message: 'Error fetching transactions' });
    }
});

module.exports = { createOrder, getWallet, paymentSuccess, verifyPayment, getTransactions };