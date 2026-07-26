const mongoose = require('mongoose');

const leadanalyticsSchema = new mongoose.Schema({
    leadId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lead',
        required: true,
    },
    owner: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User',
        required: true,
    },
    leadOverview: [
        {
            leadStatus: {
                type: String,
                required: true,
            },
            callStatus: {
                type: String,
                required: true,
            },
            callDuration: {
                type: Number,
                required: true,
            },
            callSummary: {
                type: String,
                required: true,
            },
            callOutcome: {
                type: String,
                required: true,
            },
        }
    ],
    leadTimeline: [
        {
            date: {
                type: Date,
                required: true,
            },
            activity: {
                type: String,
                required: true,
            },
            activityDetails: {
                type: String,
                required: true,
            },
        }
    ],
    finalOutcome: {
        type: String,
        required: true,
        default: 'Not yet contacted',
    },
});

module.exports = mongoose.model('leadanalytics', leadanalyticsSchema);