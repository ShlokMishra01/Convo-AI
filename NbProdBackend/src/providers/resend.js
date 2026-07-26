/**
 * Resend Email Provider Adapter
 * Documentation: https://resend.com/docs/api-reference
 * API Base: https://api.resend.com
 */

/**
 * Test Resend connection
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
    const response = await fetch('https://api.resend.com/domains', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    if (response.ok || response.status === 200) {
      return {
        success: true,
        message: 'Connection successful'
      };
    } else {
      const error = await response.json().catch(() => ({}));
      return {
        success: false,
        message: error.message || 'Invalid API key or connection failed'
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
 * Fetch templates from Resend
 * Note: Resend doesn't have a templates API, so we return empty array
 * Templates are managed through their dashboard
 */
async function fetchTemplates({ credentials }) {
  // Resend doesn't provide a templates API endpoint
  // Users need to create templates in Resend dashboard and reference them by name
  return [];
}

/**
 * Send email via Resend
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
  
  if (!fromEmail && !defaultFromEmail) {
    throw new Error('From email is required. Please set it in Resend dashboard or provide it in credentials.');
  }
  
  try {
    const payload = {
      from: `${fromName || 'NeoBound'} <${fromEmail || defaultFromEmail}>`,
      to: Array.isArray(to) ? to : [to],
      subject: subject
    };
    
    // Use template if provided
    if (templateId) {
      payload.template_id = templateId;
      payload.template_data = vars;
    } else {
      if (html) {
        payload.html = html;
      }
      if (text) {
        payload.text = text;
      }
    }
    
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    if (response.ok) {
      const data = await response.json();
      return {
        success: true,
        messageId: data.id || `resend_${Date.now()}`,
        sentTo: to
      };
    } else {
      const error = await response.json();
      throw new Error(error.message || 'Failed to send email');
    }
  } catch (error) {
    console.error('Resend send email error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendEmail
};
