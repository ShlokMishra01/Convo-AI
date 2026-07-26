/**
 * Twilio WhatsApp Provider Adapter
 * Documentation: https://www.twilio.com/docs/whatsapp
 * API Base: https://api.twilio.com/2010-04-01
 */

/**
 * Test Twilio WhatsApp connection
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
 * Fetch templates from Twilio WhatsApp
 * Note: Twilio WhatsApp templates are managed through Facebook Business Manager
 * We can't fetch them directly via Twilio API
 */
async function fetchTemplates({ credentials }) {
  // Twilio WhatsApp templates are managed in Facebook Business Manager
  // Users need to reference templates by name when sending
  return [];
}

/**
 * Send WhatsApp message via Twilio
 */
async function sendWhatsApp({ credentials, to, templateName, templateParams = [], headerParams = [], language = 'en', fromNumber }) {
  const { accountSid, authToken, fromNumber: defaultFromNumber } = credentials;
  
  if (!accountSid || !authToken) {
    throw new Error('Account SID and Auth Token are required');
  }
  
  const whatsappFrom = fromNumber || defaultFromNumber || `whatsapp:+${accountSid}`;
  
  if (!whatsappFrom.startsWith('whatsapp:')) {
    throw new Error('From number must be in format whatsapp:+1234567890');
  }
  
  try {
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
    
    // Twilio WhatsApp uses Content API for template messages
    const formData = new URLSearchParams();
    formData.append('To', `whatsapp:${to.replace('+', '')}`);
    formData.append('From', whatsappFrom);
    
    // If template is provided, use ContentSid
    if (templateName) {
      formData.append('ContentSid', templateName);
      
      // Add content variables
      if (templateParams && templateParams.length > 0) {
        templateParams.forEach((param, index) => {
          formData.append(`ContentVariables`, JSON.stringify({
            [`${index + 1}`]: param
          }));
        });
      }
    } else {
      // Fallback to regular message (not template)
      formData.append('Body', templateParams[0] || '');
    }
    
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
      throw new Error(data.message || 'Failed to send message');
    }
  } catch (error) {
    console.error('Twilio WhatsApp send error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendWhatsApp
};
