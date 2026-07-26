/**
 * Plivo SMS Provider Adapter
 * Documentation: https://www.plivo.com/docs/sms/
 * API Base: https://api.plivo.com/v1
 */

/**
 * Test Plivo connection
 */
async function testConnection({ credentials }) {
  const { authId, authToken } = credentials;
  
  if (!authId || !authToken) {
    return {
      success: false,
      message: 'Auth ID and Auth Token are required'
    };
  }
  
  try {
    const auth = Buffer.from(`${authId}:${authToken}`).toString('base64');
    const response = await fetch(`https://api.plivo.com/v1/Account/${authId}/`, {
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
        message: 'Invalid credentials or connection failed'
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
 * Fetch templates from Plivo
 * Note: Plivo doesn't have a templates API
 */
async function fetchTemplates({ credentials }) {
  // Plivo doesn't provide templates API
  return [];
}

/**
 * Send SMS via Plivo
 */
async function sendSMS({ credentials, to, message, src }) {
  const { authId, authToken, src: defaultSrc } = credentials;
  
  if (!authId || !authToken) {
    throw new Error('Auth ID and Auth Token are required');
  }
  
  if (!src && !defaultSrc) {
    throw new Error('Source number is required');
  }
  
  try {
    const auth = Buffer.from(`${authId}:${authToken}`).toString('base64');
    
    const formData = new URLSearchParams();
    formData.append('src', src || defaultSrc);
    formData.append('dst', to.replace('+', ''));
    formData.append('text', message);
    
    const response = await fetch(`https://api.plivo.com/v1/Account/${authId}/Message/`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: formData.toString()
    });
    
    const data = await response.json();
    
    if (response.ok && data.message_uuid) {
      return {
        success: true,
        messageId: data.message_uuid[0],
        sentTo: to
      };
    } else {
      throw new Error(data.error || 'Failed to send SMS');
    }
  } catch (error) {
    console.error('Plivo send SMS error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendSMS
};
