const { VapiClient } = require("@vapi-ai/server-sdk");
const Lead = require("../models/leadModel");
const Configuration = require("../models/configurationModel");
const Call = require("../models/callsModel");
const User = require("../models/userModel");
const Category = require("../models/categoryModel");
const UnprocessedLead = require("../models/unprocessedLeadModel");
const OpenAi = require("openai");
const axios = require("axios");
const { mapOutcome, getCategoryOutcomes } = require("../utils/outcomeMapper");
const { defaultOutcomes } = require("../scripts/seedDefaultOutcomes");
const StructuredDataSchema = require("../models/structuredDataSchemaModel");
const { resolveOpenAiKey } = require("../utils/aiKey");

let agendaInstance;

const setAgenda = (agenda) => {
  agendaInstance = agenda;
};

/**
 * Process call status check
 */
const processCall = async (leadId, callDetails, token) => {
  try {
    const client = new VapiClient({ token });
    const callId = callDetails.id;
    const callStats = await client.calls.get(callId);
    console.log("Call status:", callStats.status);
    return {
      callStatus: callStats.status,
      callStats: callStats,
    };
  } catch (error) {
    console.error("Error processing call:", error);
    throw error;
  }
};

/**
 * Handle call status monitoring
 */
const handleCall = async (leadId, callDetails, token) => {
  try {
    return new Promise((resolve, reject) => {
      const checkInterval = setInterval(async () => {
        try {
          const response = await processCall(leadId, callDetails, token);
          if (response.callStatus === "ended") {
            clearInterval(checkInterval);
            resolve(response.callStats);
          }
        } catch (error) {
          clearInterval(checkInterval);
          console.error("Error in call status check:", error);
          reject(error);
        }
      }, 10000); // Check every 10 seconds

      // Timeout after 30 minutes
      setTimeout(() => {
        clearInterval(checkInterval);
        reject(new Error("Call status check timeout after 30 minutes"));
      }, 1800000);
    });
  } catch (error) {
    console.error("Error handling call:", error);
    return { status: "failed" };
  }
};

/**
 * Calculate next call time based on attempt number
 */
const findNextCallTime = (config, totalAttempts) => {
  const currentTime = new Date();
  let interval = 0;

  if (totalAttempts === undefined || totalAttempts === null) {
    console.warn("findNextCallTime: totalAttempts is undefined or null, defaulting to 1");
    totalAttempts = 1;
  }

  if (totalAttempts === 1) {
    interval = 300; // 5 minutes
  } else if (totalAttempts === 2) {
    interval = 10800; // 3 hours
  } else if (totalAttempts === 3) {
    interval = 86400; // 1 day
  } else if (totalAttempts === 4) {
    interval = 86400; // 1 day
  } else if (totalAttempts === 5) {
    interval = 86400 * 2; // 2 days
  } else if (totalAttempts === 6) {
    interval = 86400 * 3; // 3 days
  } else {
    interval = 600; // Default: 10 minutes
  }

  const nextCallTime = new Date(currentTime.getTime() + interval * 1000);
  return { nextCallTime, interval };
};

/**
 * Build dynamic prompt from OutcomeDefinition and StructuredDataSchema
 * Uses outcome.description for AI classification; builds structuredData instructions from schema fields.
 * Also instructs AI to return a `summary` (call narrative) and `analysis` (sentiment + key points).
 */
const buildDynamicPrompt = (outcomeDef, structuredDataSchema, basePrompt) => {
  let prompt = basePrompt || "";
  
  if (!outcomeDef || !outcomeDef.outcomes || outcomeDef.outcomes.length === 0) {
    return prompt;
  }

  const sortedOutcomes = [...outcomeDef.outcomes].sort((a, b) => (a.order || 0) - (b.order || 0));

  let outcomeCategories = "\n\n## Call Outcome Categories\n\n";
  
  sortedOutcomes.forEach((outcome, index) => {
    outcomeCategories += `${index + 1}. **${outcome.displayName}**: `;
    outcomeCategories += getOutcomeDescription(outcome);
    outcomeCategories += "\n\n";
  });

  outcomeCategories += `\n\n## Important Instructions\n\n`;
  outcomeCategories += `- Return the outcome in the "successEvaluation" field using the exact display name from the categories above.\n`;
  outcomeCategories += `- Use ISO 8601 format for datetime fields. Use the timezone from current_date_time for all time calculations.\n`;

  // Structured data instructions from schema (category-level, not outcome-specific)
  if (structuredDataSchema && structuredDataSchema.fields && structuredDataSchema.fields.length > 0) {
    const sortedFields = [...structuredDataSchema.fields].sort((a, b) => (a.order || 0) - (b.order || 0));
    outcomeCategories += `\n## Structured Data Collection\n\n`;
    outcomeCategories += `During the call, collect the following information and include it in the "structuredData" field:\n\n`;
    
    sortedFields.forEach((field, index) => {
      outcomeCategories += `${index + 1}. **${field.displayName}** (field: "${field.fieldName}", type: ${field.dataType})`;
      if (field.description) {
        outcomeCategories += `: ${field.description}`;
      }
      if (field.required) {
        outcomeCategories += ` [REQUIRED]`;
      }
      if (field.dataType === 'select' && field.options && field.options.length > 0) {
        outcomeCategories += ` - Options: ${field.options.join(', ')}`;
      }
      outcomeCategories += `\n`;
    });
    
    outcomeCategories += `\n- Collect ALL fields listed above during EVERY call, regardless of the outcome.\n`;
    outcomeCategories += `- For datetime fields, use ISO 8601 format.\n`;
    outcomeCategories += `- For select fields, use one of the provided options exactly as shown.\n`;
  } else {
    // Default reschedule time fields are always present
    outcomeCategories += `\n## Structured Data Collection\n\n`;
    outcomeCategories += `During the call, collect callback/reschedule time information if the customer requests a callback:\n\n`;
    outcomeCategories += `1. **Call Back Date & Time** (field: "call_later_datetime", type: datetime): Exact date and time when the customer wants to be called back (ISO 8601 format). Use this when customer specifies an exact time like 'tomorrow at 2 PM' or 'Monday 9 AM'.\n`;
    outcomeCategories += `2. **Call Back Time Expression** (field: "call_later_time_expression", type: text): Relative time expression for callback (e.g., 'after 2 hours', 'in 3 days', 'next Monday'). Use this when customer gives a relative time instead of exact datetime.\n`;
    outcomeCategories += `3. **Call Back Time (Seconds)** (field: "call_later_time", type: number): Number of seconds from now until callback time. Use this as a fallback if datetime or expression cannot be determined.\n\n`;
    outcomeCategories += `- Collect these fields when customer requests a callback/reschedule.\n`;
    outcomeCategories += `- For datetime fields, use ISO 8601 format.\n`;
  }

  // ── Required JSON output schema ──────────────────────────────────────────────
  outcomeCategories += `\n\n## Required JSON Response Format\n\n`;
  outcomeCategories += `You MUST respond with ONLY a valid JSON object (no markdown, no code blocks) with these exact fields:\n\n`;
  outcomeCategories += `{\n`;
  outcomeCategories += `  "successEvaluation": "<exact outcome display name from categories above>",\n`;
  outcomeCategories += `  "summary": "<2-4 sentence narrative recap of what was discussed and agreed upon>",\n`;
  outcomeCategories += `  "analysis": {\n`;
  outcomeCategories += `    "sentiment": "<positive | neutral | negative>",\n`;
  outcomeCategories += `    "buyerIntent": "<high | medium | low>",\n`;
  outcomeCategories += `    "keyPoints": ["<point 1>", "<point 2>"],\n`;
  outcomeCategories += `    "concerns": ["<any objection or concern raised by lead, if any>"],\n`;
  outcomeCategories += `    "nextSteps": "<recommended next action based on the conversation>"\n`;
  outcomeCategories += `  },\n`;
  outcomeCategories += `  "structuredData": { <key-value pairs as instructed above> }\n`;
  outcomeCategories += `}\n\n`;
  outcomeCategories += `- The "summary" field must always be a human-readable string (never null or undefined).\n`;
  outcomeCategories += `- The "analysis" object must always be present with all sub-fields filled in.\n`;
  outcomeCategories += `- If a sub-field has no value, use an empty string or empty array — never null.\n`;

  return prompt + outcomeCategories;
};

/**
 * Get description for an outcome. Uses outcome.description if set, else fallback to default map.
 */
const getOutcomeDescription = (outcome) => {
  // This can be extended to use outcome.description if added to the schema
  // For now, return a generic description
  const descriptions = {
    "qualified": "Customer meets qualification criteria, shows interest, and is a potential buyer.",
    "not_interested": "Customer explicitly says not interested, is angry, rude, or hostile, or clearly rejects the offer.",
    "rejected": "Customer has rejected the offer or service.",
    "already_purchased": "Customer has already purchased the product/service or doesn't need it at this time.",
    "partial_qualification": "Customer provided some information but call disconnected before completing discovery.",
    "call_back_later": "Customer requests callback at specific time/date or says 'call me later'.",
    "whatsapp_details": "Customer asked for information via WhatsApp/email or requested product catalogue.",
    "category_mismatch": "Customer's requirement doesn't align with the category or service offered.",
    "wrong_person": "Reached family member, assistant, or someone who cannot make decisions.",
    "technical_issue": "Call disconnected due to network problems, audio quality issues, or system errors.",
    "language_barrier": "Customer cannot communicate effectively in the available languages.",
    "voicemail": "Call went to voicemail/answering machine with no human interaction.",
    "agent_issue": "Agent couldn't complete qualification properly or had performance issues.",
    "customer_prefers_human": "Customer explicitly stated they don't want to talk to AI.",
    "busy_wrong_time": "Customer was busy at the time of call and couldn't talk.",
    "other": "Use ONLY for exceptional cases that don't fit any above category."
  };
  
  if (outcome.description && String(outcome.description).trim()) {
    return outcome.description.trim();
  }
  return descriptions[outcome.internalName] || `Use this category when the outcome matches "${outcome.displayName}".`;
};

/**
 * Parse time expression to Date object based on user timezone
 * Handles expressions like "after 2 hours", "Monday 9 AM", "tomorrow 10:30", etc.
 * @param {String} timeExpression - Time expression from customer or AI
 * @param {String} userTimezone - User's timezone (e.g., "Asia/Kolkata")
 * @param {Date} referenceTime - Reference time (usually current time)
 * @returns {Date|null} - Parsed Date object or null if cannot parse
 */
const parseTimeExpression = (timeExpression, userTimezone, referenceTime = new Date()) => {
  if (!timeExpression || typeof timeExpression !== 'string') {
    return null;
  }

  const expression = timeExpression.toLowerCase().trim();
  
  // Get current time components in user's timezone
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: userTimezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hour12: false
  });
  
  const parts = formatter.formatToParts(referenceTime);
  const partsMap = {};
  parts.forEach(part => {
    partsMap[part.type] = part.value;
  });
  
  const currentHour = parseInt(partsMap.hour);
  const currentMinute = parseInt(partsMap.minute);
  
  // Parse "after X hours" or "in X hours"
  const hoursMatch = expression.match(/(?:after|in)\s+(\d+)\s*(?:hour|hr|hours|hrs)/i);
  if (hoursMatch) {
    const hours = parseInt(hoursMatch[1]);
    return new Date(referenceTime.getTime() + hours * 60 * 60 * 1000);
  }
  
  // Parse "after X minutes" or "in X minutes"
  const minutesMatch = expression.match(/(?:after|in)\s+(\d+)\s*(?:minute|min|minutes|mins)/i);
  if (minutesMatch) {
    const minutes = parseInt(minutesMatch[1]);
    return new Date(referenceTime.getTime() + minutes * 60 * 1000);
  }
  
  // Parse "after X days" or "in X days"
  const daysMatch = expression.match(/(?:after|in)\s+(\d+)\s*(?:day|days)/i);
  if (daysMatch) {
    const days = parseInt(daysMatch[1]);
    return new Date(referenceTime.getTime() + days * 24 * 60 * 60 * 1000);
  }
  
  // Parse day of week + time (e.g., "Monday 9 AM", "monday 9am", "next monday 10:30")
  const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const dayMatch = expression.match(/(?:next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (dayMatch) {
    const dayName = dayMatch[1].toLowerCase();
    let hour = parseInt(dayMatch[2]);
    const minute = dayMatch[3] ? parseInt(dayMatch[3]) : 0;
    const ampm = dayMatch[4] ? dayMatch[4].toLowerCase() : null;
    
    // Convert to 24-hour format
    if (ampm === 'pm' && hour !== 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    
    const targetDayIndex = dayNames.indexOf(dayName);
    
    // Get current day of week in user's timezone
    const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
      timeZone: userTimezone,
      weekday: 'long'
    });
    const currentDateStr = weekdayFormatter.format(referenceTime);
    const currentDayIndex = dayNames.indexOf(currentDateStr.toLowerCase());
    
    let daysUntilTarget = targetDayIndex - currentDayIndex;
    if (daysUntilTarget < 0 || (daysUntilTarget === 0 && (hour < currentHour || (hour === currentHour && minute < currentMinute)))) {
      daysUntilTarget += 7; // Next week
    }
    if (expression.includes('next')) {
      daysUntilTarget += 7; // Explicitly next week
    }
    
    // Create target date by adding days
    const targetDate = new Date(referenceTime);
    targetDate.setUTCDate(targetDate.getUTCDate() + daysUntilTarget);
    
    // Get date components in user's timezone for the target date
    const targetParts = formatter.formatToParts(targetDate);
    const targetPartsMap = {};
    targetParts.forEach(part => {
      targetPartsMap[part.type] = part.value;
    });
    
    const year = parseInt(targetPartsMap.year);
    const month = parseInt(targetPartsMap.month) - 1;
    const day = parseInt(targetPartsMap.day);
    
    // Create a date string in ISO format for the target date/time in user's timezone
    // Then convert it properly
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
    
    // Use a helper to create date in timezone
    // Create date assuming it's in the user's timezone, then convert to UTC
    const tempDate = new Date(dateStr);
    const tzOffset = tempDate.getTimezoneOffset() * 60000; // offset in milliseconds
    
    // Get the timezone offset for the user's timezone at this date
    const testDate = new Date(dateStr + 'Z'); // UTC
    const tzDateStr = testDate.toLocaleString("en-US", { timeZone: userTimezone });
    const tzDate = new Date(tzDateStr);
    const offset = testDate.getTime() - tzDate.getTime();
    
    return new Date(testDate.getTime() - offset);
  }
  
  // Parse "tomorrow" + time
  if (expression.includes('tomorrow')) {
    const tomorrow = new Date(referenceTime);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    
    const timeMatch = expression.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (timeMatch) {
      let hour = parseInt(timeMatch[1]);
      const minute = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
      const ampm = timeMatch[3] ? timeMatch[3].toLowerCase() : null;
      
      if (ampm === 'pm' && hour !== 12) hour += 12;
      if (ampm === 'am' && hour === 12) hour = 0;
      
      // Get tomorrow's date components in user's timezone
      const tomorrowParts = formatter.formatToParts(tomorrow);
      const tomorrowPartsMap = {};
      tomorrowParts.forEach(part => {
        tomorrowPartsMap[part.type] = part.value;
      });
      
      const year = parseInt(tomorrowPartsMap.year);
      const month = parseInt(tomorrowPartsMap.month) - 1;
      const day = parseInt(tomorrowPartsMap.day);
      
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
      const testDate = new Date(dateStr + 'Z');
      const tzDateStr = testDate.toLocaleString("en-US", { timeZone: userTimezone });
      const tzDate = new Date(tzDateStr);
      const offset = testDate.getTime() - tzDate.getTime();
      
      return new Date(testDate.getTime() - offset);
    }
    
    return tomorrow;
  }
  
  return null;
};

/**
 * Parse next action time from structuredData using outcome's rescheduleTimeFields config
 * @param {Object} data - structuredData from AI
 * @param {Object} outcomeDef - OutcomeDefinition
 * @param {Object} mappedOutcome - Mapped outcome with internalName
 * @param {String} userTimezone - User timezone
 * @param {Date} referenceTime - Reference time for parsing
 * @returns {Date|null} - Parsed date or null
 */
function parseNextActionTimeFromStructuredData(data, outcomeDef, mappedOutcome, userTimezone, referenceTime) {
  if (!data || typeof data !== 'object') return null;

  const outcome = outcomeDef?.outcomes?.find(o => o.internalName === mappedOutcome?.internalName);
  
  // Use outcome's rescheduleTimeFields if configured, otherwise use default field names
  // Default fields are always present in structured data schema
  const timeFields = (outcome?.rescheduleTimeFields && outcome.rescheduleTimeFields.length > 0)
    ? outcome.rescheduleTimeFields
    : ["call_later_datetime", "call_later_time_expression", "call_later_time"];

  for (const field of timeFields) {
    const value = data[field];
    if (value === undefined || value === null || value === '') continue;

    // Parse based on field name pattern
    if (field.includes("datetime") || field.endsWith("_datetime")) {
      // Datetime field - try to parse as ISO 8601
      try {
        const d = new Date(value);
        if (!isNaN(d.getTime())) return d;
      } catch (e) {
        console.error(`[callHandler] Error parsing datetime field "${field}":`, e);
      }
    } else if (field.includes("time_expression") || field.includes("expression")) {
      // Time expression field - parse relative time
      const parsed = parseTimeExpression(String(value), userTimezone, referenceTime);
      if (parsed) return parsed;
    } else if (field.includes("_time") && typeof value === 'number' && value > 0) {
      // Time in seconds - add to current time
      return new Date(Date.now() + value * 1000);
    } else if (field === "call_later_datetime") {
      // Legacy: exact field name check
      try {
        const d = new Date(value);
        if (!isNaN(d.getTime())) return d;
      } catch (e) {
        console.error("[callHandler] Error parsing call_later_datetime:", e);
      }
    } else if (field === "call_later_time_expression") {
      // Legacy: exact field name check
      const parsed = parseTimeExpression(String(value), userTimezone, referenceTime);
      if (parsed) return parsed;
    } else if (field === "call_later_time" && typeof value === 'number' && value > 0) {
      // Legacy: exact field name check
      return new Date(Date.now() + value * 1000);
    }
  }
  return null;
}

/**
 * Parse AI response JSON with fallback handling
 */
const parseAIResponse = (responseText) => {
  try {
    return JSON.parse(responseText);
  } catch (parseError) {
    console.error("Error parsing JSON response:", parseError);
    
    // Remove markdown code blocks
    let cleanedText = responseText
      .replace(/```json\s*/g, "")
      .replace(/```\s*/g, "")
      .trim();

    try {
      return JSON.parse(cleanedText);
    } catch (secondParseError) {
      // Try to extract JSON using regex
      const jsonMatch = cleanedText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          return JSON.parse(jsonMatch[0]);
        } catch (regexParseError) {
          console.error("Regex JSON parsing failed:", regexParseError);
        }
      }
      
      // Return default structure on failure
      return {
        successEvaluation: null,
        summary: "Analysis failed due to invalid response format",
        structuredData: {},
      };
    }
  }
};

/**
 * Analyze call and determine outcome using AI
 */
async function callAnalysis(leadId, callStats, token) {
  try {
    // Guard: reject null/undefined call IDs to prevent matching wrong records
    if (!callStats.id) {
      console.error(`[callAnalysis] callStats.id is null/undefined for leadId ${leadId}, skipping`);
      return {
        status: "error",
        error: "Call ID is null",
        message: "Bolcho returned null call_id, cannot process",
      };
    }

    // Atomically claim the call for processing.
    // This prevents two concurrent check-completed-calls runs from both
    // processing the same call (race condition with concurrent calls).
    const existingCall = await Call.findOneAndUpdate(
      { callId: callStats.id, processed: false },
      { $set: { processed: true } },
      { new: true }
    );
    if (!existingCall) {
      // Either call doesn't exist or was already claimed by another run
      const exists = await Call.findOne({ callId: callStats.id });
      if (exists) {
        console.log(`Call ${callStats.id} has already been processed, skipping...`);
        return { status: "already_processed", outcome: {} };
      }
      console.error(`Call ${callStats.id} not found in database`);
      return {
        status: "error",
        error: "Call not found in database",
        message: "Call record not found for analysis",
      };
    }

    // Get lead and related data
    const lead = await Lead.findById(leadId);
    if (!lead) {
      return {
        status: "error",
        error: "Lead not found",
        message: "Lead not found for analysis",
      };
    }

    const userId = lead.user;
    const categoryId = lead.category;
    const user = await User.findById(userId);
    if (!user) {
      return {
        status: "error",
        error: "User not found",
        message: "User not found for analysis",
      };
    }

    const config = await Configuration.findOne({ user: userId });
    if (!config) {
      console.error(`Configuration not found for user ${userId}`);
      return {
        status: "error",
        error: "Configuration not found",
        message: "User configuration not found for analysis",
      };
    }

    // Update lead status
    lead.queueStatus = "processing";
    await lead.save();

    // Calculate call duration
    let durationInSeconds = 0;
    if (callStats.duration && callStats.duration > 0) {
      durationInSeconds = callStats.duration;
    } else if (callStats.startedAt && callStats.endedAt) {
      const durationInMs = new Date(callStats.endedAt) - new Date(callStats.startedAt);
      durationInSeconds = durationInMs / 1000;
    }
    const durationInMinutes = durationInSeconds / 60;

    // Update call record
    existingCall.status = callStats.status;
    
    // Determine if call was picked based on transcript
    const transcriptText = callStats.transcript || "";
    const isPicked = transcriptText.trim().length > 0;
    
    // Set endedReason if call was not picked
    if (!isPicked && callStats.endedReason !== "customer-did-not-answer" && callStats.endedReason !== "customer-busy") {
      existingCall.endedReason = "customer-did-not-answer";
    } else {
      existingCall.endedReason = callStats.endedReason;
    }
    
    // Calculate cost and deduct credits only if call was picked
    if (isPicked && durationInSeconds > 0) {
      existingCall.cost = durationInMinutes * user.costFactor;
      user.credits -= existingCall.cost;
      await user.save();
    } else {
      existingCall.cost = 0;
    }
    
    existingCall.duration = durationInSeconds;
    existingCall.picked = isPicked;
    existingCall.updatedAt = callStats.updatedAt;
    await existingCall.save();

    const category = await Category.findById(categoryId);
    const reason = existingCall.endedReason;

    // Handle cases where call was not picked or had errors
    if (reason === "customer-did-not-answer" || reason === "customer-busy") {
      lead.queueStatus = "pending";
      const time = findNextCallTime(config, lead.totalAttempts);
      lead.nextCallTime = time.nextCallTime;
      lead.subStage = reason === "customer-did-not-answer" ? "DNP" : "Busy";
      await lead.save();

      const outcome = {
        duration: durationInSeconds,
        status: reason.replace(/-/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()),
        nextAction: "retry",
        nextActionTime: time.nextCallTime,
        result: "retry",
        callStats: "",
        callId: existingCall.callId,
      };

      await UnprocessedLead.findOneAndUpdate(
        { leadId: leadId },
        { status: "pending", nextAttemptTime: time.nextCallTime },
        { upsert: true }
      );

      return { status: "pending", outcome };
    }

    if (reason.includes("error")) {
      lead.queueStatus = "pending";
      lead.totalAttempts--;
      const time = findNextCallTime(config, lead.totalAttempts);
      lead.nextCallTime = time.nextCallTime;
      lead.subStage = "Technical Issue";
      await lead.save();

      const outcome = {
        duration: durationInSeconds,
        status: "Call Failed",
        nextAction: "retry",
        nextActionTime: time.nextCallTime,
        result: "retry",
        reason: reason,
        callStats: "",
        callId: existingCall.callId,
      };

      await UnprocessedLead.findOneAndUpdate(
        { leadId: leadId },
        { status: "pending", nextAttemptTime: time.nextCallTime },
        { upsert: true }
      );

      return { status: "error", outcome };
    }

    // Process AI analysis for successful calls
    const userTimezone = user?.localization?.timezone || "Asia/Kolkata";
    const utcDate = new Date(callStats.updatedAt);
    const currentTime = utcDate.toLocaleString("en-US", { timeZone: userTimezone });

    try {
      // Get OutcomeDefinition for dynamic prompt
      const agencyId = lead.agencyId || user.agencyId;
      let outcomeDef = await getCategoryOutcomes(categoryId, userId, agencyId);
      if (!outcomeDef || !outcomeDef.outcomes || outcomeDef.outcomes.length === 0) {
        outcomeDef = { outcomes: defaultOutcomes };
      }
      
      // Get StructuredDataSchema for the category
      let structuredDataSchema = null;
      const categoryDoc = await Category.findById(categoryId);
      if (categoryDoc && categoryDoc.structuredDataSchema) {
        structuredDataSchema = await StructuredDataSchema.findById(categoryDoc.structuredDataSchema);
        // If schema exists but useDefaultSchema is true, ignore it
        if (structuredDataSchema && structuredDataSchema.useDefaultSchema) {
          structuredDataSchema = null;
        }
      }
      
      // Build dynamic prompt from OutcomeDefinition and StructuredDataSchema
      const basePrompt = category.prompt || "";
      const dynamicPrompt = buildDynamicPrompt(outcomeDef, structuredDataSchema, basePrompt);
      
      // Per-workspace key set in Settings → AI Analysis, falling back to the
      // deployment-wide OPENAI_API_KEY. No key ships with the open-source build.
      const openAiKey = await resolveOpenAiKey(agencyId);
      if (!openAiKey) {
        throw new Error(
          "No OpenAI API key configured for this workspace. Add one in " +
            "Settings → AI Analysis (or set OPENAI_API_KEY) to enable call analysis."
        );
      }
      const client = new OpenAi(openAiKey);

      let aiResponse = await client.responses.create({
        model: "o4-mini",
        input: `current_date_time: ${currentTime} (timezone: ${userTimezone}).\ntranscript: "${transcriptText}".\nended_reason: "${reason}".\n\n${dynamicPrompt}`,
      });

      const response = parseAIResponse(aiResponse.output_text);
      const outcome = {
        duration: durationInSeconds,
        status: callStats.status,
        nextActionTime: callStats.updatedAt,
        callStats: "",
        callId: existingCall.callId,
      };

      if (response.successEvaluation != null && response.successEvaluation != {}) {
        const summary = response.summary || null;
        const data = response.structuredData ?? {};
        const output = response.successEvaluation;
        // Ensure analysis always has the expected shape, with fallbacks for each field
        const rawAnalysis = response.analysis || {};
        const analysis = {
          sentiment: rawAnalysis.sentiment || "neutral",
          buyerIntent: rawAnalysis.buyerIntent || "medium",
          keyPoints: Array.isArray(rawAnalysis.keyPoints) ? rawAnalysis.keyPoints : [],
          concerns: Array.isArray(rawAnalysis.concerns) ? rawAnalysis.concerns : [],
          nextSteps: rawAnalysis.nextSteps || "",
        };

        outcome.callStats = {
          transcript: callStats.transcript,
          summary: summary,           // Clean prose summary — no concatenation
          recordingUrl: callStats.recordingUrl,
          recordingPath: callStats.recordingPath,
          analysis: analysis,
          ended_reason: reason,
          structuredData: data,
        };
        outcome.data = data;
        outcome.analysis = analysis;
        outcome.status = "Connected";
        outcome.nextActionTime = new Date(Date.now() + 5 * 60 * 1000);

        // Map AI outcome to custom outcome
        const aiOutcomeString = output || "Other";
        const agencyId = lead.agencyId || user.agencyId;
        
        let mappedOutcome;
        try {
          mappedOutcome = await mapOutcome(aiOutcomeString, categoryId, userId, agencyId);
          console.log(`[callHandler] Mapped AI outcome "${aiOutcomeString}" to:`, {
            internalName: mappedOutcome.internalName,
            displayName: mappedOutcome.displayName,
            isCustom: mappedOutcome.isCustom,
            behavior: mappedOutcome.behavior
          });
        } catch (mapError) {
          console.error(`[callHandler] Error mapping outcome:`, mapError);
          mappedOutcome = {
            internalName: aiOutcomeString.toLowerCase().replace(/\s+/g, '-'),
            displayName: aiOutcomeString,
            isCustom: false,
            behavior: {
              marksAsCompleted: false,
              marksAsDND: false,
              requiresFollowUp: false
            }
          };
        }

        const { marksAsCompleted, requiresFollowUp } = mappedOutcome.behavior;
        outcome.reason = mappedOutcome.displayName;
        outcome.result = mappedOutcome.internalName;

        // Determine next action based on behavior flags
        if (requiresFollowUp) {
          // Reschedule for follow-up
          if (lead.totalAttempts >= config.maxAttempts) {
            lead.totalAttempts--;
            await lead.save();
          }
          
          outcome.nextAction = "reschedule";
          
          let futureTime = parseNextActionTimeFromStructuredData(
            data,
            outcomeDef,
            mappedOutcome,
            userTimezone,
            new Date(callStats.updatedAt)
          );
          
          if (!futureTime) {
            const nextCallTime = findNextCallTime(config, lead.totalAttempts);
            futureTime = nextCallTime.nextCallTime;
          }
          
          outcome.nextActionTime = futureTime;
          lead.queueStatus = "pending";
          lead.nextCallTime = futureTime;
          lead.subStage = mappedOutcome.displayName;
          await lead.save();
          
          try {
            await UnprocessedLead.findOneAndUpdate(
              { leadId: leadId },
              { status: "pending", nextAttemptTime: futureTime },
              { upsert: true }
            );
          } catch (error) {
            console.error("Error updating UnprocessedLead:", error);
            await UnprocessedLead.findOneAndUpdate(
              { leadId: leadId },
              { status: "pending", nextAttemptTime: new Date() },
              { upsert: true }
            );
          }
          
          return { status: "reschedule", outcome };
        } else if (marksAsCompleted) {
          // Mark as completed
          outcome.nextAction = "complete";
          outcome.bantScore = data.Bant_score ?? 0;
          outcome.nextActionTime = new Date(Date.now() + 5 * 60 * 1000);
          return { status: "completed", outcome };
        } else {
          // Default: complete with "other" status
          outcome.nextAction = "complete";
          outcome.status = "Other";
          outcome.nextActionTime = new Date(Date.now() + 5 * 60 * 1000);
          return { status: "failed", outcome };
        }
      }
    } catch (error) {
      console.error("Error in AI analysis:", error);
      
      const outcome = {
        duration: durationInSeconds || 0,
        status: "error",
        nextAction: "complete",
        reason: error.message,
        result: "analysis_error",
        callStats: "",
        callId: existingCall.callId,
      };

      return {
        status: "error",
        error: error.message,
        message: "Error occurred during call analysis",
        outcome: outcome,
      };
    }
  } catch (error) {
    console.error("Error in callAnalysis:", error);

    // DON'T permanently kill the lead on transient errors (e.g., Bolcho API timeout,
    // MongoDB hiccup). Instead, reset to pending so it can be retried.
    // Only delete the UnprocessedLead + mark Completed if the error is clearly unrecoverable.
    try {
      const lead = await Lead.findById(leadId);
      if (lead) {
        lead.queueStatus = "pending";
        lead.subStage = "Error - Retrying";
        await lead.save();
      }
      await UnprocessedLead.findOneAndUpdate(
        { leadId: leadId },
        { status: "pending", nextAttemptTime: new Date(Date.now() + 5 * 60 * 1000) },
        { upsert: true }
      );
      console.log(`[callAnalysis] Lead ${leadId} reset to pending for retry after error: ${error.message}`);
    } catch (resetError) {
      console.error("[callAnalysis] Failed to reset lead after error:", resetError);
    }

    const outcome = {
      duration: 0,
      status: "error",
      nextAction: "complete",
      reason: "error",
      result: "error",
      callStats: "",
      callId: callStats?.id || "unknown",
    };

    return {
      status: "error",
      error: error.message,
      message: "Error occurred during call analysis",
      outcome: outcome,
    };
  }
}

module.exports = {
  handleCall,
  setAgenda,
  callAnalysis,
};
