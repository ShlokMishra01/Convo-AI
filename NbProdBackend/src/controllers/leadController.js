const asyncHandler = require("express-async-handler");
const Lead = require("../models/leadModel");
const User = require("../models/userModel");
const Call = require("../models/callsModel");
const Activity = require("../models/activityModel");
const Category = require("../models/categoryModel");
const UnprocessedLead = require("../models/unprocessedLeadModel");
const ProcessedLead = require("../models/processedLeadModel");
const ExternalLeadMapping = require("../models/externalLeadMappingModel");
const { addLeadToQueue } = require("../services/queueService");
const { normalizePhone } = require("../utils/phoneNormalization");
const activityService = require("../services/activityService");
const {
  resolveTenantScope,
  scopedFilter,
  leadScopedFilter,
  isWorkspaceManager,
  handleScopeError,
} = require("../utils/tenantScope");
const { checkLimit, sendLimitError } = require("../utils/planLimits");
const XLSX = require('xlsx');
const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
// const leadanalytics = require("../models/leadanalytics");
// const { create } = require("../models/configurationModel");


//get Leads
const getAllLeads = asyncHandler(async (req, res) => {
  const { email: userEmail, role, agencyId, activeUserId, isSuperAdmin } = req.body.user || {};
  // Identity comes from the verified token only. This previously read
  // `req.headers.email` first, letting a caller act as another user in the
  // same agency. The frontend never sent that header.
  const emailFromHeader = userEmail;
  const {
    page = 1,
    limit = 10,
    category = "", // Filter by category
    search = "",
    city = "",
    mobile = "",
    emailSearch = "", // Using emailSearch to avoid variable conflict
    dateFrom = "",
    dateTo = "",
    leadStage = "",
    finalOutcome = "",
    sortBy = "createdAt",
    sortDirection = "desc",
    ...dynamicFilters // Capture all other query params as dynamic filters
  } = req.query;

  // Resolve who we are acting as and which agency's data is in scope. This
  // replaces ~45 lines that were repeated in every handler; the helper takes
  // identity from the verified token and throws rather than returning an
  // unscoped query when no agency applies.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetUserId = scope.userId;

  try {
    // Always filtered by both agency and owning user.
    const query = leadScopedFilter(scope);

    // Filter by category if provided
    if (category) {
      query.category = category;
    }

    // Add search filters
    if (search) {
      query.$or = [
        // If the search string is a valid ObjectId, allow searching by _id
        ...(search && search.match(/^[0-9a-fA-F]{24}$/)
          ? [{ _id: search }]
          : []),
        { firstName: { $regex: search, $options: "i" } },
        { lastName: { $regex: search, $options: "i" } },
      ];
    }
    if (city) {
      query.city = { $regex: city, $options: "i" };
    }
    if (mobile) {
      // Remove any non-digit characters for consistent phone number matching
      const cleanMobile = mobile.replace(/\D/g, "");
      query.phone = { $regex: cleanMobile, $options: "i" };
    }
    if (emailSearch) {
      // Decode the email search parameter and escape special regex characters
      const decodedEmail = decodeURIComponent(emailSearch).replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
      );
      query.email = { $regex: decodedEmail, $options: "i" };
    }
    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) {
        const fromDate = new Date(dateFrom);
        fromDate.setHours(0, 0, 0, 0);
        query.createdAt.$gte = fromDate;
      }
      if (dateTo) {
        const toDate = new Date(dateTo);
        toDate.setHours(23, 59, 59, 999);
        query.createdAt.$lte = toDate;
      }
    }

    if (leadStage) {
      /*
       * Accept a comma-list so a single quick-filter chip can cover a stage
       * group — "In progress" is Assigned + processing, which are two stored
       * values. A plain string still works as an exact match.
       */
      const stages = String(leadStage).split(",").map((s) => s.trim()).filter(Boolean);
      query.leadStage = stages.length > 1 ? { $in: stages } : stages[0];
    }
    if (finalOutcome) {
      query.finalOutcome = finalOutcome;
    }

    // Handle firstName and lastName as separate filters (if provided)
    if (dynamicFilters.firstName) {
      query.firstName = { $regex: dynamicFilters.firstName, $options: "i" };
    }
    if (dynamicFilters.lastName) {
      query.lastName = { $regex: dynamicFilters.lastName, $options: "i" };
    }
    if (dynamicFilters.currentStatus) {
      // "Current Status" in the UI maps to the `subStage` field on the Lead model
      query.subStage = { $regex: new RegExp(`^${dynamicFilters.currentStatus}$`, 'i') };
    }

    // System fields that should not be filtered dynamically (handled above)
    const systemFilterFields = [
      'page', 'limit', 'category', 'search', 'city', 'mobile', 'emailSearch', 
      'dateFrom', 'dateTo', 'leadStage', 'finalOutcome', 'sortBy', 'sortDirection',
      'firstName', 'lastName', 'email', 'phone', 'currentStatus' // These are handled separately above
    ];

    // Apply dynamic filters for any field not in system fields
    // This allows filtering by custom fields like HousingType, currentStatus, etc.
    Object.keys(dynamicFilters).forEach((fieldName) => {
      // Skip if it's a system field or already handled
      if (systemFilterFields.includes(fieldName)) {
        return;
      }

      const filterValue = dynamicFilters[fieldName];
      
      // Only apply filter if value is provided and not empty
      if (filterValue !== undefined && filterValue !== null && filterValue !== "") {
        // Handle different filter types based on field name patterns
        // For text fields, use regex for partial matching
        // For exact matches (like select fields), use direct equality
        
        // Check if it's a date field (fieldName contains 'date' or 'Date' or 'time' or 'Time')
        if (fieldName.toLowerCase().includes('date') || fieldName.toLowerCase().includes('time')) {
          // Try to parse as date
          const dateValue = new Date(filterValue);
          if (!isNaN(dateValue.getTime())) {
            query[fieldName] = {
              $gte: new Date(dateValue.setHours(0, 0, 0, 0)),
              $lte: new Date(dateValue.setHours(23, 59, 59, 999))
            };
          }
        } else if (fieldName.toLowerCase().includes('status') || 
                   fieldName.toLowerCase().includes('outcome') || 
                   fieldName.toLowerCase().includes('stage') ||
                   fieldName.toLowerCase() === 'housingtype') {
          // For select/enum fields, use exact match (case-insensitive)
          query[fieldName] = { $regex: new RegExp(`^${filterValue}$`, 'i') };
        } else {
          // For text fields, use regex for partial matching (case-insensitive)
          query[fieldName] = { $regex: filterValue, $options: "i" };
        }
      }
    });

    // Get total count
    const totalLeads = await Lead.countDocuments(query);

    // Calculate pagination
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Build sort
    const sort = {};
    sort[sortBy] = sortDirection === "asc" ? 1 : -1;

    /*
     * The assignee is populated here rather than resolved in the browser: the
     * table shows a name per row, and without this the client would have to
     * hold the whole team list just to render one column — which breaks as soon
     * as a lead is assigned to someone since deactivated.
     */
    const leads = await Lead.find(query)
      .populate("assignedTo", "firstName lastName email")
      .sort(sort)
      .skip(skip)
      .limit(limitNum);

    // Get target user's DND list
    const targetUserWithDnd = await User.findById(targetUserId).select("dndListedNumbers");
    
    // Add isDND flag to each lead
    const leadsWithdndInfo = leads.map((lead) => ({
      ...lead.toObject(),
      isDND: targetUserWithDnd?.dndListedNumbers?.some(
        (dnd) => dnd.phoneNumber === lead.phone
      ) || false,
    }));

    return res.status(200).json({
      leads: leadsWithdndInfo,
      pagination: {
        total: totalLeads,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalLeads / limitNum),
      },
    });
  } catch (error) {
    console.log(error);
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});

//get lead details
const getLeadDetails = asyncHandler(async (req, res) => {
  const { leadId } = req.params;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;

  try {
    // Lead must belong to both the acting user and the agency in scope.
    const query = leadScopedFilter(scope, { _id: leadId });

    const data = await Lead.findOne(query).lean();
    if (!data) {
      return res
        .status(404)
        .json({ message: "No data available or User not authorized" });
    }
    const categories = await Category.find({ ownerEmail: targetUser._id, agencyId: targetAgencyId }).lean();
    let categoryMap = {};
    categories.forEach((cat) => {
      categoryMap[cat._id.toString()] = cat.category;
    });
    // const awsClient = new S3Client({
    //   region: process.env.AWS_REGION,
    //   credentials: {
    //     accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    //     secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    //   },
    // });
    // for (const call of data.callHistory) {
    //   if (!call?.callStats?.recordingUrl) {
    //     if (call?.callStats?.recordingPath?.includes('recordings')) {
    //       // Generate a presigned URL for the recording in S3
    //       const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
    //       const { GetObjectCommand } = require("@aws-sdk/client-s3");
    //       const path = call.callStats.recordingPath;
    //       let presignedUrl = null;
    //       try {
    //         presignedUrl = await getSignedUrl(
    //           awsClient,
    //           new GetObjectCommand({
    //             Bucket: process.env.AWS_BUCKET_NAME,
    //             Key: path,
    //           }),
    //           { expiresIn: 60 * 60 } // 1 hour
    //         );
    //       } catch (err) {
    //         console.error("Error generating presigned URL:", err);
    //         presignedUrl = null;
    //       }
    //       call.callStats.recordingUrl = presignedUrl;
    //     }
    //   }
    // }
    // const leadOverview = data.leadOverview;
    // const leadTimeline = data.leadTimeline;
    // const finalOutcome = data.finalOutcome
    return res.status(200).json({ data: data, categoryMap: categoryMap });
  } catch (error) {
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});

// Create a new lead and add to queue
const createLead = asyncHandler(async (req, res) => {
  const {
    userEmail,
    firstName,
    lastName = null,
    email,
    phone,
    category,
    // Optional legacy fields – do NOT default these, only save if explicitly provided
    city,
    country,
    leadSource,
    // Explicitly ignore system fields that should be set as defaults
    customFields: _customFields, // Ignore customFields - use schema fields instead
    leadStage: _leadStage,
    currentStatus: _currentStatus,
    finalOutcome: _finalOutcome,
    callStatus: _callStatus,
    callOutcome: _callOutcome,
    queueStatus: _queueStatus,
    subStage: _subStage,
    totalAttempts: _totalAttempts,
    attempt: _attempt,
    attempts: _attempts,
    productName: _productName,
    productId: _productId,
  } = req.body;
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  // Plan limit on stored leads.
  const leadRefusal = await checkLimit(scope.agencyId, "leads");
  if (leadRefusal) return sendLimitError(res, leadRefusal);
  const targetUser = scope.actingUser;
  const userId = scope.userId;
  const targetAgencyId = scope.agencyId;

  // step1: Create new lead
  // Check if lead already exists -> based on user + normalizedPhone + category (primary key)
  const normalizedPhoneNumber = normalizePhone(phone);
  if (!normalizedPhoneNumber) {
    return res.status(400).json({ message: "Invalid phone number format" });
  }

  const existingLead = await Lead.findOne({
    user: userId,
    normalizedPhone: normalizedPhoneNumber,
    category,
  });

  if (existingLead) {
    return res.status(409).json({ message: "Lead already exists" });
  }

  const cat = await Category.findById(category);
  if (!cat) {
    return res.status(404).json({ message: "Voice agent not found" });
  }

  // Verify category belongs to same agency
  if (cat.agencyId && cat.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Voice agent does not belong to this agency" });
  }

  // If new create one
  try {
    // System fields that should not be set by user
    const systemFields = [
      'leadStage',
      'currentStatus',
      'finalOutcome',
      'callStatus',
      'callOutcome',
      'queueStatus',
      'subStage',
      'totalAttempts',
      'attempt',
      'attempts',
      'productName',
      'productId',
      'customFields',
      'user',
      'agencyId',
      'assistantId',
      'normalizedPhone',
      /*
       * Assignment is handled explicitly below, after checking the assignee is
       * in this workspace. Without these three here the catch-all copy loop
       * would take `assignedTo` straight from the request body, which would let
       * a caller hand their new lead to a user in another tenant.
       */
      'assignedTo',
      'assignedAt',
      'assignedBy',
    ];
    
    // Build lead data with base fields
    const leadData = {
      user: userId,
      agencyId: targetAgencyId,
      firstName,
      lastName,
      email,
      phone,
      category,
      assistantId: cat.assistantId,
      // System defaults - these should not be set by user
      leadStage: "New",
      queueStatus: "pending",
      totalAttempts: 0, // Default to 0, increments on calls
      // finalOutcome and currentStatus will be null/undefined by default
    };
    
    // Add any additional fields from request body (excluding system fields).
    // This will include things like HousingType, leadSource, city, country, etc.
    // ONLY if they are actually sent from the frontend / present in the schema.
    // Filter out empty strings for optional fields (city, country, leadSource) if not in schema
    Object.keys(req.body).forEach(key => {
      if (!systemFields.includes(key) && !leadData.hasOwnProperty(key)) {
        const value = req.body[key];
        // Don't save empty strings for optional fields unless they're explicitly in the schema
        // This prevents saving city, country, leadSource as empty strings when not configured
        if (value !== null && value !== undefined && value !== "") {
          leadData[key] = value;
        }
      }
    });
    
    /*
     * Optional assignment at creation. Validated the same way bulk assignment
     * is: the assignee must be a member of this workspace, so an id from the
     * request body can never reach across tenants.
     */
    if (req.body.assignedTo) {
      const assignee = await User.findOne({
        _id: req.body.assignedTo,
        agencyId: targetAgencyId,
      }).select("_id");
      if (!assignee) {
        return res
          .status(404)
          .json({ message: "That team member is not in this workspace" });
      }
      leadData.assignedTo = assignee._id;
      leadData.assignedAt = new Date();
      leadData.assignedBy = userId;
    }

    const lead = new Lead(leadData);

    if (targetUser.dndListedNumbers.some((dnd) => dnd.phoneNumber === lead.phone)) {
      lead.isDnd = true;
    }
    const savedLead = await lead.save();
    // console.log("lead created: ", lead)

    // Log lead created activity
    try {
      await activityService.logLeadCreated({
        leadId: savedLead._id,
        userId: userId,
        agencyId: targetAgencyId,
        leadSource: leadSource || "manual",
        isSystemGenerated: false // User-initiated creation
      });
    } catch (activityError) {
      console.warn('[LeadController] Failed to log lead created activity:', activityError.message);
    }

    // Add to Queue for processing
    console.log("lead saved: ", savedLead);
    //queueService.js
    await addLeadToQueue(lead._id, userId, lead.category);

    return res.status(201).json({
      success: true,
      message: "Lead added successfully",
    });
  } catch (err) {
    console.log(err);
    return res.status(409).json({
      success: false,
      message: err.errorResponse.errmsg,
    });
  }
});

//update lead
const updateLead = asyncHandler(async (req, res) => {
  const { leadId } = req.params;
  const updateData = req.body;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;

  try {
    // Scope is part of the query, so an out-of-scope lead simply does not match.
    const query = leadScopedFilter(scope, { _id: leadId });

    delete updateData.user;
    delete updateData.agencyId; // Prevent changing agencyId
    
    // Get lead before update to check for stage changes
    const leadBeforeUpdate = await Lead.findOne(query);
    if (!leadBeforeUpdate) {
      return res.status(404).json({ message: "Lead not found" });
    }
    
    const previousStage = leadBeforeUpdate.leadStage;
    
    await Lead.updateOne(query, updateData);
    
    // Log stage change if leadStage was updated
    if (updateData.leadStage && updateData.leadStage !== previousStage) {
      try {
        await activityService.logStageChange({
          leadId: leadId,
          userId: targetUser._id,
          agencyId: targetAgencyId,
          fromStage: previousStage,
          toStage: updateData.leadStage,
          reason: "Lead stage updated manually",
          isSystemGenerated: false
        });
      } catch (activityError) {
        console.warn('[LeadController] Failed to log stage change activity:', activityError.message);
      }
    }
    
    if (updateData?.leadStage?.toLowerCase() === "completed") {
      await Lead.updateOne({ _id: leadId }, { queueStatus: "completed", subStage: "Completed" });
      const res = await UnprocessedLead.findOneAndDelete({ leadId: leadId });
      console.log("res: ", res);
    }

    return res.status(200).json({
      message: "Lead updated successfully",
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      message: error.message || "Internal Server Error",
    });
  }
});

//delete leads
const deleteLeads = asyncHandler(async (req, res) => {
  const { leadIds } = req.body;
  if (!leadIds || !leadIds.length) {
    return res.status(400).json({ message: "No leads selected" });
  }

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;

  try {
    // Delete query carries the scope, so ids outside it are never matched.
    const leadQuery = leadScopedFilter(scope, { _id: { $in: leadIds } });

    // Get leads before deletion to log activities
    const leadsToDelete = await Lead.find(leadQuery).select('_id agencyId');

    const result = await Lead.deleteMany(leadQuery);

    // Only unmap the leads we were actually allowed to delete, so re-syncing
    // them won't be counted as duplicates.
    const deletedLeadIds = leadsToDelete.map((lead) => lead._id);
    await ExternalLeadMapping.deleteMany({ leadId: { $in: deletedLeadIds } });

    // Build unprocessed lead query - filter by target user
    const unprocessedQuery = {
      leadId: { $in: leadIds },
      userId: scope.userId, // Always filter by target user
    };
    const deleteLeads = await UnprocessedLead.deleteMany(unprocessedQuery);

    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "No leads found to delete" });
    }

    // Log deletion activity for each lead
    for (const lead of leadsToDelete) {
      try {
        await activityService.createActivity({
          leadId: lead._id,
          activityType: 'LEAD_DELETED',
          userId: targetUser._id,
          agencyId: lead.agencyId || targetAgencyId,
          isSystemGenerated: false
        });
      } catch (activityError) {
        console.warn(`[LeadController] Failed to log lead deleted activity for ${lead._id}:`, activityError.message);
      }
    }

    return res.status(200).json({ message: "Leads deleted successfully" });
  } catch (error) {
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});


/*
 * Bulk lead operations.
 *
 * Everything below follows the same shape as deleteLeads: resolve the scope,
 * build the id filter FROM that scope so ids outside the caller's workspace are
 * never matched, then act only on what the filter returned. An id the caller
 * cannot see is silently not updated rather than erroring, so a bulk action
 * cannot be used to probe for the existence of another tenant's records.
 */

/** Fields a bulk edit is allowed to touch. Everything else is ignored. */
const BULK_EDITABLE_SYSTEM_FIELDS = new Set([
  "leadStage",
  "subStage",
  "finalOutcome",
  "productName",
  "isDnd",
]);

/*
 * Identity, ownership and call-machinery fields. Letting a bulk edit write these
 * would let a caller move a lead into another tenant, forge call history, or
 * break the duplicate key.
 */
const BULK_FORBIDDEN_FIELDS = new Set([
  "_id", "leadId", "user", "agencyId", "assignedTo", "assignedAt", "assignedBy",
  "phone", "normalizedPhone", "category", "callHistory", "totalAttempts",
  "queueStatus", "createdAt", "updatedAt", "__v",
]);

/**
 * @desc  Assign, reassign or unassign many leads at once
 * @route POST /lead/bulk-assign
 * @access private
 */
const bulkAssignLeads = asyncHandler(async (req, res) => {
  const { leadIds, assignTo } = req.body;

  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    return res.status(400).json({ message: "No leads selected" });
  }

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  try {
    /*
     * `null` is a real instruction here — "put this back in the unassigned
     * pool" — so an explicitly null assignTo is valid and only `undefined` is
     * a malformed request.
     */
    const unassigning = assignTo === null || assignTo === "";
    let assignee = null;

    if (!unassigning) {
      if (!assignTo) {
        return res.status(400).json({ message: "Choose who to assign these leads to" });
      }
      // The assignee must live in this workspace. Without this check a caller
      // could hand their leads to a user in another tenant.
      assignee = await User.findOne({ _id: assignTo, agencyId: scope.agencyId })
        .select("_id firstName lastName email isActive");
      if (!assignee) {
        return res.status(404).json({ message: "That team member is not in this workspace" });
      }
      if (assignee.isActive === false) {
        return res.status(400).json({ message: "That team member's account is deactivated" });
      }
    }

    const filter = leadScopedFilter(scope, { _id: { $in: leadIds } });
    const affected = await Lead.find(filter).select("_id agencyId assignedTo");

    if (affected.length === 0) {
      return res.status(404).json({ message: "No leads found to update" });
    }

    await Lead.updateMany(filter, {
      $set: {
        assignedTo: unassigning ? null : assignee._id,
        assignedAt: unassigning ? null : new Date(),
        assignedBy: unassigning ? null : scope.userId,
      },
    });

    const assigneeName = assignee
      ? [assignee.firstName, assignee.lastName].filter(Boolean).join(" ") || assignee.email
      : null;

    // Best-effort timeline entries — a logging failure must not undo an
    // assignment that already happened.
    for (const lead of affected) {
      try {
        await activityService.createActivity({
          leadId: lead._id,
          activityType: unassigning ? "LEAD_UNASSIGNED" : "LEAD_ASSIGNED",
          userId: scope.userId,
          agencyId: lead.agencyId || scope.agencyId,
          description: unassigning
            ? "Returned to the unassigned pool"
            : `Assigned to ${assigneeName}`,
          metadata: {
            previousAssignee: lead.assignedTo || null,
            newAssignee: unassigning ? null : assignee._id,
          },
          isSystemGenerated: false,
        });
      } catch (activityError) {
        console.warn(
          `[LeadController] Could not log assignment for ${lead._id}:`,
          activityError.message
        );
      }
    }

    return res.status(200).json({
      message: unassigning
        ? `${affected.length} lead${affected.length === 1 ? "" : "s"} returned to the unassigned pool`
        : `${affected.length} lead${affected.length === 1 ? "" : "s"} assigned to ${assigneeName}`,
      matched: affected.length,
      requested: leadIds.length,
    });
  } catch (error) {
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});

/**
 * @desc  Edit a field across many leads — set a value, or apply arithmetic to a number
 * @route POST /lead/bulk-update
 * @access private
 */
const bulkUpdateLeads = asyncHandler(async (req, res) => {
  const { leadIds, field, operation = "set", value } = req.body;

  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    return res.status(400).json({ message: "No leads selected" });
  }
  if (!field || typeof field !== "string") {
    return res.status(400).json({ message: "Choose a field to update" });
  }
  if (BULK_FORBIDDEN_FIELDS.has(field)) {
    return res.status(400).json({ message: `"${field}" cannot be changed in bulk` });
  }

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  try {
    /*
     * Custom fields live as top-level properties (the schema is `strict:false`),
     * so anything that is not a known system field is validated against the
     * category's own field list rather than being written blind. Without this a
     * bulk edit could invent arbitrary properties on the document.
     */
    if (!BULK_EDITABLE_SYSTEM_FIELDS.has(field)) {
      const sample = await Lead.findOne(leadScopedFilter(scope, { _id: { $in: leadIds } }))
        .select("category")
        .lean();
      if (!sample) {
        return res.status(404).json({ message: "No leads found to update" });
      }
      const category = await Category.findById(sample.category).populate("fieldSchema").lean();
      const known = (category?.fieldSchema?.fieldConfigurations || []).some(
        (f) => f.fieldName === field
      );
      if (!known) {
        return res.status(400).json({ message: `"${field}" is not a field on these leads` });
      }
    }

    const ARITHMETIC = new Set(["increment", "decrement", "multiply"]);
    let update;

    if (ARITHMETIC.has(operation)) {
      const amount = Number(value);
      if (!Number.isFinite(amount)) {
        return res.status(400).json({ message: "Enter a number to apply" });
      }
      if (operation === "multiply") {
        update = { $mul: { [field]: amount } };
      } else {
        update = { $inc: { [field]: operation === "decrement" ? -amount : amount } };
      }
    } else if (operation === "set") {
      update = { $set: { [field]: value } };
    } else if (operation === "clear") {
      update = { $unset: { [field]: "" } };
    } else {
      return res.status(400).json({ message: `Unknown operation "${operation}"` });
    }

    const filter = leadScopedFilter(scope, { _id: { $in: leadIds } });
    const affected = await Lead.find(filter).select("_id agencyId");
    if (affected.length === 0) {
      return res.status(404).json({ message: "No leads found to update" });
    }

    /*
     * $inc and $mul throw on a non-numeric existing value rather than skipping
     * the document, which would abort the whole batch partway through. Reporting
     * how many actually changed is more honest than claiming all of them did.
     */
    let result;
    try {
      result = await Lead.updateMany(filter, update);
    } catch (writeError) {
      if (ARITHMETIC.has(operation)) {
        return res.status(400).json({
          message: `Some of these leads have a non-numeric value in "${field}", so it cannot be used for arithmetic`,
        });
      }
      throw writeError;
    }

    for (const lead of affected) {
      try {
        await activityService.createActivity({
          leadId: lead._id,
          activityType: "LEAD_BULK_UPDATED",
          userId: scope.userId,
          agencyId: lead.agencyId || scope.agencyId,
          description:
            operation === "set"      ? `${field} set to ${value}`
          : operation === "clear"    ? `${field} cleared`
          : operation === "multiply" ? `${field} multiplied by ${value}`
          : operation === "decrement"? `${field} decreased by ${value}`
          :                            `${field} increased by ${value}`,
          metadata: { field, operation, value },
          isSystemGenerated: false,
        });
      } catch (activityError) {
        console.warn(
          `[LeadController] Could not log bulk update for ${lead._id}:`,
          activityError.message
        );
      }
    }

    return res.status(200).json({
      message: `${result.modifiedCount} lead${result.modifiedCount === 1 ? "" : "s"} updated`,
      matched: affected.length,
      modified: result.modifiedCount,
      requested: leadIds.length,
    });
  } catch (error) {
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});

/**
 * @desc  Lead performance snapshot for the leads page — real counts, computed
 *        in one aggregation rather than the seven hardcoded countDocuments the
 *        pipeline endpoint used.
 * @route GET /lead/stats
 * @access private
 *
 * Powers the compact AI-performance strip and the quick-filter chips. The old
 * SummaryStrip read `stageCounts` off the list endpoint, which never returned
 * it — so New / In progress / Completed were permanently zero. This is the fix
 * as well as the feature: one scoped source of truth for the numbers.
 *
 * Outcomes are grouped by the actual stored value, not matched against a fixed
 * list of names, so a workspace's custom outcomes count correctly.
 */
const getLeadStats = asyncHandler(async (req, res) => {
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  const mongoose = require("mongoose");
  const extra = {};
  if (req.query.category) {
    try {
      extra.category = new mongoose.Types.ObjectId(req.query.category);
    } catch {
      return res.status(400).json({ message: "Invalid voice agent id" });
    }
  }

  const match = leadScopedFilter(scope, extra);
  /*
   * `Lead.find()` auto-casts string ids to ObjectId through the schema;
   * `aggregate()` does not — it hands the $match to MongoDB verbatim. agencyId
   * arrives from the JWT as a string, so without this cast the $match compares a
   * string to an ObjectId field and silently matches nothing (every stat zero).
   * user/assignedTo in the scoped filter are already ObjectIds from the resolved
   * scope, so only agencyId needs coercing.
   */
  if (match.agencyId && typeof match.agencyId === "string") {
    match.agencyId = new mongoose.Types.ObjectId(match.agencyId);
  }

  const [agg = {}] = await Lead.aggregate([
    { $match: match },
    {
      $facet: {
        total: [{ $count: "n" }],
        byStage: [{ $group: { _id: "$leadStage", n: { $sum: 1 } } }],
        byOutcome: [
          { $match: { finalOutcome: { $nin: [null, ""] } } },
          { $group: { _id: "$finalOutcome", n: { $sum: 1 } } },
          { $sort: { n: -1 } },
          { $limit: 8 },
        ],
        // "Contacted" = the AI has actually dialled at least once.
        contacted: [{ $match: { totalAttempts: { $gt: 0 } } }, { $count: "n" }],
        attempts: [{ $group: { _id: null, sum: { $sum: "$totalAttempts" } } }],
        dnd: [{ $match: { $or: [{ isDnd: true }, { leadStage: "DND" }] } }, { $count: "n" }],
      },
    },
  ]);

  const num = (arr) => (arr && arr[0] ? (arr[0].n ?? arr[0].sum ?? 0) : 0);
  const stageMap = {};
  (agg.byStage || []).forEach((s) => { stageMap[s._id] = s.n; });
  const g = (...keys) => keys.reduce((sum, k) => sum + (stageMap[k] || 0), 0);

  return res.status(200).json({
    total: num(agg.total),
    stages: {
      new: g("New"),
      inProgress: g("Assigned", "processing", "Processing"),
      completed: g("Completed"),
      dnd: num(agg.dnd),
    },
    outcomes: (agg.byOutcome || []).map((o) => ({ outcome: o._id, count: o.n })),
    calling: {
      contacted: num(agg.contacted),
      totalAttempts: num(agg.attempts),
    },
  });
});

//get dnd numbers
const getDNDNumbers = asyncHandler(async (req, res) => {
  // The DND list lives on the user document, so only the acting user matters.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;

  return res.status(200).json({ dndListedNumbers: targetUser.dndListedNumbers });
});

//dnd-number
const dndNumber = asyncHandler(async (req, res) => {
  const { phoneNumber } = req.body;

  if (!phoneNumber) {
    return res.status(400).json({ message: "Phone number is required" });
  }

  // The DND list lives on the user document, so only the acting user matters.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;

  // Check if number is already dnded
  if (targetUser.dndListedNumbers.some((dnd) => dnd.phoneNumber === phoneNumber)) {
    return res.status(400).json({ message: "Number is already dnded" });
  }

  // Add number to dnd with timestamps
  targetUser.dndListedNumbers.push({
    phoneNumber,
  });
  await targetUser.save();
  const leads = await Lead.find(scopedFilter(scope, { phone: phoneNumber }));
  if (leads && leads.length > 0) {
    for (const lead of leads) {
      lead.isDnd = true;
      await lead.save();
    }
  }

  return res.status(200).json({
    message: "Number dnded successfully",
    dndListedNumbers: targetUser.dndListedNumbers,
  });
});

// bulk dnd
const addBulkDnd = asyncHandler(async (req, res) => {
  const { phoneNumbers } = req.body;

  if (!phoneNumbers || !phoneNumbers.length) {
    return res.status(400).json({ message: "Phone numbers are required" });
  }

  // The DND list lives on the user document, so only the acting user matters.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;

  try {
    for (const number of phoneNumbers) {
      if (!targetUser.dndListedNumbers.some((dnd) => dnd.phoneNumber === number)) {
        const lead = await Lead.findOne(scopedFilter(scope, { phone: number }));
        if (lead) {
          lead.isDnd = true;
          await lead.save();
        }
        targetUser.dndListedNumbers.push({
          phoneNumber: number,
        });
      }
    }
    console.log("user: ", targetUser);
    await targetUser.save();
    return res.status(200).json({
      message: "Numbers dnded successfully",
    });
  } catch (error) {
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});

//remove from dnd
const removeFromDnd = asyncHandler(async (req, res) => {
  const { phoneNumber } = req.body;

  if (!phoneNumber) {
    return res.status(400).json({ message: "Phone number is required" });
  }

  // The DND list lives on the user document, so only the acting user matters.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;

  // Check if number is in dnd
  if (!targetUser.dndListedNumbers.some((dnd) => dnd.phoneNumber === phoneNumber)) {
    return res.status(400).json({ message: "Number is not in dnd" });
  }

  // Remove number from dnd
  targetUser.dndListedNumbers = targetUser.dndListedNumbers.filter(
    (dnd) => dnd.phoneNumber !== phoneNumber
  );
  await targetUser.save();

  const leads = await Lead.find(scopedFilter(scope, { phone: phoneNumber }));
  if (leads && leads.length > 0) {
    for (const lead of leads) {
      lead.isDnd = false;
      lead.leadStage = "processing";
      lead.finalOutcome = "Other";
      lead.bantScore = 0;
      await lead.save();
      await addLeadToQueue(lead._id, targetUser._id, lead.category);
    }
  }

  return res.status(200).json({
    message: "Number removed from dnd successfully",
    dndListedNumbers: targetUser.dndListedNumbers,
  });
});

//retry call
const retryCall = asyncHandler(async (req, res) => {
  const { leadId, phoneNumber } = req.body;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const { role } = scope;

  try {
    // Retry acts on the lead's original owner, not the acting user, so the
    // lookup is scoped by agency only (byUser: false) — that preserves the
    // "an agency owner may retry any lead in their agency" behaviour while
    // keeping the read inside the tenant.
    const originalLead = await Lead.findOne(
      scopedFilter(scope, { _id: leadId }, { byUser: false })
    );
    if (!originalLead) {
      return res.status(404).json({ message: "Lead not found" });
    }

    // Determine target user - use lead's user (not the switched user for retry)
    // Retry should always use the lead's original user
    const targetUser = await User.findById(originalLead.user);
    if (!targetUser) {
      return res.status(404).json({ message: "User not found for this lead" });
    }

    // Regular users can only retry their own leads
    if (role === "agency_user" && String(scope.userId) !== String(originalLead.user)) {
      return res.status(403).json({ message: "Access denied: You can only retry your own leads" });
    }

    if (originalLead.isDnd === true) {
      return res.status(400).json({ message: "Lead is in DND" });
    }
    originalLead.leadStage = "processing";
    originalLead.queueStatus = "pending";
    // Set nextCallTime to now for immediate processing (manual retry)
    originalLead.nextCallTime = new Date();
    originalLead.totalAttempts -= 1;
    await originalLead.save();

    await UnprocessedLead.create({
      leadId: originalLead._id,
      userId: targetUser._id, // Use lead's user, not the switched user
      categoryId: originalLead.category,
      status: "pending",
      nextAttemptTime: new Date(),
    });
    /*
     * Two bugs here previously: `lead` is not defined in this scope (the lead is
     * `originalLead`), so every otherwise-successful retry threw a
     * ReferenceError and returned 500 — the endpoint never worked. And the
     * filter used `_id`, but ProcessedLead keys the lead as `leadId`, so even
     * with the right variable it would have matched nothing.
     */
    await ProcessedLead.deleteOne({ leadId: originalLead._id });

    return res.status(200).json({
      message: "Lead retry initiated successfully",
      nextCallTime: originalLead.nextCallTime,
    });
  } catch (err) {
    console.log(err);
    return res
      .status(err.status || 500)
      .json({ message: err.message || "Internal Server Error" });
  }
});

// Add activity (notes, etc.)

const addActivity = asyncHandler(async (req, res) => {
  const {
    leadId,
    activityType,
    activityTitle,
    title,
    description,
    activityCategory,
    activitySubType,
    metadata,
    data = null,
  } = req.body;
  if (!leadId || !activityType) {
    return res.status(400).json({ message: "leadId and activityType are required" });
  }

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;

  try {
    const lead = await Lead.findOne(leadScopedFilter(scope, { _id: leadId }));
    if (!lead) {
      return res.status(404).json({ message: "Lead not found or access denied" });
    }

    // Map frontend fields for notes: title -> activityTitle, activityCategory required
    const resolvedTitle = activityTitle || title || "Note";
    const resolvedCategory = activityCategory || "manual";
    const resolvedSubType = activitySubType || "manual_note";

    const activityPayload = {
      user: scope.userId,
      agencyId: scope.agencyId,
      authorName: ((targetUser.firstName || "") + " " + (targetUser.lastName || "")).trim() || targetUser.email,
      leadId,
      activityType,
      activityTitle: resolvedTitle,
      activityCategory: resolvedCategory,
      activitySubType: resolvedSubType,
      description: description || null,
      metadata: metadata || null,
      data: data || null,
      isSystemGenerated: false,
      performedBy: targetUser._id,
    };

    // Add icon/color for manual notes
    if (resolvedSubType === "manual_note") {
      activityPayload.icon = "sticky-note";
      activityPayload.color = "#6366f1";
    }

    await Activity.create(activityPayload);
    return res.status(200).json({ message: "Activity added successfully" });
  } catch (error) {
    console.error("[addActivity] Error:", error);
    return res.status(500).json({ message: error.message || "Internal Server Error" });
  }
});

// Get activity logs
const getActivityLogs = asyncHandler(async (req, res) => {
  const { leadId } = req.params;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  try {
    // Verify the lead is in scope before reading its activity trail.
    const lead = await Lead.findOne(leadScopedFilter(scope, { _id: leadId }));
    if (!lead) {
      return res.status(404).json({ message: "Lead not found" });
    }

    // Get all activities for this lead (using new enhanced Activity model)
    const activities = await Activity.find({ leadId })
      .populate('performedBy', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .lean();
    
    // Get calls from lead history - separate section for voice agent calls
    const callHistory = lead.callHistory || [];
    const calls = callHistory.map((call, index) => {
      const callStats = call.callStats || {};
      const outcome = call.outcome || callStats.outcome || 'Unknown';
      const duration = call.duration ?? callStats.duration ?? 0;
      const transcript = callStats.transcript || null;
      const summary = callStats.summary || null;
      const analysis = callStats.analysis || null;
      const recordingUrl = callStats.recordingUrl || null;
      
      return {
        _id: `call_${call.callId}_${index}`,
        callId: call.callId,
        timestamp: call.timestamp,
        status: call.status || 'success',
        outcome,
        duration,
        nextAction: call.nextAction,
        transcript,
        summary,
        analysis,
        recordingUrl,
        recordingPath: callStats.recordingPath || null,
        // Full callStats for backward compatibility
        callStats: callStats,
        data: call
      };
    }).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    
    // Activities only (exclude calls - they're in separate section)
    const sortedActivities = activities.sort((a, b) => {
      const dateA = a.createdAt instanceof Date ? a.createdAt : new Date(a.createdAt);
      const dateB = b.createdAt instanceof Date ? b.createdAt : new Date(b.createdAt);
      return dateB - dateA; // Descending order
    });
    
    return res.status(200).json({ 
      success: true,
      calls,
      activities: sortedActivities,
      activityLogs: sortedActivities, // Backward compatibility
      total: sortedActivities.length,
      callsCount: calls.length
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

//update activity
const updateActivity = asyncHandler(async (req, res) => {
  const { activityId } = req.params;
  const { activityType, activityTitle, data, leadId } = req.body;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;

  try {
    // Verify activity belongs to target user (via lead)
    if (leadId) {
      const lead = await Lead.findOne(leadScopedFilter(scope, { _id: leadId }));
      if (!lead) {
        return res.status(404).json({ message: "Lead not found or access denied" });
      }
      // Verify activity belongs to this lead
      const activity = await Activity.findOne({ _id: activityId, leadId });
      if (!activity) {
        return res.status(404).json({ message: "Activity not found or access denied" });
      }
    }

    const authorName = targetUser.firstName + " " + targetUser.lastName;
    await Activity.findByIdAndUpdate(activityId, { activityType, activityTitle, data, authorName });
    return res.status(200).json({ message: "Activity updated successfully" });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

//Delete activity
const deleteActivity = asyncHandler(async (req, res) => {
  const { activityId } = req.params;
  const { leadId } = req.body;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  try {
    // Verify activity belongs to target user (via lead)
    if (leadId) {
      const lead = await Lead.findOne(leadScopedFilter(scope, { _id: leadId }));
      if (!lead) {
        return res.status(404).json({ message: "Lead not found or access denied" });
      }
      // Verify activity belongs to this lead
      const activity = await Activity.findOne({ _id: activityId, leadId });
      if (!activity) {
        return res.status(404).json({ message: "Activity not found or access denied" });
      }
    }

    await Activity.findByIdAndDelete(activityId);
    return res.status(200).json({ message: "Activity deleted successfully" });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});




//create bulk leads
const createBulkLeads = asyncHandler(async (req, res) => {
  const { leads } = req.body;

  if (!leads || !Array.isArray(leads)) {
    return res.status(400).json({
      success: false,
      message: "Please provide an array of leads",
    });
  }
  console.log("leads: ", leads);

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  // Batch import: check the whole batch up front so a partial import cannot
  // straddle the limit.
  const bulkRefusal = await checkLimit(scope.agencyId, "leads", leads.length);
  if (bulkRefusal) return sendLimitError(res, bulkRefusal);
  const targetUser = scope.actingUser;

  try {
    const user = targetUser;
    const requiredFields = [
      "category",
      "firstName",
      "email",
      "phone",
      // leadSource is optional - can be configured in category schema
    ];
    const invalidLeads = leads.filter((lead) => {
      return requiredFields.some((field) => !lead[field]);
    });

    if (invalidLeads.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Some leads are missing required fields",
      });
    }
    // Format leads data
    // Remove system fields from user input (these are set as defaults)
    const systemFields = ['leadStage', 'currentStatus', 'finalOutcome', 'callStatus', 'callOutcome', 'queueStatus', 'subStage'];
    const formattedLeads = leads.map((lead) => {
      const formattedLead = {
        // Ownership comes from the resolved scope, never the request payload.
        user: scope.userId,
        agencyId: scope.agencyId,
        firstName: lead.firstName,
        lastName: lead.lastName ?? null,
        email: lead.email,
        phone: lead.phone,
        category: lead.category,
        // System defaults - these should not be set by user
        leadStage: "New",
        queueStatus: "pending",
        // finalOutcome and currentStatus will be null/undefined by default
      };
      
      // Add other fields from lead (excluding system fields)
      // Note: customFields removed - all fields come from configurable schema
      // Don't save empty strings for optional fields (city, country, leadSource) if not provided
      Object.keys(lead).forEach(key => {
        if (!systemFields.includes(key) && !formattedLead.hasOwnProperty(key)) {
          const value = lead[key];
          // Only include field if it has a non-empty value
          if (value !== null && value !== undefined && value !== "") {
            formattedLead[key] = value;
          }
        }
      });
      
      return formattedLead;
    });
    // Normalize phone numbers for duplicate checking
    const leadsWithNormalizedPhone = formattedLeads.map((lead) => ({
      ...lead,
      normalizedPhone: normalizePhone(lead.phone),
    }));

    // Filter out leads with invalid phone numbers
    const validLeads = leadsWithNormalizedPhone.filter(
      (lead) => lead.normalizedPhone
    );

    if (validLeads.length === 0) {
      return res.status(400).json({
        success: false,
        message: "All leads have invalid phone numbers",
      });
    }

    // Check for existing leads using primary key: user + normalizedPhone + category
    const existingLeads = await Lead.find(scopedFilter(scope, {
      $or: validLeads.map((lead) => ({
        normalizedPhone: lead.normalizedPhone,
        category: lead.category,
      })),
    }));
    console.log("existingLeads: ", existingLeads);
    const existingLeadSet = new Set(
      existingLeads.map(
        (lead) => `${lead.normalizedPhone}-${lead.category}`
      )
    );

    const filteredLeads = validLeads.filter(
      (lead) =>
        !existingLeadSet.has(`${lead.normalizedPhone}-${lead.category}`)
    );

    if (filteredLeads.length === 0) {
      return res.status(409).json({
        success: false,
        message: "All leads already exist",
      });
    }
    console.log("filteredLeads: ", filteredLeads);
    const createdLeads = await Lead.insertMany(filteredLeads);
    for (const lead of createdLeads) {
      // Check if the lead is in the DND list
      if (targetUser.dndListedNumbers.some((dnd) => dnd.phoneNumber === lead.phone)) {
        lead.isDnd = true;
      }
      await lead.save();

      // Log activity for bulk upload
      try {
        await activityService.logLeadCreated({
          leadId: lead._id,
          userId: scope.userId,
          agencyId: scope.agencyId,
          leadSource: "bulk_upload",
        });
      } catch {
        // Don't block lead creation if activity logging fails
      }

      // Add to Queue for processing
      await addLeadToQueue(lead._id, targetUser._id, lead.category);
    }

    res.status(201).json({
      success: true,
      message: `${createdLeads.length} leads created successfully`,
      data: createdLeads,
    });
  } catch (error) {
    // Handle duplicate key errors (e.g., duplicate email or phone)
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "Some leads have duplicate email or phone numbers",
      });
    }
    console.log(error);
    res.status(500).json({
      success: false,
      message: "Error creating leads",
      error: error.message,
    });
  }
});

// Get leads by pipeline
const getLeadsByPipeline = asyncHandler(async (req, res) => {
  const {
    stage,
    page = 1,
    limit = 10,
    search = "",
    city = "",
    mobile = "",
    emailFilter = "",
    dateFrom = "",
    dateTo = "",
    sortBy = "createdAt",
    sortDirection = "desc",
    sortOrder = "desc", // Frontend sends sortOrder, fallback to sortDirection
  } = req.query;

  // Convert pagination parameters to numbers
  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  try {
    // NOTE: this handler previously filtered by `user` only, with no agency
    // clause. The shared filter always adds `agencyId`.
    const query = leadScopedFilter(scope);

    // Add search filters - enhanced to include phone and email
    if (search && search.trim()) {
      query.$or = [
        { firstName: { $regex: search.trim(), $options: "i" } },
        { lastName: { $regex: search.trim(), $options: "i" } },
        { phone: { $regex: search.trim(), $options: "i" } },
        { email: { $regex: search.trim(), $options: "i" } },
      ];
    }
    
    if (city) {
      query.city = { $regex: city, $options: "i" };
    }
    if (mobile) {
      // Remove any non-digit characters for consistent phone number matching
      const cleanMobile = mobile.replace(/\D/g, "");
      query.phone = { $regex: cleanMobile, $options: "i" };
    }
    if (emailFilter) {
      query.email = { $regex: emailFilter, $options: "i" };
    }

    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) {
        const fromDate = new Date(dateFrom);
        fromDate.setHours(0, 0, 0, 0);
        query.createdAt.$gte = fromDate;
      }
      if (dateTo) {
        const toDate = new Date(dateTo);
        toDate.setHours(23, 59, 59, 999);
        query.createdAt.$lte = toDate;
      }
    }

    // Map the stage param to the correct field and value
    if (stage) {
      if (stage === "processing") {
        // Calling Queue
        query.leadStage = "processing";
      } else if (
        stage === "Meeting Booked" ||
        stage === "Whatsapp details" ||
        stage === "Tried Reaching" ||
        stage === "Other"
      ) {
        // Qualified, Whatsapp Sent, Dormant, Other
        query.finalOutcome = stage;
        query.leadStage = "Completed";
      } else if (stage === "junkordnd") {
        query.$or = [
          { finalOutcome: "Junk Lead" },
          { finalOutcome: "DND" },
          { isDnd: true },
        ];
      } else if (stage === "Not Interested") {
        // Not Interested (could be in callOutcome or leadStage)
        query.$or = [{ finalOutcome: "Not Interested" }];
      }
    }

    // Calculate skip value for pagination
    const skip = (pageNum - 1) * limitNum;

    // Get total count for pagination
    const totalLeads = await Lead.countDocuments(query);

    // Build sort object - handle both sortDirection and sortOrder
    const sortDirectionToUse = sortOrder || sortDirection;
    const sort = {};
    sort[sortBy] = sortDirectionToUse === "asc" ? 1 : -1;

    // Apply pagination and sorting to the query
    const leads = await Lead.find(query)
      .sort(sort)
      .skip(skip)
      .limit(limitNum);

    const categories = await Category.find({
      _id: { $in: leads.map((lead) => lead.category) },
    });
    const categoryMap = {};
    categories.forEach((cat) => {
      categoryMap[cat._id.toString()] = cat.category;
    });

    // Get counts for all stages
    const stageCounts = {};

    // Calling Queue (processing)
    const processingCount = await Lead.countDocuments(leadScopedFilter(scope, {
      leadStage: "processing",
    }));
    stageCounts["Calling Queue"] = processingCount;

    // Qualified (Meeting Booked)
    const qualifiedCount = await Lead.countDocuments(leadScopedFilter(scope, {
      finalOutcome: "Meeting Booked",
      leadStage: "Completed",
    }));
    stageCounts["Qualified"] = qualifiedCount;

    // Whatsapp Sent (Whatsapp details)
    const whatsappCount = await Lead.countDocuments(leadScopedFilter(scope, {
      finalOutcome: "Whatsapp details",
      leadStage: "Completed",
    }));
    stageCounts["Whatsapp Sent"] = whatsappCount;

    const otherCount = await Lead.countDocuments(leadScopedFilter(scope, {
      finalOutcome: "Other",
      leadStage: "Completed",
    }));
    stageCounts["Other"] = otherCount;
    
    // Not Interested
    const notInterestedCount = await Lead.countDocuments(leadScopedFilter(scope, {
      $or: [
        { callOutcome: "Not Interested" },
        { finalOutcome: "Not Interested", leadStage: "Completed" },
      ],
    }));
    stageCounts["Not Interested"] = notInterestedCount;

    // Dormant (Tried Reaching)
    const dormantCount = await Lead.countDocuments(leadScopedFilter(scope, {
      finalOutcome: "Tried Reaching",
      leadStage: "Completed",
    }));
    stageCounts["Dormant"] = dormantCount;

    // Junk/Dnd
    const junkDndCount = await Lead.countDocuments(leadScopedFilter(scope, {
      $or: [
        { finalOutcome: "Junk Lead" },
        { finalOutcome: "DND" },
        { isDnd: true },
      ],
    }));
    stageCounts["Junk/Dnd"] = junkDndCount;

    res.status(200).json({
      success: true,
      leads,
      categoryMap,
      stageCounts,
      totalCount: totalLeads, // Frontend expects totalCount
      pagination: {
        total: totalLeads,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalLeads / limitNum),
      },
    });
  } catch (error) {
    console.error("Error fetching leads:", error);
    res.status(500).json({
      success: false,
      message: "Error fetching leads",
      error: error.message,
    });
  }
}); 

// Export leads to Excel
const exportLeads = asyncHandler(async (req, res) => {
  try {
    const { limit, selectedFields, categoryId } = req.body;

    let scope;
    try {
      scope = await resolveTenantScope(req);
    } catch (err) {
      return handleScopeError(err, res);
    }

    // Always filtered by both agency and owning user (same as getAllLeads).
    const query = leadScopedFilter(scope);

    // Filter by category if provided
    if (categoryId) {
      query.category = categoryId;
    }
    
    // Count total leads for this user
    const totalLeadsCount = await Lead.countDocuments(query);
    console.log('Total leads in database for user:', totalLeadsCount);
    
    // Apply limit if specified - only for custom numbers, not for 'all'
    let leadsQuery = Lead.find(query);
    console.log('Export limit parameter:', limit, 'Type:', typeof limit);
    if (limit && limit !== 'all' && limit !== 'All') {
      console.log('Applying limit:', parseInt(limit));
      leadsQuery = leadsQuery.limit(parseInt(limit));
    } else {
      console.log('No limit applied - fetching all leads');
    }
    // For 'all' or 'All', no limit is applied - will fetch all leads
    
    // Populate category and call history if needed
    leadsQuery = leadsQuery.populate('category');
    if (selectedFields.includeCallHistory) {
      leadsQuery = leadsQuery.populate('callHistory');
    }
    
    const leads = await leadsQuery.sort({ createdAt: -1 });
    
    console.log('Total leads found:', leads.length);

    if (leads.length === 0) {
      return res.status(200).json({
        success: false,
        message: "No leads found to export",
      });
    }

    // Prepare data for Excel
    const excelData = leads.map((lead, index) => {
      const baseData = {};
      
      // Add selected fields based on user selection
      if (selectedFields.leadId) baseData['Lead ID'] = lead._id;
      if (selectedFields.firstName) baseData['First Name'] = lead.firstName || '';
      if (selectedFields.lastName) baseData['Last Name'] = lead.lastName || '';
      if (selectedFields.email) baseData['Email'] = lead.email || '';
      if (selectedFields.phone) baseData['Phone'] = lead.phone || '';
      if (selectedFields.category) baseData['Category'] = lead.category?.category || lead.category || '';
      if (selectedFields.city) baseData['City'] = lead.city || '';
      if (selectedFields.country) baseData['Country'] = lead.country || '';
      if (selectedFields.leadSource) baseData['Lead Source'] = lead.leadSource || '';
      if (selectedFields.leadStage) baseData['Lead Stage'] = lead.leadStage || '';
      if (selectedFields.subStage) baseData['Sub Stage'] = lead.subStage || '';
      if (selectedFields.finalOutcome) baseData['Final Outcome'] = lead.finalOutcome || '';
      if (selectedFields.totalAttempts) baseData['Total Attempts'] = lead.totalAttempts || 0;
      if (selectedFields.queueStatus) baseData['Queue Status'] = lead.queueStatus || '';
      if (selectedFields.isDnd) baseData['Is DND'] = lead.isDnd ? 'Yes' : 'No';
      if (selectedFields.createdAt) baseData['Created At'] = lead.createdAt ? new Date(lead.createdAt).toLocaleString() : '';
      if (selectedFields.updatedAt) baseData['Updated At'] = lead.updatedAt ? new Date(lead.updatedAt).toLocaleString() : '';

      // Add call history if requested - only include selected fields
      if (selectedFields.includeCallHistory && lead.callHistory && lead.callHistory.length > 0) {
        lead.callHistory.forEach((call, callIndex) => {
          const callPrefix = `Call ${callIndex + 1}`;
          if (selectedFields.callDuration) baseData[`${callPrefix} - Duration`] = call.duration ? `${Math.floor(call.duration)}s` : '';
          if (selectedFields.callStatus) baseData[`${callPrefix} - Status`] = call.status || '';
          if (selectedFields.callOutcome) baseData[`${callPrefix} - Outcome`] = call.outcome || '';
          if (selectedFields.callTimestamp) baseData[`${callPrefix} - Timestamp`] = call.timestamp ? new Date(call.timestamp).toLocaleString() : '';
          if (selectedFields.callId) baseData[`${callPrefix} - Call ID`] = call.callId || '';
          if (selectedFields.callSummary) {
            // Extract only the summary part from callStats.summary
            let summaryText = call.callStats?.summary || '';
            if (summaryText) {
              // Look for the "summary" field in the JSON structure
              const summaryMatch = summaryText.match(/"summary":"([^"]+)"/);
              if (summaryMatch) {
                summaryText = summaryMatch[1];
              } else {
                // If no JSON structure, try to extract summary before any JSON
                const jsonMatch = summaryText.match(/({[\s\S]*})/);
                if (jsonMatch) {
                  summaryText = summaryText.substring(0, jsonMatch.index).trim();
                }
              }
            }
            baseData[`${callPrefix} - Summary`] = summaryText;
          }
        });
      }

      return baseData;
    });

    // Create workbook and worksheet
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(excelData);

    // Set column widths dynamically based on selected fields
    const columnWidths = [];
    
    // Add widths for selected lead fields
    if (selectedFields.leadId) columnWidths.push({ wch: 25 });
    if (selectedFields.firstName) columnWidths.push({ wch: 15 });
    if (selectedFields.lastName) columnWidths.push({ wch: 15 });
    if (selectedFields.email) columnWidths.push({ wch: 25 });
    if (selectedFields.phone) columnWidths.push({ wch: 15 });
    if (selectedFields.category) columnWidths.push({ wch: 20 });
    if (selectedFields.city) columnWidths.push({ wch: 15 });
    if (selectedFields.country) columnWidths.push({ wch: 15 });
    if (selectedFields.leadSource) columnWidths.push({ wch: 20 });
    if (selectedFields.leadStage) columnWidths.push({ wch: 15 });
    if (selectedFields.subStage) columnWidths.push({ wch: 15 });
    if (selectedFields.finalOutcome) columnWidths.push({ wch: 20 });
    if (selectedFields.totalAttempts) columnWidths.push({ wch: 15 });
    if (selectedFields.queueStatus) columnWidths.push({ wch: 15 });
    if (selectedFields.isDnd) columnWidths.push({ wch: 10 });
    if (selectedFields.createdAt) columnWidths.push({ wch: 20 });
    if (selectedFields.updatedAt) columnWidths.push({ wch: 20 });

    // Add call history column widths if included
    if (selectedFields.includeCallHistory) {
      const callColumns = [];
      if (selectedFields.callDuration) callColumns.push({ wch: 15 });
      if (selectedFields.callStatus) callColumns.push({ wch: 15 });
      if (selectedFields.callOutcome) callColumns.push({ wch: 20 });
      if (selectedFields.callTimestamp) callColumns.push({ wch: 20 });
      if (selectedFields.callId) callColumns.push({ wch: 20 });
      if (selectedFields.callSummary) callColumns.push({ wch: 50 });
      
      // Add these widths for each call (assuming max 5 calls)
      for (let i = 0; i < 5; i++) {
        columnWidths.push(...callColumns);
      }
    }

    worksheet['!cols'] = columnWidths;

    // Add worksheet to workbook
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Leads');

    // Generate buffer
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    // Set response headers
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `leads_export_${timestamp}.xlsx`;
    
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);

    res.send(buffer);

  } catch (error) {
    console.error("Error exporting leads:", error);
    res.status(500).json({
      success: false,
      message: "Error exporting leads",
      error: error.message,
    });
  }
});





// // Get a single lead
// const getLead = asyncHandler(async (req, res) => {
//   const lead = await Lead.findById(req.params.id).populate("category");

//   if (!lead) {
//     res.status(404);
//     throw new Error("Lead not found");
//   }

//   // Check if lead belongs to user
//   if (lead.user.toString() !== req.user._id.toString()) {
//     res.status(401);
//     throw new Error("Not authorized to access this lead");
//   }

//   res.status(200).json({
//     success: true,
//     data: lead,
//   });
// });

// Update lead status
const updateLeadStatus = asyncHandler(async (req, res) => {
  const { leadStage, callStatus, callOutcome, bantScore } = req.body;
  const lead = await Lead.findById(req.params.id);

  if (!lead) {
    res.status(404);
    throw new Error("Lead not found");
  }

  // Check if lead belongs to user
  if (lead.user.toString() !== req.user._id.toString()) {
    res.status(401);
    throw new Error("Not authorized to update this lead");
  }

  // Update lead fields
  lead.leadStage = leadStage || lead.leadStage;
  lead.callStatus = callStatus || lead.callStatus;
  lead.callOutcome = callOutcome || lead.callOutcome;
  lead.bantScore = bantScore || lead.bantScore;

  await lead.save();

  res.status(200).json({
    success: true,
    data: lead,
  });
});

/**
 * Get leads with bookings for a given date (for "Booked for Today" page)
 * @route GET /lead/booked-for-date?date=YYYY-MM-DD
 */
const getBookedLeadsForDate = asyncHandler(async (req, res) => {
  const { date } = req.query;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetAgencyId = scope.agencyId;

  const queryDate = date ? new Date(date) : new Date();
  const startOfDay = new Date(queryDate.getFullYear(), queryDate.getMonth(), queryDate.getDate());
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);

  const leadQuery = leadScopedFilter(scope, {
    "lastBookingDetails.eventDate": { $gte: startOfDay, $lt: endOfDay },
  });

  const leads = await Lead.find(leadQuery)
    .sort({ "lastBookingDetails.eventDateTime": 1 })
    .populate("category", "category")
    .lean();

  const categoryMap = {};
  const categories = await Category.find({ agencyId: targetAgencyId }).lean();
  categories.forEach((c) => { categoryMap[c._id.toString()] = c.category; });

  res.status(200).json({
    success: true,
    data: leads,
    categoryMap,
    date: startOfDay.toISOString().split("T")[0],
  });
});

/**
 * Get leads with bookings for a date range (for Calendar page)
 * @route GET /lead/booked-for-range?start=YYYY-MM-DD&end=YYYY-MM-DD
 */
const getBookedLeadsForRange = asyncHandler(async (req, res) => {
  const { start, end } = req.query;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetAgencyId = scope.agencyId;

  // Parse dates and ensure they're in UTC
  let startOfRange, endOfRange;
  if (start) {
    // Parse date string (format: YYYY-MM-DD) and set to start of day in UTC
    const [year, month, day] = start.split('-').map(Number);
    startOfRange = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  } else {
    const today = new Date();
    startOfRange = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 0, 0, 0, 0));
  }

  if (end) {
    // Parse date string (format: YYYY-MM-DD) and set to end of day in UTC
    const [year, month, day] = end.split('-').map(Number);
    endOfRange = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
  } else {
    // Default to 30 days if no end date
    endOfRange = new Date(startOfRange);
    endOfRange.setUTCDate(endOfRange.getUTCDate() + 30);
    endOfRange.setUTCHours(23, 59, 59, 999);
  }

  const leadQuery = leadScopedFilter(scope, {
    "lastBookingDetails.eventDateTime": {
      $exists: true,
      $ne: null,
      $gte: startOfRange,
      $lte: endOfRange
    },
  });

  console.log('[Bookings] Query params:', {
    userId: scope.userId,
    agencyId: targetAgencyId,
    startOfRange: startOfRange.toISOString(),
    endOfRange: endOfRange.toISOString(),
    start,
    end
  });

  const leads = await Lead.find(leadQuery)
    .sort({ "lastBookingDetails.eventDateTime": 1 })
    .populate("category", "category name")
    .lean();

  console.log('[Bookings] Found leads:', {
    count: leads.length,
    leadIds: leads.map(l => l._id),
    eventDateTimes: leads.map(l => l.lastBookingDetails?.eventDateTime)
  });

  const categoryMap = {};
  const categories = await Category.find({ agencyId: targetAgencyId }).lean();
  categories.forEach((c) => { categoryMap[c._id.toString()] = c.category; });

  res.status(200).json({
    success: true,
    data: leads,
    categoryMap,
    startDate: startOfRange.toISOString().split("T")[0],
    endDate: endOfRange.toISOString().split("T")[0],
  });
});

// @desc Get distinct subStage values for a category (for "Current Status" filter dropdown)
// @route GET /lead/distinct-substages
// @access Protected
const getDistinctSubStages = asyncHandler(async (req, res) => {
  const { category = "" } = req.query;

  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  const mongoose = require('mongoose');
  const matchQuery = leadScopedFilter(scope, {
    subStage: { $nin: [null, ""] },
  });
  if (category) matchQuery.category = new mongoose.Types.ObjectId(category);

  try {
    const distinctValues = await Lead.distinct("subStage", matchQuery);
    // Filter out falsy values and sort alphabetically
    const values = distinctValues.filter(Boolean).sort((a, b) => a.localeCompare(b));
    return res.status(200).json({ subStages: values });
  } catch (error) {
    console.error("Error fetching distinct subStages:", error);
    return res.status(500).json({ message: "Error fetching status values" });
  }
});

module.exports = {
  getAllLeads,
  getLeadsByPipeline,
  getLeadDetails,
  createLead,
  updateLead,
  deleteLeads,
  bulkAssignLeads,
  bulkUpdateLeads,
  getLeadStats,
  getDNDNumbers,
  dndNumber,
  addBulkDnd,
  removeFromDnd,
  retryCall,  
  addActivity,
  getActivityLogs,
  updateActivity,
  deleteActivity,
  updateLeadStatus,
  createBulkLeads,
  exportLeads,
  getBookedLeadsForDate,
  getBookedLeadsForRange,
  getDistinctSubStages,
};
