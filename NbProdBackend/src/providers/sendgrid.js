/**
 * SendGrid Email Provider Adapter
 * Documentation: https://docs.sendgrid.com/api-reference
 * API Base: https://api.sendgrid.com/v3
 */
const fetch = require('../utils/fetchWithTimeout');

/**
 * Test SendGrid connection
 */
async function testConnection({ credentials }) {
  const { apiKey } = credentials;
  
  if (!apiKey) {
    return {
      success: false,
      message: 'API key is required'
    };
  }
  
  try {
    const response = await fetch('https://api.sendgrid.com/v3/user/profile', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    if (response.ok) {
      return {
        success: true,
        message: 'Connection successful'
      };
    } else {
      const error = await response.json();
      return {
        success: false,
        message: error.errors?.[0]?.message || 'Invalid API key or connection failed'
      };
    }
  } catch (error) {
    return {
      success: false,
      message: error.message
    };
  }
}

/**
 * Fetch templates from SendGrid
 */
async function fetchTemplates({ credentials }) {
  const { apiKey } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  try {
    // Fetch dynamic templates
    const dynamicResponse = await fetch('https://api.sendgrid.com/v3/templates?generations=dynamic', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    // Fetch legacy templates
    const legacyResponse = await fetch('https://api.sendgrid.com/v3/templates?generations=legacy', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    const templates = [];
    
    if (dynamicResponse.ok) {
      const dynamicData = await dynamicResponse.json();
      const dynamicTemplates = (dynamicData.templates || []).map(template => ({
        id: template.id,
        name: template.name,
        content: template.description || '',
        subject: template.name,
        status: 'active',
        category: 'transactional',
        language: 'en',
        variables: []
      }));
      templates.push(...dynamicTemplates);
    }
    
    if (legacyResponse.ok) {
      const legacyData = await legacyResponse.json();
      const legacyTemplates = (legacyData.templates || []).map(template => ({
        id: template.id,
        name: template.name,
        content: template.description || '',
        subject: template.name,
        status: 'active',
        category: 'transactional',
        language: 'en',
        variables: []
      }));
      templates.push(...legacyTemplates);
    }
    
    return templates;
  } catch (error) {
    console.error('SendGrid fetch templates error:', error);
    throw error;
  }
}

/**
 * Send email via SendGrid
 */
async function sendEmail({ credentials, to, subject, body, htmlContent, textContent, fromEmail, fromName, templateId, variables = {}, templateData = {}, cc = [], bcc = [], replyTo }) {
  // Support both body (from communicationService) and htmlContent/textContent
  const html = htmlContent || (typeof body === 'string' ? body : body?.html || '');
  const text = textContent || body?.text || '';
  const vars = Object.keys(templateData).length > 0 ? templateData : variables;
  const { apiKey, fromEmail: defaultFromEmail } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  try {
    const payload = {
      personalizations: [{
        to: Array.isArray(to) ? to.map(email => ({ email })) : [{ email: to }],
        dynamic_template_data: vars
      }],
      from: {
        email: fromEmail || defaultFromEmail || 'noreply@sendgrid.com',
        name: fromName || 'NeoBound'
      },
      subject: subject
    };
    
    // Use template if provided
    if (templateId) {
      payload.template_id = templateId;
    } else {
      payload.content = [];
      if (html) {
        payload.content.push({ type: 'text/html', value: html });
      }
      if (text) {
        payload.content.push({ type: 'text/plain', value: text });
      }
    }
    
    const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    if (response.ok) {
      const messageId = response.headers.get('x-message-id') || `sendgrid_${Date.now()}`;
      return {
        success: true,
        messageId: messageId,
        sentTo: to
      };
    } else {
      const error = await response.json();
      throw new Error(error.errors?.[0]?.message || 'Failed to send email');
    }
  } catch (error) {
    console.error('SendGrid send email error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendEmail
};
