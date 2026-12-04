const Lead = require("../models/leadModel");
const Configuration = require("../models/configurationModel");
const User = require("../models/userModel");
const Category = require("../models/categoryModel");
const UnprocessedLead = require("../models/unprocessedLeadModel");
const ProcessedLead = require("../models/processedLeadModel");
const Call = require("../models/callsModel");
const Agency = require("../models/agencyModel");
const CategoryLeadSchemaConfig = require("../models/categoryLeadSchemaConfigModel");
const { getProvider, getProviderName } = require("./callingProviders");
const { handleCall, setAgenda } = require("./callHandler");
const Agenda = require("agenda");
const { shouldProcessLead } = require("../functions/shouldProcess");
const { calculateInitialDelay } = require("../functions/initialDelay");
const { callAnalysis } = require("./callHandler");
const { handleCallAnalysis } = require("../functions/handleCallAnalysis");
const { initializeDailyEmailCron } = require("../functions/sendEmail");
const nodemailer = require("nodemailer");
const { formatToE164WithCountry } = require("../utils/phoneFormatter");
const axios = require("axios");
const workflowService = require("./workflowService");
const { mapOutcome } = require("../utils/outcomeMapper");
const activityService = require("./activityService");
const { canAnalyseCall } = require("../utils/planLimits");
const autoDialEnabled = () => process.env.AUTO_DIAL_ENABLED === "true";

// Initialize Agenda
const agenda = new Agenda({
  db: {
    address: process.env.MONGODB_URI,
    collection: "Queue",
  },
});

// Set agenda instance in callHandler
setAgenda(agenda);

// Function to get greeting based on current time
// IMPORTANT: timeZone should come from user.localization.timezone
// This ensures greetings are based on the user's local time, not the server's timezone.
const getTimeGreeting = (date = new Date(), timeZone = "Asia/Kolkata") => {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hour12: false,
  }).format(date);

  const hours = Number.parseInt(hourStr, 10);

  // 9am to 11:59am - Good morning
  if (hours >= 9 && hours < 12) return "good morning";

  // 12pm to 5:59pm - Good afternoon
  if (hours >= 12 && hours < 18) return "good afternoon";

  // 6pm onwards or before 9am - Good evening
  return "good evening";
};

/**
 * Get field value from lead dynamically based on field name
 * @param {Object} lead - The lead document
 * @param {String} fieldName - The field name (supports dot notation)
 * @returns {*} - The field value or null
 */
const getLeadFieldValue = (lead, fieldName) => {
  if (!lead || !fieldName) return null;
  
  // Handle nested fields (e.g., customFields.property_type)
  if (fieldName.includes('.')) {
    const parts = fieldName.split('.');
    let value = lead;
    for (const part of parts) {
      value = value?.[part];
      if (value === null || value === undefined) return null;
    }
    return value;
  }
  
  // Direct field access
  return lead[fieldName] || null;
};

/**
 * Get display name for lead (for logging/display purposes)
 * @param {Object} lead - The lead document
 * @param {Object} category - The category document (optional, for schema lookup)
 * @returns {String} - Display name
 */
const getLeadDisplayName = async (lead, category = null) => {
  try {
    // Try to get firstName and lastName from lead
    const firstName = getLeadFieldValue(lead, 'firstName') || '';
    const lastName = getLeadFieldValue(lead, 'lastName') || '';
    
    if (firstName || lastName) {
      return `${firstName} ${lastName}`.trim();
    }
    
    // Fallback: try to get any name-like field from schema
    if (category && category.fieldSchema) {
      const schemaConfig = await CategoryLeadSchemaConfig.findById(category.fieldSchema);
      if (schemaConfig && schemaConfig.fieldConfigurations) {
        // Look for first text field that might be a name
        const nameField = schemaConfig.fieldConfigurations.find(
          f => f.fieldType === 'text' && (f.fieldName.toLowerCase().includes('name') || f.fieldName.toLowerCase().includes('first'))
        );
        if (nameField) {
          const nameValue = getLeadFieldValue(lead, nameField.fieldName);
          if (nameValue) return String(nameValue);
        }
      }
    }
    
    // Final fallback
    return 'Lead';
  } catch (error) {
    console.error('Error getting lead display name:', error);
    return 'Lead';
  }
};

/**
 * Build variable_values for Bolcho call from category field schema
 * @param {Object} lead - The lead document
 * @param {Object} category - The category document
 * @param {Object} user - The user document (for timezone)
 * @returns {Object} variable_values object for Bolcho
 */
const buildCallVariables = async (lead, category, user) => {
  const variableValues = {};
  
  // Get user's timezone for greeting (outside try block so it's available in catch)
  const userTimezone = user?.localization?.timezone || "Asia/Kolkata";
  
  try {
    // Get category field schema
    let fieldSchema = null;
    if (category && category.fieldSchema) {
      const schemaConfig = await CategoryLeadSchemaConfig.findById(category.fieldSchema);
      if (schemaConfig && !schemaConfig.useDefaultSchema && schemaConfig.fieldConfigurations) {
        fieldSchema = schemaConfig.fieldConfigurations;
      }
    }
    
    // Process each field in schema
    if (fieldSchema && fieldSchema.length > 0) {
      for (const field of fieldSchema) {
        // Only include fields marked as callVariable
        if (!field.callVariable) continue;
        
        const fieldName = field.fieldName;
        let value = null;
        
        // Handle special "greet" field type
        if (field.fieldType === "greet") {
          // Use custom value if provided, otherwise use time-based greeting
          if (field.customValue && field.customValue.trim()) {
            value = field.customValue;
          } else {
            value = getTimeGreeting(new Date(), userTimezone);
          }
        } else {
          // For other field types, use custom value if provided, otherwise use lead's field value
          if (field.customValue && field.customValue.trim()) {
            value = field.customValue;
          } else {
            // Get value from lead document dynamically
            value = getLeadFieldValue(lead, fieldName);
          }
        }
        
        // Only add to variable_values if value exists
        if (value !== null && value !== undefined && value !== "") {
          // Use fieldName as the key
          variableValues[fieldName] = String(value);
        }
      }
    }
    
    // Always include name and time if not already included (for backward compatibility)
    // Try to get name from schema first, then fallback to firstName
    if (!variableValues.name) {
      const firstName = getLeadFieldValue(lead, 'firstName');
      if (firstName) {
        variableValues.name = String(firstName);
      }
    }
    if (!variableValues.time) {
      variableValues.time = getTimeGreeting(new Date(), userTimezone);
    }
    
  } catch (error) {
    console.error("Error building call variables:", error);
    // Fallback to default values
    const firstName = getLeadFieldValue(lead, 'firstName');
    if (firstName) {
      variableValues.name = String(firstName);
    }
    variableValues.time = getTimeGreeting(new Date(), userTimezone);
  }
  
  return variableValues;
};

// Initialize the queue processor
const initializeQueueProcessor = async (retryCount = 0) => {
  try {
    console.log("Initializing queue processor...");

    agenda.start();

    agenda.on("ready", async function () {
      // Cancel existing recurring jobs to prevent duplicates with old schedules
      const canceled = await agenda.cancel({ name: "check-completed-calls", repeatInterval: { $exists: true } });
      if (canceled > 0) {
        console.log(`Cancelled ${canceled} existing check-completed-calls job(s) with old schedule`);
      }
      
      // Outbound calling is a legacy optional capability; it is disabled by default.
      if (autoDialEnabled()) {
        agenda.every("15 seconds", "process-next-lead");
        agenda.every("30 seconds", "check-completed-calls");
      } else {
        await agenda.cancel({ name: { $in: ["process-next-lead", "check-completed-calls"] } });
        console.log("Outbound calling is disabled (set AUTO_DIAL_ENABLED=true to opt in)");
      }
      // Schedule cleanup for orphaned handle-specific-call jobs
      agenda.every("20 minutes", "cleanup-orphaned-jobs");

      agenda.every("15 minutes", "check-errors");
      console.log("[Auto-Recovery] Stuck lead recovery scheduled (every 15 min, threshold 15 min)");

      // HubSpot token refresh — keep connected accounts alive
      agenda.every("20 minutes", "hubspot-token-refresh");

      // Restore any active HubSpot polling schedules
      restoreHubSpotPollingSchedules();

      // Facebook token expiry check — warn/disable when token nears expiry
      agenda.every("12 hours", "facebook-token-expiry-check");

      // Restore any active Facebook polling schedules
      restoreFacebookPollingSchedules();
    });
    initializeDailyEmailCron(agenda);
    // Add error handler for agenda
    agenda.on("error", async (err) => {
      console.error("Agenda error:", err);
      // Send email notification for agenda errors
      await sendErrorEmail({
        subject: "Agenda Error",
        message: `Agenda encountered an error: ${err.message}. Attempting to restart the processor.`,
        type: "error",
      });

      // Attempt to restart the processor
      restartQueueProcessor();
    });

    console.log("Queue processor initialized successfully");
  } catch (err) {
    console.error("Failed to initialize queue processor:", err);

    // Retry up to 3 times with exponential backoff
    if (retryCount < 3) {
      const delay = Math.pow(2, retryCount) * 1000; // 1s, 2s, 4s
      console.log(`Retrying queue processor initialization in ${delay}ms...`);
      setTimeout(() => initializeQueueProcessor(retryCount + 1), delay);
    } else {
      console.error("Failed to initialize queue processor after 3 retries");

      // Send email notification for queue processor initialization failure
      await sendErrorEmail({
        subject: "Queue Processor Initialization Failed",
        message:
          "Failed to initialize queue processor after 3 retries. Please check the system immediately.",
        type: "error",
      });
    }
  }
};
// Function to restart the queue processor
const restartQueueProcessor = async () => {
  try {
    console.log("Attempting to restart queue processor...");
    await agenda.stop();
    await initializeQueueProcessor();
  } catch (err) {
    console.error("Failed to restart queue processor:", err);
  }
};
// Add a health check function
const getQueueProcessorStatus = () => {
  return {
    isRunning: agenda.isRunning(),
    lastRun: agenda.lastRunAt,
    nextRun: agenda.nextRunAt,
    jobCount: agenda.jobs.length,
  };
};

// Define the job processor
/*
 * Claim ONE pending lead, atomically.
 *
 * Split out of the scheduled job so the job can claim a batch. The
 * findOneAndUpdate below is the concurrency primitive: it flips status to
 * "processing" as part of the match, so two concurrent claims can never take
 * the same lead. Exclusions are recomputed on every claim, which is what keeps
 * per-user maxConcurrentCalls honest as a batch fills up.
 */
async function claimNextLead() {
  {
    // console.log(job);

    // Count in-flight calls per user, then exclude only users who have hit
    // their configured maxConcurrentCalls (default 1).
    const processingCounts = await UnprocessedLead.aggregate([
      { $match: { status: "processing" } },
      { $group: { _id: "$userId", count: { $sum: 1 } } },
    ]);

    const processingUserIds = processingCounts.map((p) => p._id);
    const userConfigs = processingUserIds.length
      ? await Configuration.find({ user: { $in: processingUserIds } })
          .select("user maxConcurrentCalls")
          .lean()
      : [];
    const limitByUser = new Map(
      userConfigs.map((c) => [c.user.toString(), c.maxConcurrentCalls ?? 1])
    );
    const atLimitUserIds = processingCounts
      .filter((p) => p.count >= (limitByUser.get(p._id.toString()) ?? 1))
      .map((p) => p._id);

    // Get inactive users
    const nonActiveUsers = await User.find({ isActive: false });
    const nonActiveUserIds = nonActiveUsers.map((user) => user._id);

    // Get users from inactive agencies
    const inactiveAgencies = await Agency.find({ isActive: false });
    const inactiveAgencyIds = inactiveAgencies.map((agency) => agency._id);
    const usersFromInactiveAgencies = await User.find({
      agencyId: { $in: inactiveAgencyIds }
    });
    const usersFromInactiveAgencyIds = usersFromInactiveAgencies.map((user) => user._id);

    // Combine all excluded user IDs
    const excludedUserIds = [...atLimitUserIds, ...nonActiveUserIds, ...usersFromInactiveAgencyIds];

    return UnprocessedLead.findOneAndUpdate(
      {
        status: "pending",
        nextAttemptTime: { $lte: new Date() },
        userId: { $nin: excludedUserIds },
      },
      { status: "processing" },
      { sort: { nextAttemptTime: 1 } }
    );
  }
}

/** Place the call for one already-claimed lead. */
async function processClaimedLead(nextLead) {
    try {
      const lead = await Lead.findById(nextLead.leadId);
      const user = await User.findById(nextLead.userId);
      if (!lead || !user) {
        console.warn(`Lead or user not found, removing from queue: ${nextLead.leadId}`);
        await UnprocessedLead.findByIdAndDelete(nextLead._id);
        return;
      }

      // Check if user is active
      if (!user.isActive) {
        console.log(`User ${user.email} is inactive, skipping lead: ${nextLead.leadId}`);
        await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
          status: "pending",
        });
        return;
      }

      // Check if user's agency is active
      if (user.agencyId) {
        const agency = await Agency.findById(user.agencyId);
        if (agency && agency.isActive === false) {
          console.log(`Agency ${agency.name} is deactivated, skipping lead: ${nextLead.leadId}`);
          await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
            status: "pending",
          });
          return;
        }
      }

      /*
       * A prepaid-credit gate used to sit here, and it had to go.
       *
       * It came from the reseller model, where a super admin topped workspaces
       * up. Self-serve subscribers are created with `credits: 0` and there is
       * nothing in the product that ever adds to that balance — so this
       * refused the very first call of every new account, and worse, set
       * `isActive = false`, deactivating a paying customer on their way in.
       *
       * The monthly plan allowance immediately below is the real gate now. It
       * holds the lead and retries rather than disabling the account, which is
       * the correct failure mode for a subscription: you stop for the month,
       * you do not get locked out.
       *
       * Credits are still recorded per call in callHandler as cost telemetry,
       * and the fields stay on the models for the partner tier — but nothing
       * blocks on the balance any more.
       */

      /*
       * Monthly plan allowance. Checked BEFORE dialling, because every answered
       * call costs an AI analysis pass. Placing a call we cannot afford to
       * process would spend the customer's telephony money for nothing.
       *
       * The lead stays pending, so it resumes automatically next month or on
       * upgrade — nothing is lost.
       */
      const withinPlan = await canAnalyseCall(user.agencyId);
      if (!withinPlan) {
        console.log(`Monthly call allowance reached for workspace ${user.agencyId}, holding lead ${nextLead.leadId}`);
        lead.subStage = "Monthly call limit reached";
        await lead.save();
        await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
          status: "pending",
          nextAttemptTime: new Date(Date.now() + 60 * 60 * 1000), // re-check hourly
        });
        return;
      }

      const categoryData = await Category.findById(nextLead.categoryId);

      if (!categoryData) {
        console.error(`Category not found for lead: ${nextLead.leadId}`);
        await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
          status: "pending",
        });
        return;
      }

      const config = await Configuration.findOne({ user: nextLead.userId });

      if (!lead || !config) {
        console.error("Lead or configuration not found");
        await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
          status: "pending",
        });
        return;
      }
      
      // Track previous stage for workflow trigger
      const previousStage = lead.leadStage;
      lead.leadStage = "processing";
      await lead.save();
      
      // Log stage change activity
      if (previousStage !== "processing") {
        try {
          await activityService.logStageChange({
            leadId: lead._id,
            userId: nextLead.userId,
            agencyId: lead.agencyId || user.agencyId,
            fromStage: previousStage,
            toStage: "processing",
            reason: "Lead moved to processing queue",
            isSystemGenerated: true
          });
        } catch (activityError) {
          console.warn('[QueueService] Failed to log stage change activity:', activityError.message);
        }
      }
      
      // Trigger workflows for lead_stage change (if stage actually changed) - ASYNC
      if (previousStage !== "processing") {
        try {
          console.log(`[Workflow] Scheduling async workflow trigger for lead_stage: processing`, {
            leadId: lead._id,
            userId: nextLead.userId?.toString(),
            agencyId: lead.agencyId?.toString() || user.agencyId?.toString(),
            categoryId: nextLead.categoryId?.toString(),
            previousStage,
            newStage: "processing"
          });
          
          // Schedule workflow execution asynchronously
          await agenda.now("execute-workflow-trigger", {
            triggerType: 'lead_stage',
            context: {
              leadId: lead._id,
            userId: nextLead.userId,
            agencyId: lead.agencyId || user.agencyId,
            categoryId: nextLead.categoryId,
            previousStage: previousStage,
            newStage: "processing",
            context: {
              queueProcessing: true,
              nextAttemptTime: nextLead.nextAttemptTime
              }
            }
          });
          
          console.log(`[Workflow] Successfully scheduled async workflow trigger for lead_stage: processing`);
        } catch (workflowError) {
          console.error('[Workflow] Error scheduling async workflow trigger for lead_stage:', {
            error: workflowError.message,
            leadId: lead._id,
            leadStage: "processing"
          });
          // Don't fail queue processing if workflow scheduling fails
        }
      }

      const { assistantId, phoneNumberId } = categoryData;
      const token = process.env.VOLA_TOKEN;

      // Check DND
      if (lead.isDnd) {
        const phoneNumber = getLeadFieldValue(lead, 'phone') || 'unknown';
        console.log("Lead is in DND list:", phoneNumber);
        const previousStage = lead.leadStage;
        lead.leadStage = "DND";
        lead.bantScore = {};
        
        // Map DND outcome using outcome mapper
        let dndOutcome = null;
        try {
          dndOutcome = await mapOutcome("DND", nextLead.categoryId, nextLead.userId, lead.agencyId || user.agencyId);
        } catch (error) {
          console.error(`[OutcomeMapper] Error mapping DND outcome:`, error);
        }
        
        lead.finalOutcome = dndOutcome?.displayName || "DND";
        lead.finalOutcomeInternalName = dndOutcome?.internalName || "dnd";
        await lead.save();
        
        // Log stage change activity
        if (previousStage !== "DND") {
          try {
            await activityService.logStageChange({
              leadId: lead._id,
              userId: nextLead.userId,
              agencyId: lead.agencyId || user.agencyId,
              fromStage: previousStage,
              toStage: "DND",
              reason: "Lead marked as DND",
              isSystemGenerated: true
            });
          } catch (activityError) {
            console.warn('[QueueService] Failed to log stage change activity:', activityError.message);
          }
        }

        await ProcessedLead.create({
          leadId: lead._id,
          userId: nextLead.userId,
          categoryId: nextLead.categoryId,
          outcome: "DND",
          finalStatus: "failed",
        });
        await UnprocessedLead.findByIdAndDelete(nextLead._id);
        
        // Trigger workflows for lead_stage change to DND - ASYNC
        try {
          console.log(`[Workflow] Scheduling async workflow trigger for lead_stage: DND`, {
            leadId: lead._id,
            userId: nextLead.userId?.toString(),
            agencyId: lead.agencyId?.toString() || user.agencyId?.toString(),
            categoryId: nextLead.categoryId?.toString(),
            previousStage,
            newStage: "DND"
          });
          
          // Schedule workflow execution asynchronously
          await agenda.now("execute-workflow-trigger", {
            triggerType: 'lead_stage',
            context: {
              leadId: lead._id,
            userId: nextLead.userId,
            agencyId: lead.agencyId || user.agencyId,
            categoryId: nextLead.categoryId,
            previousStage: previousStage,
            newStage: "DND",
            context: {
              dnd: true,
              reason: "Lead marked as DND"
              }
            }
          });
          
          console.log(`[Workflow] Successfully scheduled async workflow trigger for lead_stage: DND`);
        } catch (workflowError) {
          console.error('[Workflow] Error scheduling async workflow trigger for lead_stage DND:', {
            error: workflowError.message,
            leadId: lead._id
          });
        }
        
        return;
      }

      const isEligible = await shouldProcessLead(lead, config);
      console.log("Lead eligibility:", isEligible);
      if (!isEligible.shouldProcess) {
        const phoneNumber = getLeadFieldValue(lead, 'phone') || 'unknown';
        console.log("Lead not eligible for processing:", phoneNumber);
        if (isEligible.nextAttemptTime !== null) {
          await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
            status: "pending",
            nextAttemptTime:
              isEligible.nextAttemptTime ||
              new Date(Date.now() + 24 * 60 * 60 * 1000),
          });
        }
        return;
      }
      lead.totalAttempts += 1;
      lead.lastAttemptTime = new Date();
      await lead.save();

      // Get phone number dynamically
      const phoneNumber = getLeadFieldValue(lead, 'phone');
      if (!phoneNumber) {
        console.error(`Phone number not found for lead: ${lead._id}`);
        await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
          status: "pending",
        });
        return;
      }
      
      // Get country dynamically (may not exist in all schemas)
      let country = getLeadFieldValue(lead, 'country');
      
      // Normalize country code if provided
      if (country) {
        const countryLower = String(country).toLowerCase();
        if (countryLower === "india") {
          country = "IN";
        } else if (
          countryLower === "united states" ||
          countryLower === "usa" ||
          countryLower === "us" ||
          countryLower === "united states of america" ||
          countryLower === "america" ||
          countryLower === "unitedstates"
        ) {
          country = "US";
        }
      } else {
        // Default to IN if country not found
        country = "IN";
      }

      const formattedPhoneNumber = formatToE164WithCountry(
        phoneNumber,
        country
      );
      
      // Get display name for logging
      const leadDisplayName = await getLeadDisplayName(lead, categoryData);
      console.log(
        "Processing lead:",
        leadDisplayName,
        "with phone number:",
        phoneNumber,
        "formatted to:",
        formattedPhoneNumber
      );
      try {
        // Build variable_values dynamically from category field schema
        const variableValues = await buildCallVariables(lead, categoryData, user);

        // Get agency for provider auth
        const leadAgencyId = lead.agencyId || user?.agencyId;
        if (!leadAgencyId) {
          throw new Error("Agency ID not found for lead");
        }
        const agency = await Agency.findById(leadAgencyId);
        if (!agency) {
          throw new Error(`Agency not found: ${leadAgencyId}`);
        }

        // Initiate call via configured provider (VAPI or Bolcho)
        const provider = getProvider();
        const response = await provider.initiateCall({
          formattedPhoneNumber,
          assistantId,
          phoneNumberId,
          variableValues,
          agency,
        });
        console.log(`[${getProviderName()}] Call response: `, response);

        const callAgencyId = leadAgencyId || null;

        await Call.create({
          token: process.env.VOLA_TOKEN,
          callId: response.id,
          userId: nextLead.userId,
          agencyId: callAgencyId,
          leadId: lead._id,
          assistantId: assistantId,
          customerNumber: phoneNumber,
          createdAt: response.createdAt,
          updatedAt: response.updatedAt,
          status: response.status,
          endedReason: response.endedReason || "initiated",
          cost: 0, // Will be calculated when call ends
          duration: 0, // Will be calculated when call ends
          picked: false,
        });
        console.log("Call initiated successfully for number:", phoneNumber);
      } catch (error) {
        console.error(
          `Error initiating call for number ${phoneNumber}:`,
          error
        );
        lead.totalAttempts--;
        lead.subStage = error.message;
        await lead.save();
        if (
          error.message.includes("rate limit") ||
          error.message.includes("busy")
        ) {
          await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
            status: "pending",
            nextAttemptTime: new Date(Date.now() + 5 * 60 * 1000), // Retry after 5 minutes
          });
        } else {
          await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
            status: "pending",
            nextAttemptTime: new Date(Date.now() + 5 * 60 * 1000),
          });
        }
      }
    } catch (error) {
      console.error("Error processing lead:", error);
      // Undo totalAttempts increment since no call was actually made
      try {
        const lead = await Lead.findById(nextLead.leadId);
        if (lead && lead.totalAttempts > 0) {
          lead.totalAttempts--;
          lead.subStage = error.message;
          await lead.save();
        }
      } catch (revertErr) {
        console.error("Failed to revert totalAttempts:", revertErr);
      }
      // Reset the lead status to pending if there was an error
      await sendErrorEmail({
        subject: "Call Initiation Failed",
        message: `Call Initiation Failed, because of ${error.message}`,
        type: "error",
      });
      await UnprocessedLead.findByIdAndUpdate(nextLead._id, {
        status: "pending",
        nextAttemptTime: new Date(Date.now() + 5 * 60 * 1000), // Retry after 5 minutes
      });
    }
}

/*
 * Dispatch a batch each tick.
 *
 * This job used to claim exactly ONE lead per run, and it runs every 15
 * seconds — capping the ENTIRE platform at 4 call initiations per minute
 * regardless of how many tenants existed or what maxConcurrentCalls was set to.
 * That setting only ever decided whether a user was ELIGIBLE for the single
 * slot; it never increased dispatch.
 *
 * Claims are sequential on purpose: each re-reads in-flight counts, so a user's
 * maxConcurrentCalls is respected as the batch fills. Only the calls themselves
 * run concurrently.
 */
const MAX_CALLS_PER_TICK = parseInt(process.env.MAX_CALLS_PER_TICK, 10) || 25;

agenda.define("process-next-lead", async (job) => {
  if (!autoDialEnabled()) return;
  try {
    const claimed = [];
    for (let i = 0; i < MAX_CALLS_PER_TICK; i++) {
      const lead = await claimNextLead();
      if (!lead) break; // nothing eligible right now
      claimed.push(lead);
    }

    if (claimed.length === 0) {
      console.log("No leads to process at this time");
      return;
    }

    console.log(`Dispatching ${claimed.length} lead(s) this tick`);
    // allSettled: one failing call must not abandon the rest of the batch.
    await Promise.allSettled(claimed.map((lead) => processClaimedLead(lead)));
  } catch (error) {
    console.error("Error in queue processor:", error);
    await sendErrorEmail({
      subject: "Queue Processor Error",
      message: `Queue Processor Error, because of ${error.message}`,
      type: "error",
    });
  }
});

agenda.define("process-conversation-agent", async (job) => {
  const { agencyId, userId, conversationId, retry } = job.attrs.data || {};
  if (!agencyId || !userId || !conversationId) throw new Error("Conversation processing job is missing its tenant or conversation identifier");
  const { processConversation } = require("./conversationAgentService");
  await processConversation({ agencyId, userId }, conversationId, { retry: Boolean(retry) });
});

agenda.define("check-completed-calls", async (job) => {
  if (!autoDialEnabled()) return;
  try {
    // Find calls that are still "in-progress"
    const activeCalls = await Call.find({
      processed: false,
      updatedAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) }, // Last 30 minutes
    });

    console.log(
      `[${getProviderName()}] Checking ${activeCalls.length} active calls for completion...`
    );

    const provider = getProvider();

    for (const call of activeCalls) {
      try {
        // Get agency for provider auth
        if (!call.agencyId) {
          console.error(`Call ${call.callId} has no agencyId, skipping...`);
          continue;
        }
        const agency = await Agency.findById(call.agencyId);
        if (!agency) {
          console.error(`Agency not found for ${call.agencyId}, skipping call ${call.callId}`);
          continue;
        }

        // Get call status from configured provider
        const callStats = await provider.getCallStatus(call.callId, agency);

        if (callStats.status === "ended") {
          // Guard: skip if provider returned null call_id (prevents matching wrong Call records)
          if (!callStats.id) {
            console.error(`Call ${call.callId}: Provider returned null call_id, skipping analysis`);
            continue;
          }
          console.log(`Call ${call.callId} completed, processing analysis...`);

          // Process the completed call
          const callAnalysisResult = await callAnalysis(
            call.leadId,
            callStats,
            call.token
          );

          // Handle different analysis results
          if (callAnalysisResult.status === "already_processed") {
            console.log(
              `Call ${call.callId} was already processed, updating status only`
            );
            await Call.findByIdAndUpdate(call._id, {
              status: "ended",
              updatedAt: new Date(),
            });
          } else if (callAnalysisResult.status === "error") {
            // Safe access: some error paths don't include outcome at all
            const errorReason = callAnalysisResult.outcome?.reason || callAnalysisResult.error || "Unknown error";
            const isRetriable = callAnalysisResult.outcome?.nextAction === "retry";
            
            if (isRetriable) {
              // callAnalysis already scheduled a retry (e.g., SIP error) — just update call status
              console.log(
                `Call ${call.callId} had a retriable error (${errorReason}), retry already scheduled`
              );
              await Call.findByIdAndUpdate(call._id, {
                status: "ended",
                endedReason: errorReason,
                updatedAt: new Date(),
              });
            } else {
              // Non-retriable error — send alert and mark as failed
              console.error(
                `Error processing call ${call.callId}:`,
                callAnalysisResult.error
              );
              await sendErrorEmail({
                subject: "Call Analysis Failed",
                message: `Call Analysis Failed for call ${call.callId}, because of ${errorReason}`,
                type: "error",
              });
              // Mark call as failed but don't delete it
              await Call.findByIdAndUpdate(call._id, {
                status: "failed",
                endedReason: callAnalysisResult.error || errorReason,
                updatedAt: new Date(),
              });
            }
            // @TODO: Stop calling queue if there is sip error
          } else if (callAnalysisResult.status === "pending") {
            // Call was not picked up (DNP/Busy) — callAnalysis already handled
            // retry scheduling (UnprocessedLead rescheduled, lead.subStage set).
            // Do NOT call handleCallAnalysis — instead, fire a targeted call_outcome
            // workflow with a specific "dnp"/"busy" outcome so users can automate
            // actions like "Send SMS: We tried reaching you".
            const dnpOutcome = callAnalysisResult.outcome?.status === "Customer Busy"
              ? "busy" : "dnp";
            console.log(
              `Call ${call.callId} not picked up (${dnpOutcome}), retry scheduled — triggering ${dnpOutcome} workflow`
            );
            await Call.findByIdAndUpdate(call._id, {
              status: "ended",
              updatedAt: new Date(),
            });

            // Fire call_outcome workflow for DNP/Busy
            // dnpOutcome is always a non-empty string ("dnp" or "busy"),
            // so findMatchingWorkflows will correctly filter — only matching workflows fire.
            try {
              const lead = await Lead.findById(call.leadId);
              if (lead) {
                await agenda.now("execute-workflow-trigger", {
                  triggerType: 'call_outcome',
                  context: {
                    leadId: lead._id,
                    userId: lead.user,
                    agencyId: lead.agencyId,
                    categoryId: lead.category,
                    outcome: dnpOutcome,
                    context: {
                      callId: call.callId,
                      callDuration: 0,
                      callStatus: "not_picked",
                      dnpOutcome: dnpOutcome,
                    }
                  }
                });
                console.log(`[Workflow] Scheduled ${dnpOutcome} workflow trigger for lead ${lead._id}`);
              }
            } catch (workflowErr) {
              console.error(`[Workflow] Error scheduling DNP workflow for call ${call.callId}:`, workflowErr.message);
              // Don't fail the main flow
            }
          } else {
            // Successful processing
            const lead = await Lead.findById(call.leadId);
            console.log("Running Call Analysis for lead: ", lead);
            if (lead) {
              await handleCallAnalysis(
                call.leadId,
                lead.user,
                callAnalysisResult.outcome,
                callAnalysisResult.status
              );
            }

            // Update call status in database
            await Call.findByIdAndUpdate(call._id, {
              status: "ended",
              updatedAt: new Date(),
            });
          }
        } else {
          // Call is still active, update the last checked time
          // await Call.findByIdAndUpdate(call._id, {
          // updatedAt: new Date()
          // });
        }
      } catch (error) {
        console.error(`Error checking call ${call.callId}:`, error);

        // Mark call as failed if it's been too long
        if (Date.now() - call.updatedAt.getTime() > 30 * 60 * 1000) {
          await Call.findByIdAndUpdate(call._id, {
            status: "failed",
            endedReason: "timeout",
          });
        }
      }
    }
  } catch (error) {
    console.error("Error in check-completed-calls job:", error);
    await sendErrorEmail({
      subject: "Check Completed Calls Error",
      message: `Check Completed Calls Error, because of ${error.message}`,
      type: "error",
    });
  }
});
agenda.define("handle-specific-call", async (job) => {
  try {
    console.log("JOB's data:", job.attrs.data);
    const { leadId, response, phoneNumber } = job.attrs.data;

    const lead = await Lead.findById(leadId);
    // Add validation to prevent processing jobs with empty/invalid data
    if (!leadId || !response || !phoneNumber) {
      console.error(
        "Invalid job data for handle-specific-call, skipping job:",
        {
          leadId: leadId || "missing",
          hasResponse: !!response,
          phoneNumber: phoneNumber || "missing",
        }
      );
      // Remove this job from the queue to prevent it from running again
      throw new Error(
        "Invalid job data for handle-specific-call, skipping job"
      );
    }

    console.log(`Handling specific call for lead: ${phoneNumber}`);

    const token = process.env.VOLA_TOKEN;
    if (!lead) {
      console.error(`Lead not found for ID: ${leadId}`);
      // Remove orphaned job
      await job.remove();
      return;
    }

    const callResult = await handleCall(leadId, response, token);
    // console.log('Call result:', callResult);

    const callAnalysisResult = await callAnalysis(leadId, callResult, token);
    // console.log('Call analysis result:', callAnalysisResult);

    // Skip further processing if call was already processed
    if (callAnalysisResult.status === "already_processed") {
      console.log(
        `Call for lead ${leadId} was already processed, skipping handleCallAnalysis`
      );
      await job.remove();
      return;
    }

    const finalResponse = await handleCallAnalysis(
      leadId,
      lead.user,
      callAnalysisResult.outcome,
      callAnalysisResult.status
    );
    console.log("Final response:", finalResponse);

    // Successfully processed, remove the job
    await job.remove();
  } catch (error) {
    const lead = await Lead.findById(leadId);
    console.error(
      `Error handling specific call for lead ${job.attrs.data?.leadId}:`,
      error
    );
    await ProcessedLead.create({
      leadId: lead._id,
      userId: lead.user,
      categoryId: lead.category,
      outcome: "failed",
      finalStatus: "failed",
    });
    await UnprocessedLead.findByIdAndDelete(job.attrs.data?.unprocessedLeadId);
    // Remove problematic job to prevent infinite retries
    await job.remove();
    throw error;
  }
});
// Define the cleanup job to run periodically
agenda.define("cleanup-orphaned-jobs", async (job) => {
  await cleanupOrphanedJobs();
});
agenda.define("check-errors", async (job) => {
  console.log("Checking for errors...");
  await checkErrors();
});

// Define Agenda job for async workflow execution
agenda.define("execute-workflow-trigger", async (job) => {
  try {
    const { triggerType, context } = job.attrs.data;
    
    console.log(`[Workflow Job] Processing workflow trigger: ${triggerType}`, {
      leadId: context.leadId?.toString(),
      userId: context.userId?.toString(),
      agencyId: context.agencyId?.toString(),
      categoryId: context.categoryId?.toString()
    });
    
    // Validate required data
    if (!triggerType || !context) {
      throw new Error(`Invalid job data: triggerType=${triggerType}, context=${!!context}`);
    }
    
    if (!context.leadId || !context.userId) {
      throw new Error(`Missing required context: leadId=${!!context.leadId}, userId=${!!context.userId}`);
    }
    
    // Re-fetch lead from database (it may have been updated since queueing)
    const lead = await Lead.findById(context.leadId);
    if (!lead) {
      throw new Error(`Lead not found: ${context.leadId}`);
    }

    // Only fetch user if workflow/activity logging needs full user doc
    // For most operations, userId is sufficient — fetch lean to minimize overhead
    const user = await User.findById(context.userId).select('_id firstName lastName email agencyId').lean();
    if (!user) {
      throw new Error(`User not found: ${context.userId}`);
    }

    // Reconstruct context object for workflowService
    const workflowContext = {
      lead,
      user,
      userId: context.userId,
      agencyId: context.agencyId,
      categoryId: context.categoryId,
      ...(context.previousStage !== undefined && { previousStage: context.previousStage }),
      ...(context.newStage !== undefined && { newStage: context.newStage }),
      ...(context.outcome !== undefined && { outcome: context.outcome }),
      ...(context.context && { context: context.context })
    };
    
    // Execute workflows
    const results = await workflowService.triggerWorkflows(triggerType, workflowContext);
    
    console.log(`[Workflow Job] Successfully executed workflow trigger: ${triggerType}`, {
      leadId: context.leadId?.toString(),
      resultCount: results.length,
      successCount: results.filter(r => r.success).length,
      failureCount: results.filter(r => !r.success).length
    });
    
    return results;
  } catch (error) {
    console.error(`[Workflow Job] Error executing workflow trigger:`, {
      error: error.message,
      stack: error.stack,
      triggerType: job.attrs.data?.triggerType,
      leadId: job.attrs.data?.context?.leadId?.toString()
    });
    // Don't throw - let Agenda handle retries if configured
    // But log the error for monitoring
    throw error; // Re-throw so Agenda can retry if configured
  }
});

// ==================== HubSpot Lead Source Jobs ====================

agenda.define("hubspot-pull-sync", async (job) => {
  const { connectionId, syncConfigId } = job.attrs.data;
  console.log(`[HubSpot Sync] Starting pull sync: connection=${connectionId}, config=${syncConfigId}`);
  try {
    const { pullLeads } = require("./hubspotSyncService");
    const stats = await pullLeads(connectionId, syncConfigId);
    console.log(`[HubSpot Sync] Completed:`, stats);
  } catch (err) {
    console.error(`[HubSpot Sync] Failed:`, err.message);
    throw err;
  }
});

/**
 * Schedule or cancel polling for a HubSpot sync config.
 * Call this when a sync config is created/updated/deleted.
 */
async function scheduleHubSpotPolling(connectionId, syncConfigId, syncMode, pollingInterval) {
  const jobName = `hubspot-poll-${syncConfigId}`;

  // Wait for agenda to connect to MongoDB before using collection operations
  // Use a timeout so we never hang indefinitely if the ready event already fired
  if (!agenda._collection) {
    await Promise.race([
      new Promise((resolve) => agenda.once("ready", resolve)),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
  }

  // Skip cancel if agenda still isn't ready (no jobs exist yet anyway)
  if (!agenda._collection) {
    console.warn("[HubSpot Poll] Agenda not ready, skipping cancel for", jobName);
    return;
  }

  // Cancel any existing polling schedule for this config
  await agenda.cancel({ name: jobName });

  if (syncMode === "polling" && pollingInterval > 0) {
    // Define the polling job if not already defined
    try {
      agenda.define(jobName, async (job) => {
        const { pullLeads } = require("./hubspotSyncService");
        console.log(`[HubSpot Poll] Scheduled sync for config ${syncConfigId}`);
        try {
          await pullLeads(connectionId, syncConfigId);
        } catch (err) {
          console.error(`[HubSpot Poll] Failed for config ${syncConfigId}:`, err.message);
        }
      });
    } catch (e) {
      // Job already defined, that's fine
    }

    await agenda.every(`${pollingInterval} minutes`, jobName, {
      connectionId,
      syncConfigId,
    });
    console.log(`[HubSpot Poll] Scheduled ${jobName} every ${pollingInterval} minutes`);
  } else {
    console.log(`[HubSpot Poll] Cancelled polling for config ${syncConfigId}`);
  }
}

/**
 * On startup, re-schedule all active polling sync configs.
 */
async function restoreHubSpotPollingSchedules() {
  try {
    const LeadSourceConnection = require("../models/leadSourceConnectionModel");
    const connections = await LeadSourceConnection.find({
      provider: "hubspot",
      status: "connected",
    });

    let count = 0;
    for (const conn of connections) {
      for (const sc of conn.syncConfigs) {
        if (sc.isActive && sc.syncMode === "polling" && sc.pollingInterval > 0) {
          await scheduleHubSpotPolling(
            conn._id.toString(),
            sc._id.toString(),
            "polling",
            sc.pollingInterval
          );
          count++;
        }
      }
    }
    if (count > 0) {
      console.log(`[HubSpot Poll] Restored ${count} polling schedule(s)`);
    }
  } catch (err) {
    console.error(`[HubSpot Poll] Failed to restore schedules:`, err.message);
  }
}

agenda.define("hubspot-push-back", async (job) => {
  const { leadId, callData, outcomeData } = job.attrs.data;
  console.log(`[HubSpot Push] Starting push-back for lead: ${leadId}`);
  try {
    const { executePushBack } = require("./hubspotPushService");
    await executePushBack(leadId, callData, outcomeData);
    console.log(`[HubSpot Push] Completed for lead: ${leadId}`);
  } catch (err) {
    console.error(`[HubSpot Push] Failed for lead ${leadId}:`, err.message);
    throw err;
  }
});

// ==================== Facebook Lead Source Jobs ====================

agenda.define("facebook-pull-sync", async (job) => {
  const { connectionId, syncConfigId } = job.attrs.data;
  console.log(`[Facebook Sync] Starting pull sync: connection=${connectionId}, config=${syncConfigId}`);
  try {
    const { pullLeads } = require("./facebookSyncService");
    const stats = await pullLeads(connectionId, syncConfigId);
    console.log(`[Facebook Sync] Completed:`, stats);
  } catch (err) {
    console.error(`[Facebook Sync] Failed:`, err.message);
    throw err;
  }
});

/**
 * Schedule or cancel polling for a Facebook sync config.
 */
async function scheduleFacebookPolling(connectionId, syncConfigId, syncMode, pollingInterval) {
  const jobName = `facebook-poll-${syncConfigId}`;

  await agenda.cancel({ name: jobName });

  if (syncMode === "polling" && pollingInterval > 0) {
    // agenda.define() silently overwrites if the job name already exists — no try/catch needed
    agenda.define(jobName, async (job) => {
      const { pullLeads } = require("./facebookSyncService");
      console.log(`[Facebook Poll] Scheduled sync for config ${syncConfigId}`);
      try {
        await pullLeads(connectionId, syncConfigId);
      } catch (err) {
        console.error(`[Facebook Poll] Failed for config ${syncConfigId}:`, err.message);
      }
    });

    await agenda.every(`${pollingInterval} minutes`, jobName, {
      connectionId,
      syncConfigId,
    });
    console.log(`[Facebook Poll] Scheduled ${jobName} every ${pollingInterval} minutes`);
  } else {
    console.log(`[Facebook Poll] Cancelled polling for config ${syncConfigId}`);
  }
}

/**
 * On startup, re-schedule all active Facebook polling sync configs.
 */
async function restoreFacebookPollingSchedules() {
  try {
    const LeadSourceConnection = require("../models/leadSourceConnectionModel");
    const connections = await LeadSourceConnection.find({
      provider: "facebook",
      status: "connected",
    });

    let count = 0;
    for (const conn of connections) {
      for (const sc of conn.syncConfigs) {
        if (sc.isActive && sc.syncMode === "polling" && sc.pollingInterval > 0) {
          await scheduleFacebookPolling(
            conn._id.toString(),
            sc._id.toString(),
            "polling",
            sc.pollingInterval
          );
          count++;
        }
      }
    }
    if (count > 0) {
      console.log(`[Facebook Poll] Restored ${count} polling schedule(s)`);
    }
  } catch (err) {
    console.error(`[Facebook Poll] Failed to restore schedules:`, err.message);
  }
}

/**
 * Facebook token expiry check — runs every 12 hours.
 * Marks connections as "error" when token has expired.
 * Logs warning when token is within 7 days of expiry.
 */
agenda.define("facebook-token-expiry-check", async (job) => {
  try {
    const LeadSourceConnection = require("../models/leadSourceConnectionModel");
    const facebookProvider = require("../providers/facebook");
    const { decrypt } = require("../utils/encryption");

    const connections = await LeadSourceConnection.find({
      provider: "facebook",
      status: "connected",
    });

    const MS_PER_DAY = 24 * 60 * 60 * 1000;
    const { encrypt } = require("../utils/encryption");

    for (const conn of connections) {
      try {
        if (!conn.credentials) continue;
        const credentials = JSON.parse(decrypt(conn.credentials));
        const { valid, daysRemaining, warning } = facebookProvider.checkTokenExpiry(credentials);

        // Look up user for context in alerts
        const user = await User.findById(conn.userId).select("email").lean();
        const userEmail = user?.email || "unknown";

        if (!valid) {
          conn.status = "error";
          for (const sc of conn.syncConfigs) sc.isActive = false;
          await conn.save();
          console.warn(`[Facebook Token] Expired for connection ${conn._id} (user: ${userEmail}) — marked as error`);

          await sendErrorEmail({
            subject: "Facebook Token Expired — Leads Stopped",
            message: `Facebook access token has expired for user <b>${userEmail}</b> (connection ${conn._id}).<br><br>` +
              `All sync configs have been disabled. No new Facebook leads will be ingested until the user reconnects.<br><br>` +
              `Action required: Ask the user to reconnect their Facebook account from the Lead Sources dashboard.`,
            type: "error",
          });
        } else if (warning) {
          console.warn(
            `[Facebook Token] Expiring in ${daysRemaining} day(s) for connection ${conn._id} (user: ${userEmail})`
          );

          // Throttle warning emails to at most once per day.
          // lastWarnedAt is stored inside the credentials JSON to avoid a schema change.
          const lastWarned = credentials.lastWarnedAt
            ? new Date(credentials.lastWarnedAt).getTime()
            : 0;
          const hoursSinceWarned = (Date.now() - lastWarned) / MS_PER_DAY;

          if (hoursSinceWarned >= 1) {
            await sendErrorEmail({
              subject: `Facebook Token Expiring in ${daysRemaining} Day(s)`,
              message: `Facebook access token for user <b>${userEmail}</b> (connection ${conn._id}) will expire in <b>${daysRemaining} day(s)</b>.<br><br>` +
                `After expiry, all Facebook lead syncing will stop. Facebook tokens cannot be auto-refreshed.<br><br>` +
                `Action required: Ask the user to reconnect their Facebook account before it expires.`,
              type: "info",
            });

            // Save the timestamp so we don't re-send on the next 12h cycle
            credentials.lastWarnedAt = new Date().toISOString();
            conn.credentials = encrypt(JSON.stringify(credentials));
            await conn.save();
          }
        }
      } catch (err) {
        console.error(`[Facebook Token] Check failed for connection ${conn._id}:`, err.message);
      }
    }
  } catch (err) {
    console.error("[Facebook Token] Expiry check job failed:", err.message);
  }
});

agenda.define("hubspot-token-refresh", async (job) => {
  try {
    const LeadSourceConnection = require("../models/leadSourceConnectionModel");
    const hubspotProvider = require("../providers/hubspot");
    const { encrypt, decrypt } = require("../utils/encryption");

    const connections = await LeadSourceConnection.find({
      provider: "hubspot",
      status: "connected",
      credentials: { $ne: null },
    });

    for (const connection of connections) {
      try {
        const credentials = JSON.parse(decrypt(connection.credentials));
        const { credentials: freshCreds, refreshed } = await hubspotProvider.ensureValidToken(credentials);
        if (refreshed) {
          connection.credentials = encrypt(JSON.stringify(freshCreds));
          await connection.save();
          console.log(`[HubSpot Token] Refreshed token for user ${connection.userId}`);
        }
      } catch (err) {
        console.error(`[HubSpot Token] Refresh failed for user ${connection.userId}:`, err.message);
        connection.status = "error";
        await connection.save();
      }
    }
  } catch (err) {
    console.error("[HubSpot Token] Job error:", err.message);
  }
});

const checkErrors = async () => {
  try {
    const processingLeads = await UnprocessedLead.find({
      status: "processing",
      updatedAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) }, // Stuck for more than 15 minutes
    });

    if (processingLeads.length > 0) {
      for (const unprocessedLead of processingLeads) {
        console.log(
          `[Auto-Recovery] Resetting stuck lead ${unprocessedLead.leadId} from processing to pending (stuck > 15 min)`
        );
        await UnprocessedLead.findByIdAndUpdate(unprocessedLead._id, {
          status: "pending",
          nextAttemptTime: new Date(), // Ready for immediate retry
        });

        // Also reset the lead stage back so it re-enters the queue
        await Lead.findByIdAndUpdate(unprocessedLead.leadId, {
          leadStage: "Assigned",
          subStage: "Auto-recovered from stuck processing",
        });
      }
      console.log(`[Auto-Recovery] Reset ${processingLeads.length} stuck leads to pending`);
    }
  } catch (error) {
    console.error("Error in checkErrors auto-recovery:", error);
  }
};

// Add a function to clean up orphaned jobs and stale calls
const cleanupOrphanedJobs = async () => {
  try {
    console.log("Cleaning up orphaned jobs and stale calls...");

    // Clean up any remaining handle-specific-call jobs (legacy)
    const jobs = await agenda.jobs({ name: "handle-specific-call" });
    let cleanedCount = 0;

    for (const job of jobs) {
      await job.remove();
      cleanedCount++;
    }

    if (cleanedCount > 0) {
      console.log(
        `Cleaned up ${cleanedCount} legacy handle-specific-call jobs`
      );
    }

    // Clean up stale calls that have been in progress too long
    const staleCalls = await Call.find({
      status: { $in: ["in-progress", "initiated", "queued"] },
      updatedAt: { $lt: new Date(Date.now() - 30 * 60 * 1000) }, // Older than 30 minutes
    });

    for (const call of staleCalls) {
      await Call.findByIdAndUpdate(call._id, {
        status: "failed",
        endedReason: "cleanup_timeout",
      });
    }

    if (cleanedCount > 0) {
      console.log(`Cleaned up ${cleanedCount} orphaned jobs`);
    }
  } catch (error) {
    console.error("Error cleaning up orphaned jobs:", error);
  }
};

// Add a new lead to the queue
const addLeadToQueue = async (leadId, userId, categoryId) => {
  try {
    //Step 1: Check for lead and configuration
    const lead = await Lead.findById(leadId);
    const config = await Configuration.findOne({ user: userId });

    if (!lead || !config) {
      throw new Error("Lead or configuration not found");
    }

    // Calculate initial delay based on configuration
    const delay = calculateInitialDelay(config);
    // console.log(delay);
    if (delay === -1) {
      // unProcessedLeads.push(lead);
      //Implement what to do when delay is -1
      return false;
    }

    const nextAttemptTime = new Date(Date.now() + delay * 1000);
    
    // Get user and agency for workflow context and timezone
    const user = await User.findById(userId);
    if (!user) {
      throw new Error("User not found");
    }
    
    // Get user's timezone for logging
    const userTimezone = user?.localization?.timezone || "Asia/Kolkata";
    const nextAttemptTimeFormatted = nextAttemptTime.toLocaleString("en-US", {
      timeZone: userTimezone,
    });
    console.log(`Next attempt time (${userTimezone}):`, nextAttemptTimeFormatted);
    
    // Add to unprocessed leads
    const savedUnprocessedLead = await UnprocessedLead.create({
      leadId,
      userId,
      categoryId,
      nextAttemptTime,
    });
    console.log("savedUnprocessedLead: ", savedUnprocessedLead);
    console.log("Lead added to unprocessed queue");
    const agencyId = lead.agencyId || user?.agencyId;
    
    // Update lead stage
    const previousStage = lead.leadStage;
    lead.leadStage = "Assigned";
    await lead.save();
    
    // Log stage change activity
    if (previousStage !== "Assigned") {
      try {
        await activityService.logStageChange({
          leadId: lead._id,
          userId: userId,
          agencyId: agencyId,
          fromStage: previousStage,
          toStage: "Assigned",
          reason: "Lead assigned to queue",
          isSystemGenerated: true
        });
      } catch (activityError) {
        console.warn('[QueueService] Failed to log stage change activity:', activityError.message);
      }
    }
    
    // Trigger workflows for lead_created - ASYNC
    try {
      console.log(`[Workflow] Scheduling async workflow trigger for lead_created`, {
        leadId: lead._id,
        userId: userId?.toString(),
        agencyId: agencyId?.toString(),
        categoryId: categoryId?.toString(),
        leadSource: lead.leadSource
      });
      
      // Schedule workflow execution asynchronously
      await agenda.now("execute-workflow-trigger", {
        triggerType: 'lead_created',
        context: {
          leadId: lead._id,
        userId: userId,
        agencyId: agencyId,
        categoryId: categoryId,
        context: {
          addedToQueue: true,
          nextAttemptTime: nextAttemptTime
          }
        }
      });
      
      console.log(`[Workflow] Successfully scheduled async workflow trigger for lead_created`);
    } catch (workflowError) {
      console.error('[Workflow] Error scheduling async workflow trigger for lead_created:', {
        error: workflowError.message,
        leadId: lead._id
      });
      // Don't fail the queue addition if workflow scheduling fails
    }
    
    // Trigger workflows for lead_stage change (if stage actually changed) - ASYNC
    if (previousStage !== "Assigned") {
      try {
        console.log(`[Workflow] Scheduling async workflow trigger for lead_stage: Assigned`, {
          leadId: lead._id,
          userId: userId?.toString(),
          agencyId: agencyId?.toString(),
          categoryId: categoryId?.toString(),
          previousStage,
          newStage: "Assigned"
        });
        
        // Schedule workflow execution asynchronously
        await agenda.now("execute-workflow-trigger", {
          triggerType: 'lead_stage',
          context: {
            leadId: lead._id,
          userId: userId,
          agencyId: agencyId,
          categoryId: categoryId,
          previousStage: previousStage,
          newStage: "Assigned",
          context: {
            addedToQueue: true,
            nextAttemptTime: nextAttemptTime
            }
          }
        });
        
        console.log(`[Workflow] Successfully scheduled async workflow trigger for lead_stage: Assigned`);
      } catch (workflowError) {
        console.error('[Workflow] Error scheduling async workflow trigger for lead_stage:', {
          error: workflowError.message,
          leadId: lead._id,
          leadStage: "Assigned"
        });
      }
    }
    
    return true;
  } catch (error) {
    console.error("Error adding lead to queue:", error);
    throw error;
  }
};

// Email notification function
const sendErrorEmail = async ({ subject, message, type = "info" }) => {
  try {
    // Create transporter
    const transporter = nodemailer.createTransport({
      service: "gmail", // or your email service
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD,
      },
    });

    // Email options
    const mailOptions = {
      from: process.env.EMAIL_USER,
      to: process.env.ADMIN_EMAIL || process.env.EMAIL_USER,
      cc: [process.env.EMAIL_USER].filter(Boolean),
      subject: `[${type.toUpperCase()}] ${subject}`,
      html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                    <h2 style="color: ${
                      type === "error" ? "#d32f2f" : "#1976d2"
                    };">${subject}</h2>
                    <div style="background-color: #f5f5f5; padding: 20px; border-radius: 5px;">
                        <p style="margin: 0; line-height: 1.6;">${message}</p>
                    </div>
                    <div style="margin-top: 20px; font-size: 12px; color: #666;">
                        <p>This is an automated notification from Bolcho CRM.</p>
                        <p>Time: ${new Date().toLocaleString()}</p>
                    </div>
                </div>
            `,
    };

    // Send email
    if (process.env.NODE_ENV === "production") {
      const info = await transporter.sendMail(mailOptions);
      console.log("Email notification sent:", info.messageId);
      return true;
    }
    return true;
  } catch (error) {
    console.error("Error sending email notification:", error);
    return false;
  }
};

module.exports = {
  addLeadToQueue,
  initializeQueueProcessor,
  getQueueProcessorStatus,
  agenda,
  cleanupOrphanedJobs,
  sendErrorEmail,
  scheduleHubSpotPolling,
  scheduleFacebookPolling,
};
