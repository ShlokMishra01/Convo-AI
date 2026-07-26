/**
 * Twilio SMS Provider Adapter
 * Documentation: https://www.twilio.com/docs/sms
 * API Base: https://api.twilio.com/2010-04-01
 */

/**
 * Test Twilio connection
 */
async function testConnection({ credentials }) {
  const { accountSid, authToken } = credentials;
  
  if (!accountSid || !authToken) {
    return {
      success: false,
      message: 'Account SID and Auth Token are required'
    };
  }
  
  try {
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}.json`, {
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
 * Fetch templates from Twilio
 * Note: Twilio SMS doesn't have templates API, messages are sent directly
 */
async function fetchTemplates({ credentials }) {
  // Twilio SMS doesn't provide templates API
  // Messages are sent directly with content
  return [];
}

/**
 * Send SMS via Twilio
 */
async function sendSMS({ credentials, to, message, fromNumber }) {
  const { accountSid, authToken, fromNumber: defaultFromNumber } = credentials;
  
  if (!accountSid || !authToken) {
    throw new Error('Account SID and Auth Token are required');
  }
  
  if (!fromNumber && !defaultFromNumber) {
    throw new Error('From number is required');
  }
  
  try {
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
    
    const formData = new URLSearchParams();
    formData.append('To', to.replace('+', ''));
    formData.append('From', (fromNumber || defaultFromNumber).replace('+', ''));
    formData.append('Body', message);
    
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: formData.toString()
    });
    
    const data = await response.json();
    
    if (response.ok && data.sid) {
      return {
        success: true,
        messageId: data.sid,
        sentTo: to
      };
    } else {
      throw new Error(data.message || 'Failed to send SMS');
    }
  } catch (error) {
    console.error('Twilio send SMS error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendSMS
};
