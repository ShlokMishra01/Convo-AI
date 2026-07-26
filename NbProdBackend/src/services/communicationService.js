/**
 * Communication Service
 * Unified abstraction layer for all communication providers
 */

const CommunicationProvider = require('../models/communicationProviderModel');
const MessageTemplate = require('../models/messageTemplateModel');
const { decryptCredentials } = require('../utils/encryption');
const activityService = require('./activityService');

/**
 * Simple template string resolver — replaces {{lead.field}} and {{user.field}}
 * No DSL, no transforms, no nested configs. Just direct field access.
 */
function resolveTemplateString(expression, lead, user) {
  if (!expression) return '';
  return expression
    .replace(/\{\{lead\.(\w+)\}\}/g, (_, field) => lead?.[field] ?? '')
    .replace(/\{\{user\.(\w+)\}\}/g, (_, field) => user?.[field] ?? '')
    .trim();
}

/**
 * Get provider instance for a user
 * @param {string} userId - User ID
 * @param {string} type - Provider type (email, sms, whatsapp)
 * @param {string} providerId - Specific provider ID (optional)
 * @returns {object} - Provider credentials and config
 */
async function getProvider(userId, type, providerId = null) {
  let query = {
    userId,
    type,
    isActive: true
  };
  
  if (providerId) {
    query._id = providerId;
  } else {
    // Get default provider for this type
    query.isDefault = true;
  }
  
  console.log('[CommunicationService] getProvider query:', JSON.stringify(query, null, 2));
  
  let provider = await CommunicationProvider.findOne(query);
  
  if (!provider && providerId) {
    // Provider not found, try to find what's wrong and fallback to default
    const providerExists = await CommunicationProvider.findById(providerId);
    
    if (!providerExists) {
      console.error(`[CommunicationService] Provider with ID ${providerId} does not exist. Attempting to use default ${type} provider instead.`);
    } else {
      // Provider exists but query failed - check why
      if (providerExists.userId?.toString() !== userId?.toString()) {
        console.error(`[CommunicationService] Provider ${providerId} belongs to different user. Provider userId: ${providerExists.userId}, Requested userId: ${userId}`);
        throw new Error(`Provider not found or inactive`);
      }
      
      if (providerExists.type !== type) {
        console.error(`[CommunicationService] Provider ${providerId} is type '${providerExists.type}', but requested type is '${type}'`);
        throw new Error(`Provider not found or inactive`);
      }
      
      if (!providerExists.isActive) {
        console.error(`[CommunicationService] Provider ${providerId} exists but is inactive. Attempting to use default ${type} provider instead.`);
      } else {
        // Provider exists, is active, correct user and type, but query failed - something else is wrong
        console.error(`[CommunicationService] Provider ${providerId} exists but query failed. Provider data:`, {
          _id: providerExists._id,
          userId: providerExists.userId,
          type: providerExists.type,
          isActive: providerExists.isActive,
          isDefault: providerExists.isDefault
        });
        throw new Error(`Provider not found or inactive`);
      }
    }
    
    // Try to fallback to default provider
    const defaultQuery = {
      userId,
      type,
      isActive: true,
      isDefault: true
    };
    provider = await CommunicationProvider.findOne(defaultQuery);
    
    if (provider) {
      console.log(`[CommunicationService] Using default ${type} provider: ${provider._id} instead of missing/inactive provider ${providerId}`);
    } else {
      throw new Error(`Provider not found: ${providerId}. No default ${type} provider configured.`);
    }
  } else if (!provider) {
    throw new Error(`No default ${type} provider configured`);
  }
  
  // Decrypt credentials
  // Credentials are stored as an encrypted JSON string
  let decryptedCredentials;
  if (typeof provider.credentials === 'string') {
    // Credentials stored as encrypted string - decrypt and parse
    const { decrypt } = require('../utils/encryption');
    const decryptedString = decrypt(provider.credentials);
    try {
      decryptedCredentials = JSON.parse(decryptedString);
    } catch (e) {
      throw new Error(`Failed to parse decrypted credentials for provider ${provider._id}: ${e.message}`);
    }
  } else if (provider.credentials && typeof provider.credentials === 'object') {
    // Legacy format: credentials stored as object with encrypted fields
    decryptedCredentials = decryptCredentials(provider.credentials);
  } else {
    throw new Error('Invalid credentials format');
  }

  return {
    id: provider._id,
    type: provider.type,
    provider: provider.provider,
    credentials: decryptedCredentials,
    config: decryptedCredentials.additionalConfig || {}
  };
}

/**
 * Send email using configured provider
 * @param {object} params - Email parameters
 * @returns {object} - Send result
 */
async function sendEmail(params) {
  const {
    userId,
    providerId,
    to,
    subject,
    body,
    cc = [],
    bcc = [],
    replyTo,
    templateId,
    templateData = {},
    lead,
    user
  } = params;

  // Get provider and adapter
  const provider = await getProvider(userId, 'email', providerId);
  const adapter = getProviderAdapter(provider.provider);

  // Get template
  let templateObj = null;
  if (templateId) {
    templateObj = await MessageTemplate.findById(templateId).lean();
  }

  const campaignConfig = templateObj?.campaignConfig || {};

  // Resolve email-specific fields from lead
  let resolvedTo = to;
  let resolvedSubject = subject || templateObj?.subject || '';
  let resolvedFromEmail = replyTo;
  let resolvedFromName = '';
  let mergeFields = templateData;

  if (lead && Object.keys(campaignConfig).length > 0) {
    // To
    if (campaignConfig.toMapping?.leadField) {
      resolvedTo = lead[campaignConfig.toMapping.leadField] || to;
    }

    // From
    if (campaignConfig.fromMapping?.staticValue) {
      resolvedFromEmail = campaignConfig.fromMapping.staticValue;
    }

    // Subject
    const sm = campaignConfig.subjectMapping;
    if (sm) {
      if (sm.staticValue) {
        resolvedSubject = sm.staticValue;
      } else if (sm.expression) {
        resolvedSubject = resolveTemplateString(sm.expression, lead, user) || sm.defaultValue || resolvedSubject;
      } else if (sm.leadField) {
        resolvedSubject = lead[sm.leadField] || sm.defaultValue || resolvedSubject;
      }
    }

    // Merge fields (for Mailchimp merge tags like *|FNAME|*)
    if (campaignConfig.mergeFieldsMapping?.length > 0) {
      const resolved = {};
      for (const mapping of campaignConfig.mergeFieldsMapping) {
        if (!mapping.mergeTag) continue;
        let value = null;
        if (mapping.expression) {
          value = resolveTemplateString(mapping.expression, lead, user);
        } else if (mapping.leadField) {
          value = lead[mapping.leadField];
        }
        value = value ?? mapping.defaultValue ?? null;
        if (value !== null) {
          resolved[mapping.mergeTag.toUpperCase()] = String(value);
        }
      }
      if (Object.keys(resolved).length > 0) {
        mergeFields = resolved;
      }
    }
  }

  // Resolve template ID for provider (Mailchimp uses externalTemplateId)
  let adapterTemplateId = templateId;
  if (provider.provider === 'mailchimp') {
    adapterTemplateId = templateObj?.externalTemplateId || null;
  }

  // Send
  const adapterParams = {
    credentials: provider.credentials,
    to: resolvedTo,
    subject: resolvedSubject,
    body: body || templateObj?.templateContent || '',
    htmlContent: body?.html || templateObj?.templateContent || '',
    textContent: body?.text || '',
    fromEmail: resolvedFromEmail,
    fromName: resolvedFromName,
    variables: mergeFields,
    templateData: mergeFields,
    templateId: adapterTemplateId,
    cc,
    bcc,
    replyTo: resolvedFromEmail || replyTo
  };

  const result = await adapter.sendEmail(adapterParams);

  // Update usage stats (fire-and-forget)
  CommunicationProvider.findByIdAndUpdate(provider.id, { $inc: { totalMessagesSent: 1 }, lastUsedAt: new Date() }).catch(err => console.warn('[CommService] Stats update failed:', err.message));
  if (templateId) {
    MessageTemplate.findByIdAndUpdate(templateId, { $inc: { totalSent: 1 }, lastUsedAt: new Date() }).catch(err => console.warn('[CommService] Stats update failed:', err.message));
  }

  // Log activity
  if (lead?._id) {
    activityService.logEmailSent({
      leadId: lead._id,
      userId,
      agencyId: lead.agencyId,
      to: adapterParams.to,
      from: adapterParams.fromEmail,
      subject: adapterParams.subject,
      templateName: templateObj?.templateName || null,
      templateId,
      providerName: provider.provider,
      providerId: provider.id,
      messageId: result.messageId || null,
      workflowExecutionId: params.workflowExecutionId || null,
      status: result.success !== false ? 'success' : 'failed',
      error: result.error || null
    }).catch(err => console.warn('[CommunicationService] Failed to log email activity:', err.message));
  }

  return result;
}

/**
 * Send SMS using configured provider
 * @param {object} params - SMS parameters
 * @returns {object} - Send result
 */
async function sendSMS(params) {
  const {
    userId,
    providerId,
    to,
    message
  } = params;
  
  // Get provider
  const provider = await getProvider(userId, 'sms', providerId);
  
  // Load provider adapter
  const adapter = getProviderAdapter(provider.provider);
  
  // Send SMS
  const result = await adapter.sendSMS({
    credentials: provider.credentials,
    to,
    message
  });
  
  // Update usage stats
  await CommunicationProvider.findByIdAndUpdate(provider.id, {
    $inc: { totalMessagesSent: 1 },
    lastUsedAt: new Date()
  });
  
  // Log SMS sent activity
  // Note: SMS doesn't have lead context in params, so we skip activity logging for now
  // If needed, we can add leadId to SMS params in the future
  
  return result;
}

/**
 * Send WhatsApp message using configured provider
 * @param {object} params - WhatsApp parameters
 * @returns {object} - Send result
 */
async function sendWhatsApp(params) {
  const {
    userId,
    providerId,
    to,
    templateName,
    templateParams = [],
    headerParams = [],
    language = 'en',
    templateId,
    lead,
    user
  } = params;

  // Get provider and adapter
  const provider = await getProvider(userId, 'whatsapp', providerId);
  const adapter = getProviderAdapter(provider.provider);

  // Get template
  let templateObj = null;
  if (templateId) {
    templateObj = await MessageTemplate.findById(templateId).lean();
  } else if (templateName) {
    templateObj = await MessageTemplate.findOne({ providerId: provider.id, templateName, isActive: true }).lean();
  }

  const campaignConfig = templateObj?.campaignConfig || {};

  // Resolve fields directly from lead — no DSL needed
  let resolvedTo = to;
  let resolvedUserName = lead?.firstName || 'Customer';
  let resolvedTemplateParams = templateParams;

  if (lead && Object.keys(campaignConfig).length > 0) {
    // Destination
    if (campaignConfig.destinationMapping?.leadField) {
      resolvedTo = lead[campaignConfig.destinationMapping.leadField] || to;
    }

    // UserName
    const unm = campaignConfig.userNameMapping;
    if (unm?.leadField) {
      resolvedUserName = lead[unm.leadField] || unm.defaultValue || 'Customer';
    } else if (unm?.expression) {
      resolvedUserName = resolveTemplateString(unm.expression, lead, user) || unm.defaultValue || 'Customer';
    }

    // Template params — resolve each from lead fields
    if (campaignConfig.templateParamsMapping?.length > 0) {
      resolvedTemplateParams = campaignConfig.templateParamsMapping
        .sort((a, b) => a.position - b.position)
        .map(mapping => {
          if (mapping.expression) {
            return resolveTemplateString(mapping.expression, lead, user) || mapping.defaultValue || '';
          }
          if (mapping.leadField) {
            return lead[mapping.leadField] ?? mapping.defaultValue ?? '';
          }
          return mapping.defaultValue || '';
        });
    }
  }

  // Resolve media if configured
  let media = null;
  if (campaignConfig.mediaConfig?.enabled) {
    const mc = campaignConfig.mediaConfig;
    if (mc.source === 'static' && mc.staticMedia?.url) {
      media = mc.staticMedia;
    } else if (mc.source === 'template_header' && templateObj?.header?.mediaUrl) {
      media = { url: templateObj.header.mediaUrl, filename: templateObj.header.filename || '' };
    } else if (mc.source === 'lead_field' && mc.leadFieldMapping?.urlField && lead) {
      const url = lead[mc.leadFieldMapping.urlField];
      if (url) media = { url, filename: lead[mc.leadFieldMapping.filenameField] || '' };
    }
  }

  // Send
  const adapterParams = {
    credentials: provider.credentials,
    to: resolvedTo,
    templateName: templateObj?.templateName || templateName,
    templateParams: resolvedTemplateParams,
    headerParams,
    language,
    media,
    tags: [],
    attributes: {},
    userName: resolvedUserName
  };

  const result = await adapter.sendWhatsApp(adapterParams);

  // Update usage stats (fire-and-forget)
  CommunicationProvider.findByIdAndUpdate(provider.id, { $inc: { totalMessagesSent: 1 }, lastUsedAt: new Date() }).catch(err => console.warn('[CommService] Stats update failed:', err.message));
  if (templateId) {
    MessageTemplate.findByIdAndUpdate(templateId, { $inc: { totalSent: 1 }, lastUsedAt: new Date() }).catch(err => console.warn('[CommService] Stats update failed:', err.message));
  }

  // Log activity
  if (lead?._id) {
    activityService.logWhatsAppSent({
      leadId: lead._id,
      userId,
      agencyId: lead.agencyId,
      to: adapterParams.to,
      templateName: adapterParams.templateName,
      templateId,
      providerName: provider.provider,
      providerId: provider.id,
      messageId: result.messageId || null,
      workflowExecutionId: params.workflowExecutionId || null,
      status: result.success !== false ? 'success' : 'failed',
      error: result.error || null
    }).catch(err => console.warn('[CommunicationService] Failed to log WhatsApp activity:', err.message));
  }

  return result;
}

/**
 * Get provider adapter based on provider name
 * @param {string} providerName - Provider name
 * @returns {object} - Provider adapter
 */
function getProviderAdapter(providerName) {
  try {
    // Load provider adapter dynamically
    const adapter = require(`../providers/${providerName}`);
    return adapter;
  } catch (error) {
    throw new Error(`Provider adapter not found for: ${providerName}`);
  }
}

/**
 * Test provider connection
 * @param {string} userId - User ID
 * @param {string} providerId - Provider ID
 * @returns {object} - Test result
 */
async function testConnection(userId, providerId) {
  const provider = await CommunicationProvider.findOne({
    _id: providerId,
    userId
  }).lean();
  
  if (!provider) {
    throw new Error('Provider not found');
  }
  
  // Decrypt credentials - handle both string (new) and object (legacy) formats
  let decryptedCredentials;
  if (typeof provider.credentials === 'string') {
    const { decrypt } = require('../utils/encryption');
    const decryptedString = decrypt(provider.credentials);
    try {
      decryptedCredentials = JSON.parse(decryptedString);
    } catch (e) {
      throw new Error(`Failed to parse decrypted credentials: ${e.message}`);
    }
  } else if (provider.credentials && typeof provider.credentials === 'object') {
    decryptedCredentials = decryptCredentials(provider.credentials);
  } else {
    throw new Error('Invalid credentials format');
  }

  // Load provider adapter
  const adapter = getProviderAdapter(provider.provider);

  // Test connection
  const result = await adapter.testConnection({
    credentials: decryptedCredentials
  });
  
  // Update test result and connection status
  await CommunicationProvider.findByIdAndUpdate(providerId, {
    lastTestResult: {
      success: result.success,
      message: result.message,
      testedAt: new Date()
    },
    connectionStatus: result.success ? 'connected' : 'error',
    ...(result.success ? { connectedAt: new Date() } : {})
  });
  
  return result;
}

module.exports = {
  getProvider,
  sendEmail,
  sendSMS,
  sendWhatsApp,
  testConnection
};
