/**
 * Interakt WhatsApp Provider Adapter
 */

/**
 * Test Interakt connection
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
    const response = await fetch('https://api.interakt.ai/v1/public/templates/', {
      method: 'GET',
      headers: {
        'Authorization': `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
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
 * Fetch templates from Interakt
 */
async function fetchTemplates({ credentials }) {
  const { apiKey } = credentials;
  
  try {
    const response = await fetch('https://api.interakt.ai/v1/public/templates/', {
      method: 'GET',
      headers: {
        'Authorization': `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
        'Content-Type': 'application/json'
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to fetch templates');
    }
    
    const data = await response.json();
    
    // Transform to standard format
    const templates = (data.templates || []).map(template => ({
      id: template.name,
      name: template.name,
      content: template.components?.find(c => c.type === 'BODY')?.text || '',
      status: template.status?.toLowerCase() || 'approved',
      category: template.category?.toLowerCase() || 'transactional',
      language: template.language || 'en',
      variables: extractVariables(template),
      header: extractHeader(template),
      footer: template.components?.find(c => c.type === 'FOOTER')?.text || '',
      buttons: extractButtons(template)
    }));
    
    return templates;
  } catch (error) {
    console.error('Interakt fetch templates error:', error);
    throw error;
  }
}

/**
 * Send WhatsApp message via Interakt
 */
async function sendWhatsApp({ credentials, to, templateName, templateParams = [], headerParams = [], language = 'en' }) {
  const { apiKey } = credentials;
  
  try {
    const templateObj = {
      name: templateName,
      languageCode: language,
      bodyValues: templateParams
    };
    
    // Add header values if provided
    if (headerParams && headerParams.length > 0) {
      templateObj.headerValues = headerParams;
    }
    
    const payload = {
      countryCode: '+91', // This should be dynamic based on phone number
      phoneNumber: to.replace('+', ''),
      callbackData: 'workflow_trigger',
      type: 'Template',
      template: templateObj
    };
    
    const response = await fetch('https://api.interakt.ai/v1/public/message/', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    const data = await response.json();
    
    if (response.ok && data.result) {
      return {
        success: true,
        messageId: data.result.messageId || data.messageId,
        sentTo: to
      };
    } else {
      throw new Error(data.message || 'Failed to send message');
    }
  } catch (error) {
    console.error('Interakt send WhatsApp error:', error);
    throw error;
  }
}

/**
 * Extract variables from template
 */
function extractVariables(template) {
  const bodyComponent = template.components?.find(c => c.type === 'BODY');
  if (!bodyComponent || !bodyComponent.text) return [];
  
  const variableRegex = /\{\{(\d+)\}\}/g;
  const variables = [];
  let match;
  
  while ((match = variableRegex.exec(bodyComponent.text)) !== null) {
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
  const headerComponent = template.components?.find(c => c.type === 'HEADER');
  if (!headerComponent) return null;
  
  return {
    type: headerComponent.format?.toLowerCase() || 'text',
    content: headerComponent.text || '',
    hasVariable: headerComponent.text?.includes('{{1}}') || false
  };
}

/**
 * Extract buttons
 */
function extractButtons(template) {
  const buttonComponent = template.components?.find(c => c.type === 'BUTTONS');
  if (!buttonComponent || !buttonComponent.buttons) return [];
  
  return buttonComponent.buttons.map(button => ({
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
