/**
 * Gupshup WhatsApp Provider Adapter
 */

/**
 * Test Gupshup connection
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
    // Test API call - get template list
    const response = await fetch('https://api.gupshup.io/sm/api/v1/template/list', {
      method: 'GET',
      headers: {
        'apikey': apiKey,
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
 * Fetch templates from Gupshup
 */
async function fetchTemplates({ credentials }) {
  const { apiKey } = credentials;
  
  try {
    const response = await fetch('https://api.gupshup.io/sm/api/v1/template/list', {
      method: 'GET',
      headers: {
        'apikey': apiKey,
        'Content-Type': 'application/json'
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to fetch templates');
    }
    
    const data = await response.json();
    
    // Transform to standard format
    const templates = (data.templates || []).map(template => ({
      id: template.id || template.elementName,
      name: template.elementName || template.id,
      content: template.data || template.content || '',
      status: template.status || 'approved',
      category: template.category || 'transactional',
      language: template.languageCode || 'en',
      variables: extractVariables(template.data || template.content || '')
    }));
    
    return templates;
  } catch (error) {
    console.error('Gupshup fetch templates error:', error);
    throw error;
  }
}

/**
 * Send WhatsApp message via Gupshup
 */
async function sendWhatsApp({ credentials, to, templateName, templateParams = [], language = 'en' }) {
  const { apiKey, appName, sourceNumber } = credentials;
  
  try {
    const response = await fetch('https://api.gupshup.io/sm/api/v1/template/msg', {
      method: 'POST',
      headers: {
        'apikey': apiKey,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        channel: 'whatsapp',
        source: sourceNumber || appName || '',
        'src.name': appName || '',
        destination: to,
        'template': JSON.stringify({
          id: templateName,
          params: templateParams
        })
      })
    });
    
    const data = await response.json();
    
    if (data.status === 'submitted' || response.ok) {
      return {
        success: true,
        messageId: data.messageId || data.id,
        sentTo: to
      };
    } else {
      throw new Error(data.message || 'Failed to send message');
    }
  } catch (error) {
    console.error('Gupshup send WhatsApp error:', error);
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

module.exports = {
  testConnection,
  fetchTemplates,
  sendWhatsApp
};
