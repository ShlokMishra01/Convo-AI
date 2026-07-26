const mongoos = require('mongoose');

const configurationSchema = new mongoos.Schema({
    user: {
        type: mongoos.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    agencyId: {
        type: mongoos.Schema.Types.ObjectId,
        ref: 'Agency',
    },
    newLeadAction: {
        type: String,
        required: true,
        default: 'immediate'
    },
    maxAttempts: {
        type: Number,
        required: true,
        default: 3
    },
    retryInterval: {
        type: String,
        required: true,
        default: 'fifteensec'
    },
    callFreqCap: {
        type: Number,
        required: true,
        default: 5
    },
    maxConcurrentCalls: {
        type: Number,
        required: true,
        default: 1,
        min: 1
    },
    holidayCall: {
        type: Boolean,
        required: true,
        default: true
    },
    startTime: {
        type: String,
        required: true,
        default: '09:00'
    },
    endTime: {
        type: String,
        required: true,
        default: '18:00'
    },
    responseActions: {
        type: Map,
        of: {
            action: {
                type: String,
                enum: ['retry', 'reschedule', 'complete']
            },
            delayMinutes: Number
        }
    },
    systemNotification: {
        type: Object,
        of: {
            emailSummary: {
                type: Boolean,
                default: true
            },
            emailLeadStatus: {
                type: Boolean,
                default: true
            },
        },
    }
    // callScript: {
    //     type: String,
    //     required: true
    // }
}, {
    timestamps: true
})

module.exports = mongoos.model('Configuration', configurationSchema);