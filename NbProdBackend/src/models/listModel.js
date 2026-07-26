const mongoose = require('mongoose');

/**
 * List/View Model (HubSpot-style saved views)
 * Stores saved filter configurations that become reusable tabs
 * Each list is category-specific
 */
const listSchema = mongoose.Schema({
  name: {
    type: String,
    required: true, // e.g., "Hot Leads", "All Leads-1"
  },
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: true, // Lists are category-specific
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
  type: {
    type: String,
    enum: ['dynamic', 'static'],
    default: 'dynamic', // Dynamic = auto-updates, Static = snapshot
  },
  // Filter configuration (AND/OR groups)
  filters: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
    // Structure:
    // {
    //   operator: 'AND' | 'OR',
    //   conditions: [
    //     {
    //       field: 'firstName',
    //       operator: 'contains' | 'equals' | 'is_empty' | 'greater_than' | etc.,
    //       value: 'John'
    //     },
    //     ...
    //   ],
    //   groups: [ // Nested groups for complex logic
    //     {
    //       operator: 'AND',
    //       conditions: [...],
    //       groups: [...]
    //     }
    //   ]
    // }
  },
  // Lead count (cached, updated when filters change)
  leadCount: {
    type: Number,
    default: 0,
  },
  // Whether this is the default "All Leads" view
  isDefault: {
    type: Boolean,
    default: false,
  },
  // Display order in tabs
  order: {
    type: Number,
    default: 0,
  },
}, { timestamps: true });

// Indexes
listSchema.index({ category: 1, user: 1 });
listSchema.index({ user: 1, agencyId: 1 });
listSchema.index({ category: 1, isDefault: 1 });

module.exports = mongoose.model('List', listSchema);
