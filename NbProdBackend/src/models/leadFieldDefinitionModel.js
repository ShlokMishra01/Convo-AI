const mongoose = require("mongoose");

const leadFieldDefinitionSchema = mongoose.Schema(
  {
    // Field Identity
    internalName: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      // Examples: "firstname", "email", "phone", "custom_budget"
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      // Examples: "First Name", "Email", "Phone", "Budget"
    },
    fieldType: {
      type: String,
      enum: [
        "text",
        "number",
        "email",
        "phone",
        "date",
        "datetime",
        "select",
        "multiselect",
        "boolean",
        "textarea",
        "url",
      ],
      required: true,
    },

    // Field Category
    isSystemField: {
      type: Boolean,
      default: false,
      // System fields cannot be deleted, can be hidden/renamed
    },
    category: {
      type: String,
      enum: [
        "contact_info",
        "address",
        "company",
        "custom",
        "call_related",
        "appointment",
      ],
      default: "contact_info",
    },

    // Default Configuration (for new users)
    defaultRequired: {
      type: Boolean,
      default: false,
    },
    defaultVisible: {
      type: Boolean,
      default: true,
    },
    defaultOrder: {
      type: Number,
      default: 0,
    },

    // Validation Rules
    validation: {
      minLength: Number,
      maxLength: Number,
      pattern: String, // Regex pattern
      min: Number, // For numbers
      max: Number, // For numbers
      options: [
        {
          // For select/multiselect fields
          label: String,
          value: String,
        },
      ],
      dateFormat: String, // For date fields
    },

    // Metadata
    description: {
      type: String,
      trim: true,
    },
    helpText: {
      type: String,
      trim: true,
    },
    placeholder: {
      type: String,
      trim: true,
    },

    // Field Properties
    isReadOnly: {
      type: Boolean,
      default: false,
      // System fields like leadId, createdAt are read-only
    },
    isSearchable: {
      type: Boolean,
      default: true,
    },
    isSortable: {
      type: Boolean,
      default: true,
    },

    // Created by (for custom fields)
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      // null for system fields
    },
    agencyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Agency",
      // null for system fields
    },
  },
  { timestamps: true }
);

// Indexes
leadFieldDefinitionSchema.index({ internalName: 1 });
leadFieldDefinitionSchema.index({ isSystemField: 1 });
leadFieldDefinitionSchema.index({ category: 1 });
leadFieldDefinitionSchema.index({ createdBy: 1 });
leadFieldDefinitionSchema.index({ agencyId: 1 });

module.exports = mongoose.model("LeadFieldDefinition", leadFieldDefinitionSchema);
