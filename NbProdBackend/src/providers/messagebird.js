/**
 * MessageBird SMS Provider Adapter
 * Documentation: https://developers.messagebird.com/api/
 * API Base: https://rest.messagebird.com
 */

/**
 * Test MessageBird connection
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
    const response = await fetch('https://rest.messagebird.com/balance', {
      method: 'GET',
      headers: {
        'Authorization': `AccessKey ${apiKey}`,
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
 * Fetch templates from MessageBird
 * Note: MessageBird doesn't have a templates API
 */
async function fetchTemplates({ credentials }) {
  // MessageBird doesn't provide templates API
  return [];
}

/**
 * Send SMS via MessageBird
 */
async function sendSMS({ credentials, to, message, originator }) {
  const { apiKey, originator: defaultOriginator } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  if (!originator && !defaultOriginator) {
    throw new Error('Originator is required');
  }
  
  try {
    const payload = {
      recipients: Array.isArray(to) ? to : [to],
      originator: originator || defaultOriginator,
      body: message
    };
    
    const response = await fetch('https://rest.messagebird.com/messages', {
      method: 'POST',
      headers: {
        'Authorization': `AccessKey ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    const data = await response.json();
    
    if (response.ok && data.id) {
      return {
        success: true,
        messageId: data.id,
        sentTo: to
      };
    } else {
      throw new Error(data.errors?.[0]?.description || 'Failed to send SMS');
    }
  } catch (error) {
    console.error('MessageBird send SMS error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendSMS
};
