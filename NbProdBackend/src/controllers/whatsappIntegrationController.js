const asyncHandler = require('express-async-handler');
const MessageTemplate = require('../models/messageTemplateModel');
const CommunicationProvider = require('../models/communicationProviderModel');
const User = require('../models/userModel');
const { findProviderWithAccess } = require('./integrationController');

/**
 * WhatsApp Integration Controller
 * Handles all WhatsApp provider-specific operations (AiSensy, Gupshup, Interakt, etc.)
 */

/**
 * @desc    Update WhatsApp template metadata (category, isActive)
 * @route   PUT /api/integrations/whatsapp/templates/:id
 * @access  Private
 */
const updateWhatsAppTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { categoryId, isActive } = req.body;
  
  // Find template and verify access (only WhatsApp templates)
  const query = { _id: id, providerType: 'whatsapp' };
  
  if (isSuperAdmin) {
    if (activeAgencyId) {
      query.agencyId = activeAgencyId;
    }
  } else if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    query.agencyId = agencyId;
  } else {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    query.userId = user._id;
  }
  
  const template = await MessageTemplate.findOne(query);
  if (!template) {
    res.status(404);
    throw new Error('WhatsApp template not found');
  }
  
  // Update template metadata
  const updateData = {};
  if (categoryId !== undefined) updateData.categoryId = categoryId || null;
  if (isActive !== undefined) updateData.isActive = isActive;
  updateData.lastUpdatedAt = new Date();
  
  const updated = await MessageTemplate.findByIdAndUpdate(id, updateData, { new: true });
  
  res.status(200).json({
    success: true,
    message: 'WhatsApp template updated successfully',
    data: updated
  });
});

/**
 * @desc    Update WhatsApp campaign configuration (field mappings for WhatsApp providers)
 * @route   PUT /api/integrations/whatsapp/templates/:id/config
 * @access  Private
 */
const updateWhatsAppCampaignConfig = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { campaignConfig } = req.body;
  
  // Find template and verify access
  const query = { _id: id, providerType: 'whatsapp' }; // Only WhatsApp templates
  
  if (isSuperAdmin) {
    if (activeAgencyId) {
      query.agencyId = activeAgencyId;
    }
  } else if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    query.agencyId = agencyId;
  } else {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    query.userId = user._id;
  }
  
  const template = await MessageTemplate.findOne(query);
  if (!template) {
    res.status(404);
    throw new Error('WhatsApp template not found');
  }
  
  // Validate WhatsApp-specific config structure
  if (campaignConfig) {
    // WhatsApp templates need: destinationMapping, sourceMapping, userNameMapping, templateParamsMapping
    const hasValidWhatsAppConfig = 
      (campaignConfig.destinationMapping && campaignConfig.destinationMapping.leadField) ||
      (campaignConfig.sourceMapping && campaignConfig.sourceMapping.staticValue) ||
      (campaignConfig.userNameMapping && (campaignConfig.userNameMapping.leadField || campaignConfig.userNameMapping.expression)) ||
      (campaignConfig.templateParamsMapping && Array.isArray(campaignConfig.templateParamsMapping) && campaignConfig.templateParamsMapping.length > 0);
    
    if (!hasValidWhatsAppConfig && Object.keys(campaignConfig).length > 0) {
      console.warn('[WhatsAppIntegration] Invalid WhatsApp campaign config structure');
    }
  }
  
  // Check if template should be active (has category and mapping)
  const hasCategory = !!template.categoryId;
  const hasMapping = campaignConfig && (
    (campaignConfig.destinationMapping && campaignConfig.destinationMapping.leadField && campaignConfig.destinationMapping.leadField.trim() !== '') ||
    (campaignConfig.sourceMapping && campaignConfig.sourceMapping.staticValue && campaignConfig.sourceMapping.staticValue.trim() !== '') ||
    (campaignConfig.userNameMapping && (
      (campaignConfig.userNameMapping.leadField && campaignConfig.userNameMapping.leadField.trim() !== '') ||
      (campaignConfig.userNameMapping.expression && campaignConfig.userNameMapping.expression.trim() !== '')
    )) ||
    (campaignConfig.templateParamsMapping && Array.isArray(campaignConfig.templateParamsMapping) && campaignConfig.templateParamsMapping.length > 0 && campaignConfig.templateParamsMapping.some(tp => tp.leadField || tp.expression))
  );
  
  // Auto-activate if both category and mapping are present
  if (hasCategory && hasMapping && template.isActive !== false) {
    template.isActive = true;
  } else if (!hasCategory || !hasMapping) {
    template.isActive = false;
  }
  
  // Update campaign config
  template.campaignConfig = campaignConfig || {};
  template.lastUpdatedAt = new Date();
  await template.save();
  
  res.status(200).json({
    success: true,
    message: 'WhatsApp campaign configuration updated successfully',
    data: template
  });
});

/**
 * @desc    Get WhatsApp templates
 * @route   GET /api/integrations/whatsapp/templates
 * @access  Private
 */
const getWhatsAppTemplates = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { providerId, status, showInactive } = req.query;
  
  // Show all templates by default, or filter by isActive if showInactive is false
  const query = { providerType: 'whatsapp' };
  if (showInactive === 'false') {
    query.isActive = true;
  }
  
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    query.agencyId = agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    query.agencyId = activeAgencyId;
  } else {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    query.userId = user._id;
  }
  
  if (providerId) query.providerId = providerId;
  if (status) query.status = status;
  
  const templates = await MessageTemplate.find(query)
    .populate('providerId', 'displayName provider')
    .sort({ templateName: 1 });
  
  res.status(200).json({
    success: true,
    data: templates
  });
});

/**
 * @desc    Test WhatsApp template
 * @route   POST /api/integrations/whatsapp/templates/:id/test
 * @access  Private
 */
const testWhatsAppTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email: userEmail, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { phoneNumber, leadData } = req.body;
  
  if (!phoneNumber) {
    res.status(400);
    throw new Error('Phone number is required');
  }
  
  // Find template and verify access
  const query = { _id: id, providerType: 'whatsapp' };
  
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    query.agencyId = agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    query.agencyId = activeAgencyId;
  } else {
    const user = await User.findOne({ email: userEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    query.userId = user._id;
  }
  
  const template = await MessageTemplate.findOne(query);
  if (!template) {
    res.status(404);
    throw new Error('WhatsApp template not found');
  }
  
  // Get provider
  const provider = await CommunicationProvider.findById(template.providerId);
  if (!provider || !provider.isActive) {
    res.status(400);
    throw new Error('Provider not found or not active');
  }
  
  // Get user
  const user = await User.findById(provider.userId);
  if (!user) {
    res.status(404);
    throw new Error('User not found for provider');
  }
  
  // Create test lead
  const testLead = {
    phone: phoneNumber,
    firstName: leadData?.firstName || 'Test',
    lastName: leadData?.lastName || 'User',
    ...(leadData || {})
  };
  
  // Send test WhatsApp
  const communicationService = require('../services/communicationService');
  
  try {
    const result = await communicationService.sendWhatsApp({
      userId: provider.userId,
      providerId: provider._id,
      templateId: template._id,
      to: phoneNumber,
      lead: testLead,
      user: user
    });
    
    res.status(200).json({
      success: true,
      message: 'Test WhatsApp message sent successfully',
      data: result
    });
  } catch (error) {
    console.error('Test WhatsApp error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to send test WhatsApp message',
      error: error.message
    });
  }
});

module.exports = {
  updateWhatsAppTemplate,
  updateWhatsAppCampaignConfig,
  getWhatsAppTemplates,
  testWhatsAppTemplate
};
