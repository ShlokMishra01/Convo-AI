/**
 * Workflow Service
 * Core workflow execution engine
 */

const Workflow = require('../models/workflowModel');
const WorkflowExecution = require('../models/workflowExecutionModel');
const Lead = require('../models/leadModel');
const User = require('../models/userModel');
const CalendarTemplate = require('../models/calendarTemplateModel');
const CommunicationProvider = require('../models/communicationProviderModel');
const { resolveTemplate, resolveVariableMapping, buildWhatsAppParams } = require('./variableResolver');
const communicationService = require('./communicationService');
const calendarService = require('./calendarService');


/**
 * Find workflows matching a trigger
 * @param {string} triggerType - Trigger type (call_outcome, lead_created, etc.)
 * @param {object} context - Trigger context (outcome, lead, user, etc.)
 * @returns {array} - Matching workflows
 */
async function findMatchingWorkflows(triggerType, context) {
  const { lead, userId, agencyId, categoryId } = context;
  
  const query = {
    isActive: true,
    'trigger.type': triggerType
  };

  // Support multitenancy: find workflows by userId or agencyId
  if (userId) {
    query.$or = [{ userId }, ...(agencyId ? [{ agencyId }] : [])];
  } else if (agencyId) {
    query.agencyId = agencyId;
  }

  // Scope to specific category if provided
  if (categoryId) {
    query.categoryId = categoryId;
  }
  
  // Add trigger-specific filters
  switch (triggerType) {
    case 'call_outcome':
      if (context.outcome) {
        // callOutcome is an array, so use $in to check if outcome exists in the array
        // Support both internalName (e.g., "not_interested") and displayName (e.g., "Not Interested") for backward compatibility
        query['trigger.callOutcome'] = { $in: [context.outcome] };
      }
      break;
      
    case 'lead_stage':
      // Use newStage from context (the stage being transitioned TO), fall back to current lead stage
      const targetStage = context.newStage || (lead && lead.leadStage);
      if (targetStage) {
        query['trigger.leadStage'] = targetStage;
      }
      break;
      
    case 'lead_created':
      if (lead && lead.leadSource) {
        query['trigger.leadSource'] = lead.leadSource;
      }
      break;
  }
  
  const workflows = await Workflow.find(query);
  
  // Filter by category if specified in workflow
  let filteredWorkflows = workflows.filter(workflow => {
    if (workflow.trigger.categories && workflow.trigger.categories.length > 0) {
      return workflow.trigger.categories.some(cat => 
        cat.toString() === categoryId?.toString()
      );
    }
    return true;
  });
  
  // For call_outcome triggers, also check if the outcome matches (handles both internalName and displayName)
  if (triggerType === 'call_outcome' && context.outcome) {
    filteredWorkflows = filteredWorkflows.filter(workflow => {
      if (!workflow.trigger.callOutcome || workflow.trigger.callOutcome.length === 0) {
        return false;
      }
      // Check if context.outcome matches any value in the callOutcome array
      // This handles both internalName (e.g., "not_interested") and displayName (e.g., "Not Interested")
      return workflow.trigger.callOutcome.some(storedOutcome => {
        // Normalize both values for comparison (case-insensitive, handle spaces/underscores)
        const normalize = (str) => str?.toLowerCase().replace(/\s+/g, '_').replace(/-/g, '_');
        return normalize(storedOutcome) === normalize(context.outcome);
      });
    });
  }
  
  return filteredWorkflows;
}

/**
 * Evaluate workflow conditions
 * @param {object} workflow - Workflow object
 * @param {object} context - Execution context
 * @returns {boolean} - True if conditions pass
 */
function evaluateConditions(workflow, context) {
  if (!workflow.conditions || workflow.conditions.length === 0) {
    return true;
  }

  const { lead, user } = context;

  // Group conditions into OR-separated groups, each group is AND-ed internally
  // e.g., [A AND B OR C AND D] → groups: [[A, B], [C, D]] → (A && B) || (C && D)
  const groups = [[]];
  for (const condition of workflow.conditions) {
    if (condition.logicOperator === 'OR' && groups[groups.length - 1].length > 0) {
      groups.push([]);
    }
    groups[groups.length - 1].push(condition);
  }

  // Each group: all conditions must pass (AND). Any group passing = true (OR between groups)
  return groups.some(group =>
    group.every(cond => evaluateCondition(cond, { lead, user }))
  );
}

/**
 * Evaluate a single condition
 * @param {object} condition - Condition object
 * @param {object} context - Context object
 * @returns {boolean} - Condition result
 */
function evaluateCondition(condition, context) {
  const { field, operator, value } = condition;
  
  // Get actual value from context
  const actualValue = getFieldValue(field, context);
  
  switch (operator) {
    case 'equals':
      return String(actualValue ?? '') === String(value ?? '');

    case 'not_equals':
      return String(actualValue ?? '') !== String(value ?? '');
      
    case 'contains':
      return String(actualValue).includes(String(value));
      
    case 'not_contains':
      return !String(actualValue).includes(String(value));
      
    case 'greater_than':
      return Number(actualValue) > Number(value);
      
    case 'less_than':
      return Number(actualValue) < Number(value);
      
    case 'is_empty':
      return !actualValue || actualValue === '';
      
    case 'is_not_empty':
      return !!actualValue && actualValue !== '';
      
    case 'in': {
      const inArr = Array.isArray(value) ? value : String(value).split(',').map(v => v.trim());
      return inArr.includes(String(actualValue));
    }
      
    case 'not_in': {
      const notInArr = Array.isArray(value) ? value : String(value).split(',').map(v => v.trim());
      return !notInArr.includes(String(actualValue));
    }
      
    default:
      return false;
  }
}

/**
 * Get field value from context
 * @param {string} field - Field path (e.g., 'lead.email' or just 'email')
 * @param {object} context - Context object { lead, user }
 * @returns {*} - Field value
 */
function getFieldValue(field, context) {
  if (!field) return undefined;
  
  // If field has a dot prefix (e.g., 'lead.email'), traverse from context root
  if (field.includes('.')) {
    const parts = field.split('.');
    let value = context;
    for (const part of parts) {
      value = value?.[part];
    }
    return value;
  }
  
  // Flat field name (e.g., 'email', 'firstName') — look in lead first, then user
  if (context.lead && context.lead[field] !== undefined) {
    return context.lead[field];
  }
  if (context.user && context.user[field] !== undefined) {
    return context.user[field];
  }
  
  return undefined;
}

/**
 * Execute a workflow
 * @param {object} workflow - Workflow object
 * @param {object} context - Execution context
 * @returns {object} - Execution result
 */
async function executeWorkflow(workflow, context) {
  const { lead, user, triggerData } = context;

  if (!lead || !user) {
    throw new Error('Invalid context: lead and user are required');
  }

  const settings = workflow.settings || {};

  // Check DND exclusion
  if (settings.excludeDnd && lead.leadStage === 'DND') {
    console.log(`[Workflow] Skipping workflow ${workflow.name} — lead is DND`);
    return { success: true, message: 'Skipped: lead is DND' };
  }

  // Check business hours (simple: 9 AM - 6 PM in configured timezone)
  if (settings.businessHoursOnly) {
    const tz = settings.timezone || 'Asia/Kolkata';
    const now = new Date();
    const hour = parseInt(now.toLocaleString('en-US', { timeZone: tz, hour: 'numeric', hour12: false }));
    if (hour < 9 || hour >= 18) {
      console.log(`[Workflow] Skipping workflow ${workflow.name} — outside business hours (hour: ${hour}, tz: ${tz})`);
      return { success: true, message: 'Skipped: outside business hours' };
    }
  }

  // Check max executions per lead
  if (settings.maxExecutionsPerLead > 0) {
    const count = await WorkflowExecution.countDocuments({
      workflowId: workflow._id,
      leadId: lead._id,
      status: { $in: ['completed', 'running'] }
    });
    if (count >= settings.maxExecutionsPerLead) {
      console.log(`[Workflow] Skipping workflow ${workflow.name} — lead hit max executions (${count}/${settings.maxExecutionsPerLead})`);
      return { success: true, message: 'Skipped: max executions per lead reached' };
    }
  }

  // Check cooldown period (seconds since last execution for this lead)
  if (settings.cooldownPeriod > 0) {
    const lastExec = await WorkflowExecution.findOne({
      workflowId: workflow._id,
      leadId: lead._id,
      status: 'completed'
    }).sort({ completedAt: -1 }).select('completedAt').lean();

    if (lastExec?.completedAt) {
      const elapsed = (Date.now() - new Date(lastExec.completedAt).getTime()) / 1000;
      if (elapsed < settings.cooldownPeriod) {
        console.log(`[Workflow] Skipping workflow ${workflow.name} — cooldown active (${Math.round(elapsed)}s / ${settings.cooldownPeriod}s)`);
        return { success: true, message: 'Skipped: cooldown period active' };
      }
    }
  }

    // Create execution record
    let execution;
    try {
      execution = await WorkflowExecution.create({
        agencyId: workflow.agencyId,
        userId: workflow.userId,
        workflowId: workflow._id,
        workflowName: workflow.name,
        leadId: lead._id,
        triggeredBy: workflow.trigger.type,
        triggerData,
        status: 'running',
        startedAt: new Date(),
        conditionsEvaluated: false,
        conditionsPassed: false
      });
      console.log(`[Workflow] Created execution record: ${execution._id} for workflow: ${workflow.name}`);
    } catch (execError) {
      console.error(`[Workflow] Failed to create execution record:`, execError);
      throw execError;
    }
  
  try {
    // Evaluate conditions
    const conditionsPassed = evaluateConditions(workflow, context);
    
    await WorkflowExecution.findByIdAndUpdate(execution._id, {
      conditionsEvaluated: true,
      conditionsPassed
    });
    
    console.log(`[Workflow] Conditions evaluated for workflow ${workflow.name}: ${conditionsPassed ? 'PASSED' : 'FAILED'}`);
    
    if (!conditionsPassed) {
      await WorkflowExecution.findByIdAndUpdate(execution._id, {
        status: 'completed',
        completedAt: new Date()
      });
      return { success: true, message: 'Conditions not met', executionId: execution._id };
    }
    
    // Execute actions in order - add workflow context for activity logging
    const sortedActions = workflow.actions.sort((a, b) => (a.order || 0) - (b.order || 0));
    const actionContext = {
      ...context,
      workflowName: workflow.name,
      triggerType: workflow.trigger.type,
      workflow: workflow, // Include full workflow object for fallback to canvasData
    };
    
    console.log(`[Workflow] Executing ${sortedActions.length} action(s) for workflow: ${workflow.name}`);
    
    let successCount = 0;
    let failureCount = 0;
    
    for (let i = 0; i < sortedActions.length; i++) {
      const action = sortedActions[i];
      try {
        console.log(`[Workflow] Executing action ${i + 1}/${sortedActions.length}: ${action.type} (order: ${action.order})`);
        await executeAction(action, actionContext, execution._id);
        successCount++;
      } catch (actionError) {
        console.error(`[Workflow] Action ${action.type} failed in workflow ${workflow.name}:`, {
          error: actionError.message,
          actionOrder: action.order
        });
        failureCount++;
        // Continue with next action even if one fails
        // The action execution already logs its own errors
      }
    }
    
    // Complete execution
    const completedAt = new Date();
    const executionTime = completedAt - execution.startedAt;
    
    await WorkflowExecution.findByIdAndUpdate(execution._id, {
      status: 'completed',
      completedAt,
      executionTime
    });
    
    // Update workflow stats
    await Workflow.findByIdAndUpdate(workflow._id, {
      $inc: {
        'stats.totalTriggers': 1,
        'stats.successfulExecutions': 1
      },
      'stats.lastTriggered': new Date()
    });
    
    console.log(`[Workflow] Successfully completed workflow: ${workflow.name} (execution: ${execution._id}, time: ${executionTime}ms)`);
    
    return { success: true, executionId: execution._id, executionTime };
    
  } catch (error) {
    console.error(`[Workflow] Workflow execution error for ${workflow.name}:`, {
      error: error.message,
      stack: error.stack,
      executionId: execution._id,
      leadId: lead._id?.toString()
    });
    
    try {
      await WorkflowExecution.findByIdAndUpdate(execution._id, {
        status: 'failed',
        completedAt: new Date(),
        error: error.message,
        errorStack: error.stack
      });
      
      await Workflow.findByIdAndUpdate(workflow._id, {
        $inc: {
          'stats.totalTriggers': 1,
          'stats.failedExecutions': 1
        }
      });
      
    } catch (updateError) {
      console.error(`[Workflow] Failed to update execution record after error:`, updateError);
    }
    
    return { success: false, error: error.message, executionId: execution._id };
  }
}

/**
 * Execute a single action
 * @param {object} action - Action object
 * @param {object} context - Execution context
 * @param {string} executionId - Execution ID
 * @returns {object} - Action result
 */
async function executeAction(action, context, executionId) {
  const { lead, user } = context;
  // Add executionId to context so communicationService can use it for activity logging
  context.workflowExecutionId = executionId;
  
  // Check if action should be executed (conditional execution)
  if (action.executeIf && action.executeIf.length > 0) {
    const shouldExecute = action.executeIf.every(cond => 
      evaluateCondition(cond, context)
    );
    
    if (!shouldExecute) {
      await WorkflowExecution.findByIdAndUpdate(executionId, {
        $push: {
          actions: {
            actionId: action._id,
            type: action.type,
            status: 'skipped'
          }
        }
      });
      return { success: true, skipped: true };
    }
  }
  
  // Ensure actionId is a proper ObjectId
  const mongoose = require('mongoose');
  const actionId = action._id ? (mongoose.Types.ObjectId.isValid(action._id) ? action._id : new mongoose.Types.ObjectId(action._id)) : null;
  
  const actionExecution = {
    actionId: actionId,
    type: action.type,
    status: 'running',
    startedAt: new Date()
  };
  
  // Retry logic
  const maxRetries = action.retryOnFailure ? (action.maxRetries || 3) : 0;
  const retryDelay = (action.retryDelay || 1) * 1000; // Convert seconds to ms
  let attempts = 0;
  let lastError = null;

  while (attempts <= maxRetries) {
    try {
      if (attempts > 0) {
        console.log(`[Workflow] Retry attempt ${attempts}/${maxRetries} for action ${action.type}`);
        await new Promise(resolve => setTimeout(resolve, retryDelay * attempts));
      }
      attempts++;
    let result;

    switch (action.type) {
      case 'send_email': {
        const emailResult = await communicationService.sendEmail({
          userId: user._id,
          providerId: action.providerId,
          to: action.emailConfig?.customEmail || lead.email,
          templateId: action.templateId,
          templateData: resolveVariableMapping(action.variableMapping, { lead, user, context }),
          cc: action.emailConfig?.cc || [],
          bcc: action.emailConfig?.bcc || [],
          replyTo: action.emailConfig?.replyTo,
          lead,
          user,
          workflowExecutionId: context.workflowExecutionId
        });
        result = { messageId: emailResult.messageId, sentTo: action.emailConfig?.customEmail || lead.email };
        break;
      }

      case 'send_sms': {
        const smsResult = await communicationService.sendSMS({
          userId: user._id,
          providerId: action.providerId,
          to: action.phoneConfig?.customPhone || lead.phone,
          message: resolveTemplate(action.message || '', { lead, user, context }),
          lead,
          workflowExecutionId: context.workflowExecutionId
        });
        result = { messageId: smsResult.messageId, sentTo: action.phoneConfig?.customPhone || lead.phone };
        break;
      }

      case 'send_whatsapp': {
        const waResult = await communicationService.sendWhatsApp({
          userId: user._id,
          providerId: action.providerId,
          templateId: action.templateId,
          to: action.phoneConfig?.customPhone || lead.phone,
          templateName: action.templateName,
          templateParams: action.templateParams || [],
          headerParams: action.headerParams || [],
          lead,
          user,
          workflowExecutionId: context.workflowExecutionId
        });
        result = { messageId: waResult.messageId, sentTo: action.phoneConfig?.customPhone || lead.phone };
        break;
      }

      case 'update_lead':
        result = await executeUpdateLead(action, context);
        break;

      case 'add_tag': {
        const tag = resolveTemplate(action.tagConfig?.tag || '', { lead, user, context });
        if (tag) {
          await Lead.findByIdAndUpdate(lead._id, { $addToSet: { tags: tag } });
        }
        result = { success: true, tag };
        break;
      }

      case 'remove_tag': {
        const rmTag = resolveTemplate(action.tagConfig?.tag || '', { lead, user, context });
        if (rmTag) {
          await Lead.findByIdAndUpdate(lead._id, { $pull: { tags: rmTag } });
        }
        result = { success: true, tag: rmTag };
        break;
      }

      case 'change_stage': {
        const stageUpdate = {};
        if (action.stageConfig?.stage) stageUpdate.leadStage = action.stageConfig.stage;
        if (action.stageConfig?.subStage) stageUpdate.subStage = action.stageConfig.subStage;
        if (Object.keys(stageUpdate).length > 0) {
          await Lead.findByIdAndUpdate(lead._id, stageUpdate);
        }
        result = { success: true, ...stageUpdate };
        break;
      }

      case 'add_note': {
        const noteText = resolveTemplate(action.noteConfig?.text || '', { lead, user, context });
        if (noteText) {
          await Lead.findByIdAndUpdate(lead._id, {
            $push: { notes: { text: noteText, createdAt: new Date(), createdBy: user._id, isSystem: true } }
          });
        }
        result = { success: true, note: noteText };
        break;
      }

      case 'if_else': {
        // Evaluate conditions, then execute thenActions or elseActions
        const branchConditions = action.ifElseConfig?.conditions || [];
        const passed = branchConditions.length === 0 || branchConditions.every(cond =>
          evaluateCondition(cond, { lead, user })
        );
        const branchActions = passed
          ? (action.ifElseConfig?.thenActions || [])
          : (action.ifElseConfig?.elseActions || []);

        for (let j = 0; j < branchActions.length; j++) {
          const branchAction = branchActions[j];
          try {
            await executeAction(branchAction, context, executionId);
          } catch (branchErr) {
            console.error(`[Workflow] Branch action ${branchAction.type} failed:`, branchErr.message);
          }
        }
        result = { success: true, branch: passed ? 'then' : 'else', actionsExecuted: branchActions.length };
        break;
      }

      case 'webhook':
        result = await executeWebhook(action, context);
        break;

      case 'wait': {
        // Actually wait for the configured duration
        const durationSeconds = action.waitConfig?.duration || action.delay || 0;
        if (durationSeconds > 0) {
          const maxWait = 300; // Cap at 5 minutes to avoid blocking the worker too long
          const waitMs = Math.min(durationSeconds, maxWait) * 1000;
          console.log(`[Workflow] Waiting ${Math.min(durationSeconds, maxWait)}s before next action`);
          await new Promise(resolve => setTimeout(resolve, waitMs));
        }
        result = { success: true, waitedSeconds: Math.min(action.waitConfig?.duration || 0, 300) };
        break;
      }

      case 'create_calendar_event':
        result = await executeCreateCalendarEvent(action, context);
        break;

      default:
        throw new Error(`Unknown action type: ${action.type}`);
    }
    
    // Success — record result and break out of retry loop
    actionExecution.status = 'completed';
    actionExecution.success = true;
    actionExecution.result = result;
    actionExecution.completedAt = new Date();
    actionExecution.executionTime = actionExecution.completedAt - actionExecution.startedAt;
    actionExecution.attempts = attempts;

    if (result.messageId) {
      actionExecution.messageId = result.messageId;
      actionExecution.sentTo = result.sentTo;
    }

    // Store providerId for calendar events (from calendarConfig)
    if (action.type === 'create_calendar_event' && action.calendarConfig?.providerId) {
      actionExecution.providerId = mongoose.Types.ObjectId.isValid(action.calendarConfig.providerId)
        ? action.calendarConfig.providerId
        : new mongoose.Types.ObjectId(action.calendarConfig.providerId);
    }

    // Ensure providerId and templateId are proper ObjectIds if they exist
    if (action.providerId) {
      actionExecution.providerId = mongoose.Types.ObjectId.isValid(action.providerId)
        ? action.providerId
        : new mongoose.Types.ObjectId(action.providerId);
    }
    if (action.templateId) {
      actionExecution.templateId = mongoose.Types.ObjectId.isValid(action.templateId)
        ? action.templateId
        : new mongoose.Types.ObjectId(action.templateId);
    }

    lastError = null;
    break; // Success — exit retry loop

    } catch (error) {
      lastError = error;
      console.error(`Action execution error (attempt ${attempts}/${maxRetries + 1}):`, error.message);

      // If no more retries, record the failure
      if (attempts > maxRetries) {
        actionExecution.status = 'failed';
        actionExecution.success = false;
        actionExecution.error = error.message || String(error);
        actionExecution.completedAt = new Date();
        actionExecution.attempts = attempts;
      }
    }
  } // end retry while loop
  
  // Update execution record - use native MongoDB to bypass Mongoose schema casting issues
  try {
    const cleanActionExecution = {
      actionId: actionExecution.actionId ? (mongoose.Types.ObjectId.isValid(actionExecution.actionId) ? actionExecution.actionId : new mongoose.Types.ObjectId(actionExecution.actionId)) : null,
      type: actionExecution.type,
      status: actionExecution.status,
      startedAt: actionExecution.startedAt instanceof Date ? actionExecution.startedAt : new Date(actionExecution.startedAt),
      completedAt: actionExecution.completedAt instanceof Date ? actionExecution.completedAt : (actionExecution.completedAt ? new Date(actionExecution.completedAt) : new Date()),
      executionTime: actionExecution.executionTime,
      success: actionExecution.success,
      result: actionExecution.result,
      messageId: actionExecution.messageId,
      sentTo: actionExecution.sentTo,
    };
    if (actionExecution.error) cleanActionExecution.error = actionExecution.error;
    if (actionExecution.providerId) {
      cleanActionExecution.providerId = mongoose.Types.ObjectId.isValid(actionExecution.providerId)
        ? actionExecution.providerId
        : new mongoose.Types.ObjectId(actionExecution.providerId);
    }
    if (actionExecution.templateId) {
      cleanActionExecution.templateId = mongoose.Types.ObjectId.isValid(actionExecution.templateId)
        ? actionExecution.templateId
        : new mongoose.Types.ObjectId(actionExecution.templateId);
    }
    await WorkflowExecution.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(executionId) },
      { $push: { actions: cleanActionExecution } }
    );
  } catch (updateError) {
    console.error('[Workflow] Failed to update execution record with action result:', updateError);
    // Don't throw - we don't want to break the workflow execution
  }
  
  return actionExecution;
}



/**
 * Execute update lead action
 */
async function executeUpdateLead(action, context) {
  const { lead, user } = context;

  const { field, value, operation } = action.leadUpdate;

  // Resolve template variables in the value (e.g., "Called {{lead.firstName}}")
  const resolvedValue = typeof value === 'string' ? resolveTemplate(value, { lead, user, context }) : value;

  const update = {};

  switch (operation) {
    case 'set':
      update[field] = resolvedValue;
      break;

    case 'append':
      update.$push = { [field]: resolvedValue };
      break;

    case 'increment':
      update.$inc = { [field]: Number(resolvedValue) || 0 };
      break;
  }

  await Lead.findByIdAndUpdate(lead._id, update);

  return { success: true, field, operation, value: resolvedValue };
}

/**
 * Execute webhook action
 */
async function executeWebhook(action, context) {
  const { lead, user } = context;
  const fetchWithTimeout = require('../utils/fetchWithTimeout');

  const webhookConfig = action.webhookConfig;
  if (!webhookConfig || !webhookConfig.url) {
    throw new Error('Webhook action missing url configuration');
  }

  const { url, method = 'POST', headers = {}, body, authentication } = webhookConfig;

  // Resolve body variables safely
  let resolvedBody = null;
  if (body && method !== 'GET') {
    try {
      const bodyStr = typeof body === 'string' ? body : JSON.stringify(body);
      const resolved = resolveTemplate(bodyStr, { lead, user, context });
      resolvedBody = JSON.parse(resolved);
    } catch (e) {
      console.error('[Webhook] Failed to resolve/parse body:', e.message);
      resolvedBody = body; // Use original if resolution fails
    }
  }

  // Prepare headers
  const requestHeaders = { 'Content-Type': 'application/json', ...headers };

  if (authentication?.type === 'bearer' && authentication.credentials?.token) {
    requestHeaders['Authorization'] = `Bearer ${authentication.credentials.token}`;
  } else if (authentication?.type === 'basic' && authentication.credentials) {
    const { username, password } = authentication.credentials;
    requestHeaders['Authorization'] = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  } else if (authentication?.type === 'api_key' && authentication.credentials) {
    const { headerName = 'X-API-Key', key } = authentication.credentials;
    requestHeaders[headerName] = key;
  }

  const response = await fetchWithTimeout(url, {
    method,
    headers: requestHeaders,
    body: method !== 'GET' ? JSON.stringify(resolvedBody) : undefined
  }, 30000);

  let responseBody;
  try {
    responseBody = await response.text();
  } catch (_) {
    responseBody = null;
  }

  if (!response.ok) {
    throw new Error(`Webhook failed with HTTP ${response.status}: ${responseBody?.substring(0, 200) || response.statusText}`);
  }

  return {
    status: response.status,
    success: true,
    response: responseBody?.substring(0, 500)
  };
}

/**
 * Execute create calendar event action
 */
async function executeCreateCalendarEvent(action, context) {
  const { lead, user } = context;
  let cfg = action.calendarConfig || {};

  // Fallback: If templateId is missing but workflow has canvasData, try to get it from there
  // This handles workflows saved before templateId was properly included in actions
  if (!cfg.templateId && context.workflow?.canvasData?.nodes) {
    const actionNode = context.workflow.canvasData.nodes.find(
      n => n.type === 'action' && 
      n.data?.actionType === 'create_calendar_event' &&
      n.data?.calendarConfig?.templateId
    );
    if (actionNode?.data?.calendarConfig) {
      // Merge canvasData calendarConfig into action config (canvasData takes precedence for missing fields)
      cfg = {
        ...cfg,
        templateId: cfg.templateId || actionNode.data.calendarConfig.templateId,
        sendMeetingLink: cfg.sendMeetingLink !== undefined ? cfg.sendMeetingLink : (actionNode.data.calendarConfig.sendMeetingLink !== undefined ? actionNode.data.calendarConfig.sendMeetingLink : cfg.sendMeetingLink),
        isInternalBooking: cfg.isInternalBooking !== undefined ? cfg.isInternalBooking : (actionNode.data.calendarConfig.isInternalBooking !== undefined ? actionNode.data.calendarConfig.isInternalBooking : cfg.isInternalBooking),
        title: cfg.title || actionNode.data.calendarConfig.title,
        description: cfg.description || actionNode.data.calendarConfig.description,
        startTime: cfg.startTime || actionNode.data.calendarConfig.startTime,
        durationMinutes: cfg.durationMinutes || actionNode.data.calendarConfig.durationMinutes,
        attendeeEmail: cfg.attendeeEmail || actionNode.data.calendarConfig.attendeeEmail,
      };
      console.log('[Workflow] Enriched calendarConfig from canvasData:', { templateId: cfg.templateId, sendMeetingLink: cfg.sendMeetingLink, isInternalBooking: cfg.isInternalBooking });
    }
  }

  if (!cfg.providerId) {
    throw new Error('Calendar provider is required for create_calendar_event action');
  }

  // Load template if templateId is provided
  let template = null;
  if (cfg.templateId) {
    template = await CalendarTemplate.findOne({
      _id: cfg.templateId,
      isActive: true
    });

    if (!template) {
      throw new Error(`Calendar template ${cfg.templateId} not found or inactive`);
    }

    // Increment usage counter
    template.usedInWorkflows = (template.usedInWorkflows || 0) + 1;
    template.lastUsedAt = new Date();
    await template.save();
  }

  // Get keyword from template or provider (template takes precedence)
  const provider = await CommunicationProvider.findById(cfg.providerId);
  const eventKeyword = template?.eventKeyword || provider?.bookingEventKeyword || '[BOOKING]';

  // Merge template config with action config (action config overrides template)
  const finalConfig = {
    providerId: cfg.providerId,
    title: cfg.title || template?.title || 'Meeting with {{lead.firstName}}',
    description: cfg.description || template?.eventDescription || '',
    startTime: cfg.startTime || template?.startTimeTemplate || `{{context.structuredData.${template?.startTimeField || 'call_later_datetime'}}}`,
    endTime: cfg.endTime,
    durationMinutes: cfg.durationMinutes || template?.durationMinutes || 60,
    attendeeEmail: cfg.attendeeEmail || template?.attendeeEmailSource || '{{lead.email}}',
    sendMeetingLink: cfg.sendMeetingLink !== undefined ? cfg.sendMeetingLink : (template?.sendMeetingLink !== undefined ? template.sendMeetingLink : true),
    isInternalBooking: cfg.isInternalBooking !== undefined ? cfg.isInternalBooking : (template?.isInternalBooking !== undefined ? template.isInternalBooking : false),
    eventKeyword: eventKeyword // Pass keyword to calendar service
  };

  // Log context for debugging
  console.log('[Workflow] Calendar event config:', {
    templateId: cfg.templateId,
    templateName: template?.templateName,
    startTime: finalConfig.startTime,
    sendMeetingLink: finalConfig.sendMeetingLink,
    isInternalBooking: finalConfig.isInternalBooking,
    hasStructuredData: !!context.context?.structuredData,
    structuredDataKeys: context.context?.structuredData ? Object.keys(context.context.structuredData) : []
  });

  const result = await calendarService.createEvent({
    userId: user._id,
    providerId: finalConfig.providerId,
    title: finalConfig.title,
    description: finalConfig.description,
    startTime: finalConfig.startTime,
    endTime: finalConfig.endTime,
    durationMinutes: finalConfig.durationMinutes,
    attendeeEmail: finalConfig.attendeeEmail,
    context: { lead, user, context: context.context },
    sendMeetingLink: finalConfig.sendMeetingLink,
    isInternalBooking: finalConfig.isInternalBooking,
    eventKeyword: finalConfig.eventKeyword
  });

  // Update lead's lastBookingDetails if event was created successfully
  if (result.eventId && result.resolvedStartTime) {
    try {
      const eventDateTime = new Date(result.resolvedStartTime);
      if (!isNaN(eventDateTime.getTime())) {
        const eventDate = new Date(eventDateTime.getFullYear(), eventDateTime.getMonth(), eventDateTime.getDate());
        
        // Get the outcome from context if available (for call_outcome triggers)
        const outcomeInternalName = context.triggerData?.outcome || context.outcome || null;
        
        lead.lastBookingDetails = {
          outcomeInternalName: outcomeInternalName,
          eventDate: eventDate,
          eventDateTime: eventDateTime,
          structuredData: context.context?.structuredData || {},
          callId: context.triggerData?.callId || null,
          eventId: result.eventId || null,
          calendarId: 'primary', // Default calendar, can be enhanced later
          providerId: finalConfig.providerId || null,
        };
        await lead.save();
        console.log(`[Workflow] Updated lead ${lead._id} lastBookingDetails with eventDateTime: ${eventDateTime.toISOString()}`);
      }
    } catch (err) {
      console.warn(`[Workflow] Failed to update lead lastBookingDetails:`, err.message);
    }
  }

  return {
    eventId: result.eventId,
    htmlLink: result.htmlLink,
    meetingLink: result.meetingLink || null,
    templateId: template?._id,
    templateName: template?.templateName,
    success: true
  };
}

/**
 * Trigger workflows for an event
 * @param {string} triggerType - Trigger type
 * @param {object} context - Trigger context
 * @returns {array} - Execution results
 */
async function triggerWorkflows(triggerType, context) {
  try {
    // Validate context
    if (!context.lead || !context.user) {
      console.warn(`[Workflow] Invalid context for trigger ${triggerType}: missing lead or user`);
      return [];
    }
    
    // Find matching workflows
    const workflows = await findMatchingWorkflows(triggerType, context);
    
    if (workflows.length === 0) {
      console.log(`[Workflow] No workflows found for trigger: ${triggerType}`, {
        leadId: context.lead._id?.toString(),
        userId: context.userId?.toString(),
        categoryId: context.categoryId?.toString()
      });
      return [];
    }
    
    console.log(`[Workflow] Found ${workflows.length} workflow(s) for trigger: ${triggerType}`, {
      workflowIds: workflows.map(w => w._id.toString()),
      leadId: context.lead._id?.toString(),
      userId: context.userId?.toString(),
      categoryId: context.categoryId?.toString()
    });
    
    // Execute each workflow independently (failures don't stop others)
    const results = [];
    for (const workflow of workflows) {
      try {
        console.log(`[Workflow] Executing workflow: ${workflow.name} (${workflow._id})`);
        const result = await executeWorkflow(workflow, context);
        results.push({ 
          workflowId: workflow._id, 
          workflowName: workflow.name,
          success: true,
          ...result 
        });
        console.log(`[Workflow] Successfully executed workflow: ${workflow.name} (${workflow._id})`);
      } catch (workflowError) {
        console.error(`[Workflow] Error executing workflow ${workflow.name} (${workflow._id}):`, {
          error: workflowError.message,
          stack: workflowError.stack,
          leadId: context.lead._id?.toString()
        });
        results.push({ 
          workflowId: workflow._id, 
          workflowName: workflow.name,
          success: false,
          error: workflowError.message 
        });
        // Continue with next workflow even if this one failed
      }
    }
    
    const successCount = results.filter(r => r.success).length;
    const failureCount = results.filter(r => !r.success).length;
    console.log(`[Workflow] Completed ${workflows.length} workflow(s): ${successCount} succeeded, ${failureCount} failed`);
    
    return results;
    
  } catch (error) {
    console.error('[Workflow] Error triggering workflows:', {
      error: error.message,
      stack: error.stack,
      triggerType,
      leadId: context.lead?._id?.toString(),
      userId: context.userId?.toString()
    });
    return [];
  }
}

module.exports = {
  findMatchingWorkflows,
  evaluateConditions,
  executeWorkflow,
  executeAction,
  triggerWorkflows
};
