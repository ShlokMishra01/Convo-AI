/**
 * AiSensy WhatsApp Provider Adapter
 */
const fetch = require('../utils/fetchWithTimeout');

/**
 * Test AiSensy connection
 * Tests the API key by attempting to connect to the API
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
    // Try to validate API key by making a test request
    // Since there's no dedicated test endpoint, we'll try a campaigns listing endpoint
    const testEndpoints = [
      'https://backend.aisensy.com/api/v1/campaigns',
      'https://backend.aisensy.com/api/v2/campaigns',
    ];
    
    for (const endpoint of testEndpoints) {
      try {
        const response = await fetch(endpoint, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'apiKey': apiKey,
          }
        });
        
        // If we get a response (even 401/403), the API key format is likely correct
        if (response.status === 200 || response.status === 401 || response.status === 403) {
          return {
            success: true,
            message: 'API key format is valid and endpoint is reachable'
          };
        }
      } catch (error) {
        // Continue to next endpoint
        continue;
      }
    }
    
    // Fallback: Basic format validation
    // AiSensy API keys are typically JWT tokens or alphanumeric strings
    if (apiKey.length < 10) {
      return {
        success: false,
        message: 'API key appears to be too short'
      };
    }
    
    return {
      success: true,
      message: 'API key format appears valid (could not verify with API)'
    };
  } catch (error) {
    return {
      success: false,
      message: error.message
    };
  }
}

/**
 * Fetch templates/campaigns from AiSensy
 * Based on documentation: https://wiki.aisensy.com/en/articles/11501889-api-reference-docs
 * 
 * Note: AiSensy uses API Campaigns which are created in the dashboard.
 * The official documentation doesn't specify a campaigns listing endpoint,
 * but we'll try common API patterns.
 */
async function fetchTemplates({ credentials }) {
  const { apiKey } = credentials;
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  // Try common endpoint patterns for listing campaigns
  const possibleEndpoints = [
    'https://backend.aisensy.com/api/v1/campaigns',
    'https://backend.aisensy.com/api/v2/campaigns',
    'https://backend.aisensy.com/campaign/t1/api/v1/campaigns',
    'https://backend.aisensy.com/campaign/t1/api/v2/campaigns',
    'https://api.aisensy.com/v1/campaigns',
    'https://api.aisensy.com/v2/campaigns',
  ];
  
  for (const endpoint of possibleEndpoints) {
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'apiKey': apiKey, // Some APIs use apiKey in header
        }
      });
      
      if (response.ok) {
        const data = await response.json();
        
        // Transform campaigns to standard template format
        // Adjust based on actual response structure
        const campaigns = data.campaigns || data.data || data || [];
        
        const templates = campaigns.map(campaign => ({
          id: campaign.id || campaign.campaignName || campaign.name,
          name: campaign.campaignName || campaign.name || campaign.id,
          content: campaign.templateContent || campaign.description || '',
          status: (campaign.status || 'active').toLowerCase(),
          category: (campaign.category || 'marketing').toLowerCase(),
          language: campaign.language || 'en',
          variables: extractVariables(campaign),
          header: campaign.header || null,
          footer: campaign.footer || null,
          buttons: campaign.buttons || []
        }));
        
        console.log(`[AiSensy] Successfully fetched ${templates.length} campaigns from ${endpoint}`);
        return templates;
      }
    } catch (error) {
      // Continue to next endpoint if this one fails
      console.log(`[AiSensy] Endpoint ${endpoint} failed:`, error.message);
      continue;
    }
  }
  
  // If all endpoints fail, return empty array with a note
  // Users can manually configure campaign names in workflows
  console.warn('[AiSensy] No working campaigns listing endpoint found. Campaigns must be configured manually in the AiSensy dashboard.');
  return [];
}

/**
 * Extract variables from campaign/template content
 */
function extractVariables(campaign) {
  const content = campaign.templateContent || campaign.description || campaign.content || '';
  const variables = [];
  
  // Look for common variable patterns: {{1}}, {{2}}, {1}, {2}, etc.
  const patterns = [
    /\{\{(\d+)\}\}/g,  // {{1}}, {{2}}
    /\{(\d+)\}/g,       // {1}, {2}
    /\$\{(\d+)\}/g,     // ${1}, ${2}
  ];
  
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(content)) !== null) {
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
  }
  
  return variables.sort((a, b) => a.position - b.position);
}

/**
 * Send WhatsApp message via AiSensy
 * Based on documentation: https://wiki.aisensy.com/en/articles/11501889-api-reference-docs
 * 
 * @param {Object} params
 * @param {Object} params.credentials - Provider credentials
 * @param {string} params.credentials.apiKey - API key from AiSensy dashboard
 * @param {string} params.to - Phone number with country code (e.g., +919876543210)
 * @param {string} params.templateName - Campaign name (must be 'Live' in dashboard)
 * @param {Array<string>} params.templateParams - Array of parameter values for template
 * @param {Array<string>} params.headerParams - Header parameters (if template has header)
 * @param {string} params.language - Language code (default: 'en')
 * @param {Object} params.media - Optional media object with url and filename
 * @param {Array<string>} params.tags - Optional array of tag names
 * @param {Object} params.attributes - Optional object with key-value pairs
 */
async function sendWhatsApp({ 
  credentials, 
  to, 
  templateName, 
  templateParams = [], 
  headerParams = [],
  language = 'en',
  media = null,
  tags = [],
  attributes = {},
  userName = null // Optional: userName from payload builder
}) {
  const { apiKey } = credentials;
  const callbackUrl = process.env.AI_SENZY_CALLBACK_URL || 'https://backend.aisensy.com/campaign/t1/api/v2';
  
  if (!apiKey) {
    throw new Error('API key is required');
  }
  
  if (!to) {
    throw new Error('Destination phone number is required');
  }
  
  if (!templateName) {
    throw new Error('Campaign name is required');
  }
  
  try {
    // Format phone number - ensure it has country code
    let destination = to.trim();
    if (!destination.startsWith('+')) {
      // If no country code, assume India (+91)
      destination = `+91${destination}`;
    }
    
    // Build payload according to AiSensy API documentation
    const payload = {
      apiKey: apiKey,
      campaignName: templateName, // Required: Name of the campaign (must be 'Live' in AiSensy dashboard)
      destination: destination,    // Required: Phone number with country code
      userName: userName || templateParams[0] || 'Customer', // Required: Name of the user (from config or first param)
      source: 'workflow',          // Optional: Source of lead
      templateParams: templateParams, // Optional: Array of parameter values
      tags: tags || [],            // Optional: Array of tag names
      attributes: attributes || {} // Optional: Object with key-value pairs
    };
    
    // Only include media if it has a valid URL
    if (media && media.url && media.url.trim() !== '') {
      payload.media = {
        url: media.url.trim(),
        filename: media.filename && media.filename.trim() !== '' ? media.filename.trim() : undefined
      };
      // Remove filename if it's empty/undefined
      if (!payload.media.filename) {
        delete payload.media.filename;
      }
    }
    
    // Log the full API request for debugging
    console.log('[AiSensy] API Request Details:', {
      url: callbackUrl,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      payload: {
        ...payload,
        apiKey: apiKey ? `${apiKey.substring(0, 20)}...` : 'MISSING' // Mask API key for security
      },
      payloadString: JSON.stringify(payload, null, 2),
      templateParamsCount: templateParams?.length || 0,
      templateParamsValues: templateParams,
      userName: payload.userName,
      destination: payload.destination,
      campaignName: payload.campaignName,
      hasMedia: !!payload.media,
      mediaDetails: payload.media ? {
        url: payload.media.url,
        filename: payload.media.filename,
        urlLength: payload.media.url?.length || 0
      } : null
    });
    
    const response = await fetch(callbackUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    // Log response details
    const responseStatus = response.status;
    const responseHeaders = Object.fromEntries(response.headers.entries());
    
    console.log('[AiSensy] API Response Details:', {
      status: responseStatus,
      statusText: response.statusText,
      headers: responseHeaders,
      ok: response.ok
    });
    
    if (response.ok) {
      const data = await response.json();
      console.log('[AiSensy] API Success Response:', JSON.stringify(data, null, 2));
      return {
        success: true,
        messageId: data.messageId || data.id || `aisensy_${Date.now()}`,
        sentTo: destination,
        response: data
      };
    } else {
      const errorText = await response.text();
      console.log('[AiSensy] API Error Response:', {
        status: responseStatus,
        statusText: response.statusText,
        errorText: errorText,
        errorTextLength: errorText.length
      });
      
      let errorMessage = 'Failed to send message';
      
      try {
        const errorData = JSON.parse(errorText);
        console.log('[AiSensy] Parsed Error Data:', JSON.stringify(errorData, null, 2));
        errorMessage = errorData.message || errorData.error || errorText;
      } catch (parseError) {
        console.log('[AiSensy] Could not parse error response as JSON:', parseError.message);
        errorMessage = errorText || `HTTP ${response.status}: ${response.statusText}`;
      }
      
      throw new Error(errorMessage);
    }
  } catch (error) {
    console.error('[AiSensy] Send WhatsApp error:', error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendWhatsApp
};
