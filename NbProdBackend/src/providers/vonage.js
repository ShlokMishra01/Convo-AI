/**
 * Vonage (Nexmo) SMS Provider Adapter
 * Documentation: https://developer.vonage.com/en/api/sms
 * API Base: https://rest.nexmo.com
 */

/**
 * Test Vonage connection
 */
async function testConnection({ credentials }) {
  const { apiKey, apiSecret } = credentials;
  
  if (!apiKey || !apiSecret) {
    return {
      success: false,
      message: 'API key and API secret are required'
    };
  }
  
  try {
    // Test by getting account balance
    const params = new URLSearchParams({
      api_key: apiKey,
      api_secret: apiSecret
    });
    
    const response = await fetch(`https://rest.nexmo.com/account/get-balance?${params.toString()}`, {
      method: 'GET',
      headers: {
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
 * Fetch templates from Vonage
 * Note: Vonage doesn't have a templates API
 */
async function fetchTemplates({ credentials }) {
  // Vonage doesn't provide templates API
  return [];
}

/**
 * Send SMS via Vonage
 */
async function sendSMS({ credentials, to, message, from }) {
  const { apiKey, apiSecret, from: defaultFrom } = credentials;
  
  if (!apiKey || !apiSecret) {
    throw new Error('API key and API secret are required');
  }
  
  if (!from && !defaultFrom) {
    throw new Error('From number/name is required');
  }
  
  try {
    const formData = new URLSearchParams();
    formData.append('api_key', apiKey);
    formData.append('api_secret', apiSecret);
    formData.append('to', to.replace('+', ''));
    formData.append('from', from || defaultFrom);
    formData.append('text', message);
    
    const response = await fetch('https://rest.nexmo.com/sms/json', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: formData.toString()
    });
    
    const data = await response.json();
    
    if (data.messages && data.messages[0]?.status === '0') {
      return {
        success: true,
        messageId: data.messages[0].message_id,
        sentTo: to
      };
    } else {
      throw new Error(data.messages?.[0]?.error_text || 'Failed to send SMS');
    }
  } catch (error) {
    console.error('Vonage send SMS error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendSMS
};
