const mongoose = require("mongoose");

const userLeadFieldConfigSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true, // One config per user
    },
    agencyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Agency",
    },

    // Per-field configuration
    fieldConfigurations: [
      {
        fieldInternalName: {
          type: String,
          required: true,
          // References LeadFieldDefinition.internalName
        },
        isVisible: {
          type: Boolean,
          default: true,
        },
        isRequired: {
          type: Boolean,
          default: false,
        },
        customLabel: {
          type: String,
          trim: true,
          // User can rename field (e.g., "First Name" → "Given Name")
        },
        customHelpText: {
          type: String,
          trim: true,
        },
        order: {
          type: Number,
          default: 0,
        },
        section: {
          type: String,
          trim: true,
          // Which section/group this field belongs to
          // Examples: "basic_info", "contact_info", "address"
        },
        defaultValue: {
          type: mongoose.Schema.Types.Mixed,
          // Default value for this field (for this user)
        },
      },
    ],

    // Section/Group configuration
    sections: [
      {
        name: {
          type: String,
          required: true,
          // Internal name: "contact_info", "address", etc.
        },
        label: {
          type: String,
          required: true,
          // Display name: "Contact Information", "Address", etc.
        },
        order: {
          type: Number,
          default: 0,
        },
        fields: [
          {
            type: String,
            // Array of fieldInternalNames in this section
          },
        ],
      },
    ],

    // Global settings
    settings: {
      allowCustomFields: {
        type: Boolean,
        default: true,
      },
      autoCreateFields: {
        type: Boolean,
        default: false,
        // Auto-create fields from customFields if they don't exist
      },
    },
  },
  { timestamps: true }
);

// Indexes
userLeadFieldConfigSchema.index({ user: 1 });
userLeadFieldConfigSchema.index({ agencyId: 1 });
userLeadFieldConfigSchema.index({ "fieldConfigurations.fieldInternalName": 1 });

module.exports = mongoose.model(
  "UserLeadFieldConfig",
  userLeadFieldConfigSchema
);
