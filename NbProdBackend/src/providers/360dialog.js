/**
 * 360dialog WhatsApp Provider Adapter
 * Documentation: https://docs.360dialog.com/
 * API Base: https://waba-api.360dialog.io/v1
 */

/**
 * Test 360dialog connection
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
    const response = await fetch('https://waba-api.360dialog.io/v1/configs/template', {
      method: 'GET',
      headers: {
        'D360-API-KEY': apiKey,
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
 * Fetch templates from 360dialog
 */
async function fetchTemplates({ credentials }) {
  const { apiKey } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  try {
    const response = await fetch('https://waba-api.360dialog.io/v1/configs/template', {
      method: 'GET',
      headers: {
        'D360-API-KEY': apiKey,
        'Content-Type': 'application/json'
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to fetch templates');
    }
    
    const data = await response.json();
    
    // Transform to standard format
    const templates = (data.waba_packages || []).flatMap(pkg => 
      (pkg.templates || []).map(template => ({
        id: template.name,
        name: template.name,
        content: template.components?.find(c => c.type === 'BODY')?.text || '',
        status: template.status?.toLowerCase() || 'approved',
        category: template.category?.toLowerCase() || 'marketing',
        language: template.language || 'en',
        variables: extractVariables(template),
        header: extractHeader(template),
        footer: template.components?.find(c => c.type === 'FOOTER')?.text || '',
        buttons: extractButtons(template)
      }))
    );
    
    return templates;
  } catch (error) {
    console.error('360dialog fetch templates error:', error);
    throw error;
  }
}

/**
 * Send WhatsApp message via 360dialog
 */
async function sendWhatsApp({ credentials, to, templateName, templateParams = [], headerParams = [], language = 'en' }) {
  const { apiKey } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  try {
    const payload = {
      to: to.replace('+', ''),
      type: 'template',
      template: {
        name: templateName,
        language: {
          code: language
        },
        components: []
      }
    };
    
    // Add body parameters
    if (templateParams && templateParams.length > 0) {
      payload.template.components.push({
        type: 'body',
        parameters: templateParams.map(param => ({
          type: 'text',
          text: param
        }))
      });
    }
    
    // Add header parameters if provided
    if (headerParams && headerParams.length > 0) {
      payload.template.components.push({
        type: 'header',
        parameters: headerParams.map(param => ({
          type: 'text',
          text: param
        }))
      });
    }
    
    const response = await fetch('https://waba-api.360dialog.io/v1/messages', {
      method: 'POST',
      headers: {
        'D360-API-KEY': apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    const data = await response.json();
    
    if (response.ok && data.messages) {
      return {
        success: true,
        messageId: data.messages[0]?.id || `360dialog_${Date.now()}`,
        sentTo: to
      };
    } else {
      throw new Error(data.errors?.[0]?.title || 'Failed to send message');
    }
  } catch (error) {
    console.error('360dialog send WhatsApp error:', error);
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
