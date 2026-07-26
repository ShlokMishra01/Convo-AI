const asyncHandler = require('express-async-handler');
const CommunicationProvider = require('../models/communicationProviderModel');
const MessageTemplate = require('../models/messageTemplateModel');
const { encrypt, decrypt } = require('../utils/encryption');
const communicationService = require('../services/communicationService');
const User = require('../models/userModel');

/**
 * Helper: Find a provider by ID with proper access control for agency owner / super admin.
 * Agency owners can access any provider in their agency.
 * Super admins can access any provider in the active agency.
 * Regular users can only access their own providers.
 */
const findProviderWithAccess = async (providerId, userInfo) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = userInfo;

  const query = { _id: providerId };

  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    // Viewing as a specific user
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    // Agency owner own view - can manage any provider in their agency
    query.agencyId = agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    // Super admin viewing agency - can manage any provider in the agency
    query.agencyId = activeAgencyId;
  } else {
    // Regular user - can only access own providers
    const user = await User.findOne({ email });
    if (!user) return null;
    query.userId = user._id;
  }

  // Use lean() to get plain JavaScript object instead of Mongoose document
  // This ensures credentials is returned as stored (string) rather than parsed as object
  return CommunicationProvider.findOne(query).lean();
};

/**
 * @desc    Get all communication providers for a user
 * @route   GET /api/integrations
 * @access  Private
 */
const getIntegrations = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  const { type } = req.query;
  const query = {};
  
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    // Viewing as a specific user - show that user's integrations
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    // Agency owner in own view - show all integrations across the agency
    query.agencyId = agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    // Super admin viewing an agency (own view) - show all agency integrations
    query.agencyId = activeAgencyId;
  } else {
    // Regular agency user - show only their own integrations
    const user = await require('../models/userModel').findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    query.userId = user._id;
  }
  
  if (type) {
    query.type = type;
  }
  
  const providers = await CommunicationProvider.find(query)
    .sort({ createdAt: -1 })
    .select('-credentials'); // Don't send encrypted credentials to frontend
  
  res.status(200).json({
    success: true,
    data: providers
  });
});

/**
 * @desc    Connect a new communication provider
 * @route   POST /api/integrations/connect
 * @access  Private
 */
const connectProvider = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const {
    type,
    provider,
    displayName,
    credentials,
    isDefault
  } = req.body;
  
  console.log('\n=== CONNECT PROVIDER REQUEST ===');
  console.log(`[${new Date().toISOString()}] User info:`, {
    email,
    agencyId,
    activeUserId,
    activeAgencyId,
    role,
    isSuperAdmin
  });
  console.log(`[${new Date().toISOString()}] Provider info:`, {
    type,
    provider,
    displayName,
    isDefault,
    credentialKeys: credentials ? Object.keys(credentials).join(', ') : 'none'
  });
  
  // Validate required fields
  if (!type || !provider || !displayName || !credentials) {
    console.log(`[${new Date().toISOString()}] ❌ Validation failed: Missing required fields`, {
      hasType: !!type,
      hasProvider: !!provider,
      hasDisplayName: !!displayName,
      hasCredentials: !!credentials
    });
    res.status(400);
    throw new Error('Please provide all required fields');
  }
  
  console.log(`[${new Date().toISOString()}] ✅ Validation passed`);
  
  // Determine target user (following multi-tenancy pattern)
  let targetUser;
  console.log(`[${new Date().toISOString()}] 🔍 Determining target user...`);
  if (activeUserId && (role === 'agency_owner' || isSuperAdmin)) {
    // Agency owner or super admin switched to a specific user
    console.log(`[${new Date().toISOString()}] Using activeUserId: ${activeUserId} (role: ${role})`);
    targetUser = await require('../models/userModel').findById(activeUserId);
    if (!targetUser) {
      console.log(`[${new Date().toISOString()}] ❌ Target user not found for activeUserId: ${activeUserId}`);
      res.status(404);
      throw new Error('Target user not found');
    }
    // Verify user belongs to agency (for agency owner)
    if (role === 'agency_owner' && targetUser.agencyId && targetUser.agencyId.toString() !== agencyId.toString()) {
      console.log(`[${new Date().toISOString()}] ❌ Access denied: User does not belong to this agency`);
      res.status(403);
      throw new Error('Access denied: User does not belong to this agency');
    }
  } else if (isSuperAdmin && activeAgencyId) {
    // Super admin switched to an agency but no specific user - use agency owner
    console.log(`[${new Date().toISOString()}] Super admin in agency view, finding agency owner for agencyId: ${activeAgencyId}`);
    targetUser = await require('../models/userModel').findOne({ 
      agencyId: activeAgencyId, 
      role: 'agency_owner' 
    });
    if (!targetUser) {
      console.log(`[${new Date().toISOString()}] ❌ Agency owner not found for agency: ${activeAgencyId}`);
      res.status(404);
      throw new Error('Agency owner not found for this agency');
    }
  } else {
    // Default: current user (agency owner viewing their own account, or agency user)
    console.log(`[${new Date().toISOString()}] Looking up user by email: ${email}`);
    targetUser = await require('../models/userModel').findOne({ email });
    if (!targetUser) {
      console.log(`[${new Date().toISOString()}] ❌ User not found`);
      res.status(404);
      throw new Error('User not found');
    }
  }
  
  console.log(`[${new Date().toISOString()}] ✅ Target user found:`, {
    userId: targetUser._id,
    email: targetUser.email,
    agencyId: targetUser.agencyId,
    role: targetUser.role
  });
  
  // Determine target agencyId (following multi-tenancy pattern)
  let targetAgencyId;
  if (isSuperAdmin && activeAgencyId) {
    // Super admin in agency view - use activeAgencyId
    targetAgencyId = activeAgencyId;
    console.log(`[${new Date().toISOString()}] Using activeAgencyId: ${targetAgencyId}`);
  } else if (targetUser.agencyId) {
    // Use target user's agencyId
    targetAgencyId = targetUser.agencyId;
    console.log(`[${new Date().toISOString()}] Using targetUser.agencyId: ${targetAgencyId}`);
  } else if (agencyId) {
    // Fallback to agencyId from token
    targetAgencyId = agencyId;
    console.log(`[${new Date().toISOString()}] Using agencyId from token: ${targetAgencyId}`);
  } else {
    console.log(`[${new Date().toISOString()}] ❌ No agencyId available`);
    res.status(400);
    throw new Error('User must belong to an agency');
  }
  
  console.log(`[${new Date().toISOString()}] ✅ Target agencyId determined: ${targetAgencyId}`);
  
  // Encrypt credentials
  console.log(`[${new Date().toISOString()}] 🔐 Encrypting credentials...`);
  let encryptedCredentials;
  try {
    const credentialsJson = JSON.stringify(credentials);
    console.log(`[${new Date().toISOString()}] Credentials JSON length: ${credentialsJson.length} chars`);
    encryptedCredentials = encrypt(credentialsJson);
    console.log(`[${new Date().toISOString()}] ✅ Credentials encrypted successfully (length: ${encryptedCredentials.length} chars)`);
  } catch (encryptError) {
    console.log(`[${new Date().toISOString()}] ❌ Encryption failed:`, encryptError.message);
    throw encryptError;
  }
  
  // If this is set as default, unset other defaults
  if (isDefault) {
    console.log(`[${new Date().toISOString()}] 🔄 Unsetting other default providers for type: ${type}`);
    const updateResult = await CommunicationProvider.updateMany(
      { userId: targetUser._id, type, isDefault: true },
      { isDefault: false }
    );
    console.log(`[${new Date().toISOString()}] Updated ${updateResult.modifiedCount} existing default providers`);
  }
  
  // Test connection before saving
  let connectionTestResult = { success: false, message: 'Not tested' };
  try {
    console.log(`[${new Date().toISOString()}] 🔌 Testing connection before saving...`);
    const adapter = require(`../providers/${provider}`);
    connectionTestResult = await adapter.testConnection({ credentials });
    console.log(`[${new Date().toISOString()}] 📊 Connection test result:`, connectionTestResult);
  } catch (testError) {
    console.log(`[${new Date().toISOString()}] ⚠️ Connection test error (non-fatal):`, testError.message);
    if (testError.code === 'MODULE_NOT_FOUND') {
      // If adapter doesn't exist, consider credentials valid if they were provided
      connectionTestResult = { success: true, message: 'Provider adapter not available, skipping test' };
    }
  }
  
  // Create provider
  console.log(`[${new Date().toISOString()}] 💾 Creating provider in database...`);
  const providerData = {
    agencyId: targetAgencyId, // Use determined targetAgencyId
    userId: targetUser._id,
    type,
    provider,
    displayName,
    credentials: encryptedCredentials,
    isActive: true,
    isDefault: isDefault || false,
    connectionStatus: connectionTestResult.success ? 'connected' : 'disconnected',
    lastTestResult: {
      success: connectionTestResult.success,
      message: connectionTestResult.message,
      testedAt: new Date()
    },
    connectedAt: connectionTestResult.success ? new Date() : undefined,
    createdBy: targetUser._id
  };
  
  console.log(`[${new Date().toISOString()}] Provider data (without credentials):`, {
    ...providerData,
    credentials: '[encrypted]'
  });
  
  try {
    const newProvider = await CommunicationProvider.create(providerData);
    console.log(`[${new Date().toISOString()}] ✅ Provider created successfully:`, {
      providerId: newProvider._id,
      displayName: newProvider.displayName,
      type: newProvider.type,
      provider: newProvider.provider
    });
    
    // Return without credentials
    const providerResponse = newProvider.toObject();
    delete providerResponse.credentials;
    
    console.log(`[${new Date().toISOString()}] 📤 Sending response to client`);
    const responseData = {
      success: true,
      data: providerResponse
    };
    console.log(`[${new Date().toISOString()}] Response data:`, JSON.stringify(responseData, null, 2));
    res.status(201).json(responseData);
    console.log(`[${new Date().toISOString()}] ✅ Response sent successfully`);
  } catch (dbError) {
    console.log(`[${new Date().toISOString()}] ❌ Database error:`, {
      message: dbError.message,
      code: dbError.code,
      name: dbError.name,
      errors: dbError.errors
    });
    throw dbError;
  }
  
  console.log(`[${new Date().toISOString()}] === CONNECT PROVIDER COMPLETE ===\n`);
});

/**
 * @desc    Test credentials before connecting (no provider saved yet)
 * @route   POST /api/integrations/test-credentials
 * @access  Private
 */
const testCredentials = asyncHandler(async (req, res) => {
  const { provider, credentials } = req.body;
  const userId = req.body.user?._id || req.body.user?.email || 'unknown';
  
  console.log('\n=== TEST CONNECTION REQUEST ===');
  console.log(`[${new Date().toISOString()}] User: ${userId}`);
  console.log(`[${new Date().toISOString()}] Provider: ${provider}`);
  console.log(`[${new Date().toISOString()}] Credential keys: ${credentials ? Object.keys(credentials).join(', ') : 'none'}`);
  
  if (!provider || !credentials) {
    console.log(`[${new Date().toISOString()}] ❌ Validation failed: Missing provider or credentials`);
    res.status(400);
    throw new Error('Provider and credentials are required');
  }
  
  // Log credential presence (not values for security)
  const credentialSummary = Object.keys(credentials).reduce((acc, key) => {
    acc[key] = credentials[key] ? `[${credentials[key].length} chars]` : '[empty]';
    return acc;
  }, {});
  console.log(`[${new Date().toISOString()}] Credential summary:`, credentialSummary);
  
  try {
    console.log(`[${new Date().toISOString()}] 📦 Loading provider adapter: ${provider}`);
    // Load provider adapter
    const adapter = require(`../providers/${provider}`);
    console.log(`[${new Date().toISOString()}] ✅ Provider adapter loaded successfully`);
    
    console.log(`[${new Date().toISOString()}] 🔌 Calling adapter.testConnection()...`);
    // Test connection with raw credentials
    const result = await adapter.testConnection({ credentials });
    console.log(`[${new Date().toISOString()}] 📊 Test result:`, {
      success: result.success,
      message: result.message
    });
    
    if (result.success) {
      console.log(`[${new Date().toISOString()}] ✅ Connection test PASSED`);
    } else {
      console.log(`[${new Date().toISOString()}] ❌ Connection test FAILED: ${result.message}`);
    }
    
    res.status(200).json({
      success: result.success,
      message: result.message
    });
  } catch (error) {
    console.log(`[${new Date().toISOString()}] ⚠️ Error occurred:`, {
      code: error.code,
      message: error.message,
      stack: error.stack
    });
    
    // If provider adapter doesn't exist, return a validation-only response
    if (error.code === 'MODULE_NOT_FOUND') {
      console.log(`[${new Date().toISOString()}] ⚠️ Provider adapter not found: ${provider}`);
      // Basic validation - just check if credentials are provided
      const hasCredentials = Object.values(credentials).every(v => v && v.toString().trim().length > 0);
      console.log(`[${new Date().toISOString()}] 🔍 Basic validation: ${hasCredentials ? 'PASSED' : 'FAILED'}`);
      
      res.status(200).json({
        success: hasCredentials,
        message: hasCredentials 
          ? 'Credentials format looks valid (full test available after connecting)' 
          : 'Please fill in all required fields'
      });
    } else {
      console.log(`[${new Date().toISOString()}] ❌ Test connection error: ${error.message}`);
      res.status(200).json({
        success: false,
        message: error.message || 'Connection test failed'
      });
    }
  }
  console.log(`[${new Date().toISOString()}] === TEST CONNECTION COMPLETE ===\n`);
});

/**
 * @desc    Test provider connection
 * @route   POST /api/integrations/:id/test
 * @access  Private
 */
const testConnection = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const provider = await findProviderWithAccess(id, req.body.user);
  
  if (!provider) {
    res.status(404);
    throw new Error('Provider not found');
  }
  
  const result = await communicationService.testConnection(provider.userId, id);
  
  res.status(200).json({
    success: true,
    ...result
  });
});

/**
 * @desc    Sync templates from provider
 * @route   POST /api/integrations/:id/sync-templates
 * @access  Private
 */
const syncTemplates = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const provider = await findProviderWithAccess(id, req.body.user);
  
  if (!provider) {
    res.status(404);
    throw new Error('Provider not found');
  }

  if (provider.type === 'calendar') {
    return res.status(200).json({ success: true, count: 0, message: 'Calendar providers do not have templates' });
  }
  
  // Load provider adapter
  const adapter = require(`../providers/${provider.provider}`);
  
  // Decrypt credentials
  // Credentials are stored as an encrypted JSON string (after model schema update)
  let decryptedCredentials;
  console.log(`[${new Date().toISOString()}] [syncTemplates] Decrypting credentials...`);
  console.log(`[${new Date().toISOString()}] [syncTemplates] Credentials type: ${typeof provider.credentials}`);
  console.log(`[${new Date().toISOString()}] [syncTemplates] Provider ID: ${provider._id}`);
  console.log(`[${new Date().toISOString()}] [syncTemplates] Provider exists: ${!!provider}`);
  
  if (!provider.credentials) {
    console.log(`[${new Date().toISOString()}] ❌ [syncTemplates] Credentials field is undefined or null`);
    console.log(`[${new Date().toISOString()}] [syncTemplates] Provider keys:`, Object.keys(provider || {}));
    res.status(400);
    throw new Error('Provider credentials not found. Please reconnect the provider.');
  }
  
  try {
    if (typeof provider.credentials === 'string') {
      // Credentials stored as encrypted string - decrypt and parse
      console.log(`[${new Date().toISOString()}] [syncTemplates] Decrypting string credentials (length: ${provider.credentials.length})...`);
      const decryptedString = decrypt(provider.credentials);
      decryptedCredentials = JSON.parse(decryptedString);
      console.log(`[${new Date().toISOString()}] ✅ [syncTemplates] Credentials decrypted successfully`);
    } else if (provider.credentials && typeof provider.credentials === 'object') {
      // Legacy format: credentials stored as object with encrypted fields
      console.log(`[${new Date().toISOString()}] [syncTemplates] Using decryptCredentials helper for legacy object format...`);
      const { decryptCredentials } = require('../utils/encryption');
      decryptedCredentials = decryptCredentials(provider.credentials);
      console.log(`[${new Date().toISOString()}] ✅ [syncTemplates] Credentials decrypted successfully (legacy format)`);
    } else {
      console.log(`[${new Date().toISOString()}] ❌ [syncTemplates] Invalid credentials format: ${typeof provider.credentials}`);
      res.status(400);
      throw new Error(`Invalid credentials format: expected string or object, got ${typeof provider.credentials}`);
    }
  } catch (error) {
    console.log(`[${new Date().toISOString()}] ❌ [syncTemplates] Decryption error:`, {
      message: error.message,
      stack: error.stack,
      credentialsType: typeof provider.credentials,
      credentialsPreview: typeof provider.credentials === 'string' 
        ? provider.credentials.substring(0, 50) + '...' 
        : JSON.stringify(provider.credentials).substring(0, 200)
    });
    res.status(500);
    throw new Error(`Failed to decrypt credentials: ${error.message}`);
  }
  
  // Fetch templates
  console.log(`[${new Date().toISOString()}] [syncTemplates] Fetching templates from provider...`);
  const templates = await adapter.fetchTemplates({
    credentials: decryptedCredentials
  });
  console.log(`[${new Date().toISOString()}] ✅ [syncTemplates] Fetched ${templates.length} templates`);
  
  // Delete old synced templates (but preserve manually added templates and configured templates)
  console.log(`[${new Date().toISOString()}] [syncTemplates] Deleting old synced templates for provider: ${provider._id}`);
  
  // First, find templates that should be preserved (manually added OR have categoryId OR have campaignConfig)
  const templatesToPreserve = await MessageTemplate.find({
    providerId: provider._id,
    $or: [
      { manuallyAdded: true },
      { categoryId: { $exists: true, $ne: null } },
      { 'campaignConfig.destinationMapping': { $exists: true } },
      { 'campaignConfig.sourceMapping': { $exists: true } },
      { 'campaignConfig.toMapping': { $exists: true } },
      { 'campaignConfig.fromMapping': { $exists: true } },
      { 'campaignConfig.subjectMapping': { $exists: true } },
      { 'campaignConfig.userNameMapping': { $exists: true } },
      { 'campaignConfig.templateParamsMapping': { $exists: true, $ne: [] } },
      { 'campaignConfig.mergeFieldsMapping': { $exists: true, $ne: [] } }
    ]
  }).select('_id');
  
  const preserveIds = templatesToPreserve.map(t => t._id);
  console.log(`[${new Date().toISOString()}] [syncTemplates] Preserving ${preserveIds.length} templates (manually added or configured)`);
  
  // Delete only templates that are NOT in the preserve list
  const deleteResult = await MessageTemplate.deleteMany({ 
    providerId: provider._id,
    _id: { $nin: preserveIds }
  });
  console.log(`[${new Date().toISOString()}] [syncTemplates] Deleted ${deleteResult.deletedCount} old synced templates`);
  
  // Save new templates
  console.log(`[${new Date().toISOString()}] [syncTemplates] Saving ${templates.length} templates to database...`);
  const savedTemplates = [];
  const errors = [];
  
  for (let i = 0; i < templates.length; i++) {
    const template = templates[i];
    try {
      // Use findOneAndUpdate with upsert to update existing templates or create new ones
      // This prevents duplicate key errors when templates already exist
      const saved = await MessageTemplate.findOneAndUpdate(
        {
          providerId: provider._id,
          externalTemplateId: template.id
        },
        {
          $set: {
            agencyId: provider.agencyId,
            userId: provider.userId,
            providerType: provider.type,
            providerName: provider.provider,
            templateName: template.name,
            templateContent: template.content,
            subject: template.subject,
            status: template.status || 'active',
            category: template.category,
            language: template.language || 'en',
            variables: template.variables || [],
            header: template.header,
            footer: template.footer,
            buttons: template.buttons || [],
            thumbnail: template.thumbnail || null,
            fetchedAt: new Date()
          },
          // Only set isActive to false if this is a new template (not already configured)
          $setOnInsert: {
            isActive: false // New synced templates start as inactive until configured
          }
        },
        {
          upsert: true,
          new: true,
          setDefaultsOnInsert: true
        }
      );
      savedTemplates.push(saved);
      if ((i + 1) % 10 === 0) {
        console.log(`[${new Date().toISOString()}] [syncTemplates] Saved ${i + 1}/${templates.length} templates...`);
      }
    } catch (error) {
      console.log(`[${new Date().toISOString()}] [syncTemplates] ❌ Error saving template ${i + 1} (${template.name}):`, error.message);
      errors.push({ template: template.name, error: error.message });
    }
  }
  
  console.log(`[${new Date().toISOString()}] ✅ [syncTemplates] Successfully saved ${savedTemplates.length}/${templates.length} templates`);
  if (errors.length > 0) {
    console.log(`[${new Date().toISOString()}] ⚠️ [syncTemplates] ${errors.length} templates failed to save:`, errors);
  }
  
  // Update provider
  await CommunicationProvider.findByIdAndUpdate(provider._id, {
    templatesCached: true,
    lastTemplateFetch: new Date(),
    templateCount: savedTemplates.length
  });
  
  console.log(`[${new Date().toISOString()}] [syncTemplates] Provider updated with template count: ${savedTemplates.length}`);
  
  res.status(200).json({
    success: true,
    message: `${savedTemplates.length} templates synced`,
    count: savedTemplates.length,
    errors: errors.length > 0 ? errors : undefined
  });
});

/**
 * @desc    Update provider
 * @route   PUT /api/integrations/:id
 * @access  Private
 */
const updateProvider = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { displayName, isDefault, isActive, credentials } = req.body;
  
  const provider = await findProviderWithAccess(id, req.body.user);
  
  if (!provider) {
    res.status(404);
    throw new Error('Provider not found');
  }
  
  const updateData = {};
  
  if (displayName) updateData.displayName = displayName;
  if (typeof isActive !== 'undefined') updateData.isActive = isActive;
  
  if (credentials) {
    updateData.credentials = encrypt(JSON.stringify(credentials));
  }
  
  if (isDefault && provider.type) {
    await CommunicationProvider.updateMany(
      { userId: provider.userId, type: provider.type, isDefault: true },
      { isDefault: false }
    );
    updateData.isDefault = true;
  }
  
  const updated = await CommunicationProvider.findByIdAndUpdate(
    id,
    updateData,
    { new: true }
  ).select('-credentials');
  
  res.status(200).json({
    success: true,
    data: updated
  });
});

/**
 * @desc    Delete provider
 * @route   DELETE /api/integrations/:id
 * @access  Private
 */
const deleteProvider = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const provider = await findProviderWithAccess(id, req.body.user);
  
  if (!provider) {
    res.status(404);
    throw new Error('Provider not found');
  }
  
  // Delete associated templates
  await MessageTemplate.deleteMany({ providerId: provider._id });
  
  // Delete provider
  await CommunicationProvider.findByIdAndDelete(id);
  
  res.status(200).json({
    success: true,
    message: 'Provider deleted successfully'
  });
});

/**
 * @desc    Get all templates
 * @route   GET /api/templates
 * @access  Private
 */
const getTemplates = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { providerId, type, status } = req.query;
  
  const query = { isActive: true };
  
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
  if (type) query.providerType = type;
  if (status) query.status = status;
  
  console.log(`[${new Date().toISOString()}] [getTemplates] Query:`, JSON.stringify(query, null, 2));
  
  const templates = await MessageTemplate.find(query)
    .populate('providerId', 'displayName provider')
    .sort({ templateName: 1 });
  
  console.log(`[${new Date().toISOString()}] [getTemplates] Found ${templates.length} templates`);
  
  res.status(200).json({
    success: true,
    data: templates
  });
});

/**
 * @desc    Create a manual template/campaign (for providers like AiSensy)
 * @route   POST /api/integrations/templates/manual
 * @access  Private
 */
const createManualTemplate = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const {
    providerId,
    templateName,
    templateContent,
    categoryId, // Category for dynamic lead schema
    category, // WhatsApp category (marketing/transactional/etc)
    language,
    variables,
    header,
    footer,
    buttons
  } = req.body;

  if (!providerId || !templateName) {
    res.status(400);
    throw new Error('Provider ID and template name are required');
  }

  // Verify provider access
  const provider = await findProviderWithAccess(providerId, req.body.user);
  if (!provider) {
    res.status(404);
    throw new Error('Provider not found');
  }

  // Get user ID
  let userId;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    userId = activeUserId;
  } else {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    userId = user._id;
  }

  // Get agency ID
  let finalAgencyId;
  if (role === 'agency_owner' && agencyId) {
    finalAgencyId = agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    finalAgencyId = activeAgencyId;
  } else {
    const user = await User.findById(userId);
    finalAgencyId = user?.agencyId || agencyId;
  }

  // Check if template with same name already exists for this provider
  const existingTemplate = await MessageTemplate.findOne({
    providerId,
    templateName: templateName.trim(),
    manuallyAdded: true
  });

  if (existingTemplate) {
    res.status(400);
    throw new Error('A campaign with this name already exists for this provider');
  }

  // Create manual template
  const template = await MessageTemplate.create({
    agencyId: finalAgencyId,
    userId,
    categoryId: categoryId || null, // Category for dynamic lead schema
    providerId,
    providerType: provider.type,
    providerName: provider.provider,
    externalTemplateId: `manual_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    templateName: templateName.trim(),
    templateContent: templateContent || '',
    category: category || 'marketing', // WhatsApp category
    language: language || 'en',
    status: 'active',
    variables: variables || [],
    header: header || null,
    footer: footer || null,
    buttons: buttons || [],
    fetchedAt: new Date(),
    lastUpdatedAt: new Date(),
    manuallyAdded: true,
    isActive: true
  });

  res.status(201).json({
    success: true,
    message: 'Campaign created successfully',
    data: template
  });
});

/**
 * @desc    Update a manual template/campaign
 * @route   PUT /api/integrations/templates/manual/:id
 * @access  Private
 */
const updateManualTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const {
    templateName,
    templateContent,
    categoryId, // Category for dynamic lead schema
    category, // WhatsApp category (marketing/transactional/etc)
    language,
    variables,
    header,
    footer,
    buttons,
    isActive
  } = req.body;

  // Find template and verify access
  const query = { _id: id };
  
  // For super_admin, allow access to any template (check agencyId if available)
  if (isSuperAdmin) {
    if (activeAgencyId) {
      query.agencyId = activeAgencyId;
    }
    // Don't restrict by userId for super admin - they can access any template in their agency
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
    throw new Error('Template not found');
  }
  
  // Allow categoryId and campaignConfig updates for both manual and synced templates
  // Only restrict template name and other core fields for synced templates
  const isOnlyCategoryUpdate = categoryId !== undefined && 
    (!templateName || templateName.trim() === template.templateName) &&
    templateContent === undefined &&
    category === undefined &&
    language === undefined &&
    variables === undefined &&
    header === undefined &&
    footer === undefined &&
    buttons === undefined &&
    isActive === undefined;
  
  // Allow category updates for all templates (manual and synced)
  // But restrict other field updates for synced templates
  if (!isSuperAdmin && !template.manuallyAdded && !isOnlyCategoryUpdate) {
    res.status(403);
    throw new Error('Only manually added templates can be updated through this endpoint. Synced templates can only have their category updated.');
  }

  // Check if new name conflicts with existing template
  if (templateName && templateName.trim() !== template.templateName) {
    const existingTemplate = await MessageTemplate.findOne({
      providerId: template.providerId,
      templateName: templateName.trim(),
      manuallyAdded: true,
      _id: { $ne: id }
    });

    if (existingTemplate) {
      res.status(400);
      throw new Error('A campaign with this name already exists for this provider');
    }
  }

  // Update template
  const updateData = {};
  if (templateName !== undefined) updateData.templateName = templateName.trim();
  if (templateContent !== undefined) updateData.templateContent = templateContent;
  if (categoryId !== undefined) updateData.categoryId = categoryId || null;
  if (category !== undefined) updateData.category = category;
  if (language !== undefined) updateData.language = language;
  if (variables !== undefined) updateData.variables = variables;
  if (header !== undefined) updateData.header = header;
  if (footer !== undefined) updateData.footer = footer;
  if (buttons !== undefined) updateData.buttons = buttons;
  if (isActive !== undefined) updateData.isActive = isActive;
  updateData.lastUpdatedAt = new Date();

  const updated = await MessageTemplate.findByIdAndUpdate(id, updateData, { new: true });

  res.status(200).json({
    success: true,
    message: 'Campaign updated successfully',
    data: updated
  });
});

/**
 * @desc    Delete a template/campaign (works for both manual and synced)
 * @route   DELETE /api/integrations/templates/:id
 * @access  Private
 */
const deleteTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  // Find template and verify access
  const query = { _id: id };
  
  // For super_admin, allow access to any template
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
    throw new Error('Template not found');
  }
  
  // Check if template is used in workflows
  if (template.usedInWorkflows > 0) {
    res.status(400);
    throw new Error('Cannot delete campaign that is used in workflows. Please remove it from workflows first.');
  }
  
  // Delete template
  await MessageTemplate.findByIdAndDelete(id);
  
  res.status(200).json({
    success: true,
    message: 'Campaign deleted successfully'
  });
});

/**
 * @desc    Delete a manual template/campaign (legacy endpoint)
 * @route   DELETE /api/integrations/templates/manual/:id
 * @access  Private
 */
const deleteManualTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;

  // Find template and verify access
  const query = { _id: id, manuallyAdded: true };
  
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
    throw new Error('Template not found');
  }

  // Check if template is used in workflows
  if (template.usedInWorkflows > 0) {
    res.status(400);
    throw new Error('Cannot delete campaign that is used in workflows. Please remove it from workflows first.');
  }

  await MessageTemplate.findByIdAndDelete(id);

  res.status(200).json({
    success: true,
    message: 'Campaign deleted successfully'
  });
});

/**
 * @desc    Update campaign configuration (field mappings, media, etc.)
 * @route   PUT /api/integrations/templates/manual/:id/config
 * @access  Private
 */
const updateCampaignConfig = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { campaignConfig } = req.body;
  
  // Find template and verify access
  const query = { _id: id };
  
  // For super_admin, allow access to any template
  if (isSuperAdmin) {
    // Super admin can access any template, but prefer agencyId if available
    if (activeAgencyId) {
      query.agencyId = activeAgencyId;
    }
    // Don't restrict by userId for super admin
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
    throw new Error('Template not found');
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
  // But only if it's not already explicitly set to false
  if (hasCategory && hasMapping && template.isActive !== false) {
    template.isActive = true;
  } else if (!hasCategory || !hasMapping) {
    // Deactivate if missing category or mapping
    template.isActive = false;
  }
  
  // Update campaign config
  template.campaignConfig = campaignConfig || {};
  template.lastUpdatedAt = new Date();
  await template.save();
  
  res.status(200).json({
    success: true,
    message: 'Campaign configuration updated successfully',
    data: template
  });
});

/**
 * @desc    Test sending WhatsApp/SMS message with a template
 * @route   POST /api/integrations/templates/:id/test
 * @access  Private
 */
const testTemplateMessage = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email: userEmail, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { phoneNumber, email: testEmail, leadData } = req.body;
  
  // Find template and verify access
  const query = { _id: id };
  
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
  
  // Check if template is email type
  const isEmailTemplate = template?.providerType === 'email';
  
  if (isEmailTemplate) {
    if (!testEmail) {
      res.status(400);
      throw new Error('Email address is required');
    }
  } else {
    if (!phoneNumber) {
      res.status(400);
      throw new Error('Phone number is required');
    }
  }
  if (!template) {
    res.status(404);
    throw new Error('Template not found');
  }
  
  // Get provider
  const provider = await CommunicationProvider.findById(template.providerId);
  if (!provider) {
    res.status(404);
    throw new Error('Provider not found');
  }
  
  if (!provider.isActive) {
    res.status(400);
    throw new Error('Provider is not active');
  }
  
  // Get user - use provider's userId, not template's userId
  const user = await User.findById(provider.userId);
  if (!user) {
    res.status(404);
    throw new Error('User not found for provider');
  }
  
  // Create a test lead object from leadData or use defaults
  const testLead = {
    phone: phoneNumber || '',
    firstName: leadData?.firstName || 'Test',
    lastName: leadData?.lastName || 'User',
    email: isEmailTemplate ? testEmail : (leadData?.email || 'test@example.com'),
    ...(leadData || {})
  };
  
  console.log(`[${new Date().toISOString()}] [testTemplateMessage] Testing ${isEmailTemplate ? 'email' : 'WhatsApp/SMS'} template:`, {
    templateId: template._id,
    templateName: template.templateName,
    providerName: provider.provider,
    providerType: template.providerType,
    testEmail: isEmailTemplate ? testEmail : undefined,
    phoneNumber: !isEmailTemplate ? phoneNumber : undefined,
    testLead: testLead,
    leadData: leadData
  });
  
  // Send message based on provider type
  const communicationService = require('../services/communicationService');
  
  try {
    let result;
    if (template.providerType === 'whatsapp') {
      console.log(`[${new Date().toISOString()}] [testTemplateMessage] Sending test WhatsApp message...`);
      result = await communicationService.sendWhatsApp({
        userId: provider.userId, // Use provider's userId, not template's userId
        providerId: provider._id,
        templateId: template._id,
        to: phoneNumber,
        lead: testLead,
        user: user
      });
      console.log(`[${new Date().toISOString()}] [testTemplateMessage] Test WhatsApp result:`, result);
    } else if (template.providerType === 'sms') {
      console.log(`[${new Date().toISOString()}] [testTemplateMessage] Sending test SMS message...`);
      result = await communicationService.sendSMS({
        userId: provider.userId, // Use provider's userId, not template's userId
        providerId: provider._id,
        templateId: template._id,
        to: phoneNumber,
        lead: testLead,
        user: user
      });
      console.log(`[${new Date().toISOString()}] [testTemplateMessage] Test SMS result:`, result);
    } else if (template.providerType === 'email') {
      console.log(`[${new Date().toISOString()}] [testTemplateMessage] Sending test email...`);
      const { fromEmail } = req.body; // Get fromEmail from request body if provided
      result = await communicationService.sendEmail({
        userId: provider.userId, // Use provider's userId, not template's userId
        providerId: provider._id,
        templateId: template._id,
        to: testEmail,
        fromEmail: fromEmail, // Use provided fromEmail or let it use default from config
        lead: testLead,
        user: user
      });
      console.log(`[${new Date().toISOString()}] [testTemplateMessage] Test email result:`, result);
    } else {
      res.status(400);
      throw new Error('Test message is only supported for WhatsApp, SMS, and Email templates');
    }
    
    res.status(200).json({
      success: true,
      message: 'Test message sent successfully',
      data: result
    });
  } catch (error) {
    console.error('Test message error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to send test message',
      error: error.message
    });
  }
});

/**
 * @desc    Get template details from provider (e.g., Mailchimp template info)
 * @route   GET /api/integrations/templates/:id/details
 * @access  Private
 */
const getTemplateDetails = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  // Find template and verify access
  const query = { _id: id };
  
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
    throw new Error('Template not found');
  }
  
  // Get provider
  const provider = await findProviderWithAccess(template.providerId, req.body.user);
  if (!provider) {
    res.status(404);
    throw new Error('Provider not found');
  }
  
  // Only fetch details for Mailchimp templates with externalTemplateId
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
  let decryptedCredentials;
  if (typeof provider.credentials === 'string') {
    const crypto = require('crypto');
    const algorithm = 'aes-256-cbc';
    const key = Buffer.from(process.env.ENCRYPTION_KEY || 'default-key-change-in-production-32-chars!!', 'utf8');
    const decipher = crypto.createDecipheriv(algorithm, key, Buffer.from(provider.iv, 'hex'));
    let decrypted = decipher.update(provider.credentials, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    decryptedCredentials = JSON.parse(decrypted);
  } else {
    decryptedCredentials = provider.credentials;
  }
  
  try {
    // Fetch template details from Mailchimp
    const templateDetails = await adapter.getTemplateInfo({
      credentials: decryptedCredentials,
      templateId: template.externalTemplateId
    });
    
    console.log(`[${new Date().toISOString()}] [getTemplateDetails] Fetched template details for ${template.externalTemplateId}`);
    
    res.status(200).json({
      success: true,
      data: {
        template: template.toObject(),
        providerDetails: templateDetails
      }
    });
  } catch (error) {
    console.error(`[${new Date().toISOString()}] [getTemplateDetails] Error:`, error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch template details from provider',
      error: error.message
    });
  }
});

// Export helper function for use in other controllers
module.exports = {
  getIntegrations,
  connectProvider,
  testCredentials,
  testConnection,
  syncTemplates,
  updateProvider,
  deleteProvider,
  getTemplates,
  createManualTemplate,
  updateManualTemplate,
  deleteManualTemplate,
  deleteTemplate,
  updateCampaignConfig, // Legacy - use email/whatsapp specific endpoints instead
  testTemplateMessage, // Legacy - use email/whatsapp specific endpoints instead
  getTemplateDetails, // Legacy - use email/whatsapp specific endpoints instead
  findProviderWithAccess // Export helper for other controllers
};
