/**
 * Mailchimp Email Provider Adapter
 * Documentation: https://mailchimp.com/developer/marketing/api/
 * API Base: https://{serverPrefix}.api.mailchimp.com/3.0
 */
const fetch = require('../utils/fetchWithTimeout');

/**
 * Test Mailchimp connection
 */
async function testConnection({ credentials }) {
  const { apiKey, serverPrefix } = credentials;
  
  console.log(`[${new Date().toISOString()}] [Mailchimp] Testing connection...`);
  console.log(`[${new Date().toISOString()}] [Mailchimp] Server prefix: ${serverPrefix}`);
  console.log(`[${new Date().toISOString()}] [Mailchimp] API key length: ${apiKey ? apiKey.length : 0} chars`);
  
  if (!apiKey || !serverPrefix) {
    console.log(`[${new Date().toISOString()}] [Mailchimp] ❌ Missing required credentials`);
    return {
      success: false,
      message: 'API key and server prefix are required'
    };
  }
  
  try {
    const baseUrl = `https://${serverPrefix}.api.mailchimp.com/3.0`;
    const pingUrl = `${baseUrl}/ping`;
    console.log(`[${new Date().toISOString()}] [Mailchimp] Making API call to: ${pingUrl}`);
    
    const response = await fetch(pingUrl, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    console.log(`[${new Date().toISOString()}] [Mailchimp] API response status: ${response.status} ${response.statusText}`);
    
    if (response.ok) {
      const responseData = await response.json().catch(() => ({}));
      console.log(`[${new Date().toISOString()}] [Mailchimp] ✅ Connection successful`);
      return {
        success: true,
        message: 'Connection successful'
      };
    } else {
      const error = await response.json().catch(() => ({ detail: 'Unknown error' }));
      console.log(`[${new Date().toISOString()}] [Mailchimp] ❌ API error:`, error);
      return {
        success: false,
        message: error.detail || 'Invalid API key or connection failed'
      };
    }
  } catch (error) {
    console.log(`[${new Date().toISOString()}] [Mailchimp] ❌ Exception:`, {
      message: error.message,
      stack: error.stack
    });
    return {
      success: false,
      message: error.message
    };
  }
}

/**
 * Fetch templates from Mailchimp
 * Mailchimp API v3: GET /templates
 * Documentation: https://mailchimp.com/developer/marketing/api/templates/
 * 
 * Templates can be:
 * - user: User-created templates
 * - gallery: Gallery templates
 * - base: Base templates
 * 
 * Status can be: saved, published, or null (for gallery/base templates)
 */
async function fetchTemplates({ credentials }) {
  const { apiKey, serverPrefix } = credentials;
  
  console.log(`[${new Date().toISOString()}] [Mailchimp] Fetching templates...`);
  
  if (!apiKey || !serverPrefix) {
    throw new Error('API key and server prefix are required');
  }
  
  try {
    const baseUrl = `https://${serverPrefix}.api.mailchimp.com/3.0`;
    const templates = [];
    
    // Fetch user-created templates (saved templates)
    // These are the templates users create and save in Mailchimp
    try {
      console.log(`[${new Date().toISOString()}] [Mailchimp] Fetching user templates...`);
      const userTemplatesResponse = await fetch(`${baseUrl}/templates?type=user&count=1000`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (userTemplatesResponse.ok) {
        const userTemplatesData = await userTemplatesResponse.json();
        console.log(`[${new Date().toISOString()}] [Mailchimp] Found ${userTemplatesData.templates?.length || 0} user templates`);
        console.log(`[${new Date().toISOString()}] [Mailchimp] Full API Response (first template):`, JSON.stringify(userTemplatesData.templates?.[0] || {}, null, 2));
        
        // Fetch detailed template info for each template to get thumbnails
        const userTemplates = await Promise.all((userTemplatesData.templates || []).map(async (template) => {
          // Get template HTML content if available from list endpoint
          let content = '';
          if (template.html) {
            content = template.html;
          } else if (template.sections && Object.keys(template.sections).length > 0) {
            // If sections are available, combine them
            content = Object.values(template.sections).join('\n');
          }
          
          // Get subject from template (might be in name field or separate)
          let subject = template.name || '';
          
          // Map Mailchimp status to valid enum values
          // Mailchimp: 'saved', 'published', or null
          // MessageTemplate enum: 'approved', 'pending', 'rejected', 'active'
          let mappedStatus = 'active'; // Default
          if (template.status === 'published') {
            mappedStatus = 'active';
          } else if (template.status === 'saved') {
            mappedStatus = 'pending'; // Saved templates are pending approval
          }
          
          // Log the template data from list endpoint
          console.log(`[${new Date().toISOString()}] [Mailchimp] Template "${template.name}" (ID: ${template.id}) from list:`, JSON.stringify({
            id: template.id,
            name: template.name,
            thumbnail: template.thumbnail,
            thumbnail_url: template.thumbnail_url,
            preview_image_url: template.preview_image_url,
            status: template.status,
            type: template.type,
            date_created: template.date_created,
            date_edited: template.date_edited
          }, null, 2));
          
          // Try to fetch detailed template info to get thumbnail/preview and full HTML content
          let thumbnailUrl = null;
          let detailedTemplate = template;
          
          try {
            const detailResponse = await fetch(`${baseUrl}/templates/${template.id}`, {
              method: 'GET',
              headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
              }
            });
            
            if (detailResponse.ok) {
              detailedTemplate = await detailResponse.json();
              
              // Update content with detailed template HTML if available
              if (detailedTemplate.html) {
                content = detailedTemplate.html;
              } else if (detailedTemplate.sections && Object.keys(detailedTemplate.sections).length > 0) {
                content = Object.values(detailedTemplate.sections).join('\n');
              }
              
              // Update subject if available in detailed template
              if (detailedTemplate.name) {
                subject = detailedTemplate.name;
              }
              
              console.log(`[${new Date().toISOString()}] [Mailchimp] Detailed template "${template.name}" (ID: ${template.id}):`, JSON.stringify({
                id: detailedTemplate.id,
                name: detailedTemplate.name,
                thumbnail: detailedTemplate.thumbnail,
                thumbnail_url: detailedTemplate.thumbnail_url,
                preview_image_url: detailedTemplate.preview_image_url,
                active: detailedTemplate.active,
                folder_id: detailedTemplate.folder_id,
                snippet: detailedTemplate.snippet,
                has_html: !!detailedTemplate.html,
                has_sections: !!(detailedTemplate.sections && Object.keys(detailedTemplate.sections).length > 0)
              }, null, 2));
            } else {
              const errorData = await detailResponse.json().catch(() => ({}));
              console.log(`[${new Date().toISOString()}] [Mailchimp] ⚠️ Could not fetch template details for ${template.id}: ${detailResponse.status}`, errorData);
            }
          } catch (err) {
            console.log(`[${new Date().toISOString()}] [Mailchimp] ⚠️ Error fetching template details for ${template.id}:`, err.message);
          }
          
          // Extract thumbnail URL - Mailchimp provides thumbnail in various formats
          // Check multiple possible fields: thumbnail, thumbnail_url, thumbnail_url_medium, etc.
          if (detailedTemplate.thumbnail) {
            // thumbnail can be a string URL or an object with different sizes
            if (typeof detailedTemplate.thumbnail === 'string') {
              thumbnailUrl = detailedTemplate.thumbnail;
            } else if (detailedTemplate.thumbnail.url) {
              thumbnailUrl = detailedTemplate.thumbnail.url;
            } else if (detailedTemplate.thumbnail.medium) {
              thumbnailUrl = detailedTemplate.thumbnail.medium;
            } else if (detailedTemplate.thumbnail.large) {
              thumbnailUrl = detailedTemplate.thumbnail.large;
            } else if (detailedTemplate.thumbnail.small) {
              thumbnailUrl = detailedTemplate.thumbnail.small;
            }
          }
          
          // Also check for thumbnail_url field (some API versions use this)
          if (!thumbnailUrl && detailedTemplate.thumbnail_url) {
            thumbnailUrl = detailedTemplate.thumbnail_url;
          }
          
          // Check for preview_image_url
          if (!thumbnailUrl && detailedTemplate.preview_image_url) {
            thumbnailUrl = detailedTemplate.preview_image_url;
          }
          
          // If no thumbnail, try to get preview from template HTML (extract first image)
          if (!thumbnailUrl && content) {
            const imgMatch = content.match(/<img[^>]+src=["']([^"']+)["']/i);
            if (imgMatch && imgMatch[1]) {
              thumbnailUrl = imgMatch[1];
            }
          }
          
          // Extract variables from both content and subject
          const variables = extractVariables(content + ' ' + subject);
          
          console.log(`[${new Date().toISOString()}] [Mailchimp] Template "${template.name}" thumbnail: ${thumbnailUrl || 'none'}`);
          console.log(`[${new Date().toISOString()}] [Mailchimp] Template "${template.name}" content length: ${content.length} chars`);
          console.log(`[${new Date().toISOString()}] [Mailchimp] Template "${template.name}" extracted ${variables.length} variables:`, variables.map(v => v.name).join(', '));
          
          return {
            id: template.id,
            name: template.name || `Template ${template.id}`,
            content: content,
            subject: subject,
            status: mappedStatus, // Mapped to valid enum value
            category: 'marketing',
            language: 'en',
            variables: variables,
            thumbnail: thumbnailUrl
          };
        }));
        
        templates.push(...userTemplates);
      } else {
        const errorData = await userTemplatesResponse.json().catch(() => ({}));
        console.log(`[${new Date().toISOString()}] [Mailchimp] ⚠️ User templates API error: ${userTemplatesResponse.status}`, errorData);
      }
    } catch (err) {
      console.log(`[${new Date().toISOString()}] [Mailchimp] ⚠️ Error fetching user templates:`, err.message);
    }
    
    // Only fetch user templates - skip gallery templates and campaigns
    // Gallery templates are Mailchimp's pre-made templates and shouldn't be synced
    
    console.log(`[${new Date().toISOString()}] ✅ [Mailchimp] Total templates fetched: ${templates.length}`);
    return templates;
  } catch (error) {
    console.error(`[${new Date().toISOString()}] ❌ [Mailchimp] Fetch templates error:`, error);
    throw error;
  }
}

/**
 * Send email via Mailchimp
 * Uses Mailchimp Transactional API (Mandrill) for sending transactional emails
 * If Mandrill is not available, falls back to creating a campaign
 */
async function sendEmail({ credentials, to, subject, body, htmlContent, textContent, fromEmail, fromName, variables = {}, templateData = {}, templateId, cc = [], bcc = [], replyTo }) {
  // Support both body (from communicationService) and htmlContent/textContent
  const html = htmlContent || (typeof body === 'string' ? body : body?.html || '');
  const text = textContent || body?.text || '';
  const vars = Object.keys(templateData).length > 0 ? templateData : variables;
  const { apiKey, serverPrefix, transactionalApiKey } = credentials;
  
  if (!apiKey || !serverPrefix) {
    throw new Error('API key and server prefix are required');
  }
  
  // templateId should be the Mailchimp template ID (externalTemplateId)
  // Convert to integer if it's a string (Mailchimp template IDs are integers)
  let mailchimpTemplateId = null;
  if (templateId) {
    // Handle ObjectId objects (convert to string first)
    let templateIdStr = templateId;
    if (templateId && typeof templateId === 'object' && templateId.toString) {
      templateIdStr = templateId.toString();
      console.warn(`[${new Date().toISOString()}] [Mailchimp] Received templateId as object, converted to string: ${templateIdStr}`);
    } else if (typeof templateId !== 'string' && typeof templateId !== 'number') {
      templateIdStr = String(templateId);
    }
    
    // If it's a string that looks like a number, convert to integer
    if (typeof templateIdStr === 'string' && /^\d+$/.test(templateIdStr)) {
      mailchimpTemplateId = parseInt(templateIdStr, 10);
    } else if (typeof templateId === 'number') {
      mailchimpTemplateId = templateId;
    } else {
      // If it's an ObjectId or other non-numeric string, log error and don't use template
      console.error(`[${new Date().toISOString()}] [Mailchimp] Invalid templateId format: ${templateIdStr} (type: ${typeof templateId}). Expected numeric string or integer.`);
      mailchimpTemplateId = null;
    }
  }
  
  console.log(`[${new Date().toISOString()}] [Mailchimp] Sending email:`, {
    to,
    subject,
    hasTemplateId: !!mailchimpTemplateId,
    templateId: mailchimpTemplateId,
    hasVariables: Object.keys(vars).length > 0,
    variables: vars
  });
  
  try {
    // Try Transactional API first (if available)
    if (transactionalApiKey) {
      try {
        const response = await fetch('https://mandrillapp.com/api/1.0/messages/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            key: transactionalApiKey,
            message: {
              html: htmlContent,
              text: textContent,
              subject: subject,
              from_email: fromEmail || 'noreply@mailchimp.com',
              from_name: fromName || '',
              to: Array.isArray(to) ? to.map(email => ({ email, type: 'to' })) : [{ email: to, type: 'to' }],
              merge_vars: Object.keys(vars).map(key => ({
                rcpt: to,
                vars: [{ name: key, content: vars[key] }]
              }))
            }
          })
        });
        
        if (response.ok) {
          const data = await response.json();
          return {
            success: true,
            messageId: data[0]?._id || `mandrill_${Date.now()}`,
            sentTo: to
          };
        }
      } catch (mandrillError) {
        console.log('Mandrill API not available, falling back to Marketing API');
      }
    }
    
    // Fallback: Use Marketing API to send via campaigns
    // Note: This requires creating a campaign, which is less ideal for transactional emails
    // For production, Mandrill/Transactional API should be used
    const baseUrl = `https://${serverPrefix}.api.mailchimp.com/3.0`;
    
    // Get default list ID (first list)
    const listsResponse = await fetch(`${baseUrl}/lists?count=1`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    if (!listsResponse.ok) {
      throw new Error('Failed to get audience list');
    }
    
    const listsData = await listsResponse.json();
    const listId = listsData.lists?.[0]?.id;
    
    if (!listId) {
      throw new Error('No audience list found. Please create an audience in Mailchimp first.');
    }
    
    // Add recipient to list with merge fields
    // Mailchimp merge fields must be uppercase (FNAME, LNAME, etc.)
    const mailchimpMergeFields = {};
    Object.keys(vars).forEach(key => {
      // Convert to uppercase for Mailchimp (e.g., firstName -> FNAME)
      const mailchimpKey = key.toUpperCase();
      mailchimpMergeFields[mailchimpKey] = vars[key];
    });
    
    const emailHash = Buffer.from(to.toLowerCase()).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    console.log(`[${new Date().toISOString()}] [Mailchimp] Adding recipient to list with merge fields:`, mailchimpMergeFields);
    
    const memberResponse = await fetch(`${baseUrl}/lists/${listId}/members/${emailHash}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email_address: to,
        status: 'subscribed',
        merge_fields: mailchimpMergeFields
      })
    });
    
    if (!memberResponse.ok) {
      const errorData = await memberResponse.json().catch(() => ({}));
      console.error(`[${new Date().toISOString()}] [Mailchimp] Failed to add member:`, errorData);
      // Continue anyway - member might already exist
    } else {
      console.log(`[${new Date().toISOString()}] [Mailchimp] Successfully added/updated member in list`);
    }
    
    // Create a segment with only this recipient to avoid sending to entire list
    // This is critical for test emails and single-recipient sends
    const segmentName = `test_${Date.now()}_${to.replace(/[^a-zA-Z0-9]/g, '_')}`;
    console.log(`[${new Date().toISOString()}] [Mailchimp] Creating segment "${segmentName}" for single recipient: ${to}`);
    
    const segmentResponse = await fetch(`${baseUrl}/lists/${listId}/segments`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: segmentName,
        static_segment: [to] // Static segment with only this email address
      })
    });
    
    let segmentId = null;
    if (segmentResponse.ok) {
      const segmentData = await segmentResponse.json();
      segmentId = segmentData.id;
      console.log(`[${new Date().toISOString()}] [Mailchimp] Created segment: ${segmentId}`);
    } else {
      const errorData = await segmentResponse.json().catch(() => ({}));
      console.error(`[${new Date().toISOString()}] [Mailchimp] Failed to create segment:`, errorData);
      // Fallback: try to find existing segment or use list_id (will send to all, but better than failing)
      console.warn(`[${new Date().toISOString()}] [Mailchimp] ⚠️ Will send to entire list as fallback`);
    }
    
    // Create campaign with template if templateId is provided
    // templateId should be the Mailchimp template ID (externalTemplateId from MessageTemplate)
    // Use fromEmail for reply_to, or fallback to a valid email format
    // Mailchimp requires a verified email address for reply_to
    // If fromEmail is not provided or invalid, we'll use the 'to' email as a fallback
    // (Mailchimp will validate this)
    const replyToEmail = replyTo || fromEmail || to;
    
    console.log(`[${new Date().toISOString()}] [Mailchimp] Subject received:`, {
      subject: subject,
      subjectType: typeof subject,
      subjectLength: subject?.length || 0
    });
    
    const campaignSettings = {
      subject_line: subject,
      from_name: fromName || 'NeoBound',
      reply_to: replyToEmail,
      title: subject || 'Email Campaign'
    };
    
    // If templateId is provided, use it in the campaign settings
    // This tells Mailchimp to use the template instead of custom HTML
    if (mailchimpTemplateId) {
      campaignSettings.template_id = mailchimpTemplateId; // Mailchimp template ID (already converted to int if needed)
      console.log(`[${new Date().toISOString()}] [Mailchimp] ✅ Using Mailchimp template ID: ${mailchimpTemplateId} for campaign`);
    }
    
    console.log(`[${new Date().toISOString()}] [Mailchimp] Campaign Settings:`, JSON.stringify(campaignSettings, null, 2));
    
    // Set up recipients - use segment if available, otherwise use list (will send to all)
    const recipients = segmentId 
      ? {
          list_id: listId,
          segment_opts: {
            saved_segment_id: segmentId
          }
        }
      : {
          list_id: listId
        };
    
    console.log(`[${new Date().toISOString()}] [Mailchimp] Campaign recipients:`, JSON.stringify(recipients, null, 2));
    
    const campaignResponse = await fetch(`${baseUrl}/campaigns`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        type: 'regular',
        recipients: recipients,
        settings: campaignSettings
      })
    });
    
    if (!campaignResponse.ok) {
      const errorData = await campaignResponse.json().catch(() => ({}));
      console.error(`[${new Date().toISOString()}] [Mailchimp] Failed to create campaign:`, errorData);
      throw new Error(errorData.detail || 'Failed to create campaign');
    }
    
    const campaign = await campaignResponse.json();
    console.log(`[${new Date().toISOString()}] [Mailchimp] ✅ Campaign created: ${campaign.id}`);
    console.log(`[${new Date().toISOString()}] [Mailchimp] Campaign details:`, JSON.stringify({
      id: campaign.id,
      type: campaign.type,
      status: campaign.status,
      settings: campaign.settings
    }, null, 2));
    
    // Set campaign content
    // According to Mailchimp API docs, when using template_id, we need to set the content
    // by referencing the template, not by setting HTML directly
    if (mailchimpTemplateId) {
      // When using a template, set content by referencing the template
      // Mailchimp will use the template and replace merge tags with member data
      console.log(`[${new Date().toISOString()}] [Mailchimp] Setting template content for campaign ${campaign.id}...`);
      
      try {
        // Get template default content to see what sections are available
        const templateContentResponse = await fetch(`${baseUrl}/templates/${mailchimpTemplateId}/default-content`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          }
        });
        
        if (!templateContentResponse.ok) {
          const errorData = await templateContentResponse.json().catch(() => ({}));
          console.error(`[${new Date().toISOString()}] [Mailchimp] ❌ Failed to fetch template default content:`, JSON.stringify(errorData, null, 2));
          throw new Error(`Failed to fetch template content: ${errorData.detail || 'Unknown error'}`);
        }
        
        const templateContent = await templateContentResponse.json();
        console.log(`[${new Date().toISOString()}] [Mailchimp] ========== TEMPLATE DEFAULT CONTENT (FULL) ==========`);
        console.log(JSON.stringify(templateContent, null, 2));
        console.log(`[${new Date().toISOString()}] [Mailchimp] Template Content Summary:`, {
          hasHtml: !!templateContent.html,
          htmlLength: templateContent.html?.length || 0,
          htmlPreview: templateContent.html ? templateContent.html.substring(0, 200) + '...' : 'none',
          hasSections: !!(templateContent.sections && Object.keys(templateContent.sections).length > 0),
          sectionsCount: templateContent.sections ? Object.keys(templateContent.sections).length : 0,
          sectionsKeys: templateContent.sections ? Object.keys(templateContent.sections) : [],
          sectionsPreview: templateContent.sections ? Object.keys(templateContent.sections).reduce((acc, key) => {
            acc[key] = templateContent.sections[key]?.substring(0, 100) + '...';
            return acc;
          }, {}) : {},
          hasArchiveHtml: !!templateContent.archive_html,
          archiveHtmlLength: templateContent.archive_html?.length || 0,
          allKeys: Object.keys(templateContent)
        });
        console.log(`[${new Date().toISOString()}] [Mailchimp] ====================================================`);
        
        // Set content with template reference
        // According to Mailchimp API, when using template_id, we set content like this:
        const contentPayload = {
          template: {
            id: mailchimpTemplateId,
            sections: templateContent.sections || {}
          }
        };
        
        console.log(`[${new Date().toISOString()}] [Mailchimp] Setting campaign content with payload:`, JSON.stringify({
          template: {
            id: contentPayload.template.id,
            sectionsCount: Object.keys(contentPayload.template.sections).length
          }
        }, null, 2));
        
        const contentResponse = await fetch(`${baseUrl}/campaigns/${campaign.id}/content`, {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(contentPayload)
        });
        
        if (!contentResponse.ok) {
          const errorData = await contentResponse.json().catch(() => ({}));
          console.error(`[${new Date().toISOString()}] [Mailchimp] ❌ Failed to set template content:`, JSON.stringify(errorData, null, 2));
          throw new Error(errorData.detail || 'Failed to set template content');
        }
        
        const contentResult = await contentResponse.json().catch(() => ({}));
        console.log(`[${new Date().toISOString()}] [Mailchimp] ========== CAMPAIGN CONTENT SET RESPONSE (FULL) ==========`);
        console.log(JSON.stringify(contentResult, null, 2));
        console.log(`[${new Date().toISOString()}] [Mailchimp] Content Result Summary:`, {
          hasPlainText: !!contentResult.plain_text,
          plainTextLength: contentResult.plain_text?.length || 0,
          hasHtml: !!contentResult.html,
          htmlLength: contentResult.html?.length || 0,
          htmlPreview: contentResult.html ? contentResult.html.substring(0, 200) + '...' : 'none',
          hasArchiveHtml: !!contentResult.archive_html,
          archiveHtmlLength: contentResult.archive_html?.length || 0,
          allKeys: Object.keys(contentResult)
        });
        console.log(`[${new Date().toISOString()}] [Mailchimp] ========================================================`);
        
        // Verify campaign is ready to send
        console.log(`[${new Date().toISOString()}] [Mailchimp] ========== VERIFYING CAMPAIGN STATUS ==========`);
        const verifyResponse = await fetch(`${baseUrl}/campaigns/${campaign.id}`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          }
        });
        
        if (verifyResponse.ok) {
          const verifyData = await verifyResponse.json();
          console.log(`[${new Date().toISOString()}] [Mailchimp] Campaign Status Response (FULL):`);
          console.log(JSON.stringify(verifyData, null, 2));
          console.log(`[${new Date().toISOString()}] [Mailchimp] Campaign Status Summary:`, {
            id: verifyData.id,
            status: verifyData.status,
            type: verifyData.type,
            hasContent: !!verifyData.content,
            contentType: verifyData.content?.type,
            contentKeys: verifyData.content ? Object.keys(verifyData.content) : [],
            settings: verifyData.settings ? {
              subject_line: verifyData.settings.subject_line,
              from_name: verifyData.settings.from_name,
              reply_to: verifyData.settings.reply_to,
              template_id: verifyData.settings.template_id
            } : null,
            recipients: verifyData.recipients ? {
              list_id: verifyData.recipients.list_id,
              segment_opts: verifyData.recipients.segment_opts
            } : null
          });
        } else {
          const errorData = await verifyResponse.json().catch(() => ({}));
          console.error(`[${new Date().toISOString()}] [Mailchimp] ❌ Failed to verify campaign:`, JSON.stringify(errorData, null, 2));
        }
        console.log(`[${new Date().toISOString()}] [Mailchimp] ==========================================`);
        
      } catch (err) {
        console.error(`[${new Date().toISOString()}] [Mailchimp] ❌ Error setting template content:`, err.message);
        throw err; // Re-throw - template content is required
      }
    } else if (html || text) {
      // No template - set custom HTML content
      console.log(`[${new Date().toISOString()}] [Mailchimp] Setting custom HTML content for campaign`);
      const contentResponse = await fetch(`${baseUrl}/campaigns/${campaign.id}/content`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          html: html || text
        })
      });
      
      if (!contentResponse.ok) {
        const errorData = await contentResponse.json().catch(() => ({}));
        console.error(`[${new Date().toISOString()}] [Mailchimp] Failed to set campaign content:`, errorData);
        throw new Error(errorData.detail || 'Failed to set campaign content');
      }
      console.log(`[${new Date().toISOString()}] [Mailchimp] ✅ Custom HTML content set successfully`);
    }
    
    // Send campaign immediately
    console.log(`[${new Date().toISOString()}] [Mailchimp] Sending campaign ${campaign.id}...`);
    const sendResponse = await fetch(`${baseUrl}/campaigns/${campaign.id}/actions/send`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    if (!sendResponse.ok) {
      const errorData = await sendResponse.json().catch(() => ({}));
      console.error(`[${new Date().toISOString()}] [Mailchimp] Failed to send campaign:`, errorData);
      throw new Error(errorData.detail || 'Failed to send campaign');
    }
    
    const sendResult = await sendResponse.json().catch(() => ({}));
    console.log(`[${new Date().toISOString()}] [Mailchimp] Campaign sent successfully:`, sendResult);
    
    return {
      success: true,
      messageId: campaign.id,
      sentTo: to
    };
  } catch (error) {
    console.error('Mailchimp send email error:', error);
    throw error;
  }
}

/**
 * Extract variables from template content
 * Mailchimp merge tags format: *|MERGE_TAG|* or *|LIST:NAME|* or *|FNAME|*
 * Examples: *|FNAME|*, *|LNAME|*, *|EMAIL|*, *|LIST:NAME|*, *|LIST:ADDRESS|*, *|DATE|*
 */
function extractVariables(content) {
  if (!content || typeof content !== 'string') {
    return [];
  }
  
  // Match Mailchimp merge tags: *|MERGE_TAG|* or *|LIST:NAME|* or *|FNAME|*
  // Pattern matches: *| followed by alphanumeric, underscore, or colon, then |*
  const variableRegex = /\*\|([A-Z0-9_:]+)\|\*/g;
  const variables = [];
  const seen = new Set();
  let match;
  
  while ((match = variableRegex.exec(content)) !== null) {
    const varName = match[1];
    // Normalize variable name (e.g., LIST:NAME -> LIST_NAME for consistency)
    const normalizedName = varName.replace(/:/g, '_');
    
    if (!seen.has(normalizedName)) {
      seen.add(normalizedName);
      variables.push({
        name: normalizedName,
        originalName: varName, // Keep original for reference
        position: variables.length + 1,
        type: 'text',
        required: false
      });
    }
  }
  
  return variables;
}

/**
 * Get template details by ID
 * Mailchimp API: GET /templates/{template_id}
 * Documentation: https://mailchimp.com/developer/marketing/api/templates/get-template-info/
 */
async function getTemplateInfo({ credentials, templateId }) {
  const { apiKey, serverPrefix } = credentials;
  
  if (!apiKey || !serverPrefix) {
    throw new Error('API key and server prefix are required');
  }
  
  try {
    const baseUrl = `https://${serverPrefix}.api.mailchimp.com/3.0`;
    
    console.log(`[${new Date().toISOString()}] [Mailchimp] Fetching template info for ID: ${templateId}`);
    
    // Get template info
    console.log(`[${new Date().toISOString()}] [Mailchimp] ========== FETCHING TEMPLATE INFO ==========`);
    console.log(`[${new Date().toISOString()}] [Mailchimp] Template ID: ${templateId}`);
    console.log(`[${new Date().toISOString()}] [Mailchimp] API URL: ${baseUrl}/templates/${templateId}`);
    
    const templateResponse = await fetch(`${baseUrl}/templates/${templateId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });
    
    if (!templateResponse.ok) {
      const errorData = await templateResponse.json().catch(() => ({}));
      console.error(`[${new Date().toISOString()}] [Mailchimp] ❌ Failed to fetch template info:`, JSON.stringify(errorData, null, 2));
      throw new Error(errorData.detail || `Failed to fetch template: ${templateResponse.status}`);
    }
    
    const templateInfo = await templateResponse.json();
    console.log(`[${new Date().toISOString()}] [Mailchimp] ✅ Template Info Response (FULL):`);
    console.log(JSON.stringify(templateInfo, null, 2));
    console.log(`[${new Date().toISOString()}] [Mailchimp] Template Info Summary:`, {
      id: templateInfo.id,
      name: templateInfo.name,
      type: templateInfo.type,
      status: templateInfo.status,
      active: templateInfo.active,
      folder_id: templateInfo.folder_id,
      hasHtml: !!templateInfo.html,
      htmlLength: templateInfo.html?.length || 0,
      hasSections: !!(templateInfo.sections && Object.keys(templateInfo.sections).length > 0),
      sectionsCount: templateInfo.sections ? Object.keys(templateInfo.sections).length : 0,
      date_created: templateInfo.date_created,
      date_edited: templateInfo.date_edited
    });
    
    // Get template default content
    let defaultContent = null;
    try {
      console.log(`[${new Date().toISOString()}] [Mailchimp] ========== FETCHING TEMPLATE DEFAULT CONTENT ==========`);
      console.log(`[${new Date().toISOString()}] [Mailchimp] API URL: ${baseUrl}/templates/${templateId}/default-content`);
      
      const contentResponse = await fetch(`${baseUrl}/templates/${templateId}/default-content`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (contentResponse.ok) {
        defaultContent = await contentResponse.json();
        console.log(`[${new Date().toISOString()}] [Mailchimp] ✅ Default Content Response (FULL):`);
        console.log(JSON.stringify(defaultContent, null, 2));
        console.log(`[${new Date().toISOString()}] [Mailchimp] Default Content Summary:`, {
          hasHtml: !!defaultContent.html,
          htmlLength: defaultContent.html?.length || 0,
          hasSections: !!(defaultContent.sections && Object.keys(defaultContent.sections).length > 0),
          sectionsCount: defaultContent.sections ? Object.keys(defaultContent.sections).length : 0,
          sectionsKeys: defaultContent.sections ? Object.keys(defaultContent.sections) : [],
          hasArchiveHtml: !!defaultContent.archive_html,
          archiveHtmlLength: defaultContent.archive_html?.length || 0
        });
      } else {
        const errorData = await contentResponse.json().catch(() => ({}));
        console.error(`[${new Date().toISOString()}] [Mailchimp] ❌ Failed to fetch default content:`, JSON.stringify(errorData, null, 2));
      }
    } catch (err) {
      console.error(`[${new Date().toISOString()}] [Mailchimp] ❌ Error fetching default content:`, err.message);
      console.error(`[${new Date().toISOString()}] [Mailchimp] Error stack:`, err.stack);
    }
    
    console.log(`[${new Date().toISOString()}] [Mailchimp] ==========================================`);
    
    return {
      ...templateInfo,
      defaultContent
    };
  } catch (error) {
    console.error(`[${new Date().toISOString()}] [Mailchimp] Get template info error:`, error);
    throw error;
  }
}

module.exports = {
  testConnection,
  fetchTemplates,
  sendEmail,
  getTemplateInfo
};
