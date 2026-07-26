const asyncHandler = require('express-async-handler');
const Workflow = require('../models/workflowModel');
const WorkflowExecution = require('../models/workflowExecutionModel');
const MessageTemplate = require('../models/messageTemplateModel');
const workflowService = require('../services/workflowService');
const User = require('../models/userModel');
const { checkLimit, sendLimitError } = require("../utils/planLimits");

// Strip empty-string values from ObjectId fields so Mongoose doesn't try to cast "" → ObjectId
function sanitizeActions(actions = []) {
  return actions.map(action => {
    const a = { ...action };
    if (a.calendarConfig) {
      const cc = { ...a.calendarConfig };
      if (!cc.providerId) delete cc.providerId;
      if (!cc.templateId) delete cc.templateId;
      a.calendarConfig = cc;
    }
    if (a.webhookConfig) {
      const wc = { ...a.webhookConfig };
      if (!wc.method) wc.method = 'POST';
      a.webhookConfig = wc;
    }
    return a;
  });
}

/**
 * Helper: Update usedInWorkflows count for templates referenced in workflows.
 * Counts how many workflows reference each template and updates the field.
 */
const updateTemplateUsageCounts = async (templateIds) => {
  if (!templateIds || templateIds.length === 0) return;

  // For each template, count how many workflows reference it
  for (const templateId of templateIds) {
    if (!templateId) continue;
    try {
      const count = await Workflow.countDocuments({
        'actions.templateId': templateId,
        isActive: true
      });
      await MessageTemplate.findByIdAndUpdate(templateId, {
        usedInWorkflows: count
      });
    } catch (err) {
      console.error(`Failed to update usedInWorkflows for template ${templateId}:`, err.message);
    }
  }
};

/**
 * Helper: Extract all templateIds from a workflow's actions
 */
const getTemplateIdsFromActions = (actions) => {
  if (!actions || !Array.isArray(actions)) return [];
  return actions
    .map(a => a.templateId)
    .filter(Boolean)
    .map(id => id.toString());
};

/**
 * Helper: Find a workflow by ID with proper access control.
 * Agency owners can access any workflow in their agency.
 * Super admins can access any workflow in the active agency.
 * Regular users can only access their own workflows.
 */
const findWorkflowWithAccess = async (workflowId, userInfo) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = userInfo;

  const query = { _id: workflowId };

  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    query.agencyId = agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    query.agencyId = activeAgencyId;
  } else {
    const user = await User.findOne({ email });
    if (!user) return null;
    query.userId = user._id;
  }

  return Workflow.findOne(query);
};

/**
 * @desc    Get all workflows for a user
 * @route   GET /api/workflows
 * @access  Private
 */
const getWorkflows = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { isActive, isDraft, category, triggerType, categoryId } = req.query;
  
  const query = {};
  
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    // Viewing as a specific user - show that user's workflows
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    // Agency owner in own view - show all workflows across the agency
    query.agencyId = agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    // Super admin viewing an agency - show all agency workflows
    query.agencyId = activeAgencyId;
  } else {
    // Regular user - show only their own workflows
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    query.userId = user._id;
  }
  
  if (typeof isActive !== 'undefined') query.isActive = isActive === 'true';
  if (typeof isDraft !== 'undefined') query.isDraft = isDraft === 'true';
  if (category) query.category = category;
  if (categoryId) query.categoryId = categoryId;
  if (triggerType) query['trigger.type'] = triggerType;
  
  const workflows = await Workflow.find(query)
    .sort({ createdAt: -1 })
    .populate('categoryId', 'category type')
    .populate('actions.providerId', 'displayName provider type')
    .populate('actions.templateId', 'templateName');
  
  res.status(200).json({
    success: true,
    data: workflows
  });
});

/**
 * @desc    Get a single workflow
 * @route   GET /api/workflows/:id
 * @access  Private
 */
const getWorkflow = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const workflow = await findWorkflowWithAccess(id, req.body.user);
  
  if (!workflow) {
    res.status(404);
    throw new Error('Workflow not found');
  }
  
  // Re-fetch with populated fields
  const populatedWorkflow = await Workflow.findById(workflow._id)
    .populate('categoryId', 'category type')
    .populate('actions.providerId', 'displayName provider type')
    .populate('actions.templateId', 'templateName variables');
  
  res.status(200).json({
    success: true,
    data: populatedWorkflow
  });
});

/**
 * @desc    Create a new workflow
 * @route   POST /api/workflows
 * @access  Private
 */
const createWorkflow = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const workflowData = req.body;
  
  // Determine target user
  let targetUser;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId && !activeUserId) {
    // Super admin in agency own view - find agency owner
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: 'agency_owner' });
  } else {
    targetUser = await User.findOne({ email });
  }
  
  if (!targetUser) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }
  
  // Remove non-model fields from workflowData before creating
  const { user: _user, domain: _domain, ...cleanData } = workflowData;
  if (cleanData.actions) cleanData.actions = sanitizeActions(cleanData.actions);

  // Plan limit on workflows.
  // activeAgencyId first: a super admin switched into a workspace has no agencyId.
  const wfRefusal = await checkLimit(activeAgencyId || agencyId, "workflows");
  if (wfRefusal) return sendLimitError(res, wfRefusal);

  const workflow = await Workflow.create({
    ...cleanData,
    agencyId: targetUser.agencyId,
    userId: targetUser._id,
    createdBy: targetUser._id
  });
  
  // Update template usage counts
  const templateIds = getTemplateIdsFromActions(workflow.actions);
  if (templateIds.length > 0) {
    updateTemplateUsageCounts(templateIds);
  }
  
  res.status(201).json({
    success: true,
    data: workflow
  });
});

/**
 * @desc    Update a workflow
 * @route   PUT /api/workflows/:id
 * @access  Private
 */
const updateWorkflow = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { user: _user, domain: _domain, ...updateData } = req.body;

  console.log(`[Workflow] PUT /${id} — name: "${updateData.name}", actions: ${updateData.actions?.length ?? 0}, canvasNodes: ${updateData.canvasData?.nodes?.length ?? 0}`);
  const webhookAction = updateData.actions?.find(a => a.type === 'webhook');
  if (webhookAction) console.log('[Workflow] webhookConfig:', JSON.stringify(webhookAction.webhookConfig));
  const webhookNode = updateData.canvasData?.nodes?.find(n => n.data?.actionType === 'webhook');
  if (webhookNode) console.log('[Workflow] canvas webhookConfig:', JSON.stringify(webhookNode.data?.webhookConfig));

  const workflow = await findWorkflowWithAccess(id, req.body.user);

  if (!workflow) {
    console.log(`[Workflow] PUT /${id} — 404 not found`);
    res.status(404);
    throw new Error('Workflow not found');
  }

  // If editing a live workflow, bump version and mark as having unpublished changes.
  // The workflow keeps running (isActive stays true) but isDraft: true signals
  // that changes haven't been re-published yet.
  if (workflow.isActive && !workflow.isDraft) {
    updateData.version = (workflow.version || 1) + 1;
    updateData.isDraft = true;
  }

  updateData.lastModifiedBy = workflow.userId;
  if (updateData.actions) updateData.actions = sanitizeActions(updateData.actions);

  // Collect old templateIds before update
  const oldTemplateIds = getTemplateIdsFromActions(workflow.actions);

  // Use explicit $set so Mongoose correctly persists Mixed-type fields
  // (canvasData, webhookConfig.body, etc.) without relying on implicit wrapping.
  const updated = await Workflow.findByIdAndUpdate(
    id,
    { $set: updateData },
    { new: true, runValidators: false }
  );

  console.log(`[Workflow] PUT /${id} — saved OK, isDraft: ${updated.isDraft}, isActive: ${updated.isActive}`);
  
  // Collect new templateIds after update
  const newTemplateIds = getTemplateIdsFromActions(updated.actions);
  
  // Update counts for all affected templates (old + new)
  const allTemplateIds = [...new Set([...oldTemplateIds, ...newTemplateIds])];
  if (allTemplateIds.length > 0) {
    updateTemplateUsageCounts(allTemplateIds);
  }
  
  res.status(200).json({
    success: true,
    data: updated
  });
});

/**
 * @desc    Delete a workflow
 * @route   DELETE /api/workflows/:id
 * @access  Private
 */
const deleteWorkflow = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const workflow = await findWorkflowWithAccess(id, req.body.user);
  
  if (!workflow) {
    res.status(404);
    throw new Error('Workflow not found');
  }
  
  // Collect templateIds before deletion
  const templateIds = getTemplateIdsFromActions(workflow.actions);
  
  await Workflow.findByIdAndDelete(id);
  
  // Update counts for templates that were referenced
  if (templateIds.length > 0) {
    updateTemplateUsageCounts(templateIds);
  }
  
  res.status(200).json({
    success: true,
    message: 'Workflow deleted successfully'
  });
});

/**
 * @desc    Activate a workflow
 * @route   POST /api/workflows/:id/activate
 * @access  Private
 */
const activateWorkflow = asyncHandler(async (req, res) => {
  const { id } = req.params;

  console.log(`[Workflow] POST /${id}/activate`);

  const workflow = await findWorkflowWithAccess(id, req.body.user);
  
  if (!workflow) {
    res.status(404);
    throw new Error('Workflow not found');
  }
  
  const updated = await Workflow.findByIdAndUpdate(
    id,
    {
      isActive: true,
      isDraft: false,
      publishedVersion: workflow.version,
      lastPublishedAt: new Date()
    },
    { new: true }
  );
  
  // Update template usage counts (now active, so counts increase)
  const templateIds = getTemplateIdsFromActions(updated.actions);
  if (templateIds.length > 0) {
    updateTemplateUsageCounts(templateIds);
  }
  
  res.status(200).json({
    success: true,
    data: updated
  });
});

/**
 * @desc    Deactivate a workflow
 * @route   POST /api/workflows/:id/deactivate
 * @access  Private
 */
const deactivateWorkflow = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const workflow = await findWorkflowWithAccess(id, req.body.user);
  
  if (!workflow) {
    res.status(404);
    throw new Error('Workflow not found');
  }
  
  const updated = await Workflow.findByIdAndUpdate(
    id,
    { isActive: false },
    { new: true }
  );
  
  // Update template usage counts (now inactive, so counts decrease)
  const templateIds = getTemplateIdsFromActions(updated.actions);
  if (templateIds.length > 0) {
    updateTemplateUsageCounts(templateIds);
  }
  
  res.status(200).json({
    success: true,
    data: updated
  });
});

/**
 * @desc    Clone a workflow
 * @route   POST /api/workflows/:id/clone
 * @access  Private
 */
const cloneWorkflow = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const workflow = await findWorkflowWithAccess(id, req.body.user);
  
  if (!workflow) {
    res.status(404);
    throw new Error('Workflow not found');
  }
  
  const workflowObj = workflow.toObject();
  delete workflowObj._id;
  delete workflowObj.createdAt;
  delete workflowObj.updatedAt;
  
  const cloned = await Workflow.create({
    ...workflowObj,
    name: `${workflow.name} (Copy)`,
    isActive: false,
    isDraft: true,
    clonedFrom: workflow._id,
    stats: {
      totalTriggers: 0,
      successfulExecutions: 0,
      failedExecutions: 0
    },
    createdBy: workflow.userId
  });
  
  res.status(201).json({
    success: true,
    data: cloned
  });
});

/**
 * @desc    Get workflow executions
 * @route   GET /api/workflows/:id/executions
 * @access  Private
 */
const getWorkflowExecutions = asyncHandler(async (req, res) => {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  const { id } = req.params;
  const { page = 1, limit = 20, status } = req.query;
  
  const query = { workflowId: id };
  
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    query.userId = activeUserId;
  } else if (role === 'agency_owner' && agencyId) {
    query.agencyId = agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    query.agencyId = activeAgencyId;
  } else {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    query.userId = user._id;
  }
  
  if (status) query.status = status;
  
  const skip = (parseInt(page) - 1) * parseInt(limit);
  
  const executions = await WorkflowExecution.find(query)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .populate('leadId', 'firstName lastName email phone');
  
  const total = await WorkflowExecution.countDocuments(query);
  
  res.status(200).json({
    success: true,
    data: executions,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      totalPages: Math.ceil(total / parseInt(limit))
    }
  });
});

/**
 * @desc    Test workflow with sample data
 * @route   POST /api/workflows/:id/test
 * @access  Private
 */
const testWorkflow = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { sampleLeadId } = req.body;
  
  const workflow = await findWorkflowWithAccess(id, req.body.user);
  
  if (!workflow) {
    res.status(404);
    throw new Error('Workflow not found');
  }
  
  const lead = await require('../models/leadModel').findById(sampleLeadId);
  
  if (!lead) {
    res.status(404);
    throw new Error('Sample lead not found');
  }
  
  const workflowOwner = await User.findById(workflow.userId);
  
  // Execute workflow in test mode (don't actually send messages)
  const context = {
    lead,
    user: workflowOwner,
    triggerData: { test: true }
  };
  
  const conditionsPassed = workflowService.evaluateConditions(workflow, context);
  
  res.status(200).json({
    success: true,
    conditionsPassed,
    message: conditionsPassed ? 'Workflow would execute for this lead' : 'Conditions not met for this lead'
  });
});

/**
 * @desc    Test a webhook config by firing the actual HTTP request
 * @route   POST /api/workflows/test-webhook
 * @access  Private
 */
const testWebhookConfig = asyncHandler(async (req, res) => {
  const { webhookConfig, leadId } = req.body;
  const { agencyId, activeAgencyId, activeUserId } = req.body.user;

  if (!webhookConfig?.url) {
    res.status(400);
    throw new Error('Webhook URL is required');
  }

  const { resolveTemplate } = require('../services/variableResolver');
  const Lead = require('../models/leadModel');

  // Build context — real lead or sample
  let leadData = {
    _id: 'sample_lead_id',
    firstName: 'John', lastName: 'Doe',
    email: 'john.doe@example.com', phone: '+1234567890',
    leadStage: 'assigned', finalOutcome: 'interested',
    currentStatus: 'active',
  };

  if (leadId) {
    const effectiveAgencyId = activeAgencyId || agencyId;
    const realLead = await Lead.findOne({ _id: leadId, agencyId: effectiveAgencyId }).lean();
    if (realLead) leadData = realLead;
  }

  // Sample call context so variables like {{context.callId}} resolve in tests
  const sampleCallContext = {
    callId: 'sample_call_abc123',
    callDuration: 142,
    callStatus: 'ended',
    aiOutcome: 'interested',
    displayName: 'Interested',
    bantScore: 75,
    nextAction: 'follow_up',
    nextActionTime: new Date(Date.now() + 86400000).toISOString(),
    structuredData: {
      call_later_datetime: new Date(Date.now() + 86400000).toISOString(),
      call_later_time_expression: 'tomorrow at 10am',
      call_later_time: 86400,
    },
    callStats: {
      summary: 'Customer expressed interest in the product and requested a follow-up call.',
      transcript: 'Agent: Hello... Customer: Yes I am interested...',
      recordingUrl: null,
      endedReason: 'customer-ended-call',
      startedAt: new Date(Date.now() - 142000).toISOString(),
      endedAt: new Date().toISOString(),
      successEvaluation: 'true',
    },
  };

  const context = { lead: leadData, user: {}, context: sampleCallContext };

  // Resolve body template variables
  const { url, method = 'POST', headers = {}, body, authentication } = webhookConfig;
  let resolvedBody = body;

  try {
    if (typeof body === 'string') {
      resolvedBody = resolveTemplate(body, context);
    } else if (body && typeof body === 'object') {
      const bodyStr = JSON.stringify(body);
      const resolved = resolveTemplate(bodyStr, context);
      try { resolvedBody = JSON.parse(resolved); } catch { resolvedBody = resolved; }
    }
  } catch (e) {
    resolvedBody = body;
  }

  // Build headers
  const reqHeaders = { 'Content-Type': 'application/json', ...headers };
  if (authentication?.type === 'bearer' && authentication.credentials?.token) {
    reqHeaders['Authorization'] = `Bearer ${authentication.credentials.token}`;
  } else if (authentication?.type === 'basic') {
    const { username = '', password = '' } = authentication.credentials || {};
    reqHeaders['Authorization'] = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  } else if (authentication?.type === 'api_key') {
    const { headerName, key } = authentication.credentials || {};
    if (headerName && key) reqHeaders[headerName] = key;
  }

  const startTime = Date.now();
  try {
    const fetchOptions = {
      method: method.toUpperCase(),
      headers: reqHeaders,
    };
    if (method.toUpperCase() !== 'GET') {
      fetchOptions.body = JSON.stringify(resolvedBody);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    fetchOptions.signal = controller.signal;

    const response = await fetch(url, fetchOptions);
    clearTimeout(timeoutId);

    const responseText = await response.text();
    let responseData;
    try { responseData = JSON.parse(responseText); } catch { responseData = responseText; }

    res.json({
      success: response.ok,
      statusCode: response.status,
      statusText: response.statusText,
      durationMs: Date.now() - startTime,
      resolvedBody,
      response: typeof responseData === 'string' ? responseData.slice(0, 2000) : responseData,
      usedSampleData: !leadId,
    });
  } catch (err) {
    res.json({
      success: false,
      error: err.name === 'AbortError' ? 'Request timed out (15s)' : err.message,
      durationMs: Date.now() - startTime,
      resolvedBody,
      usedSampleData: !leadId,
    });
  }
});

module.exports = {
  getWorkflows,
  getWorkflow,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
  activateWorkflow,
  deactivateWorkflow,
  cloneWorkflow,
  getWorkflowExecutions,
  testWorkflow,
  testWebhookConfig
};
