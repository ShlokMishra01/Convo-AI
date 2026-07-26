const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
    },
    amount: {
        type: Number,
        required: true,
    },
    currency: {
        type: String,
        required: true,
    },
    status: {
        type: String,
        required: true,
    },
    orderId: {
        type: String,
    },
    transactionId: {
        type: String,
    },
    transactionDate: {
        type: Date,
    },
}, { timestamps: true });


module.exports = mongoose.model("Transaction", transactionSchema);