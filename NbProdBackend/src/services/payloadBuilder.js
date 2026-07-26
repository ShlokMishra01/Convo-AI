const ProviderConfig = require('../models/providerConfigModel');
const mediaService = require('./mediaService');
const workflowService = require('./workflowService');

// Get getFieldValue from workflowService (it's defined there)
function getFieldValue(field, context) {
  // Use the same logic as workflowService
  if (!field) return undefined;
  
  console.log('[PayloadBuilder] getFieldValue called:', {
    field,
    contextKeys: Object.keys(context || {}),
    hasLead: !!context?.lead,
    leadKeys: context?.lead ? Object.keys(context.lead).filter(k => !k.startsWith('_')) : [],
    hasUser: !!context?.user,
    leadSample: context?.lead ? {
      firstName: context.lead.firstName,
      lastName: context.lead.lastName,
      phone: context.lead.phone,
      email: context.lead.email
    } : null
  });
  
  if (field.includes('.')) {
    const parts = field.split('.');
    let value = context;
    for (const part of parts) {
      value = value?.[part];
      console.log('[PayloadBuilder] Navigating:', { part, value, type: typeof value });
      if (value === undefined || value === null) break;
    }
    console.log('[PayloadBuilder] Final resolved value:', value);
    return value;
  }
  
  // Try lead first (flat field names like "firstName")
  if (context.lead && context.lead[field] !== undefined && context.lead[field] !== null) {
    console.log('[PayloadBuilder] Found in lead:', { field, value: context.lead[field] });
    return context.lead[field];
  }
  
  // Try user
  if (context.user && context.user[field] !== undefined && context.user[field] !== null) {
    console.log('[PayloadBuilder] Found in user:', { field, value: context.user[field] });
    return context.user[field];
  }
  
  console.log('[PayloadBuilder] Field not found, returning undefined');
  return undefined;
}

/**
 * Payload Builder Service
 * Builds provider-specific payloads based on field mappings and lead data
 */

/**
 * Resolve field value based on mapping configuration
 */
async function resolveFieldValue(mapping, lead, user, template, variables = {}) {
  if (!mapping) return null;
  
  const { type, source, leadField, staticValue, expression, defaultValue, transform } = mapping;
  
  // Handle different source types
  if (source === 'static' || type === 'static') {
    return staticValue !== undefined ? staticValue : defaultValue;
  }
  
  if (source === 'credential' || type === 'credential') {
    // This should be handled separately - credentials are not in lead
    return null;
  }
  
  if (source === 'template_name' || type === 'template_name') {
    return template?.templateName || template?.name || '';
  }
  
  if (source === 'lead_field' || type === 'lead_field') {
    if (!leadField) return defaultValue;
    const value = getFieldValue(leadField, { lead, user });
    return value !== undefined && value !== null ? value : defaultValue;
  }
  
  if (source === 'computed' || type === 'computed') {
    if (!expression) return defaultValue;
    return resolveExpression(expression, { lead, user, template, variables });
  }
  
  return defaultValue;
}

/**
 * Resolve template expression (e.g., "{{lead.firstName}} {{lead.lastName}}")
 */
function resolveExpression(expression, context) {
  const { lead, user, template, variables } = context;
  
  if (!expression) return '';
  
  console.log('[PayloadBuilder] resolveExpression called:', {
    expression,
    leadKeys: lead ? Object.keys(lead).filter(k => !k.startsWith('_')) : [],
    leadFirstName: lead?.firstName,
    leadLastName: lead?.lastName
  });
  
  // Replace template variables
  let resolved = expression.replace(/\{\{lead\.(\w+)\}\}/g, (match, field) => {
    const value = getFieldValue(`lead.${field}`, context) || '';
    console.log('[PayloadBuilder] Resolved template var:', { match, field, value });
    return value;
  });
  
  resolved = resolved.replace(/\{\{user\.(\w+)\}\}/g, (match, field) => {
    const value = getFieldValue(`user.${field}`, context) || '';
    console.log('[PayloadBuilder] Resolved user var:', { match, field, value });
    return value;
  });
  
  resolved = resolved.replace(/\{\{(\d+)\}\}/g, (match, position) => {
    const value = variables[position] || variables[parseInt(position)] || '';
    console.log('[PayloadBuilder] Resolved variable:', { match, position, value });
    return value;
  });
  
  const finalResult = resolved.trim();
  console.log('[PayloadBuilder] resolveExpression result:', { expression, finalResult });
  return finalResult;
}

/**
 * Resolve media mapping
 */
async function resolveMediaMapping(mediaConfig, lead, template, options = {}) {
  if (!mediaConfig || !mediaConfig.enabled) {
    return null;
  }
  
  const { structure, validation } = mediaConfig;
  const { staticMedia, leadFieldMapping, useTemplateHeader } = options;
  
  let media = null;
  
  // Priority: staticMedia > templateHeader > leadFieldMapping
  if (staticMedia && staticMedia.url) {
    media = {
      url: staticMedia.url,
      filename: staticMedia.filename || '',
      type: staticMedia.type || 'image'
    };
  } else if (useTemplateHeader && template?.header?.mediaUrl) {
    media = {
      url: template.header.mediaUrl,
      filename: template.header.filename || '',
      type: template.header.type || 'image'
    };
  } else if (leadFieldMapping) {
    const urlField = leadFieldMapping.urlField;
    const filenameField = leadFieldMapping.filenameField;
    
    if (urlField) {
      const url = getFieldValue(`lead.${urlField}`, { lead });
      if (url) {
        media = {
          url: url,
          filename: filenameField ? getFieldValue(`lead.${filenameField}`, { lead }) : '',
          type: 'image' // Default, can be enhanced
        };
      }
    }
  } else if (structure) {
    // Use structure mapping
    const urlMapping = structure.url;
    const filenameMapping = structure.filename;
    
    const url = await resolveFieldValue(urlMapping, lead, null, template);
    const filename = await resolveFieldValue(filenameMapping, lead, null, template);
    
    if (url) {
      media = {
        url: url,
        filename: filename || '',
        type: 'image'
      };
    }
  }
  
  // Validate media if found
  if (media && media.url) {
    // Skip validation for local uploads (already validated)
    if (!media.url.startsWith('/uploads/') && !media.url.startsWith('http://localhost')) {
      const validation = await mediaService.validateMediaUrl(media.url);
      if (!validation.valid) {
        console.warn(`[PayloadBuilder] Media URL validation failed: ${validation.error}`);
        // Return null to skip media, but don't fail the request
        return null;
      }
    }
  }
  
  return media;
}

/**
 * Build template parameters array
 */
function buildTemplateParams(templateParamsMapping, lead, user, template, variables = {}) {
  if (!templateParamsMapping || templateParamsMapping.length === 0) {
    console.log('[PayloadBuilder] No templateParamsMapping provided');
    return [];
  }
  
  console.log('[PayloadBuilder] Building template params:', {
    mappingCount: templateParamsMapping.length,
    mappings: templateParamsMapping,
    leadFields: lead ? Object.keys(lead).filter(k => !k.startsWith('_')) : []
  });
  
  const params = [];
  
  // Sort by position
  const sortedMapping = [...templateParamsMapping].sort((a, b) => a.position - b.position);
  
  for (const mapping of sortedMapping) {
    let value = null;
    
    console.log('[PayloadBuilder] Processing template param mapping:', {
      position: mapping.position,
      leadField: mapping.leadField,
      expression: mapping.expression,
      defaultValue: mapping.defaultValue
    });
    
    if (mapping.expression) {
      value = resolveExpression(mapping.expression, { lead, user, template, variables });
      console.log('[PayloadBuilder] Resolved from expression:', value);
    } else if (mapping.leadField) {
      // Try both "lead.firstName" and "firstName" formats
      let fieldValue = getFieldValue(`lead.${mapping.leadField}`, { lead, user });
      if (fieldValue === undefined || fieldValue === null) {
        // Try flat field name
        fieldValue = getFieldValue(mapping.leadField, { lead, user });
      }
      value = fieldValue;
      console.log('[PayloadBuilder] Resolved from leadField:', {
        leadField: mapping.leadField,
        fieldPath: `lead.${mapping.leadField}`,
        resolvedValue: value,
        leadValue: lead?.[mapping.leadField],
        leadFirstName: lead?.firstName,
        leadLastName: lead?.lastName
      });
    }
    
    // Apply transform if specified
    if (value && mapping.transform) {
      const beforeTransform = value;
      value = applyTransform(value, mapping.transform, mapping.transformArgs, { lead, user });
      console.log('[PayloadBuilder] Applied transform:', {
        transform: mapping.transform,
        before: beforeTransform,
        after: value
      });
    }
    
    // Use defaultValue if value is empty
    if (!value && mapping.defaultValue !== undefined) {
      console.log('[PayloadBuilder] Value is empty, using defaultValue:', mapping.defaultValue);
      value = mapping.defaultValue;
    }
    
    params.push(value || '');
    console.log('[PayloadBuilder] Final param value for position', mapping.position, ':', value || '');
  }
  
  console.log('[PayloadBuilder] Final templateParams array:', params);
  return params;
}

/**
 * Apply transformation function
 */
function applyTransform(value, transformName, transformArgs, context) {
  const { lead, user } = context;
  
  switch (transformName) {
    case 'concat':
      if (transformArgs && transformArgs.length > 0) {
        const values = transformArgs.map(arg => {
          if (arg.startsWith('lead.')) {
            return getFieldValue(arg, context) || '';
          }
          return arg;
        });
        return values.filter(v => v).join(' ');
      }
      return value;
    
    case 'uppercase':
      return String(value).toUpperCase();
    
    case 'lowercase':
      return String(value).toLowerCase();
    
    case 'format_phone':
      let phone = String(value).trim();
      if (!phone.startsWith('+')) {
        phone = `+91${phone}`; // Default to India
      }
      return phone;
    
    default:
      return value;
  }
}

/**
 * Build payload for provider
 * Uses provider config for base mappings and template config for template-specific overrides
 */
async function buildPayload(providerConfig, template, lead, user, options = {}) {
  const { variables = {} } = options;
  
  // Allow building payload even without providerConfig.fieldMappings if template has campaignConfig
  // This enables using campaignConfig directly without requiring a ProviderConfig
  const hasTemplateConfig = template?.campaignConfig && Object.keys(template.campaignConfig).length > 0;
  const hasProviderMappings = providerConfig?.fieldMappings && Object.keys(providerConfig.fieldMappings).length > 0;
  
  if (!providerConfig && !hasTemplateConfig) {
    throw new Error('Provider configuration or template campaignConfig is required');
  }
  
  // If no providerConfig.fieldMappings but we have templateConfig, create minimal providerConfig
  if (!hasProviderMappings && hasTemplateConfig) {
    providerConfig = providerConfig || {};
    providerConfig.fieldMappings = providerConfig.fieldMappings || {};
    providerConfig.providerName = providerConfig.providerName || template?.providerName || 'aisensy';
  }
  
  const payload = {};
  const fieldMappings = providerConfig.fieldMappings;
  
  // Get template-specific config if available
  const templateConfig = template?.campaignConfig || {};
  
  console.log('[PayloadBuilder] buildPayload called:', {
    hasTemplate: !!template,
    templateId: template?._id,
    templateName: template?.templateName,
    hasCampaignConfig: !!template?.campaignConfig,
    campaignConfigKeys: template?.campaignConfig ? Object.keys(template.campaignConfig) : [],
    userNameMapping: JSON.stringify(templateConfig?.userNameMapping || {}, null, 2),
    templateParamsMapping: JSON.stringify(templateConfig?.templateParamsMapping || [], null, 2),
    leadId: lead?._id,
    leadFirstName: lead?.firstName,
    leadLastName: lead?.lastName
  });
  
  // Build each field in the mapping
  for (const [apiField, mapping] of Object.entries(fieldMappings)) {
    // Skip media - handled separately
    if (apiField === 'media') continue;
    
    // Skip templateParams - handled separately
    if (apiField === 'templateParams') continue;
    
    // Handle nested objects
    if (mapping.type === 'media_object' || mapping.structure) {
      // Skip - handled separately
      continue;
    }
    
    // Handle arrays
    if (Array.isArray(mapping)) {
      payload[apiField] = mapping;
      continue;
    }
    
    // Resolve field value
    const value = await resolveFieldValue(mapping, lead, user, template, variables);
    
    if (value !== null && value !== undefined) {
      payload[apiField] = value;
    } else if (mapping.required) {
      throw new Error(`Required field ${apiField} could not be resolved`);
    }
  }
  
  // Handle destination (for AiSensy)
  // Priority: template config > provider config
  if (providerConfig.providerName === 'aisensy') {
    // Campaign name is required - use template's templateName
    payload.campaignName = template?.templateName || '';
    
    const destinationMapping = templateConfig.destinationMapping;
    if (destinationMapping?.leadField) {
      const destinationValue = getFieldValue(`lead.${destinationMapping.leadField}`, { lead, user });
      payload.destination = destinationValue || destinationMapping.defaultValue || '';
    }
    
    // Handle source
    const sourceMapping = templateConfig.sourceMapping;
    if (sourceMapping?.staticValue) {
      payload.source = sourceMapping.staticValue;
    }
    
    // Handle userName
    const userNameMapping = templateConfig.userNameMapping || providerConfig.fieldMappings?.userName;
    if (userNameMapping) {
      console.log('[PayloadBuilder] Resolving userName:', {
        userNameMapping,
        leadFields: lead ? Object.keys(lead).filter(k => !k.startsWith('_')) : [],
        leadFirstName: lead?.firstName,
        leadLastName: lead?.lastName
      });
      
      let userName = '';
      if (userNameMapping.leadField) {
        // Try both "lead.firstName" and "firstName" formats
        let fieldValue = getFieldValue(`lead.${userNameMapping.leadField}`, { lead, user });
        if (fieldValue === undefined || fieldValue === null) {
          // Try flat field name
          fieldValue = getFieldValue(userNameMapping.leadField, { lead, user });
        }
        userName = fieldValue || '';
        console.log('[PayloadBuilder] userName from leadField:', {
          leadField: userNameMapping.leadField,
          fieldPath: `lead.${userNameMapping.leadField}`,
          resolvedValue: userName,
          leadValue: lead?.[userNameMapping.leadField],
          leadFirstName: lead?.firstName,
          leadLastName: lead?.lastName
        });
      } else if (userNameMapping.expression) {
        userName = resolveExpression(userNameMapping.expression, { lead, user, template, variables });
        console.log('[PayloadBuilder] userName from expression:', {
          expression: userNameMapping.expression,
          resolvedValue: userName
        });
      }
      
      // Apply transform if specified
      if (userNameMapping.transform && userName) {
        if (userNameMapping.transform === 'concat' && userNameMapping.transformArgs) {
          const parts = userNameMapping.transformArgs.map(arg => {
            if (arg.startsWith('lead.')) {
              return getFieldValue(arg, { lead, user }) || '';
            }
            return arg;
          });
          userName = parts.join(' ').trim();
        } else if (userNameMapping.transform === 'uppercase') {
          userName = userName.toUpperCase();
        } else if (userNameMapping.transform === 'lowercase') {
          userName = userName.toLowerCase();
        } else if (userNameMapping.transform === 'capitalize') {
          userName = userName.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
        }
      }
      
      // Use default if empty
      if (!userName && userNameMapping.defaultValue) {
        console.log('[PayloadBuilder] userName is empty, using defaultValue:', userNameMapping.defaultValue);
        userName = userNameMapping.defaultValue;
      }
      
      console.log('[PayloadBuilder] Final userName value:', userName);
      payload.userName = userName || 'Customer';
    }
  }
  
  // Handle email-specific fields (for Mailchimp and other email providers)
  if (providerConfig.providerName === 'mailchimp' || template?.providerType === 'email') {
    // Handle 'to' mapping
    const toMapping = templateConfig.toMapping;
    if (toMapping?.leadField) {
      const toValue = getFieldValue(`lead.${toMapping.leadField}`, { lead, user });
      payload.to = toValue || toMapping.defaultValue || '';
    }
    
    // Handle 'from' mapping
    const fromMapping = templateConfig.fromMapping;
    if (fromMapping?.staticValue) {
      payload.fromEmail = fromMapping.staticValue;
    }
    
    // Handle 'subject' mapping
    const subjectMapping = templateConfig.subjectMapping;
    console.log('[PayloadBuilder] Resolving subject:', {
      hasSubjectMapping: !!subjectMapping,
      subjectMapping: JSON.stringify(subjectMapping, null, 2),
      templateSubject: template?.subject,
      leadFirstName: lead?.firstName,
      leadLastName: lead?.lastName
    });
    
    if (subjectMapping) {
      let subject = '';
      if (subjectMapping.staticValue) {
        subject = subjectMapping.staticValue;
        console.log('[PayloadBuilder] Subject from staticValue:', subject);
      } else if (subjectMapping.expression) {
        console.log('[PayloadBuilder] Resolving subject from expression:', subjectMapping.expression);
        subject = resolveExpression(subjectMapping.expression, { lead, user, template, variables });
        console.log('[PayloadBuilder] Resolved subject from expression:', subject);
      } else if (subjectMapping.leadField) {
        const subjectValue = getFieldValue(`lead.${subjectMapping.leadField}`, { lead, user });
        subject = subjectValue || '';
        console.log('[PayloadBuilder] Subject from leadField:', subject);
      }
      
      // Apply transform if specified
      if (subjectMapping.transform && subject) {
        const beforeTransform = subject;
        subject = applyTransform(subject, subjectMapping.transform, subjectMapping.transformArgs, { lead, user });
        console.log('[PayloadBuilder] Subject after transform:', { before: beforeTransform, after: subject });
      }
      
      // Use default if empty
      if (!subject && subjectMapping.defaultValue) {
        subject = subjectMapping.defaultValue;
        console.log('[PayloadBuilder] Using defaultValue for subject:', subject);
      }
      
      payload.subject = subject || template?.subject || '';
      console.log('[PayloadBuilder] Final payload.subject:', payload.subject);
    } else {
      // Fallback to template subject
      payload.subject = template?.subject || '';
      console.log('[PayloadBuilder] No subjectMapping, using template subject:', payload.subject);
    }
    
    // Handle merge fields (for Mailchimp merge tags like *|FNAME|*, *|LNAME|*)
    const mergeFieldsMapping = templateConfig.mergeFieldsMapping;
    if (mergeFieldsMapping && mergeFieldsMapping.length > 0) {
      const mergeFields = {};
      for (const mapping of mergeFieldsMapping) {
        if (!mapping.mergeTag) continue;
        
        let value = null;
        if (mapping.expression) {
          value = resolveExpression(mapping.expression, { lead, user, template, variables });
        } else if (mapping.leadField) {
          const fieldValue = getFieldValue(`lead.${mapping.leadField}`, { lead, user });
          if (fieldValue === undefined || fieldValue === null) {
            fieldValue = getFieldValue(mapping.leadField, { lead, user });
          }
          value = fieldValue;
        }
        
        // Apply transform if specified
        if (mapping.transform && value) {
          value = applyTransform(value, mapping.transform, mapping.transformArgs, { lead, user });
        }
        
        // Use default if empty
        if (!value && mapping.defaultValue !== undefined && mapping.defaultValue !== null) {
          value = mapping.defaultValue;
        }
        
        if (value !== null && value !== undefined) {
          // Mailchimp merge tags are uppercase (FNAME, LNAME, etc.)
          mergeFields[mapping.mergeTag.toUpperCase()] = String(value);
        }
      }
      
      if (Object.keys(mergeFields).length > 0) {
        payload.mergeFields = mergeFields;
        // Also set as variables for compatibility
        payload.variables = mergeFields;
      }
    }
  }
  
  // Handle template parameters
  // Priority: template config > provider config
  const templateParamsMapping = templateConfig.templateParamsMapping || providerConfig.templateParamsMapping;
  if (templateParamsMapping && templateParamsMapping.length > 0) {
    payload.templateParams = buildTemplateParams(
      templateParamsMapping,
      lead,
      user,
      template,
      variables
    );
  }
  
  // Handle media
  // Priority: template config > provider config
  const mediaConfig = templateConfig.mediaConfig || providerConfig.mediaConfig;
  if (mediaConfig && mediaConfig.enabled) {
    // Prepare media options from template config
    const mediaOptions = {};
    if (mediaConfig.source === 'static' && mediaConfig.staticMedia) {
      mediaOptions.staticMedia = mediaConfig.staticMedia;
    } else if (mediaConfig.source === 'lead_field' && mediaConfig.leadFieldMapping) {
      mediaOptions.leadFieldMapping = mediaConfig.leadFieldMapping;
    } else if (mediaConfig.source === 'template_header' && mediaConfig.useTemplateHeader) {
      mediaOptions.useTemplateHeader = true;
    }
    
    const media = await resolveMediaMapping(
      mediaConfig,
      lead,
      template,
      mediaOptions
    );
    
    if (media) {
      // Format media according to provider
      if (providerConfig.providerName === 'aisensy') {
        payload.media = mediaService.formatMediaForAiSensy(media);
      } else {
        payload.media = media;
      }
    } else if (providerConfig.defaultPayload?.media) {
      // Use default media structure if no media resolved
      payload.media = providerConfig.defaultPayload.media;
    }
  }
  
  // Apply default payload values
  if (providerConfig.defaultPayload) {
    for (const [key, value] of Object.entries(providerConfig.defaultPayload)) {
      if (key !== 'media' && !payload.hasOwnProperty(key)) {
        payload[key] = value;
      }
    }
  }
  
  return payload;
}

module.exports = {
  buildPayload,
  resolveFieldValue,
  resolveMediaMapping,
  buildTemplateParams,
  resolveExpression
};
