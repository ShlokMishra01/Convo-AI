const asyncHandler = require('express-async-handler');
const DashboardSettings = require('../models/dashboardSettingsModel');
const User = require('../models/userModel');
const {
  resolveTenantScope,
  handleScopeError,
} = require('../utils/tenantScope');

/**
 * @desc Get dashboard settings for current user/agency
 * @route GET /api/dashboard/settings
 * @access Private
 */
const getDashboardSettings = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user || {};

  // Only super admin and agency owner can access dashboard settings.
  // Checked before scope resolution so an agency user still gets this 403.
  if (!isSuperAdmin && role !== "agency_owner") {
    return res.status(403).json({ message: "Access denied" });
  }

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetAgencyId = scope.agencyId;
  const targetUserId = scope.userId;

  const { categoryId } = req.query; // Get categoryId from query params
  
  // Try to get category-specific settings first, then fall back to global
  let settings = null;
  
  if (categoryId) {
    // Try category-specific user-level settings
    settings = await DashboardSettings.findOne({
      userId: targetUserId,
      agencyId: targetAgencyId,
      categoryId: categoryId
    });
    
    if (!settings) {
      // Try category-specific agency-level settings
      settings = await DashboardSettings.findOne({
        agencyId: targetAgencyId,
        userId: null,
        categoryId: categoryId
      });
    }
  }
  
  if (!settings) {
    // Try global user-level settings
    settings = await DashboardSettings.findOne({
      userId: targetUserId,
      agencyId: targetAgencyId,
      categoryId: null
    });
  }
  
  if (!settings) {
    // Try global agency-level default
    settings = await DashboardSettings.findOne({
      agencyId: targetAgencyId,
      userId: null,
      categoryId: null
    });
    
            // If still no settings, create default global settings using upsert
            if (!settings) {
                settings = await DashboardSettings.findOneAndUpdate(
                    {
                        agencyId: targetAgencyId,
                        userId: null,
                        categoryId: null
                    },
                    {
                        agencyId: targetAgencyId,
                        userId: null,
                        categoryId: null
                    },
                    {
                        upsert: true,
                        new: true,
                        setDefaultsOnInsert: true
                    }
                );
            }
  }
  
  res.status(200).json({
    success: true,
    settings
  });
});

/**
 * @desc Create or update dashboard settings
 * @route POST /api/dashboard/settings
 * @access Private
 */
const updateDashboardSettings = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user || {};
  const { metrics, labels, charts, preferences, defaultQualifiedOutcomes, categoryOverrides, categoryId } = req.body;

  // Only super admin and agency owner can update dashboard settings.
  // Checked before scope resolution so an agency user still gets this 403.
  if (!isSuperAdmin && role !== "agency_owner") {
    return res.status(403).json({ message: "Access denied" });
  }

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetAgencyId = scope.agencyId;

  // Whether this writes user-level or agency-level settings. An explicitly
  // named target user means user-level; otherwise these are the agency
  // defaults (userId: null). Preserved from the original logic.
  let targetUserId = null;
  let isUserLevel = false;

  if (scope.isSuperAdmin) {
    // Super admin switched into a specific user -> user-level.
    if (req.user?.activeUserId) {
      targetUserId = scope.userId;
      isUserLevel = true;
    }
  } else if (scope.role === "agency_owner" && req.body.userId) {
    // Agency owner setting another user's settings. The target is still
    // verified against the owner's own agency from the resolved scope.
    const bodyTargetUser = await User.findById(req.body.userId);
    if (!bodyTargetUser) {
      return res.status(404).json({ message: "Target user not found" });
    }
    if (bodyTargetUser.agencyId && bodyTargetUser.agencyId.toString() !== targetAgencyId.toString()) {
      return res.status(403).json({ message: "User does not belong to this agency" });
    }
    targetUserId = bodyTargetUser._id;
    isUserLevel = true;
  }

  // Find existing settings to merge with
  let existingSettings = await DashboardSettings.findOne({
    userId: isUserLevel ? targetUserId : null,
    agencyId: targetAgencyId,
    categoryId: categoryId || null
  }).lean();
  
  // Build update data, merging with existing if it exists
  const updateData = {};
  if (metrics !== undefined) {
    updateData.metrics = existingSettings?.metrics 
      ? { ...existingSettings.metrics, ...metrics }
      : metrics;
  }
  if (labels !== undefined) {
    updateData.labels = existingSettings?.labels 
      ? { ...existingSettings.labels, ...labels }
      : labels;
  }
  if (charts !== undefined) {
    updateData.charts = existingSettings?.charts 
      ? { ...existingSettings.charts, ...charts }
      : charts;
  }
  if (preferences !== undefined) {
    updateData.preferences = existingSettings?.preferences 
      ? { ...existingSettings.preferences, ...preferences }
      : preferences;
  }
  if (defaultQualifiedOutcomes !== undefined) {
    updateData.defaultQualifiedOutcomes = defaultQualifiedOutcomes;
  }
  if (categoryOverrides !== undefined) {
    updateData.categoryOverrides = categoryOverrides;
  }

  // Build the update object - only use $setOnInsert for fields that should only be set on insert
  const updateObject = {
    $set: updateData
  };
  
  // Only add $setOnInsert if document doesn't exist (for upsert)
  if (!existingSettings) {
    updateObject.$setOnInsert = {
      userId: isUserLevel ? targetUserId : null,
      agencyId: targetAgencyId,
      categoryId: categoryId || null
    };
    // Set defaults for fields not provided in updateData
    if (metrics === undefined) updateObject.$setOnInsert.metrics = {};
    if (labels === undefined) updateObject.$setOnInsert.labels = {};
    if (charts === undefined) updateObject.$setOnInsert.charts = {};
    if (preferences === undefined) updateObject.$setOnInsert.preferences = {};
    if (defaultQualifiedOutcomes === undefined) updateObject.$setOnInsert.defaultQualifiedOutcomes = [];
    if (categoryOverrides === undefined) updateObject.$setOnInsert.categoryOverrides = [];
  }

  // Use findOneAndUpdate with upsert to handle both create and update
  const settings = await DashboardSettings.findOneAndUpdate(
    {
      userId: isUserLevel ? targetUserId : null,
      agencyId: targetAgencyId,
      categoryId: categoryId || null
    },
    updateObject,
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    }
  );
  
  res.status(200).json({
    success: true,
    message: "Dashboard settings updated successfully",
    settings
  });
});

module.exports = {
  getDashboardSettings,
  updateDashboardSettings
};
