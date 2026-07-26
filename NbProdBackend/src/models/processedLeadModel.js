const mongoose = require('mongoose');

const processedLeadSchema = new mongoose.Schema({
    leadId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lead',
        required: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    categoryId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Category',
        required: true
    },
    processedAt: {
        type: Date,
        default: Date.now
    },
    outcome: {
        type: String,
        enum: ['completed', 'rescheduled', 'failed', 'DND'],
    },
    finalStatus: {
        type: String,
        },
    nextCallTime: {
        type: Date
    }
});

module.exports = mongoose.model('ProcessedLead', processedLeadSchema); 