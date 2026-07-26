const mongoose = require('mongoose');

/**
 * SystemConfig Model
 * Stores system-wide default configurations
 * Used for default lead field schema and other system defaults
 */
const systemConfigSchema = mongoose.Schema({
  configType: {
    type: String,
    required: true,
    unique: true,
    enum: ['default_lead_schema', 'default_outcome_schema', 'platform_branding', 'feature_flags', 'other'],
  },
  // For default lead schema
  fieldConfigurations: [{
    fieldName: {
      type: String,
      required: true,
    },
    displayName: {
      type: String,
      required: true,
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
      default: false,
    },
    customValue: {
      type: String,
      default: null,
    },
    validation: {
      minLength: Number,
      maxLength: Number,
      pattern: String,
      min: Number,
      max: Number,
    },
    options: [String],
    defaultValue: mongoose.Schema.Types.Mixed,
    order: {
      type: Number,
      default: 0,
    },
  }],
  // For other config types
  configData: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
}, { timestamps: true });

// Index for fast lookups
systemConfigSchema.index({ configType: 1 });

module.exports = mongoose.model('SystemConfig', systemConfigSchema);
