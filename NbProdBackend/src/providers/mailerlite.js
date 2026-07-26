/**
 * MailerLite Email Provider Adapter
 * Documentation: https://developers.mailerlite.com/docs
 * API Base: https://api.mailerlite.com/api/v2
 */

/**
 * Test MailerLite connection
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
    const response = await fetch('https://api.mailerlite.com/api/v2/me', {
      method: 'GET',
      headers: {
        'X-MailerLite-ApiKey': apiKey,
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
 * Fetch templates from MailerLite
 */
async function fetchTemplates({ credentials }) {
  const { apiKey } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  try {
    // MailerLite v2 API - fetch campaigns which contain templates
    const response = await fetch('https://api.mailerlite.com/api/v2/campaigns', {
      method: 'GET',
      headers: {
        'X-MailerLite-ApiKey': apiKey,
        'Content-Type': 'application/json'
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to fetch campaigns');
    }
    
    const data = await response.json();
    
    // Transform campaigns to template format
    const templates = (data || []).map(campaign => ({
      id: campaign.id?.toString(),
      name: campaign.subject || campaign.name || `Campaign ${campaign.id}`,
      content: campaign.content || '',
      subject: campaign.subject || '',
      status: campaign.status || 'sent',
      category: 'marketing',
      language: 'en',
      variables: extractVariables(campaign.content || campaign.subject || '')
    }));
    
    return templates;
  } catch (error) {
    console.error('MailerLite fetch templates error:', error);
    throw error;
  }
}

/**
 * Send email via MailerLite
 */
async function sendEmail({ credentials, to, subject, body, htmlContent, textContent, fromEmail, fromName, variables = {}, templateData = {}, cc = [], bcc = [], replyTo }) {
  // Support both body (from communicationService) and htmlContent/textContent
  const html = htmlContent || (typeof body === 'string' ? body : body?.html || '');
  const text = textContent || body?.text || '';
  const vars = Object.keys(templateData).length > 0 ? templateData : variables;
  const { apiKey } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  try {
    // MailerLite requires a group/list ID, so we'll get the first group
    const groupsResponse = await fetch('https://api.mailerlite.com/api/v2/groups', {
      method: 'GET',
      headers: {
        'X-MailerLite-ApiKey': apiKey,
        'Content-Type': 'application/json'
      }
    });
    
    if (!groupsResponse.ok) {
      throw new Error('Failed to get groups');
    }
    
    const groupsData = await groupsResponse.json();
    const groupId = groupsData?.[0]?.id;
    
    if (!groupId) {
      throw new Error('No group found. Please create a group in MailerLite first.');
    }
    
    // Add subscriber to group
    await fetch(`https://api.mailerlite.com/api/v2/groups/${groupId}/subscribers`, {
      method: 'POST',
      headers: {
        'X-MailerLite-ApiKey': apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: to,
        name: variables.name || '',
        fields: vars
      })
    });
    
    // Create and send campaign
    const campaignResponse = await fetch('https://api.mailerlite.com/api/v2/campaigns', {
      method: 'POST',
      headers: {
        'X-MailerLite-ApiKey': apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        type: 'regular',
        subject: subject,
        from: fromEmail || 'noreply@mailerlite.com',
        from_name: fromName || 'NeoBound',
        groups: [groupId],
        content: html || text
      })
    });
    
    if (!campaignResponse.ok) {
      throw new Error('Failed to create campaign');
    }
    
    const campaign = await campaignResponse.json();
    
    // Send campaign
    await fetch(`https://api.mailerlite.com/api/v2/campaigns/${campaign.data.id}/actions/send`, {
      method: 'POST',
      headers: {
        'X-MailerLite-ApiKey': apiKey,
        'Content-Type': 'application/json'
      }
    });
    
    return {
      success: true,
      messageId: campaign.data.id?.toString(),
      sentTo: to
    };
  } catch (error) {
    console.error('MailerLite send email error:', error);
    throw error;
  }
}

/**
 * Extract variables from template content
 */
function extractVariables(content) {
  const variableRegex = /\{\{([A-Z_]+)\}\}/g;
  const variables = [];
  let match;
  
  while ((match = variableRegex.exec(content)) !== null) {
    const varName = match[1];
    if (!variables.find(v => v.name === varName)) {
      variables.push({
        name: varName,
        position: variables.length + 1,
        type: 'text',
        required: false
      });
    }
  }
  
  return variables;
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendEmail
};
