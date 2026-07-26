const Lead = require("../models/leadModel.js");
const UnprocessedLead = require("../models/unprocessedLeadModel.js");
const ProcessedLead = require("../models/processedLeadModel.js");
const Category = require("../models/categoryModel.js");
const Configuration = require("../models/configurationModel.js");
const User = require("../models/userModel.js");
const Call = require("../models/callsModel.js");
const workflowService = require("../services/workflowService.js");
const { mapOutcome, getCategoryOutcomes } = require("../utils/outcomeMapper.js");
const activityService = require("../services/activityService.js");
const { recordCallAnalysed } = require("../utils/planLimits");
// Lazy load agenda to avoid circular dependency with queueService
const getAgenda = () => {
  const { agenda } = require("../services/queueService.js");
  return agenda;
};
const handleCallAnalysis = async (leadId, userId, outcome, status) => {
  console.log(
    "outcome in handleCallAnalysis for user: ",
    userId,
    " is: ",
    outcome,
    " and status is: ",
    status
  );
  try {
    const lead = await Lead.findById(leadId);
    if (!lead) {
      console.error(`Lead not found for ID: ${leadId}`);
      return false;
    }
    
    // Get userId from lead (not from parameter to avoid shadowing)
    const leadUserId = lead.user;
    const categoryId = lead.category;
    const cat = await Category.findById(categoryId);
    const user = await User.findById(leadUserId);
    if (!user) {
      console.error(`User not found for ID: ${leadUserId}`);
      return false;
    }
    const config = await Configuration.findOne({ user: leadUserId });
    
    // Get agencyId from lead or user
    const agencyId = lead.agencyId || user.agencyId;

    /*
     * Meter the analysed call against the workspace's monthly allowance.
     *
     * Recorded AFTER the analysis rather than before: by this point the OpenAI
     * cost is already spent, so refusing here would mean paying for the work and
     * throwing it away. The pre-dispatch check in the queue is what actually
     * prevents overage.
     */
    recordCallAnalysed(agencyId).catch((e) =>
      console.error("Could not record call usage:", e.message)
    );
    
    // Map AI outcome to custom outcome (if category has custom outcomes)
    let mappedOutcome = null;
    if (outcome && outcome.reason) {
      try {
        mappedOutcome = await mapOutcome(outcome.reason, categoryId, leadUserId, agencyId);
        console.log(`[OutcomeMapper] Mapped outcome:`, {
          aiOutcome: outcome.reason,
          internalName: mappedOutcome.internalName,
          displayName: mappedOutcome.displayName,
          isCustom: mappedOutcome.isCustom,
          behavior: mappedOutcome.behavior
        });
      } catch (mapError) {
        console.error(`[OutcomeMapper] Error mapping outcome:`, mapError);
        // Fallback to using AI outcome as-is
        mappedOutcome = {
          internalName: outcome.reason.toLowerCase().replace(/\s+/g, '-'),
          displayName: outcome.reason,
          isCustom: false,
          behavior: { marksAsCompleted: false, marksAsDND: false, requiresFollowUp: false }
        };
      }
    }
    
    // Safely parse nextActionTime to a valid Date when present
    let safeNextActionTime = null;
    try {
      if (outcome && outcome.nextActionTime) {
        const parsedTime = new Date(outcome.nextActionTime);
        if (!isNaN(parsedTime.getTime())) {
          safeNextActionTime = parsedTime;
        }
      }
      if (
        !safeNextActionTime &&
        (status === "reschedule" || outcome?.nextAction === "reschedule")
      ) {
        safeNextActionTime = new Date(Date.now() + 30 * 60 * 1000);
      }
    } catch (e) {
      if (status === "reschedule" || outcome?.nextAction === "reschedule") {
        safeNextActionTime = new Date(Date.now() + 30 * 60 * 1000);
      }
    }
    // Add to call history
    const historyEntry = {
      callId: outcome.callId,
      timestamp: new Date(),
      status: status,
      outcome: outcome.result,
      duration: outcome.duration,
      nextAction: outcome.nextAction,
      callStats: outcome.callStats,
    };
    if (safeNextActionTime) {
      historyEntry.nextActionTime = safeNextActionTime;
    }
    lead.callHistory.push(historyEntry);
    await lead.save();
    const call = await Call.findOne({ callId: outcome.callId });
    if (call) {
      const callSummary = {
        callId: outcome.callId,
        timestamp: new Date(),
        status: status,
        outcome: outcome.result,
        duration: outcome.duration,
        nextAction: outcome.nextAction,
        callStats: outcome.callStats,
      };
      if (safeNextActionTime) {
        callSummary.nextActionTime = safeNextActionTime;
      }
      call.callSummary = callSummary;
      await call.save();
    }

    // Log call made activity - only if we have a valid callId
    if (outcome && outcome.callId) {
      try {
        // Determine call status - check outcome.status or status parameter
        const callStatus = outcome.status === "Connected" || status === "completed" || status === "reschedule" ? 'success' : 'failed';
        const callError = callStatus === 'failed' ? (outcome.status || status) : null;
        
        console.log("[handleCallAnalysis] Logging call activity:", {
          leadId: lead._id.toString(),
          callId: outcome.callId,
          duration: outcome.duration,
          outcome: outcome.reason || outcome.result,
          status: callStatus,
          outcomeStatus: outcome.status,
          analysisStatus: status
        });
        
        const callActivityResult = await activityService.logCall({
          leadId: lead._id,
          userId: leadUserId,
          agencyId: agencyId,
          duration: outcome.duration || 0,
          outcome: outcome.reason || outcome.result || 'Call completed',
          recordingUrl: outcome.callStats?.recordingUrl || null,
          transcript: outcome.callStats?.transcript || null,
          callId: outcome.callId,
          status: callStatus,
          error: callError
        });
        console.log("[handleCallAnalysis] Call activity logged successfully:", callActivityResult?._id || 'created');
      } catch (activityError) {
        console.error("[handleCallAnalysis] Error logging call activity:", activityError);
        console.error("[handleCallAnalysis] Activity error details:", {
          message: activityError.message,
          stack: activityError.stack,
          leadId: lead._id.toString(),
          userId: leadUserId.toString(),
          agencyId: agencyId?.toString(),
          callId: outcome.callId
        });
        // Don't fail the main flow if activity logging fails
      }
    } else {
      console.warn("[handleCallAnalysis] Skipping call activity log - missing callId:", {
        hasOutcome: !!outcome,
        hasCallId: !!(outcome && outcome.callId)
      });
    }
    
    // Update lead status based on outcome and behavior flags
    if (outcome.nextAction === "complete") {
      // Use mapped outcome if available, otherwise use AI outcome
      const finalOutcome = mappedOutcome || {
        internalName: outcome.reason?.toLowerCase().replace(/\s+/g, '-') || 'other',
        displayName: outcome.reason || 'Other',
        isCustom: false,
        behavior: { marksAsCompleted: true, marksAsDND: false, requiresFollowUp: false }
      };
      
      // Apply behavior flags from custom outcome
      if (finalOutcome.behavior.marksAsCompleted) {
        lead.queueStatus = "completed";
        lead.leadStage = "Completed";
        lead.subStage = "Completed";
      }
      
      if (finalOutcome.behavior.marksAsDND) {
        lead.isDnd = true;
      }
      
      // Handle requiresFollowUp flag
      if (finalOutcome.behavior.requiresFollowUp) {
        // If outcome requires follow-up but doesn't mark as completed, keep in queue
        if (!finalOutcome.behavior.marksAsCompleted) {
          lead.queueStatus = "pending";
          lead.leadStage = "Assigned"; // Keep in queue for follow-up
          lead.subStage = "Follow Up Required";
          
          // Schedule follow-up if nextActionTime is available
          if (safeNextActionTime) {
            lead.nextCallTime = safeNextActionTime;
            // Update UnprocessedLead for follow-up
            await UnprocessedLead.findOneAndUpdate(
              { leadId: lead._id },
              {
                status: "pending",
                nextAttemptTime: safeNextActionTime,
              },
              { upsert: true }
            );
          }
        } else {
          // If both marksAsCompleted and requiresFollowUp are true, mark as completed but note follow-up needed
          lead.subStage = "Completed - Follow Up Required";
        }
      }
      
      // Set finalOutcome using displayName from custom outcome
      lead.finalOutcome = finalOutcome.displayName;
      // Store internalName for workflow matching and reference
      lead.finalOutcomeInternalName = finalOutcome.internalName;
      lead.bantScore = outcome.bantScore ?? 0;

      // Set lastBookingDetails if outcome marks as completed and structuredData exists
      // Automatically detect date/datetime fields from structured data schema
      const structuredData = outcome.data || outcome.callStats?.structuredData;
      if (structuredData && finalOutcome.behavior.marksAsCompleted) {
        try {
          // Get structured data schema to find all date/datetime fields
          const StructuredDataSchema = require("../models/structuredDataSchemaModel");
          const Category = require("../models/categoryModel");
          const { getDefaultRescheduleTimeFields } = require("../utils/defaultStructuredDataFields");
          
          const category = await Category.findById(categoryId);
          let dateTimeFields = [];
          
          if (category?.structuredDataSchema) {
            const schema = await StructuredDataSchema.findById(category.structuredDataSchema);
            if (schema && !schema.useDefaultSchema && schema.fields) {
              // Get all date/datetime fields from schema
              dateTimeFields = schema.fields
                .filter(f => ['date', 'datetime'].includes(f.dataType))
                .map(f => f.fieldName);
            }
          }
          
          // If no custom fields found, use default reschedule time fields as fallback
          if (dateTimeFields.length === 0) {
            const defaultFields = getDefaultRescheduleTimeFields();
            dateTimeFields = defaultFields
              .filter(f => ['date', 'datetime'].includes(f.dataType))
              .map(f => f.fieldName);
          }
          
          // Also try common booking field names as fallback
          const commonBookingFields = ['meeting_datetime', 'appointment_datetime', 'reservation_datetime', 
                                       'booking_datetime', 'event_datetime', 'meeting_date', 'appointment_date', 
                                       'reservation_date', 'booking_date', 'event_date'];
          dateTimeFields = [...new Set([...dateTimeFields, ...commonBookingFields])];
          
          let eventDateTime = null;
          for (const field of dateTimeFields) {
            const val = structuredData[field];
            if (!val) continue;
            const d = new Date(val);
            if (!isNaN(d.getTime())) {
              eventDateTime = d;
              break;
            }
            // Try date + time combo (e.g. appointment_date + appointment_time)
            const timeField = field.replace("date", "time").replace("_date", "_time");
            const timeVal = structuredData[timeField];
            if (timeVal) {
              const combined = new Date(`${val}T${timeVal}`);
              if (!isNaN(combined.getTime())) {
                eventDateTime = combined;
                break;
              }
            }
          }
          if (eventDateTime) {
            lead.lastBookingDetails = {
              outcomeInternalName: finalOutcome.internalName,
              eventDate: new Date(eventDateTime.getFullYear(), eventDateTime.getMonth(), eventDateTime.getDate()),
              eventDateTime,
              structuredData,
              callId: outcome.callId,
            };
          }
        } catch (err) {
          console.warn("[handleCallAnalysis] Error setting lastBookingDetails:", err.message);
        }
      }
      
      await lead.save();
      
      // Only mark as processed if outcome marks as completed
      if (finalOutcome.behavior.marksAsCompleted) {
        await ProcessedLead.create({
          leadId: lead._id,
          userId: leadUserId,
          categoryId: categoryId,
          outcome: "completed",
          finalStatus: finalOutcome.displayName,
        });
        await UnprocessedLead.findOneAndDelete({ leadId: lead._id });
      }
    }
    if (outcome.nextAction === "reschedule") {
      // Map reschedule outcome if available
      let rescheduleOutcome = null;
      if (outcome.reason) {
        try {
          rescheduleOutcome = await mapOutcome(outcome.reason, categoryId, leadUserId, agencyId);
        } catch (error) {
          console.error(`[OutcomeMapper] Error mapping reschedule outcome:`, error);
        }
      }
      
      lead.queueStatus = "pending";
      lead.leadStage = "processing";
      // Use mapped outcome displayName as subStage, or fallback to reason
      lead.subStage = rescheduleOutcome?.displayName || outcome.reason || "Follow up";
      
      if (safeNextActionTime) {
        lead.nextCallTime = safeNextActionTime;
      }
      await lead.save(); // Save before triggering workflows
      
      // Trigger workflows for lead_stage change (reschedule) - ASYNC
      try {
        console.log(`[Workflow] Scheduling async workflow trigger for lead_stage: ${lead.leadStage} (reschedule)`, {
          leadId: lead._id,
          userId: user._id,
          agencyId: agencyId?.toString(),
          categoryId: categoryId?.toString(),
          leadStage: lead.leadStage,
          subStage: lead.subStage
        });
        
        // Schedule workflow execution asynchronously
        const agenda = getAgenda();
        await agenda.now("execute-workflow-trigger", {
          triggerType: 'lead_stage',
          context: {
            leadId: lead._id,
          userId: user._id,
          agencyId: agencyId,
          categoryId: categoryId,
          previousStage: 'processing', // Stage before reschedule
          newStage: lead.leadStage,
          context: {
            reschedule: true,
            nextCallTime: safeNextActionTime,
            reason: outcome.reason,
            subStage: lead.subStage,
            outcomeInternalName: rescheduleOutcome?.internalName || outcome.reason?.toLowerCase().replace(/\s+/g, '-')
            }
          }
        });
        
        console.log(`[Workflow] Successfully scheduled async workflow trigger for lead_stage: ${lead.leadStage}`);
      } catch (workflowError) {
        console.error('[Workflow] Error scheduling async workflow trigger for reschedule:', {
          error: workflowError.message,
          leadId: lead._id,
          leadStage: lead.leadStage
        });
      }
    }
    if (outcome.nextAction === "failed") {
      // Map failed outcome if available
      let failedOutcome = mappedOutcome;
      if (!failedOutcome && outcome.reason) {
        try {
          failedOutcome = await mapOutcome(outcome.reason, categoryId, leadUserId, agencyId);
        } catch (error) {
          console.error(`[OutcomeMapper] Error mapping failed outcome:`, error);
        }
      }
      
      lead.queueStatus = "failed";
      lead.leadStage = "Completed";
      lead.subStage = "Completed";
      lead.finalOutcome = failedOutcome?.displayName || outcome.reason || "Failed";
      lead.finalOutcomeInternalName = failedOutcome?.internalName || outcome.reason?.toLowerCase().replace(/\s+/g, '-') || 'failed';
      lead.bantScore = outcome.bantScore ?? 0;
      await lead.save();
    }

    // Trigger workflows based on call outcome (use mapped outcome's internalName) - ASYNC
    try {
      const outcomeForWorkflow = mappedOutcome?.internalName || outcome.reason;
      
      // Guard: Don't trigger workflows if outcome is undefined/null (e.g., retry/pending status)
      // Without this, undefined outcome causes MongoDB query to skip the callOutcome filter,
      // matching ALL active call_outcome workflows and firing every webhook.
      if (!outcomeForWorkflow) {
        console.warn('[Workflow] Skipping call_outcome workflow trigger — no outcome to match against', {
          leadId: lead._id?.toString(),
          hasMapping: !!mappedOutcome,
          outcomeReason: outcome.reason,
          outcomeNextAction: outcome.nextAction
        });
      } else {
      console.log(`[Workflow] Scheduling async workflow trigger for call_outcome: ${outcomeForWorkflow}`, {
        leadId: lead._id,
        userId: user._id,
        agencyId: agencyId?.toString(),
        categoryId: categoryId?.toString(),
        aiOutcome: outcome.reason,
        mappedOutcome: outcomeForWorkflow,
        isCustom: mappedOutcome?.isCustom || false
      });
      
      // Schedule workflow execution asynchronously
      const agenda = getAgenda();
      await agenda.now("execute-workflow-trigger", {
        triggerType: 'call_outcome',
        context: {
          leadId: lead._id,
        userId: user._id,
        agencyId: agencyId,
        categoryId: categoryId,
        outcome: outcomeForWorkflow, // Use mapped internalName for workflow matching
        context: {
          callId: outcome.callId,
          callDuration: outcome.duration,
          callStatus: status,
          bantScore: outcome.bantScore,
          nextActionTime: safeNextActionTime,
          nextAction: outcome.nextAction,
          callStats: outcome.callStats,
            structuredData: outcome.data || outcome.callStats?.structuredData,
          aiOutcome: outcome.reason,
          displayName: mappedOutcome?.displayName || outcome.reason,
          isCustom: mappedOutcome?.isCustom || false
          }
        }
      });
      
      console.log(`[Workflow] Successfully scheduled async workflow trigger for call_outcome: ${outcomeForWorkflow}`);
      } // end outcomeForWorkflow guard
    } catch (workflowError) {
      console.error('[Workflow] Error scheduling async workflow trigger:', {
        error: workflowError.message,
        stack: workflowError.stack,
        leadId: lead._id,
        outcome: outcome.reason
      });
      // Don't fail the main flow if workflow scheduling fails
    }

    // HubSpot push-back — queue if this lead came from HubSpot
    if (lead.leadSourceConnectionId && lead.leadSourceProvider === "hubspot") {
      try {
        const agenda = getAgenda();
        await agenda.now("hubspot-push-back", {
          leadId: lead._id.toString(),
          callData: {
            callId: outcome.callId,
            duration: outcome.duration,
            recordingUrl: outcome.recordingUrl,
            transcript: outcome.transcript,
            summary: outcome.summary,
            timestamp: new Date().toISOString(),
          },
          outcomeData: {
            outcome: outcome.reason,
            outcomeInternalName: mappedOutcome?.internalName || outcome.reason,
            structuredData: outcome.structuredData,
          },
        });
      } catch (pushErr) {
        console.error("[HubSpot Push] Error scheduling push-back:", pushErr.message);
      }
    }

    // Log call analysis completion activity - only if we have a valid callId
    if (outcome && outcome.callId) {
      try {
        console.log("[handleCallAnalysis] Logging analysis activity:", {
          leadId: lead._id.toString(),
          callId: outcome.callId,
          outcome: outcome.reason || outcome.result
        });
        
        const analysisActivityResult = await activityService.createActivity({
          leadId: lead._id,
          activityType: 'LEAD_UPDATED',
          userId: leadUserId,
          agencyId: agencyId,
          title: 'Call analysis completed',
          description: `Call analysis completed${outcome.reason ? ` - Outcome: ${outcome.reason}` : ''}${outcome.duration ? ` (Duration: ${outcome.duration}s)` : ''}`,
          metadata: {
            callId: outcome.callId,
            outcome: outcome.reason || outcome.result,
            duration: outcome.duration || 0,
            nextAction: outcome.nextAction,
            analysis: outcome.callStats?.analysis || outcome.analysis || null,
            structuredData: outcome.data || outcome.callStats?.structuredData || null
          },
          relatedEntityId: outcome.callId && /^[a-fA-F0-9]{24}$/.test(outcome.callId) ? outcome.callId : null,
          relatedEntityType: 'call',
          isSystemGenerated: true
        });
        console.log("[handleCallAnalysis] Analysis activity logged successfully:", analysisActivityResult?._id || 'created');
      } catch (analysisActivityError) {
        console.error("[handleCallAnalysis] Error logging analysis activity:", analysisActivityError);
        console.error("[handleCallAnalysis] Analysis activity error details:", {
          message: analysisActivityError.message,
          stack: analysisActivityError.stack,
          leadId: lead._id.toString(),
          userId: leadUserId.toString(),
          agencyId: agencyId?.toString(),
          callId: outcome.callId
        });
        // Don't fail the main flow if activity logging fails
      }
    } else {
      console.warn("[handleCallAnalysis] Skipping analysis activity log - missing callId:", {
        hasOutcome: !!outcome,
        hasCallId: !!(outcome && outcome.callId)
      });
    }
    
    return true;
  } catch (error) {
    const lead = await Lead.findById(leadId);
    await ProcessedLead.create({
      leadId: lead._id,
      userId: lead.user,
      categoryId: lead.category,
      outcome: "completed",
      finalStatus: "failed",
    });
    await UnprocessedLead.findOneAndDelete({ leadId: leadId });
    console.error("Error handling call outcome:", error);
    return false;
  }
};

module.exports = {
  handleCallAnalysis,
};
