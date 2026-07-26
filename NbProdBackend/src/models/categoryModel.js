const mongoose = require('mongoose');

const categorySchema = mongoose.Schema({
    ownerEmail: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'Please add user']
    },
    agencyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Agency',
    },
    category: {
        type: String,
        required: [true, 'Please add category'],
    },
    type: {
        type: String,
        enum: ['inbound', 'outbound'],
        required: [true, 'Please add category type (inbound or outbound)'],
    },
    assistantId: {
        type: String,
        // VAPI Assistant ID
    },
    assistantName: {
        type: String,
    },
    phoneNumberId: {
        type: String,
        // VAPI Phone Number ID
    },
    // Reference to field schema configuration (optional - uses default if not set)
    fieldSchema: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CategoryLeadSchemaConfig',
        required: false,
    },
    // Reference to outcome definition (optional - uses default if not set)
    outcomeSchema: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'OutcomeDefinition',
        required: false,
    },
    // Reference to structured data schema (optional - uses default if not set)
    structuredDataSchema: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'StructuredDataSchema',
        required: false,
    },
    // Note: Voice settings and prompts are configured in VAPI, not here
}, { timestamps: true });

// Compound index for unique category per agency
categorySchema.index({ category: 1, agencyId: 1 }, { unique: true });

module.exports = mongoose.model('Category', categorySchema);