const asyncHandler = require('express-async-handler');
const CalendarTemplate = require('../models/calendarTemplateModel');
const Category = require('../models/categoryModel');
const CommunicationProvider = require('../models/communicationProviderModel');
const User = require('../models/userModel');

/**
 * Get all calendar templates for a provider
 * @route GET /api/calendar-templates/provider/:providerId
 */
const getCalendarTemplatesByProvider = asyncHandler(async (req, res) => {
  const { providerId } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  // Determine target user and agency
  let targetUser;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: 'agency_owner' });
  } else {
    targetUser = await User.findOne({ email });
  }
  
  if (!targetUser) {
    return res.status(404).json({ message: 'User not found' });
  }

  const targetAgencyId = isSuperAdmin && activeAgencyId ? activeAgencyId : (agencyId || targetUser.agencyId);
  
  // Verify provider belongs to agency
  const provider = await CommunicationProvider.findOne({
    _id: providerId,
    userId: targetUser._id,
    agencyId: targetAgencyId,
    type: 'calendar'
  });

  if (!provider) {
    return res.status(404).json({ message: 'Calendar provider not found' });
  }

  // Get templates for this provider
  const templates = await CalendarTemplate.find({
    providerId,
    agencyId: targetAgencyId,
    isActive: true
  })
    .populate('categoryId', 'category')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    data: templates
  });
});

/**
 * Get all calendar templates for a category
 * @route GET /api/calendar-templates/category/:categoryId
 */
const getCalendarTemplatesByCategory = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  // Determine target user and agency
  let targetUser;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: 'agency_owner' });
  } else {
    targetUser = await User.findOne({ email });
  }
  
  if (!targetUser) {
    return res.status(404).json({ message: 'User not found' });
  }

  const targetAgencyId = isSuperAdmin && activeAgencyId ? activeAgencyId : (agencyId || targetUser.agencyId);
  
  // Verify category belongs to agency
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(404).json({ message: 'Category not found' });
  }
  
  if (category.agencyId && category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: 'Unauthorized: Category does not belong to this agency' });
  }

  // Get templates for this category
  const templates = await CalendarTemplate.find({
    categoryId,
    agencyId: targetAgencyId,
    isActive: true
  })
    .populate('providerId', 'displayName provider')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    data: templates
  });
});

/**
 * Get a single calendar template
 * @route GET /api/calendar-templates/:templateId
 */
const getCalendarTemplate = asyncHandler(async (req, res) => {
  const { templateId } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  // Determine target user and agency
  let targetUser;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: 'agency_owner' });
  } else {
    targetUser = await User.findOne({ email });
  }
  
  if (!targetUser) {
    return res.status(404).json({ message: 'User not found' });
  }

  const targetAgencyId = isSuperAdmin && activeAgencyId ? activeAgencyId : (agencyId || targetUser.agencyId);
  
  const template = await CalendarTemplate.findOne({
    _id: templateId,
    agencyId: targetAgencyId
  })
    .populate('categoryId', 'category')
    .populate('providerId', 'displayName provider');

  if (!template) {
    return res.status(404).json({ message: 'Calendar template not found' });
  }

  res.status(200).json({
    success: true,
    data: template
  });
});

/**
 * Create a new calendar template
 * @route POST /api/calendar-templates
 */
const createCalendarTemplate = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const {
    categoryId,
    providerId,
    templateName,
    description,
    title,
    eventDescription,
    durationMinutes,
    startTimeField,
    startTimeTemplate,
    sendMeetingLink,
    isInternalBooking,
    attendeeEmailSource,
    eventKeyword
  } = req.body;
  
  // Determine target user and agency
  let targetUser;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: 'agency_owner' });
  } else {
    targetUser = await User.findOne({ email });
  }
  
  if (!targetUser) {
    return res.status(404).json({ message: 'User not found' });
  }

  const targetAgencyId = isSuperAdmin && activeAgencyId ? activeAgencyId : (agencyId || targetUser.agencyId);
  
  // Validate required fields
  if (!categoryId || !providerId || !templateName || !title) {
    return res.status(400).json({ message: 'Category, provider, template name, and title are required' });
  }

  // Verify category belongs to agency
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(404).json({ message: 'Category not found' });
  }
  
  if (category.agencyId && category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: 'Unauthorized: Category does not belong to this agency' });
  }

  // Verify provider belongs to user/agency and is a calendar provider
  const provider = await CommunicationProvider.findOne({
    _id: providerId,
    userId: targetUser._id,
    agencyId: targetAgencyId,
    type: 'calendar'
  });

  if (!provider) {
    return res.status(404).json({ message: 'Calendar provider not found or does not belong to this user/agency' });
  }

  // Check for duplicate template name
  const existing = await CalendarTemplate.findOne({
    categoryId,
    providerId,
    templateName,
    agencyId: targetAgencyId
  });

  if (existing) {
    return res.status(409).json({ message: 'Template with this name already exists for this category and provider' });
  }

  // Create template
  const template = await CalendarTemplate.create({
    agencyId: targetAgencyId,
    userId: targetUser._id,
    categoryId,
    providerId,
    templateName,
    description: description || '',
    title: title || 'Meeting with {{lead.firstName}}',
    eventDescription: eventDescription || '',
    durationMinutes: durationMinutes || 60,
    eventKeyword: eventKeyword || '[BOOKING]',
    startTimeField: startTimeField || 'call_later_datetime',
    startTimeTemplate: startTimeTemplate || `{{context.structuredData.${startTimeField || 'call_later_datetime'}}}`,
    sendMeetingLink: sendMeetingLink !== undefined ? sendMeetingLink : true,
    isInternalBooking: isInternalBooking || false,
    attendeeEmailSource: attendeeEmailSource || '{{lead.email}}',
    createdBy: targetUser._id
  });

  res.status(201).json({
    success: true,
    message: 'Calendar template created successfully',
    data: template
  });
});

/**
 * Update a calendar template
 * @route PUT /api/calendar-templates/:templateId
 */
const updateCalendarTemplate = asyncHandler(async (req, res) => {
  const { templateId } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const {
    templateName,
    description,
    title,
    eventDescription,
    durationMinutes,
    startTimeField,
    startTimeTemplate,
    sendMeetingLink,
    isInternalBooking,
    attendeeEmailSource,
    isActive
  } = req.body;
  
  // Determine target user and agency
  let targetUser;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: 'agency_owner' });
  } else {
    targetUser = await User.findOne({ email });
  }
  
  if (!targetUser) {
    return res.status(404).json({ message: 'User not found' });
  }

  const targetAgencyId = isSuperAdmin && activeAgencyId ? activeAgencyId : (agencyId || targetUser.agencyId);
  
  const template = await CalendarTemplate.findOne({
    _id: templateId,
    agencyId: targetAgencyId
  });

  if (!template) {
    return res.status(404).json({ message: 'Calendar template not found' });
  }

  // Check for duplicate template name if changing
  if (templateName && templateName !== template.templateName) {
    const existing = await CalendarTemplate.findOne({
      categoryId: template.categoryId,
      providerId: template.providerId,
      templateName,
      agencyId: targetAgencyId,
      _id: { $ne: templateId }
    });

    if (existing) {
      return res.status(409).json({ message: 'Template with this name already exists for this category and provider' });
    }
  }

  // Update fields
  if (templateName !== undefined) template.templateName = templateName;
  if (description !== undefined) template.description = description;
  if (title !== undefined) template.title = title;
  if (eventDescription !== undefined) template.eventDescription = eventDescription;
  if (durationMinutes !== undefined) template.durationMinutes = durationMinutes;
  if (startTimeField !== undefined) template.startTimeField = startTimeField;
  if (startTimeTemplate !== undefined) template.startTimeTemplate = startTimeTemplate;
  if (sendMeetingLink !== undefined) template.sendMeetingLink = sendMeetingLink;
  if (isInternalBooking !== undefined) template.isInternalBooking = isInternalBooking;
  if (attendeeEmailSource !== undefined) template.attendeeEmailSource = attendeeEmailSource;
  if (eventKeyword !== undefined) template.eventKeyword = eventKeyword;
  if (isActive !== undefined) template.isActive = isActive;

  await template.save();

  res.status(200).json({
    success: true,
    message: 'Calendar template updated successfully',
    data: template
  });
});

/**
 * Delete a calendar template
 * @route DELETE /api/calendar-templates/:templateId
 */
const deleteCalendarTemplate = asyncHandler(async (req, res) => {
  const { templateId } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  // Determine target user and agency
  let targetUser;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: 'agency_owner' });
  } else {
    targetUser = await User.findOne({ email });
  }
  
  if (!targetUser) {
    return res.status(404).json({ message: 'User not found' });
  }

  const targetAgencyId = isSuperAdmin && activeAgencyId ? activeAgencyId : (agencyId || targetUser.agencyId);
  
  const template = await CalendarTemplate.findOne({
    _id: templateId,
    agencyId: targetAgencyId
  });

  if (!template) {
    return res.status(404).json({ message: 'Calendar template not found' });
  }

  // Soft delete by setting isActive to false
  template.isActive = false;
  await template.save();

  res.status(200).json({
    success: true,
    message: 'Calendar template deleted successfully'
  });
});

module.exports = {
  getCalendarTemplatesByCategory,
  getCalendarTemplatesByProvider,
  getCalendarTemplate,
  createCalendarTemplate,
  updateCalendarTemplate,
  deleteCalendarTemplate
};
