/**
 * Wati WhatsApp Provider Adapter
 * Documentation: https://docs.wati.io/
 * API Base: https://api.wati.io
 */

/**
 * Test Wati connection
 */
async function testConnection({ credentials }) {
  const { apiEndpoint, apiKey } = credentials;
  
  if (!apiEndpoint || !apiKey) {
    return {
      success: false,
      message: 'API endpoint and API key are required'
    };
  }
  
  try {
    const baseUrl = apiEndpoint.replace(/\/$/, '');
    const response = await fetch(`${baseUrl}/api/v1/getContacts`, {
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
      return {
        success: false,
        message: 'Invalid API key or connection failed'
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
 * Fetch templates from Wati
 */
async function fetchTemplates({ credentials }) {
  const { apiEndpoint, apiKey } = credentials;
  
  if (!apiEndpoint || !apiKey) {
    throw new Error('API endpoint and API key are required');
  }
  
  try {
    const baseUrl = apiEndpoint.replace(/\/$/, '');
    const response = await fetch(`${baseUrl}/api/v1/getMessageTemplates`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to fetch templates');
    }
    
    const data = await response.json();
    
    // Transform to standard format
    const templates = (data.whatsappTemplates || []).map(template => ({
      id: template.id || template.name,
      name: template.name,
      content: template.text || '',
      status: template.status?.toLowerCase() || 'approved',
      category: template.category?.toLowerCase() || 'marketing',
      language: template.language || 'en',
      variables: extractVariables(template.text || ''),
      header: extractHeader(template),
      footer: template.footer || '',
      buttons: extractButtons(template)
    }));
    
    return templates;
  } catch (error) {
    console.error('Wati fetch templates error:', error);
    throw error;
  }
}

/**
 * Send WhatsApp message via Wati
 */
async function sendWhatsApp({ credentials, to, templateName, templateParams = [], headerParams = [], language = 'en' }) {
  const { apiEndpoint, apiKey } = credentials;
  
  if (!apiEndpoint || !apiKey) {
    throw new Error('API endpoint and API key are required');
  }
  
  try {
    const baseUrl = apiEndpoint.replace(/\/$/, '');
    
    const payload = {
      template_name: templateName,
      broadcast_name: `workflow_${Date.now()}`,
      parameters: templateParams.map((param, index) => ({
        name: `${index + 1}`,
        value: param
      }))
    };
    
    // Add header parameters if provided
    if (headerParams && headerParams.length > 0) {
      payload.header_parameters = headerParams.map((param, index) => ({
        name: `${index + 1}`,
        value: param
      }));
    }
    
    const response = await fetch(`${baseUrl}/api/v1/sendTemplateMessage`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        ...payload,
        whatsappNumber: to.replace('+', '')
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.result) {
      return {
        success: true,
        messageId: data.result.messageId || `wati_${Date.now()}`,
        sentTo: to
      };
    } else {
      throw new Error(data.message || 'Failed to send message');
    }
  } catch (error) {
    console.error('Wati send WhatsApp error:', error);
    throw error;
  }
}

/**
 * Extract variables from template content
 */
function extractVariables(content) {
  const variableRegex = /\{\{(\d+)\}\}/g;
  const variables = [];
  let match;
  
  while ((match = variableRegex.exec(content)) !== null) {
    const position = parseInt(match[1]);
    if (!variables.find(v => v.position === position)) {
      variables.push({
        name: `${position}`,
        position: position,
        type: 'text',
        required: true
      });
    }
  }
  
  return variables.sort((a, b) => a.position - b.position);
}

/**
 * Extract header information
 */
function extractHeader(template) {
  if (!template.header || !template.header.type) return null;
  
  return {
    type: template.header.type.toLowerCase(),
    content: template.header.text || template.header.mediaUrl || '',
    hasVariable: template.header.text?.includes('{{1}}') || false
  };
}

/**
 * Extract buttons
 */
function extractButtons(template) {
  if (!template.buttons || !Array.isArray(template.buttons)) return [];
  
  return template.buttons.map(button => ({
    type: button.type?.toLowerCase() || 'quick_reply',
    text: button.text,
    url: button.url,
    phoneNumber: button.phone_number
  }));
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendWhatsApp
};
