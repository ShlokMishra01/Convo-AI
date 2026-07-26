const asyncHandler = require('express-async-handler');
const axios = require('axios');
const Zoho = require('../models/zohoModel');
const User = require('../models/userModel');
const { addLeads } = require('./apiController');

/*
 * OAuth redirect target.
 *
 * This was the literal string 'http://localhost:3000/dashboard/integrations/zoho/callback'
 * in seven places, so the integration could only ever complete on a developer's
 * machine — in production Zoho would send the user to their own localhost and
 * the connection would silently never finish. Zoho also rejects any redirect
 * that is not registered on the app exactly, so this value must match the entry
 * in the Zoho developer console character for character.
 */
const ZOHO_REDIRECT_URI =
  process.env.ZOHO_REDIRECT_URI ||
  `${(process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '')}/dashboard/integrations/zoho/callback`;

/** Whether this deployment has a platform-level Zoho app configured. */
const isZohoConfigured = () =>
  Boolean(process.env.ZOHO_CLIENT_ID && process.env.ZOHO_CLIENT_SECRET);

/*
 * Which client credentials to use for a given connection.
 *
 * A Self Client connection carries its own client_id/secret (and region); a
 * platform-OAuth connection carries none and falls back to the env app. Every
 * token refresh MUST go through this — refreshing a Self Client's token against
 * the platform app silently fails, and that is exactly the kind of breakage that
 * only surfaces an hour after "connected" was shown.
 */
const zohoClientCreds = (zohoCredentials) => ({
  client_id: zohoCredentials?.client_id || process.env.ZOHO_CLIENT_ID,
  client_secret: zohoCredentials?.client_secret || process.env.ZOHO_CLIENT_SECRET,
  accounts_url: zohoCredentials?.accounts_url || "https://accounts.zoho.in",
});

/** Accepted Zoho data-centre regions → their accounts host. */
const ZOHO_REGIONS = {
  in: "https://accounts.zoho.in",
  com: "https://accounts.zoho.com",
  eu: "https://accounts.zoho.eu",
  au: "https://accounts.zoho.com.au",
  jp: "https://accounts.zoho.jp",
};

// Initiate Zoho OAuth flow
const handleSyncLeads = asyncHandler(async (req, res) => {
  try {
    const userEmail = req.body.user.email;
    const syncStatus = req.body.syncStatus;
    // console.log('syncStatus:', syncStatus);
    const user = await User.findOne({ email: userEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    const zohoCredentials = await Zoho.findOne({ user: user._id });
    if (!zohoCredentials) {
      return res.status(400).json({ message: 'Zoho CRM not connected' });
    }
    zohoCredentials.syncEnabled = syncStatus;
    // console.log(zohoCredentials);
    await zohoCredentials.save();
    res.status(200).json({ message: 'Sync status updated successfully' });
  } catch (error) {
    console.error('Error updating sync status:', error);
    res.status(500).json({ message: 'Failed to update sync status' });
  }
});
 
const initiateAuth = asyncHandler(async (req, res) => {
  try {
    // Updated scopes to include all necessary permissions
    const scopes = [
      'ZohoCRM.modules.ALL',
      'ZohoCRM.users.ALL',
      'ZohoCRM.settings.ALL',
      'ZohoCRM.org.ALL'
    ].join(',');
    
    const authUrl = `https://accounts.zoho.in/oauth/v2/auth?response_type=code&client_id=${process.env.ZOHO_CLIENT_ID}&scope=${scopes}&access_type=offline&prompt=consent&redirect_uri=${encodeURIComponent(ZOHO_REDIRECT_URI)}`;
    
    res.status(200).json({ 
      authUrl,
      message: 'Zoho OAuth URL generated successfully',
      code: 'AUTH_URL_GENERATED'
    });
  } catch (error) {
    console.error('Error generating auth URL:', error);
    res.status(500).json({ 
      message: 'Failed to generate Zoho OAuth URL',
      code: 'AUTH_URL_ERROR'
    });
  }
});

// Exchange authorization code for access token
const handleCallback = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const { email: tokenEmail } = req.body.user;
  
  if (!code) {
    return res.status(400).json({ 
      message: 'Authorization code is required',
      code: 'MISSING_CODE'
    });
  }

  try {
    console.log('Attempting token exchange with code:', code);
    
    // Exchange code for tokens immediately
    const tokenResponse = await axios.post('https://accounts.zoho.in/oauth/v2/token', null, {
      params: {
        grant_type: 'authorization_code',
        client_id: process.env.ZOHO_CLIENT_ID,
        client_secret: process.env.ZOHO_CLIENT_SECRET,
        code,
        redirect_uri: ZOHO_REDIRECT_URI
      }
    });

    // Log the full token response for debugging
    console.log('Full token response:', JSON.stringify(tokenResponse.data, null, 2));

    if (!tokenResponse.data.access_token) {
      console.error('Token response error:', tokenResponse.data);
      
      // Handle specific Zoho error codes
      if (tokenResponse.data.error === 'invalid_code') {
        return res.status(400).json({ 
          message: 'The authorization code has expired or has already been used. Please try connecting again.',
          code: 'EXPIRED_CODE',
          retryUrl: `https://accounts.zoho.in/oauth/v2/auth?response_type=code&client_id=${process.env.ZOHO_CLIENT_ID}&scope=ZohoCRM.modules.ALL,ZohoCRM.users.ALL,ZohoCRM.settings.ALL,ZohoCRM.org.ALL&access_type=offline&prompt=consent&redirect_uri=${encodeURIComponent(ZOHO_REDIRECT_URI)}`
        });
      }
      
      throw new Error(`No access token received from Zoho: ${JSON.stringify(tokenResponse.data)}`);
    }

    const { access_token, refresh_token, expires_in, api_domain } = tokenResponse.data;

    // Validate api_domain
    if (!api_domain) {
      throw new Error('No API domain received from Zoho token response');
    }

    // Ensure api_domain has proper protocol
    const formattedApiDomain = api_domain.startsWith('http') 
      ? api_domain 
      : `https://${api_domain}`;

    // Get user info from Zoho CRM using the correct endpoint and domain
    const userInfoResponse = await axios.get(`${formattedApiDomain}/crm/v2/users`, {
      headers: {
        'Authorization': `Zoho-oauthtoken ${access_token}`,
        'Content-Type': 'application/json'
      }
    });

    if (!userInfoResponse.data || !userInfoResponse.data.users || userInfoResponse.data.users.length === 0) {
      throw new Error('Failed to get user info from Zoho CRM');
    }

    // Get the first user's email (you might want to handle this differently based on your needs)
    const zohoEmail = userInfoResponse.data.users[0].email;

    // Find the user
    const user = await User.findOne({ email: tokenEmail });
    if (!user) {
      return res.status(404).json({ 
        message: 'User not found',
        code: 'USER_NOT_FOUND'
      });
    }

    // Store or update Zoho credentials with the formatted API domain
    await Zoho.findOneAndUpdate(
      { user: user._id },
      {
        access_token,
        refresh_token,
        expires_in,
        api_domain: formattedApiDomain
      },
      { upsert: true, new: true }
    );

    res.status(200).json({ 
      message: 'Zoho CRM connected successfully',
      code: 'SUCCESS'
    });
  } catch (error) {
    console.error('Error in Zoho callback:', error);
    
    // Enhanced error logging
    if (error.response) {
      console.error('Error response from Zoho:', {
        status: error.response.status,
        data: error.response.data,
        headers: error.response.headers
      });
    }

    // Handle specific error cases
    if (error.response?.data?.error === 'invalid_code') {
      return res.status(400).json({ 
        message: 'The authorization code has expired or has already been used. Please try connecting again.',
        code: 'EXPIRED_CODE',
        retryUrl: `https://accounts.zoho.in/oauth/v2/auth?response_type=code&client_id=${process.env.ZOHO_CLIENT_ID}&scope=ZohoCRM.modules.ALL,ZohoCRM.users.ALL,ZohoCRM.settings.ALL,ZohoCRM.org.ALL&access_type=offline&prompt=consent&redirect_uri=${encodeURIComponent(ZOHO_REDIRECT_URI)}`
      });
    }

    if (error.response?.status === 401) {
      if (error.response?.data?.code === 'OAUTH_SCOPE_MISMATCH') {
        return res.status(401).json({ 
          message: 'Insufficient permissions. Please try connecting again with the correct permissions.',
          code: 'SCOPE_MISMATCH',
          retryUrl: `https://accounts.zoho.in/oauth/v2/auth?response_type=code&client_id=${process.env.ZOHO_CLIENT_ID}&scope=ZohoCRM.modules.ALL,ZohoCRM.users.ALL,ZohoCRM.settings.ALL,ZohoCRM.org.ALL&access_type=offline&prompt=consent&redirect_uri=${encodeURIComponent(ZOHO_REDIRECT_URI)}`
        });
      }
      if (error.response?.data?.code === 'INVALID_TOKEN') {
        return res.status(401).json({ 
          message: 'Invalid token. Please try connecting again.',
          code: 'INVALID_TOKEN',
          retryUrl: `https://accounts.zoho.in/oauth/v2/auth?response_type=code&client_id=${process.env.ZOHO_CLIENT_ID}&scope=ZohoCRM.modules.ALL,ZohoCRM.users.ALL,ZohoCRM.settings.ALL,ZohoCRM.org.ALL&access_type=offline&prompt=consent&redirect_uri=${encodeURIComponent(ZOHO_REDIRECT_URI)}`
        });
      }
      return res.status(401).json({ 
        message: 'Authentication failed. Please try connecting again.',
        code: 'AUTH_FAILED',
        retryUrl: `https://accounts.zoho.in/oauth/v2/auth?response_type=code&client_id=${process.env.ZOHO_CLIENT_ID}&scope=ZohoCRM.modules.ALL,ZohoCRM.users.ALL,ZohoCRM.settings.ALL,ZohoCRM.org.ALL&access_type=offline&prompt=consent&redirect_uri=${encodeURIComponent(ZOHO_REDIRECT_URI)}`
      });
    }

    const errorMessage = error.response?.data?.error_description || 
                        error.response?.data?.message || 
                        error.message || 
                        'Failed to connect to Zoho CRM';
    
    res.status(500).json({ 
      message: errorMessage,
      code: 'UNKNOWN_ERROR'
    });
  }
});

/**
 * Connect Zoho with a Self Client — no platform OAuth app required.
 * @route POST /zoho/connect-self-client
 *
 * Zoho, unlike HubSpot, has no permanent paste-a-token equivalent: every call
 * uses a 1-hour access token that must be refreshed with the client that minted
 * it. The closest thing is a Self Client, which the user creates in their own
 * Zoho console:
 *
 *   1. api-console.zoho.{region} › Add Client › Self Client
 *   2. Generate a grant token (code) with scopes:
 *        ZohoCRM.modules.ALL, ZohoCRM.settings.ALL, ZohoCRM.users.ALL
 *   3. Paste Client ID, Client Secret and the grant token here.
 *
 * This exchanges the grant token for access + refresh tokens using the user's
 * OWN client, and stores that client alongside them so the hourly refresh keeps
 * working. It needs no ZOHO_CLIENT_ID on the server at all — the whole point.
 *
 * It is three fields rather than HubSpot's one because Zoho's auth model demands
 * it; there is no way to make it a single paste without a platform app.
 */
const connectSelfClient = asyncHandler(async (req, res) => {
  const { email: tokenEmail } = req.body.user;
  const clientId = (req.body.clientId || "").trim();
  const clientSecret = (req.body.clientSecret || "").trim();
  const grantToken = (req.body.grantToken || req.body.code || "").trim();
  const region = (req.body.region || "in").trim().toLowerCase();

  if (!clientId || !clientSecret || !grantToken) {
    return res.status(400).json({
      message: "Client ID, Client Secret and the grant token are all required",
      code: "MISSING_FIELDS",
    });
  }
  const accountsUrl = ZOHO_REGIONS[region];
  if (!accountsUrl) {
    return res.status(400).json({
      message: `Unknown region "${region}". Use one of: ${Object.keys(ZOHO_REGIONS).join(", ")}`,
      code: "BAD_REGION",
    });
  }

  const user = await User.findOne({ email: tokenEmail });
  if (!user) return res.status(404).json({ message: "User not found", code: "USER_NOT_FOUND" });

  try {
    /*
     * Self-client grant tokens are exchanged with grant_type=authorization_code
     * and NO redirect_uri — there was no redirect. A grant token is single-use
     * and short-lived, so an expired or reused one fails here with a clear code.
     */
    const tokenResponse = await axios.post(`${accountsUrl}/oauth/v2/token`, null, {
      params: {
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        code: grantToken,
      },
    });

    const data = tokenResponse.data || {};
    if (!data.access_token) {
      const expired = data.error === "invalid_code";
      return res.status(400).json({
        message: expired
          ? "That grant token has expired or was already used. Generate a fresh one in the Zoho console and try again."
          : `Zoho did not return an access token: ${data.error || JSON.stringify(data)}`,
        code: expired ? "EXPIRED_CODE" : "EXCHANGE_FAILED",
      });
    }
    if (!data.refresh_token) {
      // Without offline access there is no refresh token, so the connection
      // would die in an hour. Say so rather than storing a doomed connection.
      return res.status(400).json({
        message:
          "No refresh token was returned. When generating the grant token, make sure it is an offline-access grant.",
        code: "NO_REFRESH_TOKEN",
      });
    }

    const apiDomain = data.api_domain?.startsWith("http")
      ? data.api_domain
      : `https://${data.api_domain}`;

    // Prove the tokens actually work before saving anything.
    await axios.get(`${apiDomain}/crm/v2/users?type=CurrentUser`, {
      headers: { Authorization: `Zoho-oauthtoken ${data.access_token}` },
    });

    await Zoho.findOneAndUpdate(
      { user: user._id },
      {
        user: user._id,
        agencyId: user.agencyId,
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in,
        api_domain: apiDomain,
        client_id: clientId,
        client_secret: clientSecret,
        accounts_url: accountsUrl,
      },
      { upsert: true, new: true }
    );

    return res.status(200).json({ message: "Zoho CRM connected", code: "SUCCESS" });
  } catch (error) {
    const status = error.response?.status;
    const detail = error.response?.data?.message || error.response?.data?.error || error.message;
    return res.status(400).json({
      message: `Could not connect Zoho${status ? ` (${status})` : ""}: ${detail}`,
      code: "CONNECT_FAILED",
    });
  }
});

// Check connection status
const checkStatus = asyncHandler(async (req, res) => {
  const { email: tokenEmail } = req.body.user;

  try {
    const user = await User.findOne({ email: tokenEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const zohoCredentials = await Zoho.findOne({ user: user._id });
    if (!zohoCredentials) {
      return res.status(200).json({ connected: false });
    }

    // Check if token is expired
    if (zohoCredentials.expires_in < Date.now()) {
      try {
        // Refresh token
        // Per-connection client + region, so a Self Client refreshes against its
        // own app rather than the platform's (which it never belonged to).
        const _cc = zohoClientCreds(zohoCredentials);
        const tokenResponse = await axios.post(`${_cc.accounts_url}/oauth/v2/token`, null, {
          params: {
            grant_type: 'refresh_token',
            client_id: _cc.client_id,
            client_secret: _cc.client_secret,
            refresh_token: zohoCredentials.refresh_token
          }
        });

        const { access_token, expires_in, api_domain } = tokenResponse.data;
        zohoCredentials.access_token = access_token;
        zohoCredentials.expires_in = Date.now() + (expires_in * 1000);
        zohoCredentials.api_domain = api_domain;
        await zohoCredentials.save();
      } catch (error) {
        console.error('Error refreshing token:', error);
        // If refresh fails, consider the connection as broken
        return res.status(200).json({ connected: false });
      }
    }

    // Verify connection by making a test API call
    try {
      await axios.get(`${zohoCredentials.api_domain}/crm/v2/users`, {
        headers: {
          'Authorization': `Zoho-oauthtoken ${zohoCredentials.access_token}`
        }
      });
      res.status(200).json({ connected: true });
    } catch (error) {
      console.error('Error verifying connection:', error);
      res.status(200).json({ connected: false });
    }
  } catch (error) {
    console.error('Error checking Zoho status:', error);
    res.status(200).json({ connected: false });
  }
});

// Fetch leads from Zoho CRM
const fetchLeads = asyncHandler(async (req, res) => {
  const { email: tokenEmail } = req.body.user;

  try {
    const user = await User.findOne({ email: tokenEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const zohoCredentials = await Zoho.findOne({ user: user._id });
    if (!zohoCredentials) {
      return res.status(400).json({ message: 'Zoho CRM not connected' });
    }

    // Check and refresh token if needed
    if (zohoCredentials.expires_in < Date.now()) {
      try {
        // Per-connection client + region, so a Self Client refreshes against its
        // own app rather than the platform's (which it never belonged to).
        const _cc = zohoClientCreds(zohoCredentials);
        const tokenResponse = await axios.post(`${_cc.accounts_url}/oauth/v2/token`, null, {
          params: {
            grant_type: 'refresh_token',
            client_id: _cc.client_id,
            client_secret: _cc.client_secret,
            refresh_token: zohoCredentials.refresh_token
          }
        });

        const { access_token, expires_in, api_domain } = tokenResponse.data;
        zohoCredentials.access_token = access_token;
        zohoCredentials.expires_in = Date.now() + (expires_in * 1000);
        zohoCredentials.api_domain = api_domain;
        await zohoCredentials.save();
      } catch (error) {
        console.error('Error refreshing token:', error);
        return res.status(401).json({ 
          message: 'Failed to refresh token. Please reconnect to Zoho.',
          code: 'TOKEN_REFRESH_FAILED'
        });
      }
    }

    // Get the field mappings and convert from Map to object if needed
    let fieldMappings = {};
    if (zohoCredentials.fieldMappings instanceof Map) {
      fieldMappings = Object.fromEntries(zohoCredentials.fieldMappings);
    } else if (typeof zohoCredentials.fieldMappings === 'object') {
      fieldMappings = zohoCredentials.fieldMappings;
    }

    // Build the fields parameter for Zoho API
    const zohoFields = Object.values(fieldMappings).filter(field => field && field !== 'none');
    
    // If no mappings are set, use default fields
    const defaultFields = ['First_Name', 'Last_Name', 'Email', 'Phone', 'Company', 'City', 'Country', 'Lead_Source'];
    const fieldsToFetch = zohoFields.length > 0 ? zohoFields : defaultFields;
    // Fetch leads from Zoho CRM
    const leadsResponse = await axios.get(`${zohoCredentials.api_domain}/crm/v2/Leads`, {
      headers: {
        'Authorization': `Zoho-oauthtoken ${zohoCredentials.access_token}`,
        'Content-Type': 'application/json'
      },
      params: {
        fields: fieldsToFetch.join(',')
      }
      });
    // Map the Zoho lead data to our schema
    const mappedLeads = leadsResponse.data.data.map(zohoLead => {
      const mappedLead = {};
      
      // If we have mappings, use them
      if (Object.keys(fieldMappings).length > 0) {
        Object.entries(fieldMappings).forEach(([ourField, zohoField]) => {
          if (zohoField && zohoField !== 'none' && zohoLead[zohoField] !== undefined) {
            mappedLead[ourField] = zohoLead[zohoField];
          }
        });
      } else {
        // Use default mappings
        mappedLead.firstName = zohoLead.First_Name;
        mappedLead.lastName = zohoLead.Last_Name;
        mappedLead.email = zohoLead.Email;
        mappedLead.phone = zohoLead.Phone;
        mappedLead.city = zohoLead.City;
        mappedLead.country = zohoLead.Country;
        mappedLead.leadSource = zohoLead.Lead_Source;
      }

      return mappedLead;
    });
    // console.log("sync Enabled:  ",zohoCredentials.syncEnabled);

    if (zohoCredentials.syncEnabled) {
      const addLeadsResult = await addLeads({ 
        body: { mappedleads: mappedLeads, userId: user._id },
      });
      
      if (addLeadsResult.error) {
        console.error('Error adding leads:', addLeadsResult.error);
        // Continue with the response even if adding leads fails
      }
    }

    return res.status(200).json({ data: mappedLeads, sync: zohoCredentials.syncEnabled });

  } catch (error) {
    console.error('Error fetching leads from Zoho:', error);
    console.error('Error response:', error.response?.data);
    
    if (error.response?.status === 401) {
      return res.status(401).json({ 
        message: 'Authentication failed. Please reconnect to Zoho.',
        code: 'AUTH_FAILED'
      });
    }

    if (error.code === 'ERR_BAD_REQUEST') {
      return res.status(400).json({ 
        message: 'Invalid request to Zoho API. Please check field mappings.',
        code: 'INVALID_REQUEST'
      });
    }

    res.status(500).json({ 
      message: error.response?.data?.message || 'Failed to fetch leads from Zoho CRM',
      code: 'FETCH_ERROR'
    });
  }
});

// Disconnect Zoho integration
const disconnect = asyncHandler(async (req, res) => {
  const { email: tokenEmail } = req.body.user;

  try {
    const user = await User.findOne({ email: tokenEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    await Zoho.findOneAndDelete({ user: user._id });
    res.status(200).json({ message: 'Zoho CRM disconnected successfully' });
  } catch (error) {
    console.error('Error disconnecting Zoho:', error);
    res.status(500).json({ message: 'Failed to disconnect from Zoho CRM' });
  }
});

// Get Zoho CRM lead schema
const getLeadSchema = asyncHandler(async (req, res) => {
  const { email: tokenEmail } = req.body.user;

  try {
    const user = await User.findOne({ email: tokenEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const zohoCredentials = await Zoho.findOne({ user: user._id });
    if (!zohoCredentials) {
      return res.status(400).json({ message: 'Zoho CRM not connected' });
    }

    // Check and refresh token if needed
    if (zohoCredentials.expires_in < Date.now()) {
      try {
        // Per-connection client + region, so a Self Client refreshes against its
        // own app rather than the platform's (which it never belonged to).
        const _cc = zohoClientCreds(zohoCredentials);
        const tokenResponse = await axios.post(`${_cc.accounts_url}/oauth/v2/token`, null, {
          params: {
            grant_type: 'refresh_token',
            client_id: _cc.client_id,
            client_secret: _cc.client_secret,
            refresh_token: zohoCredentials.refresh_token
          }
        });

        const { access_token, expires_in, api_domain } = tokenResponse.data;
        zohoCredentials.access_token = access_token;
        zohoCredentials.expires_in = Date.now() + (expires_in * 1000);
        zohoCredentials.api_domain = api_domain;
        await zohoCredentials.save();
      } catch (error) {
        console.error('Error refreshing token:', error);
        return res.status(200).json({ connected: false });
      }
    }

    // Fetch lead schema from Zoho CRM
    const schemaResponse = await axios.get(`${zohoCredentials.api_domain}/crm/v2/settings/fields?module=Leads`, {
      headers: {
        'Authorization': `Zoho-oauthtoken ${zohoCredentials.access_token}`,
        'Content-Type': 'application/json'
      }
    });
    // Map Zoho fields to our schema
    const mappedSchema = schemaResponse.data.fields.map(field => ({
      apiName: field.api_name,
      displayName: field.display_label,
      dataType: field.data_type,
      required: field.mandatory,
      picklistValues: field.pick_list_values || []
    }));
    // console.log(mappedSchema)
    res.status(200).json({ schema: mappedSchema });
  } catch (error) {
    console.error('Error fetching Zoho schema:', error);
    res.status(500).json({ message: 'Failed to fetch Zoho schema' });
  }
});

// Save Zoho CRM schema mappings
const saveSchemaMappings = asyncHandler(async (req, res) => {
  const { email: tokenEmail } = req.body.user;
  const { mappings } = req.body;

  try {
    const user = await User.findOne({ email: tokenEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const zohoCredentials = await Zoho.findOne({ user: user._id });
    if (!zohoCredentials) {
      return res.status(400).json({ message: 'Zoho CRM not connected' });
    }

    // Update the mappings in the Zoho credentials
    zohoCredentials.fieldMappings = mappings;
    await zohoCredentials.save();

    res.status(200).json({ message: 'Schema mappings saved successfully' });
  } catch (error) {
    console.error('Error saving schema mappings:', error);
    res.status(500).json({ message: 'Failed to save schema mappings' });
  }
});

// Get existing Zoho CRM schema mappings
const getSchemaMappings = asyncHandler(async (req, res) => {
  const { email: tokenEmail } = req.body.user;

  try {
    const user = await User.findOne({ email: tokenEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const zohoCredentials = await Zoho.findOne({ user: user._id });
    if (!zohoCredentials) {
      return res.status(400).json({ message: 'Zoho CRM not connected' });
    }

    // Get the field mappings and convert from Map to object if needed
    let fieldMappings = {};
    if (zohoCredentials.fieldMappings instanceof Map) {
      fieldMappings = Object.fromEntries(zohoCredentials.fieldMappings);
    } else if (typeof zohoCredentials.fieldMappings === 'object') {
      fieldMappings = zohoCredentials.fieldMappings;
    }
    res.status(200).json({ mappings: fieldMappings });
  } catch (error) {
    console.error('Error fetching schema mappings:', error);
    res.status(500).json({ message: 'Failed to fetch schema mappings' });
  }
});

module.exports = {
  initiateAuth,
  connectSelfClient,
  handleCallback,
  checkStatus,
  disconnect,
  fetchLeads,
  getLeadSchema,
  saveSchemaMappings,
  getSchemaMappings,
  handleSyncLeads
}; 