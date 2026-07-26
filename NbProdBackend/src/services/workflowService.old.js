/**
 * Workflow Service
 * Core workflow execution engine
 */

const Workflow = require('../models/workflowModel');
const WorkflowExecution = require('../models/workflowExecutionModel');
const Lead = require('../models/leadModel');
const User = require('../models/userModel');
const { resolveTemplate, resolveVariableMapping, buildWhatsAppParams } = require('./variableResolver');
const communicationService = require('./communicationService');
const activityService = require('./activityService');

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
      if (lead && lead.leadStage) {
        // leadStage is an array, so use $in to check if leadStage exists in the array
        query['trigger.leadStage'] = { $in: [lead.leadStage] };
      }
      break;
      
    case 'lead_created':
      if (lead && lead.leadSource) {
        // leadSource is an array, so use $in to check if leadSource exists in the array
        query['trigger.leadSource'] = { $in: [lead.leadSource] };
      }
      break;
  }
  
  console.log(`[Workflow] Finding workflows for trigger: ${triggerType}`, {
    query: JSON.stringify(query, null, 2),
    hasLead: !!lead,
    leadStage: lead?.leadStage,
    userId: userId?.toString(),
    agencyId: agencyId?.toString(),
    categoryId: categoryId?.toString()
  });
  
  const workflows = await Workflow.find(query);
  
  console.log(`[Workflow] Found ${workflows.length} workflow(s) before filtering for trigger: ${triggerType}`);
  
  // Filter by category if specified in workflow
  let filteredWorkflows = workflows.filter(workflow => {
    if (workflow.trigger.categories && workflow.trigger.categories.length > 0) {
      return workflow.trigger.categories.some(cat => 
        cat.toString() === categoryId?.toString()
      );
    }
    return true;
  });
  
  console.log(`[Workflow] ${filteredWorkflows.length} workflow(s) after category filtering for trigger: ${triggerType}`);
  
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
  
  // For lead_stage triggers, also check if the stage matches
  if (triggerType === 'lead_stage' && lead && lead.leadStage) {
    filteredWorkflows = filteredWorkflows.filter(workflow => {
      if (!workflow.trigger.leadStage || workflow.trigger.leadStage.length === 0) {
        return false;
      }
      // Check if lead.leadStage matches any value in the leadStage array
      return workflow.trigger.leadStage.some(storedStage => {
        return storedStage === lead.leadStage;
      });
    });
  }
  
  // For lead_created triggers, also check if the leadSource matches
  if (triggerType === 'lead_created' && lead && lead.leadSource) {
    filteredWorkflows = filteredWorkflows.filter(workflow => {
      if (!workflow.trigger.leadSource || workflow.trigger.leadSource.length === 0) {
        return true; // If no leadSource filter, match all
      }
      // Check if lead.leadSource matches any value in the leadSource array
      return workflow.trigger.leadSource.some(storedSource => {
        return storedSource === lead.leadSource;
      });
    });
  }
  
  console.log(`[Workflow] Final result: ${filteredWorkflows.length} matching workflow(s) for trigger: ${triggerType}`, {
    workflowIds: filteredWorkflows.map(w => w._id.toString()),
    workflowNames: filteredWorkflows.map(w => w.name)
  });
  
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
  
  let result = true;
  
  for (const condition of workflow.conditions) {
    const conditionResult = evaluateCondition(condition, { lead, user });
    
    // logicOperator on condition[i] = how to combine condition[i] with accumulated result
    // (the UI stores logicOperator on the condition that comes AFTER the divider)
    const logic = condition.logicOperator || 'AND';
    
    if (logic === 'AND') {
      result = result && conditionResult;
    } else {
      result = result || conditionResult;
    }
    
    // Short-circuit evaluation for AND chains
    if (!result && logic === 'AND') {
      return false;
    }
  }
  
  return result;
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
      return actualValue == value;
      
    case 'not_equals':
      return actualValue != value;
      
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
      
      // Log workflow triggered activity
      try {
        await activityService.logWorkflowTriggered({
          leadId: lead._id,
          userId: workflow.userId,
          agencyId: workflow.agencyId,
          workflowName: workflow.name,
          workflowId: workflow._id,
          triggerType: workflow.trigger.type,
          workflowExecutionId: execution._id
        });
      } catch (activityError) {
        console.warn(`[Workflow] Failed to log workflow triggered activity:`, activityError.message);
      }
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
    
    // Execute actions in order
    const sortedActions = workflow.actions.sort((a, b) => (a.order || 0) - (b.order || 0));
    
    console.log(`[Workflow] Executing ${sortedActions.length} action(s) for workflow: ${workflow.name}`);
    
    let successCount = 0;
    let failureCount = 0;
    
    for (let i = 0; i < sortedActions.length; i++) {
      const action = sortedActions[i];
      try {
        console.log(`[Workflow] Executing action ${i + 1}/${sortedActions.length}: ${action.type} (order: ${action.order})`);
        await executeAction(action, context, execution._id);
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
    
    // Log workflow completed activity
    try {
      await activityService.logWorkflowCompleted({
        leadId: lead._id,
        userId: workflow.userId,
        agencyId: workflow.agencyId,
        workflowName: workflow.name,
        workflowId: workflow._id,
        workflowExecutionId: execution._id,
        actionCount: sortedActions.length,
        successCount,
        failureCount,
        status: 'success'
      });
    } catch (activityError) {
      console.warn(`[Workflow] Failed to log workflow completed activity:`, activityError.message);
    }
    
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
      
      // Log workflow failed activity
      try {
        await activityService.logWorkflowCompleted({
          leadId: lead._id,
          userId: workflow.userId,
          agencyId: workflow.agencyId,
          workflowName: workflow.name,
          workflowId: workflow._id,
          workflowExecutionId: execution._id,
          actionCount: workflow.actions?.length || 0,
          successCount: 0,
          failureCount: 1,
          status: 'failed',
          error: error.message
        });
      } catch (activityError) {
        console.warn(`[Workflow] Failed to log workflow failed activity:`, activityError.message);
      }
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
      // Fetch, update, and save to ensure proper schema validation
      const execution = await WorkflowExecution.findById(executionId);
      if (execution) {
        const skippedAction = {
          actionId: action._id instanceof mongoose.Types.ObjectId 
            ? action._id 
            : new mongoose.Types.ObjectId(action._id),
          type: String(action.type),
          status: 'skipped'
        };
        execution.actions.push(skippedAction);
        execution.markModified('actions');
        await execution.save();
      }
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
  
  try {
    let result;
    
    switch (action.type) {
      case 'send_email':
        result = await executeSendEmail(action, context);
        break;
        
      case 'send_sms':
        result = await executeSendSMS(action, context);
        break;
        
      case 'send_whatsapp':
        result = await executeSendWhatsApp(action, context);
        break;
        
      case 'update_lead':
        result = await executeUpdateLead(action, context);
        break;
        
      case 'webhook':
        result = await executeWebhook(action, context);
        break;
        
      case 'wait':
        result = await executeWait(action, context);
        break;
        
      default:
        throw new Error(`Unknown action type: ${action.type}`);
    }
    
    actionExecution.status = 'completed';
    actionExecution.success = true;
    actionExecution.result = result;
    actionExecution.completedAt = new Date();
    actionExecution.executionTime = actionExecution.completedAt - actionExecution.startedAt;
    
    if (result.messageId) {
      actionExecution.messageId = result.messageId;
      actionExecution.sentTo = result.sentTo;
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
    }
    
  } catch (error) {
    console.error('Action execution error:', error);
    
    actionExecution.status = 'failed';
    actionExecution.success = false;
    actionExecution.error = error.message || String(error);
    actionExecution.completedAt = new Date();
  }
  
  // Update execution record
  let cleanActionExecution;
  try {
    // Build clean object, only including defined values
    cleanActionExecution = {};
    
    // Required fields
    if (actionExecution.type) {
      cleanActionExecution.type = String(actionExecution.type);
    }
    if (actionExecution.status) {
      cleanActionExecution.status = String(actionExecution.status);
    }
    if (actionExecution.startedAt) {
      cleanActionExecution.startedAt = actionExecution.startedAt instanceof Date 
        ? actionExecution.startedAt 
        : new Date(actionExecution.startedAt);
    }
    if (actionExecution.success !== undefined) {
      cleanActionExecution.success = Boolean(actionExecution.success);
    }
    
    // Only add actionId if it's valid
    if (actionExecution.actionId && mongoose.Types.ObjectId.isValid(actionExecution.actionId)) {
      cleanActionExecution.actionId = actionExecution.actionId instanceof mongoose.Types.ObjectId 
        ? actionExecution.actionId 
        : new mongoose.Types.ObjectId(actionExecution.actionId);
    }
    
    // Only add completedAt if it exists
    if (actionExecution.completedAt) {
      cleanActionExecution.completedAt = actionExecution.completedAt instanceof Date 
        ? actionExecution.completedAt 
        : new Date(actionExecution.completedAt);
    }
    
    // Only add executionTime if it's defined and is a number
    if (actionExecution.executionTime !== undefined && actionExecution.executionTime !== null && typeof actionExecution.executionTime === 'number') {
      cleanActionExecution.executionTime = Number(actionExecution.executionTime);
    }
    
    // Add optional fields only if they exist
    if (actionExecution.result !== undefined && actionExecution.result !== null) {
      cleanActionExecution.result = actionExecution.result;
    }
    if (actionExecution.error) {
      cleanActionExecution.error = String(actionExecution.error);
    }
    if (actionExecution.messageId) {
      cleanActionExecution.messageId = String(actionExecution.messageId);
    }
    if (actionExecution.sentTo) {
      cleanActionExecution.sentTo = String(actionExecution.sentTo);
    }
    if (actionExecution.providerId && mongoose.Types.ObjectId.isValid(actionExecution.providerId)) {
      cleanActionExecution.providerId = actionExecution.providerId instanceof mongoose.Types.ObjectId 
        ? actionExecution.providerId 
        : new mongoose.Types.ObjectId(actionExecution.providerId);
    }
    if (actionExecution.templateId && mongoose.Types.ObjectId.isValid(actionExecution.templateId)) {
      cleanActionExecution.templateId = actionExecution.templateId instanceof mongoose.Types.ObjectId 
        ? actionExecution.templateId 
        : new mongoose.Types.ObjectId(actionExecution.templateId);
    }
    
    // Use findByIdAndUpdate with $push
    // Create a plain JavaScript object (not Mongoose document) to avoid casting issues
    const updateData = JSON.parse(JSON.stringify(cleanActionExecution));
    
    // Convert ObjectIds back from string representation (JSON.stringify converts them)
    if (updateData.actionId) {
      updateData.actionId = mongoose.Types.ObjectId.isValid(updateData.actionId) 
        ? new mongoose.Types.ObjectId(updateData.actionId) 
        : updateData.actionId;
    }
    if (updateData.providerId) {
      updateData.providerId = mongoose.Types.ObjectId.isValid(updateData.providerId) 
        ? new mongoose.Types.ObjectId(updateData.providerId) 
        : updateData.providerId;
    }
    if (updateData.templateId) {
      updateData.templateId = mongoose.Types.ObjectId.isValid(updateData.templateId) 
        ? new mongoose.Types.ObjectId(updateData.templateId) 
        : updateData.templateId;
    }
    
    // Convert dates back from ISO strings
    if (updateData.startedAt) {
      updateData.startedAt = new Date(updateData.startedAt);
    }
    if (updateData.completedAt) {
      updateData.completedAt = new Date(updateData.completedAt);
    }
    
    // Use $push with the plain object
    await WorkflowExecution.findByIdAndUpdate(
      executionId,
      { $push: { actions: updateData } }
    );
  } catch (updateError) {
    console.error('[Workflow] Failed to update execution record with action result:', updateError);
    // Log the actionExecution to see what we're trying to save
    console.error('[Workflow] Action execution object:', JSON.stringify(actionExecution, null, 2));
    if (cleanActionExecution) {
      console.error('[Workflow] Clean action execution object:', JSON.stringify(cleanActionExecution, null, 2));
    }
    // Don't throw - we don't want to break the workflow execution
  }
  
  return actionExecution;
}

/**
 * Execute send email action
 */
async function executeSendEmail(action, context) {
  const { lead, user } = context;
  
  // Resolve variables
  const resolvedVars = resolveVariableMapping(action.variableMapping, { lead, user, context });
  
  // Prepare email params
  // Pass lead and user so payloadBuilder can resolve campaignConfig mappings (subject, merge fields, etc.)
  const emailParams = {
    userId: user._id,
    providerId: action.providerId,
    to: action.emailConfig?.customEmail || lead.email,
    templateId: action.templateId,
    templateData: resolvedVars,
    cc: action.emailConfig?.cc || [],
    bcc: action.emailConfig?.bcc || [],
    replyTo: action.emailConfig?.replyTo,
    lead: lead, // Pass lead for payloadBuilder to resolve campaignConfig mappings
    user: user,  // Pass user for payloadBuilder to resolve campaignConfig mappings
    workflowExecutionId: context.workflowExecutionId // Pass workflowExecutionId for activity logging
  };
  
  console.log('[Workflow] executeSendEmail called:', {
    templateId: action.templateId,
    to: emailParams.to,
    hasLead: !!lead,
    leadFirstName: lead?.firstName,
    leadEmail: lead?.email
  });
  
  const result = await communicationService.sendEmail(emailParams);
  
  return {
    messageId: result.messageId,
    sentTo: emailParams.to
  };
}

/**
 * Execute send SMS action
 */
async function executeSendSMS(action, context) {
  const { lead, user } = context;
  
  // Resolve variables
  const resolvedVars = resolveVariableMapping(action.variableMapping, { lead, user, context });
  
  // Build message from template
  const message = resolveTemplate(action.message || '', { lead, user, context });
  
  const smsParams = {
    userId: user._id,
    providerId: action.providerId,
    to: action.phoneConfig?.customPhone || lead.phone,
    message,
    lead: lead, // Add lead for potential future activity logging
    workflowExecutionId: context.workflowExecutionId // Pass workflowExecutionId for activity logging
  };
  
  const result = await communicationService.sendSMS(smsParams);
  
  return {
    messageId: result.messageId,
    sentTo: smsParams.to
  };
}

/**
 * Execute send WhatsApp action
 */
async function executeSendWhatsApp(action, context) {
  const { lead, user } = context;
  
  // Always pass everything to communicationService.sendWhatsApp
  // It will use the payload builder if campaignConfig exists in the template
  // This ensures userName, templateParams, destination, etc. are all built correctly
  
  const whatsappParams = {
    userId: user._id,
    providerId: action.providerId,
    templateId: action.templateId,
    to: action.phoneConfig?.customPhone || lead.phone,
    templateName: action.templateName,
    templateParams: action.templateParams || [], // Fallback, but payload builder will override if campaignConfig exists
    headerParams: action.headerParams || [],
    lead: lead,
    user: user,
    workflowExecutionId: context.workflowExecutionId // Pass workflowExecutionId for activity logging
  };
  
  const result = await communicationService.sendWhatsApp(whatsappParams);
  
  return {
    messageId: result.messageId,
    sentTo: whatsappParams.to
  };
}

/**
 * Execute update lead action
 */
async function executeUpdateLead(action, context) {
  const { lead } = context;
  
  const { field, value, operation } = action.leadUpdate;
  
  const update = {};
  
  switch (operation) {
    case 'set':
      update[field] = value;
      break;
      
    case 'append':
      update.$push = { [field]: value };
      break;
      
    case 'increment':
      update.$inc = { [field]: value };
      break;
  }
  
  await Lead.findByIdAndUpdate(lead._id, update);
  
  return { success: true };
}

/**
 * Execute webhook action
 */
async function executeWebhook(action, context) {
  const { lead, user } = context;
  
  const { url, method, headers, body, authentication } = action.webhookConfig;
  
  // Resolve body variables
  const resolvedBody = JSON.parse(
    resolveTemplate(JSON.stringify(body), { lead, user, context })
  );
  
  // Prepare headers
  const requestHeaders = { ...headers };
  
  if (authentication?.type === 'bearer') {
    requestHeaders['Authorization'] = `Bearer ${authentication.credentials.token}`;
  }
  
  // Make request
  const response = await fetch(url, {
    method,
    headers: requestHeaders,
    body: method !== 'GET' ? JSON.stringify(resolvedBody) : undefined
  });
  
  return {
    status: response.status,
    success: response.ok
  };
}

/**
 * Execute wait action
 */
async function executeWait(action, context) {
  // Wait actions are handled by the queue system
  return { success: true };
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
