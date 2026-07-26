const mongoose = require('mongoose');

/**
 * DashboardSettings Model
 * Stores user/agency-level dashboard customization preferences
 * Supports both agency-level defaults and user-level overrides
 */
const dashboardSettingsSchema = mongoose.Schema({
  // Multi-tenancy
  agencyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agency',
    required: false, // null = user-level override
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: false, // null = agency-level default
    index: true
  },
  // Category-specific settings (null = global/default settings)
  categoryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: false,
    default: null,
    index: true
  },
  
  // Metric visibility (show/hide metrics)
  metrics: {
    showTotalCalls: {
      type: Boolean,
      default: true
    },
    showConnectedCalls: {
      type: Boolean,
      default: true
    },
    showTotalLeads: {
      type: Boolean,
      default: true
    },
    showQualifiedLeads: {
      type: Boolean,
      default: true
    },
    showLiveCalls: {
      type: Boolean,
      default: true
    },
    showTotalMinutes: {
      type: Boolean,
      default: true
    },
    showAvgCallLength: {
      type: Boolean,
      default: true
    },
    showSuccessRate: {
      type: Boolean,
      default: true
    },
    showAnswerRate: {
      type: Boolean,
      default: true
    },
    showTotalCost: {
      type: Boolean,
      default: true
    },
    showAvgPricePerCall: {
      type: Boolean,
      default: true
    }
  },
  
  // Custom labels (rename metrics to match business terminology)
  labels: {
    qualifiedLeads: {
      type: String,
      default: null // null = use default label
    },
    successRate: {
      type: String,
      default: null // null = use default label
    },
    totalCalls: {
      type: String,
      default: null
    },
    connectedCalls: {
      type: String,
      default: null
    },
    totalLeads: {
      type: String,
      default: null
    }
  },
  
  // Chart visibility
  charts: {
    showLeadPerformance: {
      type: Boolean,
      default: true
    },
    showOutcomeDistribution: {
      type: Boolean,
      default: true
    },
    showHourlyDistribution: {
      type: Boolean,
      default: true
    },
    showAgentPerformance: {
      type: Boolean,
      default: true
    },
    showLeadSourcePerformance: {
      type: Boolean,
      default: true
    }
  },
  
  // Default qualified outcomes (for categories without custom outcomes)
  // Array of outcome internalNames that count as qualified by default
  defaultQualifiedOutcomes: [{
    type: String
  }],
  
  // Category-specific overrides
  categoryOverrides: [{
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true
    },
    metrics: {
      // Same structure as main metrics, but optional
      showTotalCalls: Boolean,
      showConnectedCalls: Boolean,
      // ... other metrics
    },
    labels: {
      qualifiedLeads: String,
      successRate: String,
      // ... other labels
    }
  }],
  
  // Dashboard preferences
  preferences: {
    defaultPeriod: {
      type: String,
      enum: ['today', 'yesterday', 'week', 'month'],
      default: 'today'
    },
    defaultCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      default: null // null = "All Categories"
    }
  }
}, {
  timestamps: true
});

// Indexes for fast lookups
// Unique index: one settings document per agency/user/category combination
dashboardSettingsSchema.index({ agencyId: 1, userId: 1, categoryId: 1 }, { unique: true });
dashboardSettingsSchema.index({ agencyId: 1, categoryId: 1 });
dashboardSettingsSchema.index({ userId: 1, categoryId: 1 });
dashboardSettingsSchema.index({ categoryId: 1 });

module.exports = mongoose.model('DashboardSettings', dashboardSettingsSchema);
