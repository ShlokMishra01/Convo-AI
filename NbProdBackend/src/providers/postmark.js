/**
 * Postmark Email Provider Adapter
 * Documentation: https://postmarkapp.com/developer/api
 * API Base: https://api.postmarkapp.com
 */

/**
 * Test Postmark connection
 */
async function testConnection({ credentials }) {
  const { apiKey } = credentials;
  
  if (!apiKey) {
    return {
      success: false,
      message: 'API key (Server API Token) is required'
    };
  }
  
  try {
    const response = await fetch('https://api.postmarkapp.com/servers', {
      method: 'GET',
      headers: {
        'X-Postmark-Server-Token': apiKey,
        'Accept': 'application/json'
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
        message: error.Message || 'Invalid API key or connection failed'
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
 * Fetch templates from Postmark
 */
async function fetchTemplates({ credentials }) {
  const { apiKey } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  try {
    const response = await fetch('https://api.postmarkapp.com/templates', {
      method: 'GET',
      headers: {
        'X-Postmark-Server-Token': apiKey,
        'Accept': 'application/json'
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to fetch templates');
    }
    
    const data = await response.json();
    
    // Transform to standard format
    const templates = (data.Templates || []).map(template => ({
      id: template.TemplateId?.toString(),
      name: template.Name || `Template ${template.TemplateId}`,
      content: template.HtmlBody || template.TextBody || '',
      subject: template.Subject || '',
      status: template.Active ? 'active' : 'inactive',
      category: 'transactional',
      language: 'en',
      variables: extractVariables(template.HtmlBody || template.TextBody || template.Subject || '')
    }));
    
    return templates;
  } catch (error) {
    console.error('Postmark fetch templates error:', error);
    throw error;
  }
}

/**
 * Send email via Postmark
 */
async function sendEmail({ credentials, to, subject, body, htmlContent, textContent, fromEmail, fromName, templateId, templateAlias, variables = {}, templateData = {}, cc = [], bcc = [], replyTo }) {
  // Support both body (from communicationService) and htmlContent/textContent
  const html = htmlContent || (typeof body === 'string' ? body : body?.html || '');
  const text = textContent || body?.text || '';
  const vars = Object.keys(templateData).length > 0 ? templateData : variables;
  const { apiKey, fromEmail: defaultFromEmail } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  if (!fromEmail && !defaultFromEmail) {
    throw new Error('From email is required');
  }
  
  try {
    const payload = {
      From: `${fromName || 'NeoBound'} <${fromEmail || defaultFromEmail}>`,
      To: Array.isArray(to) ? to.join(',') : to,
      Subject: subject
    };
    
    // Use template if provided
    if (templateId || templateAlias) {
      payload.TemplateId = templateId;
      payload.TemplateAlias = templateAlias;
      payload.TemplateModel = vars;
    } else {
      if (html) {
        payload.HtmlBody = html;
      }
      if (text) {
        payload.TextBody = text;
      }
    }
    
    const response = await fetch('https://api.postmarkapp.com/email', {
      method: 'POST',
      headers: {
        'X-Postmark-Server-Token': apiKey,
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    if (response.ok) {
      const data = await response.json();
      return {
        success: true,
        messageId: data.MessageID || `postmark_${Date.now()}`,
        sentTo: to
      };
    } else {
      const error = await response.json();
      throw new Error(error.Message || 'Failed to send email');
    }
  } catch (error) {
    console.error('Postmark send email error:', error);
    throw error;
  }
}

/**
 * Extract variables from template content
 */
function extractVariables(content) {
  const variableRegex = /\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g;
  const variables = [];
  let match;
  
  while ((match = variableRegex.exec(content)) !== null) {
    const varName = match[1];
    if (!variables.find(v => v.name === varName)) {
      variables.push({
        name: varName,
        position: variables.length + 1,
        type: 'text',
        required: false
      });
    }
  }
  
  return variables;
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendEmail
};
