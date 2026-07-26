const mongoose = require('mongoose');

/**
 * CategoryLeadSchemaConfig Model
 * Stores field schema configuration for a specific category
 * If a category doesn't have a custom schema, it uses the default schema
 */
const categoryLeadSchemaConfigSchema = mongoose.Schema({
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
    required: true,
  },
  // Field configurations for this category
  fieldConfigurations: [{
    fieldName: {
      type: String,
      required: true, // e.g., "firstName", "email", "appointmentDate"
    },
    displayName: {
      type: String,
      required: true, // e.g., "First Name", "Email Address", "Appointment Date"
    },
    fieldType: {
      type: String,
      enum: ['text', 'email', 'phone', 'number', 'date', 'datetime', 'select', 'multiselect', 'textarea', 'boolean', 'greet'],
      required: true,
    },
    isRequired: {
      type: Boolean,
      default: false,
    },
    isVisible: {
      type: Boolean,
      default: true,
    },
    callVariable: {
      type: Boolean,
      default: false, // If true, this field will be passed to Bolcho as a call variable
    },
    customValue: {
      type: String,
      default: null, // Custom value for call variable (if fieldType is 'greet' or needs custom value)
    },
    validation: {
      minLength: Number,
      maxLength: Number,
      pattern: String, // Regex pattern
      min: Number, // For number fields
      max: Number, // For number fields
    },
    options: [String], // For select/multiselect fields
    defaultValue: mongoose.Schema.Types.Mixed,
    order: {
      type: Number,
      default: 0, // Display order
    },
  }],
  // Whether this category uses the default schema or custom
  useDefaultSchema: {
    type: Boolean,
    default: false, // false = using custom schema, true = using default
  },
}, { timestamps: true });

// Index for fast lookups
categoryLeadSchemaConfigSchema.index({ category: 1 });
categoryLeadSchemaConfigSchema.index({ user: 1, agencyId: 1 });

module.exports = mongoose.model('CategoryLeadSchemaConfig', categoryLeadSchemaConfigSchema);
