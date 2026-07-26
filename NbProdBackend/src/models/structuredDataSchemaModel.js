const mongoose = require('mongoose');

/**
 * StructuredDataSchema Model
 * Defines what structured data fields should be collected during calls for a category
 * This is category-level configuration, separate from outcomes
 */
const structuredDataSchemaSchema = mongoose.Schema({
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: true,
    unique: true, // One schema per category
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  agencyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agency',
    required: false,
  },
  // Fields to collect during ALL calls in this category
  fields: [{
    fieldName: {
      type: String,
      required: true, // e.g., "customer_name", "party_size", "reservation_datetime"
    },
    displayName: {
      type: String,
      required: true, // e.g., "Customer Name", "Party Size", "Reservation Date & Time"
    },
    dataType: {
      type: String,
      enum: ['text', 'number', 'date', 'datetime', 'time', 'boolean', 'select'],
      required: true,
      default: 'text',
    },
    description: {
      type: String,
      default: '', // Description for AI prompt: "The customer's full name"
    },
    required: {
      type: Boolean,
      default: false,
    },
    order: {
      type: Number,
      default: 0, // Order in which AI should ask/collect this field
    },
    // For select type: available options
    options: [{
      type: String,
    }],
    // Validation rules
    validation: {
      min: Number, // For numbers
      max: Number, // For numbers
      pattern: String, // For text (regex pattern)
    },
  }],
  // Whether to use default schema or custom
  useDefaultSchema: {
    type: Boolean,
    default: false, // false = using custom schema, true = using default
  },
}, { timestamps: true });

// Indexes for fast lookups
structuredDataSchemaSchema.index({ category: 1 });
structuredDataSchemaSchema.index({ user: 1, agencyId: 1 });

module.exports = mongoose.model('StructuredDataSchema', structuredDataSchemaSchema);
