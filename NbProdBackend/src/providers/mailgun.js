/**
 * Mailgun Email Provider Adapter
 * Documentation: https://documentation.mailgun.com/en/latest/api_reference.html
 * API Base: https://api.mailgun.net/v3/{domain}
 */

/**
 * Test Mailgun connection
 */
async function testConnection({ credentials }) {
  const { apiKey, domain } = credentials;
  
  if (!apiKey || !domain) {
    return {
      success: false,
      message: 'API key and domain are required'
    };
  }
  
  try {
    const auth = Buffer.from(`api:${apiKey}`).toString('base64');
    const response = await fetch(`https://api.mailgun.net/v3/${domain}`, {
      method: 'GET',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      }
    });
    
    if (response.ok) {
      return {
        success: true,
        message: 'Connection successful'
      };
    } else {
      return {
        success: false,
        message: 'Invalid API key or domain'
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
 * Fetch templates from Mailgun
 * Note: Mailgun doesn't have a templates API, templates are managed via their dashboard
 */
async function fetchTemplates({ credentials }) {
  // Mailgun doesn't provide a templates API endpoint
  // Users need to create templates in Mailgun dashboard and reference them by name
  return [];
}

/**
 * Send email via Mailgun
 */
async function sendEmail({ credentials, to, subject, body, htmlContent, textContent, fromEmail, fromName, templateId, variables = {}, templateData = {}, cc = [], bcc = [], replyTo }) {
  // Support both body (from communicationService) and htmlContent/textContent
  const html = htmlContent || (typeof body === 'string' ? body : body?.html || '');
  const text = textContent || body?.text || '';
  const vars = Object.keys(templateData).length > 0 ? templateData : variables;
  const { apiKey, domain, fromEmail: defaultFromEmail } = credentials;
  
  if (!apiKey || !domain) {
    throw new Error('API key and domain are required');
  }
  
  if (!fromEmail && !defaultFromEmail) {
    throw new Error('From email is required');
  }
  
  try {
    const auth = Buffer.from(`api:${apiKey}`).toString('base64');
    
    const formData = new URLSearchParams();
    formData.append('from', `${fromName || 'NeoBound'} <${fromEmail || defaultFromEmail}>`);
    formData.append('to', Array.isArray(to) ? to.join(',') : to);
    formData.append('subject', subject);
    
    // Use template if provided
    if (templateId) {
      formData.append('template', templateId);
      // Add template variables
      Object.keys(vars).forEach(key => {
        formData.append(`v:${key}`, vars[key]);
      });
    } else {
      if (html) {
        formData.append('html', html);
      }
      if (text) {
        formData.append('text', text);
      }
    }
    
    const response = await fetch(`https://api.mailgun.net/v3/${domain}/messages`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: formData.toString()
    });
    
    if (response.ok) {
      const data = await response.json();
      return {
        success: true,
        messageId: data.id || `mailgun_${Date.now()}`,
        sentTo: to
      };
    } else {
      const error = await response.json();
      throw new Error(error.message || 'Failed to send email');
    }
  } catch (error) {
    console.error('Mailgun send email error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendEmail
};
