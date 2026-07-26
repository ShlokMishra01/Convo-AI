const mongoose = require('mongoose');

const callStatusEnum = ["Connected", "Customer busy", "Customer did not answer", "Other"];

const callSchema = mongoose.Schema({
    // Legacy field that held the provider token used to place the call. It is
    // NOT set by providers without a global token (e.g. Bolcho, which keys per
    // workspace), so it must be optional — making it required caused the very
    // first call to be placed and then fail when the Call record was saved.
    token: {
        type: String,
        required: false
    },
    callId: {
        type: String,
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    agencyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Agency',
    },
    date: {
        type: Date,
        default: Date.now
    },
    leadId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lead',
        required: true
    },
    assistantId: {
        type: String,
        required: true
    },
    customerNumber: {
        type: String,
        required: true
    },
    createdAt: {
        type: Date,
        required: true
    },
    updatedAt: {
        type: Date,
        required: true
    },
    status: {
        type: String,
        required: true,
    },
    endedReason: {
        type: String,
        required: true
    },
    cost: {
        type: Number,
        required: true
    },
    duration: {
        type: Number,
        required: true
    },
    picked: {
        type: Boolean,
        required: true
    },
    callSummary: {
        callId: String,
        timestamp: Date,
        status: callStatusEnum,
        outcome: String,
        duration: Number,
        nextAction: String,
        nextActionTime: Date,
        callStats: Object,
    },
    processed: {
        type: Boolean,
        default: false
    },
    lastChecked: {
        type: Date,
        default: Date.now
    },
    checkAttempts: {
        type: Number,
        default: 0
    },
    maxCheckAttempts: {
        type: Number,
        default: 180 // 30 minutes / 10 seconds
    }
}, {
    timestamps: false})
// const callSchema = mongoose.Schema({
//     leadid: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: 'Lead',
//         required: true
//     },
//     attempts: {
//         type: Number,
//         required: true,
//         default: 0
//     },
//     // Add new fields
//     startTime: Date,
//     endTime: Date,
//     duration: Number,
//     recordingUrl: String,
//     transcript: String,
//     vapiResponse: Object,
//     status: {
//         type: String,
//         enum: ['initiated', 'in-progress', 'completed', 'failed'],
//         required: true
//     },
//     outcome: {
//         type: String,
//         enum: ['success', 'callback', 'failed', 'rescheduled'],
//         required: true
//     },
//     nextAction: {
//         type: String,
//         enum: ['retry', 'reschedule', 'complete'],
//         required: true
//     },
//     nextActionTime: Date
// });


module.exports = mongoose.model('Call', callSchema);