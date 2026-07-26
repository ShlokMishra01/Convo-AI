const asyncHandler = require("express-async-handler");
const User = require("../models/userModel");
const Lead = require("../models/leadModel");
const UnprocessedLead = require("../models/unprocessedLeadModel");
const leadanalytics = require("../models/leadanalytics");
const { create } = require("../models/configurationModel");
const { createLead } = require("./leadController");
const { addLeadToQueue } = require("../services/queueService");
const Category = require("../models/categoryModel");
const ProcessedLead = require("../models/processedLeadModel");
const activityService = require("../services/activityService");

const retryCall = asyncHandler(async (req, res) => {
  const { leadId, phoneNumber } = req.body;
  const { email } = req.headers;
  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    const lead = await ProcessedLead.findOne({ leadId });
    const originalLead = await Lead.findOne({ _id: leadId });
    if (!lead && !originalLead) {
      return res.status(404).json({ message: "Lead not found" });
    }
    if (lead.isDnd === true) {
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
      userId: user._id,
      categoryId: originalLead.category,
      status: "pending",
      nextAttemptTime: new Date(),
    });
    if (lead) {
      await ProcessedLead.deleteOne({ _id: lead._id });
    }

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

const getAllLeads = asyncHandler(async (req, res) => {
  const { email: userEmail } = req.headers;
  const {
    page = 1,
    limit = 10,
    search = "",
    city = "",
    mobile = "",
    emailSearch = "", // Using emailSearch to avoid variable conflict
    dateFrom = "",
    dateTo = "",
    sortBy = "createdAt",
    sortDirection = "desc",
  } = req.query;



  const user = await User.findOne({ email: userEmail });
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  try {
    // Build query
    const query = { user: user._id };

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



    // Get total count
    const totalLeads = await Lead.countDocuments(query);

    // Calculate pagination
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Build sort
    const sort = {};
    sort[sortBy] = sortDirection === "asc" ? 1 : -1;

    // Get paginated leads
    const leads = await Lead.find(query).sort(sort).skip(skip).limit(limitNum);

    // Add isDND flag to each lead
    const leadsWithdndInfo = leads.map((lead) => ({
      ...lead.toObject(),
      isDND: user.dndListedNumbers.some(
        (dnd) => dnd.phoneNumber === lead.phone
      ),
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

const addLead = asyncHandler(async (req, res) => {
  const { userEmail } = req.body;
  const user = await User.findOne({ email: userEmail });
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }
  const {
    firstName,
    lastName = null,
    email,
    phone,
    city = null,
    country = null,
    leadSource,
    date,
    category,
  } = req.body;

  const lead = await Lead.findOne({ user, email, phone, category });
  if (lead) {
    return res.status(401).json({ message: "Lead already exists" });
  }

  if (!category) {
    return res.status(400).json({ message: "Voice agent is required" });
  }
  try {
    const newLead = new Lead({
      userId: user._id,
      firstName,
      lastName,
      email,
      phone,
      city,
      country,
      leadSource,
      category,
      creationTime: date || new Date(),
      user: { email: user.email, role: user.role },
    });
    await newLead.save();

    try {
      await activityService.logLeadCreated({
        leadId: newLead._id,
        userId: user._id,
        agencyId: user.agencyId,
        leadSource: "api",
      });
    } catch {
      // Don't block lead creation if activity logging fails
    }

    return res.status(201).json({ message: "Lead added successfully" });
  } catch (err) {
    console.log(err);
    return res
      .status(err.status || 500)
      .json({ message: err.message || "Internal Server Error" });
  }
});

const addLeads = asyncHandler(async (req, res) => {
  const { userId } = req.body;
  const leads = req.body.mappedleads;
  if (!userId || !leads || !leads.length) {
    return {
      error: { status: 400, message: "User ID and leads are required" },
    };
  }
  try {
    const user = await User.findById(userId);
    if (!user) {
      return { error: { status: 404, message: "User not found" } };
    }

    // Add user-specific fields to each lead
    const leadsToInsert = [];
    for (const lead of leads) {
      const category = await Category.findOne({
        category: lead.category,
        ownerEmail: userId,
      });
      if (!category) {
        console.error(`Category not found for lead: ${lead.email}`);
        continue;
      }
      const newLead = {
        user: user._id,
        firstName: lead.firstName,
        lastName: lead.lastName,
        email: lead.email,
        phone: lead.phone.replaceAll(" ", ""),
        category: category._id,
        city: lead.city,
        country: lead.country,
        leadSource: lead.leadSource,
      };
      leadsToInsert.push(newLead);
    }

    // Use MongoDB's `insertMany` with `ordered: false` to skip duplicates
    const result = await Lead.insertMany(leadsToInsert, { ordered: false });

    // Log activity for each created lead
    for (const lead of result) {
      try {
        await activityService.logLeadCreated({
          leadId: lead._id,
          userId: user._id,
          agencyId: user.agencyId,
          leadSource: "api",
        });
      } catch {
        // Don't block if activity logging fails
      }
    }

    return {
      success: true,
      message: "Leads processed successfully",
      addedLeads: result,
    };
  } catch (error) {
    // Handle duplicate key errors
    if (error.code === 11000) {
      return {
        error: {
          status: 400,
          message: "Some leads were duplicates and skipped",
        },
      };
    }
    console.error(error);
    return {
      error: {
        status: error.status || 500,
        message: error.message || "Internal Server Error",
      },
    };
  }
});
const deleteLeads = asyncHandler(async (req, res) => {
  const { email } = req.headers;
  const { leadIds } = req.body;
  if (!leadIds || !leadIds.length) {
    return res.status(400).json({ message: "No leads selected" });
  }
  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const result = await Lead.deleteMany({
      _id: { $in: leadIds },
      user: user._id,
    });
    const deleteLeads = await UnprocessedLead.deleteMany({
      leadId: { $in: leadIds },
      userId: user._id,
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "No leads found to delete" });
    }

    return res.status(200).json({ message: "Leads deleted successfully" });
  } catch (error) {
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});

const updateLead = asyncHandler(async (req, res) => {
  const { email } = req.headers;
  const { leadId } = req.params;
  const updateData = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    delete updateData.user;
    await Lead.updateOne({ _id: leadId }, updateData);

    return res.status(200).json({
      message: "Lead updated successfully",
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      message: error.message || "Internal Server Error",
    });
  }
});

const getLead = asyncHandler(async (req, res) => {
  const { email } = req.headers;
  const { leadId } = req.params;
  
  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
      
    }
    const data = await Lead.findOne({ _id: leadId })
      .select("queueStatus totalAttempts callHistory finalOutcome bantScore")
      .lean();
    if (!data) {
      return res
        .status(404)
        .json({ message: "No data available or User not authorized" });
    }
    // const leadOverview = data.leadOverview;
    // const leadTimeline = data.leadTimeline;
    // const finalOutcome = data.finalOutcome
    return res.status(200).json({ data });
  } catch (error) {
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});

const getDNDNumbers = asyncHandler(async (req, res) => {
  const { email } = req.headers;
  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }
  return res.status(200).json({ dndListedNumbers: user.dndListedNumbers });
});

const dndNumber = asyncHandler(async (req, res) => {
  const { email } = req.headers;
  const { phoneNumber } = req.body;

  if (!phoneNumber) {
    return res.status(400).json({ message: "Phone number is required" });
  }

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  // Check if number is already dnded
  if (user.dndListedNumbers.some((dnd) => dnd.phoneNumber === phoneNumber)) {
    return res.status(400).json({ message: "Number is already dnded" });
  }

  // Add number to dnd with timestamps
  user.dndListedNumbers.push({
    phoneNumber,
  });
  await user.save();
  const leads = await Lead.find({ user: user._id, phone: phoneNumber });
  if (leads && leads.length > 0) {
    for (const lead of leads) {
      lead.isDnd = true;
      await lead.save();
    }
  }

  return res.status(200).json({
    message: "Number dnded successfully",
    dndListedNumbers: user.dndListedNumbers,
  });
});

const removeFromDnd = asyncHandler(async (req, res) => {
  const { email } = req.headers;
  const { phoneNumber } = req.body;
  if (!phoneNumber) {
    return res.status(400).json({ message: "Phone number is required" });
  }

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  // Check if number is in dnd
  if (!user.dndListedNumbers.some((dnd) => dnd.phoneNumber === phoneNumber)) {
    return res.status(400).json({ message: "Number is not in dnd" });
  }

  // Remove number from dnd
  user.dndListedNumbers = user.dndListedNumbers.filter(
    (dnd) => dnd.phoneNumber !== phoneNumber
  );
  await user.save();

  const leads = await Lead.find({ user: user._id, phone: phoneNumber });
  if (leads && leads.length > 0) {
    for (const lead of leads) {
      lead.isDnd = false;
      lead.leadStage = "processing";
      lead.finalOutcome = "Other";
      lead.bantScore = 0;
      await lead.save();
      await addLeadToQueue(lead._id, user._id, lead.category);
    }
  }

  return res.status(200).json({
    message: "Number removed from dnd successfully",
    dndListedNumbers: user.dndListedNumbers,
  });
});

const addBulkDnd = asyncHandler(async (req, res) => {
  const { email, phoneNumbers } = req.body;
  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }
  if (!phoneNumbers || !phoneNumbers.length) {
    return res.status(400).json({ message: "Phone numbers are required" });
  }
  try {
    for (number of phoneNumbers) {
      if (!user.dndListedNumbers.some((dnd) => dnd.phoneNumber === number)) {
        const lead = await Lead.findOne({ user: user._id, phone: number });
        if (lead) {
          lead.isDnd = true;
          await lead.save();
        }
        user.dndListedNumbers.push({
          phoneNumber: number,
        });
      }
    }
    await user.save();
    return res.status(200).json({
      message: "Numbers dnded successfully",
    });
  } catch (error) {
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Internal Server Error" });
  }
});

module.exports = {
  getAllLeads,
  addLead,
  deleteLeads,
  updateLead,
  getLead,
  getDNDNumbers,
  dndNumber,
  removeFromDnd,
  addBulkDnd,
  addLeads,
  retryCall,
};
