const asyncHandler = require('express-async-handler');
const MessageTemplate = require('../models/messageTemplateModel');
const CommunicationProvider = require('../models/communicationProviderModel');
const User = require('../models/userModel');
const { findProviderWithAccess } = require('./integrationController');

/**
 * Email Integration Controller
 * Handles all email provider-specific operations (Mailchimp, SendGrid, etc.)
 */

/**
 * @desc    Update email template metadata (category, isActive)
 * @route   PUT /api/integrations/email/templates/:id
 * @access  Private
 */
const updateEmailTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { categoryId, isActive } = req.body;
  
  // Find template and verify access (only email templates)
  const query = { _id: id, providerType: 'email' };
  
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
    throw new Error('Email template not found');
  }
  
  // Update template metadata
  const updateData = {};
  if (categoryId !== undefined) updateData.categoryId = categoryId || null;
  if (isActive !== undefined) updateData.isActive = isActive;
  updateData.lastUpdatedAt = new Date();
  
  const updated = await MessageTemplate.findByIdAndUpdate(id, updateData, { new: true });
  
  res.status(200).json({
    success: true,
    message: 'Email template updated successfully',
    data: updated
  });
});

/**
 * @desc    Update email campaign configuration (field mappings for email providers)
 * @route   PUT /api/integrations/email/templates/:id/config
 * @access  Private
 */
const updateEmailCampaignConfig = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { campaignConfig } = req.body;
  
  // Find template and verify access
  const query = { _id: id, providerType: 'email' }; // Only email templates
  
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
    throw new Error('Email template not found');
  }
  
  // Validate email-specific config structure
  if (campaignConfig) {
    // Email templates need: toMapping, fromMapping, subjectMapping, mergeFieldsMapping
    const hasValidEmailConfig = 
      (campaignConfig.toMapping && campaignConfig.toMapping.leadField) ||
      (campaignConfig.fromMapping && (campaignConfig.fromMapping.staticValue || campaignConfig.fromMapping.leadField)) ||
      (campaignConfig.subjectMapping && (campaignConfig.subjectMapping.staticValue || campaignConfig.subjectMapping.expression || campaignConfig.subjectMapping.leadField)) ||
      (campaignConfig.mergeFieldsMapping && Array.isArray(campaignConfig.mergeFieldsMapping) && campaignConfig.mergeFieldsMapping.length > 0);
    
    if (!hasValidEmailConfig && Object.keys(campaignConfig).length > 0) {
      console.warn('[EmailIntegration] Invalid email campaign config structure');
    }
  }
  
  // Check if template should be active (has category and mapping)
  const hasCategory = !!template.categoryId;
  const hasMapping = campaignConfig && (
    (campaignConfig.toMapping && campaignConfig.toMapping.leadField && campaignConfig.toMapping.leadField.trim() !== '') ||
    (campaignConfig.fromMapping && (
      (campaignConfig.fromMapping.staticValue && campaignConfig.fromMapping.staticValue.trim() !== '') ||
      (campaignConfig.fromMapping.leadField && campaignConfig.fromMapping.leadField.trim() !== '') ||
      (campaignConfig.fromMapping.expression && campaignConfig.fromMapping.expression.trim() !== '')
    )) ||
    (campaignConfig.subjectMapping && (
      (campaignConfig.subjectMapping.leadField && campaignConfig.subjectMapping.leadField.trim() !== '') ||
      (campaignConfig.subjectMapping.expression && campaignConfig.subjectMapping.expression.trim() !== '') ||
      (campaignConfig.subjectMapping.staticValue && campaignConfig.subjectMapping.staticValue.trim() !== '' && campaignConfig.subjectMapping.staticValue !== template.subject)
    )) ||
    (campaignConfig.mergeFieldsMapping && Array.isArray(campaignConfig.mergeFieldsMapping) && campaignConfig.mergeFieldsMapping.length > 0 && campaignConfig.mergeFieldsMapping.some(mf => mf.mergeTag && mf.mergeTag.trim() !== '' && (mf.leadField || mf.expression)))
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
    message: 'Email campaign configuration updated successfully',
    data: template
  });
});

/**
 * @desc    Get email templates
 * @route   GET /api/integrations/email/templates
 * @access  Private
 */
const getEmailTemplates = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { providerId, status, showInactive } = req.query;
  
  // Show all templates by default, or filter by isActive if showInactive is false
  const query = { providerType: 'email' };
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
 * @desc    Test email template
 * @route   POST /api/integrations/email/templates/:id/test
 * @access  Private
 */
const testEmailTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email: userEmail, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { email: testEmail, fromEmail, leadData } = req.body;
  
  if (!testEmail) {
    res.status(400);
    throw new Error('Email address is required');
  }
  
  // Find template and verify access
  const query = { _id: id, providerType: 'email' };
  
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
    throw new Error('Email template not found');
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
    email: testEmail,
    firstName: leadData?.firstName || 'Test',
    lastName: leadData?.lastName || 'User',
    ...(leadData || {})
  };
  
  // Send test email
  const communicationService = require('../services/communicationService');
  
  try {
    const result = await communicationService.sendEmail({
      userId: provider.userId,
      providerId: provider._id,
      templateId: template._id,
      to: testEmail,
      fromEmail: fromEmail,
      lead: testLead,
      user: user
    });
    
    res.status(200).json({
      success: true,
      message: 'Test email sent successfully',
      data: result
    });
  } catch (error) {
    console.error('Test email error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to send test email',
      error: error.message
    });
  }
});

/**
 * @desc    Get email template details from provider
 * @route   GET /api/integrations/email/templates/:id/details
 * @access  Private
 */
const getEmailTemplateDetails = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  // Find template and verify access
  const query = { _id: id, providerType: 'email' };
  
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
  
  const template = await MessageTemplate.findOne(query);
  if (!template) {
    res.status(404);
    throw new Error('Email template not found');
  }
  
  // Get provider
  const provider = await findProviderWithAccess(template.providerId, req.body.user);
  if (!provider) {
    res.status(404);
    throw new Error('Provider not found');
  }
  
  // Only Mailchimp supports template details
  if (provider.provider !== 'mailchimp' || !template.externalTemplateId) {
    return res.status(200).json({
      success: true,
      data: {
        template: template.toObject(),
        providerDetails: null,
        message: 'Template details not available for this provider'
      }
    });
  }
  
  // Load provider adapter
  const adapter = require(`../providers/${provider.provider}`);
  
  // Decrypt credentials
  const { decrypt } = require('../utils/encryption');
  let decryptedCredentials;
  if (typeof provider.credentials === 'string') {
    const decryptedString = decrypt(provider.credentials);
    try {
      decryptedCredentials = JSON.parse(decryptedString);
    } catch (e) {
      return res.status(500).json({ success: false, message: 'Failed to decrypt provider credentials' });
    }
  } else {
    decryptedCredentials = provider.credentials;
  }
  
  try {
    const templateDetails = await adapter.getTemplateInfo({
      credentials: decryptedCredentials,
      templateId: template.externalTemplateId
    });
    
    res.status(200).json({
      success: true,
      data: {
        template: template.toObject(),
        providerDetails: templateDetails
      }
    });
  } catch (error) {
    console.error('[EmailIntegration] Error fetching template details:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch template details from provider',
      error: error.message
    });
  }
});

module.exports = {
  updateEmailTemplate,
  updateEmailCampaignConfig,
  getEmailTemplates,
  testEmailTemplate,
  getEmailTemplateDetails
};
