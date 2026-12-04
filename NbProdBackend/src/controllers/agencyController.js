const asyncHandler = require("express-async-handler");
const jwt = require("jsonwebtoken");
const User = require("../models/userModel.js");
const { checkLimit, sendLimitError, getUsage } = require("../utils/planLimits.js");
const Agency = require("../models/agencyModel.js");
const SystemConfig = require("../models/systemConfigModel.js");
const { initializeUserFeatures } = require("../services/userInitializationService");
const { encrypt, decrypt } = require("../utils/encryption.js");

// Fetch platform branding from DB, falling back to env-configurable defaults.
// APP_NAME / APP_FOOTER let a self-hoster brand the product without code changes;
// they default to a neutral product name and no footer claim.
const getPlatformBrandingDefaults = async () => {
  const config = await SystemConfig.findOne({ configType: "platform_branding" });
  return config?.configData || {
    primaryColor: "#2e98a4",
    secondaryColor: "#e6f7f9",
    accentColor: "#0284c7",
    companyName: process.env.APP_NAME || "Voice CRM",
    footerText: process.env.APP_FOOTER || "",
    logoUrl: null,
  };
};

// @desc Get agency details (for agency owner)
// @route GET /api/agency/details
// @access Agency Owner only
const getAgencyDetails = asyncHandler(async (req, res) => {
  const { role, agencyId, isSuperAdmin } = req.body.user;

  // Verify agency owner or super admin
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  // For super admin, use activeAgencyId if set
  const targetAgencyId = isSuperAdmin 
    ? req.body.user.activeAgencyId || agencyId
    : agencyId;

  if (!targetAgencyId) {
    return res.status(400).json({ 
      message: "Agency context required" 
    });
  }

  // Get agency details
  const agency = await Agency.findById(targetAgencyId)
    .select("name email costFactor settings allowAgencyTokenEdit bolchoToken")
    .exec();

  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  // Build token info for response
  const tokenInfo = {};
  if (agency.allowAgencyTokenEdit || isSuperAdmin) {
    // Show masked token (last 4 chars visible)
    const rawToken = agency.bolchoToken || "";
    tokenInfo.hasToken = !!rawToken;
    tokenInfo.maskedToken = rawToken.length > 4
      ? "•".repeat(rawToken.length - 4) + rawToken.slice(-4)
      : rawToken ? "••••" : "";
    tokenInfo.canEdit = true;
  } else {
    tokenInfo.hasToken = !!agency.bolchoToken;
    tokenInfo.canEdit = false;
  }

  return res.status(200).json({
    agency: {
      id: agency._id,
      name: agency.name,
      email: agency.email,
      costFactor: agency.costFactor,
      settings: {
        costDisplay: {
          showTotalCost: agency.settings?.costDisplay?.showTotalCost !== undefined 
            ? agency.settings.costDisplay.showTotalCost 
            : true,
          showAvgPricePerCall: agency.settings?.costDisplay?.showAvgPricePerCall !== undefined 
            ? agency.settings.costDisplay.showAvgPricePerCall 
            : true,
        },
      },
      callingToken: tokenInfo,
    },
  });
});

// @desc Get agency by domain (Public - for branding)
// @route GET /api/agency/by-domain
// @access Public
const getAgencyByDomain = asyncHandler(async (req, res) => {
  const { domain } = req.query;

  if (!domain) {
    return res.status(400).json({ 
      message: "Domain is required" 
    });
  }

  // Normalize domain (remove protocol, www, port, etc.)
  const normalizedDomain = domain
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split(':')[0] // Remove port
    .toLowerCase()
    .trim();

  // Find agency by domain
  const agency = await Agency.findOne({
    "domains.domain": normalizedDomain,
    "domains.isActive": true,
    status: "active",
  })
    .select("name email branding settings")
    .exec();

  // Fetch platform defaults to use as fallbacks for missing agency branding fields
  const platformBranding = await getPlatformBrandingDefaults();

  if (!agency) {
    return res.status(200).json({
      agency: null,
      branding: platformBranding,
      isDefault: true,
    });
  }

  return res.status(200).json({
    agency: {
      id: agency._id,
      name: agency.name,
      email: agency.email,
    },
    branding: {
      logoUrl: agency.branding?.logoUrl || platformBranding.logoUrl,
      primaryColor: agency.branding?.primaryColor || platformBranding.primaryColor,
      secondaryColor: agency.branding?.secondaryColor || platformBranding.secondaryColor,
      accentColor: agency.branding?.accentColor || platformBranding.accentColor,
      footerText: agency.branding?.footerText || platformBranding.footerText,
      companyName: agency.name,
    },
    isDefault: false,
  });
});

// @desc Switch user (Agency Owner or Super Admin)
// @route POST /api/agency/switch-user
// @access Agency Owner or Super Admin
// @description 
//   - Agency Owner: Can switch to any user in their agency
//   - Super Admin: Can switch to any user in any agency (can provide agencyId in request)
const switchUser = asyncHandler(async (req, res) => {
  const { role, agencyId, email, isSuperAdmin } = req.body.user;
  const { userId, agencyId: requestedAgencyId } = req.body;

  // Verify agency owner or super admin
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner or super admin access required" 
    });
  }

  if (!userId) {
    return res.status(400).json({ 
      message: "User ID is required" 
    });
  }

  // Determine target agency
  let targetAgencyId = null;
  
  if (isSuperAdmin) {
    // Super admin can switch to any user in any agency
    // Priority: requestedAgencyId > activeAgencyId > user's agencyId
    if (requestedAgencyId) {
      targetAgencyId = requestedAgencyId;
    } else if (req.body.user.activeAgencyId) {
      targetAgencyId = req.body.user.activeAgencyId;
    }
    // If no agency specified, we'll get it from the user
  } else {
    // Agency owner can only switch within their agency
    targetAgencyId = agencyId;
  }

  // Verify user exists
  const targetUser = await User.findById(userId);
  if (!targetUser) {
    return res.status(404).json({ 
      message: "User not found" 
    });
  }

  // If super admin didn't specify agency, use user's agency
  if (isSuperAdmin && !targetAgencyId) {
    if (!targetUser.agencyId) {
      return res.status(400).json({ 
        message: "User does not belong to any agency" 
      });
    }
    targetAgencyId = targetUser.agencyId;
  }

  // Verify user belongs to the target agency (for agency owner, or if super admin specified agency)
  if (targetUser.agencyId && targetAgencyId) {
    if (targetUser.agencyId.toString() !== targetAgencyId.toString()) {
      // Super admin can still switch if they didn't specify an agency (they're switching to user's agency)
      if (!isSuperAdmin || requestedAgencyId) {
        return res.status(403).json({ 
          message: "User does not belong to the specified agency" 
        });
      }
      // Update targetAgencyId to match user's agency
      targetAgencyId = targetUser.agencyId;
    }
  }

  // Verify user is active
  if (!targetUser.isActive) {
    return res.status(403).json({ 
      message: "User account is inactive" 
    });
  }

  // Get agency for response
  const agency = targetAgencyId ? await Agency.findById(targetAgencyId) : null;

  // Create new JWT with activeUserId and activeAgencyId
  const accessToken = jwt.sign(
    {
      user: {
        email: email, // Keep original email (owner/admin)
        role: role,
        agencyId: isSuperAdmin ? null : agencyId.toString(),
        activeAgencyId: isSuperAdmin ? (targetAgencyId ? targetAgencyId.toString() : null) : null,
        activeUserId: userId.toString(),
        isSuperAdmin: isSuperAdmin || false,
      },
    },
    process.env.ACCESS_TOKEN,
    { expiresIn: "1d" }
  );

  return res.status(200).json({
    accessToken,
    user: {
      id: targetUser._id,
      email: targetUser.email,
      role: targetUser.role,
      credits: targetUser.credits,
    },
    agency: agency ? {
      id: agency._id,
      name: agency.name,
      credits: agency.credits,
    } : null,
    message: "Switched to user view",
  });
});

// @desc Reset user view (Agency Owner)
// @route POST /api/agency/reset-view
// @access Agency Owner only
const resetUserView = asyncHandler(async (req, res) => {
  const { role, agencyId, email, isSuperAdmin } = req.body.user;

  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  // Get agency for response
  const agency = await Agency.findById(isSuperAdmin ? req.body.user.activeAgencyId : agencyId);

  // Create new JWT without activeUserId
  const accessToken = jwt.sign(
    {
      user: {
        email: email,
        role: role,
        agencyId: isSuperAdmin ? null : agencyId.toString(),
        activeAgencyId: isSuperAdmin ? req.body.user.activeAgencyId : null,
        activeUserId: null,
        isSuperAdmin: isSuperAdmin || false,
      },
    },
    process.env.ACCESS_TOKEN,
    { expiresIn: "1d" }
  );

  return res.status(200).json({
    accessToken,
    agency: agency ? {
      id: agency._id,
      name: agency.name,
      credits: agency.credits,
    } : null,
    message: "Reset to own view",
  });
});

// @desc Get users in agency
// @route GET /api/agency/users
// @access Agency Owner or Super Admin
const getAgencyUsers = asyncHandler(async (req, res) => {
  const { role, agencyId, isSuperAdmin } = req.body.user;

  // Verify agency owner or super admin
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  // For super admin, use activeAgencyId if set
  const targetAgencyId = isSuperAdmin 
    ? req.body.user.activeAgencyId || agencyId
    : agencyId;

  if (!targetAgencyId) {
    return res.status(400).json({ 
      message: "Agency context required" 
    });
  }

  // Get all users in agency
  const users = await User.find({ 
    agencyId: targetAgencyId 
  }).select("email firstName lastName role credits costFactor isActive createdAt localization").exec();

  return res.status(200).json({
    users: users,
  });
});

// @desc Create user in agency
// @route POST /api/agency/users
// @access Agency Owner only
const createAgencyUser = asyncHandler(async (req, res) => {
  const { role, agencyId, isSuperAdmin } = req.body.user;
  const { 
    email, 
    password, 
    firstName, 
    lastName, 
    companyName, 
    costFactor, 
    timezone,
    dateFormat,
    timeFormat,
    currency,
    language,
    showTotalCost, 
    showAvgPricePerCall 
  } = req.body;
  const bcrypt = require("bcrypt");

  // Verify agency owner
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  // For super admin, use activeAgencyId if set
  const targetAgencyId = isSuperAdmin 
    ? req.body.user.activeAgencyId || agencyId
    : agencyId;

  if (!targetAgencyId) {
    return res.status(400).json({ 
      message: "Agency context required" 
    });
  }

  // Verify agency exists and check limits
  const agency = await Agency.findById(targetAgencyId);
  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  // Seat limit comes from the subscription plan. `agency.maxUsers` was a
  // per-document field that plans now supersede.
  const seatRefusal = await checkLimit(targetAgencyId, "humanAgents");
  if (seatRefusal) return sendLimitError(res, seatRefusal);

  // Validate required fields
  if (!email || !password || !firstName || !lastName) {
    return res.status(400).json({ 
      message: "Email, password, first name, and last name are required" 
    });
  }

  // Validate costFactor is required and >= agency's costFactor
  if (costFactor === undefined || costFactor === null) {
    return res.status(400).json({ 
      message: "Cost factor is required" 
    });
  }

  const userCostFactor = parseFloat(costFactor);
  if (isNaN(userCostFactor) || userCostFactor < 0) {
    return res.status(400).json({ 
      message: "Cost factor must be a valid number greater than or equal to 0" 
    });
  }

  if (userCostFactor < agency.costFactor) {
    return res.status(400).json({ 
      message: `Cost factor must be greater than or equal to agency's cost factor (${agency.costFactor})` 
    });
  }

  // Check if email already exists
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    return res.status(400).json({ 
      message: "User with this email already exists" 
    });
  }

  // Hash password
  const hashedPassword = await bcrypt.hash(password, 10);

  // Prepare localization settings - inherit from agency if not provided
  const localization = {};
  
  // Basic localization settings - use provided values or inherit from agency
  localization.timezone = timezone || agency.settings?.timezone || DEFAULT_SETTINGS.timezone;
  localization.dateFormat = dateFormat || agency.settings?.dateFormat || DEFAULT_SETTINGS.dateFormat;
  localization.timeFormat = timeFormat || agency.settings?.timeFormat || DEFAULT_SETTINGS.timeFormat;
  localization.currency = currency || agency.settings?.currency || DEFAULT_SETTINGS.currency;
  localization.language = language || agency.settings?.language || DEFAULT_SETTINGS.language;
  
  // Cost display settings - use provided values or inherit from agency
  localization.costDisplay = {
    showTotalCost: showTotalCost !== undefined 
      ? showTotalCost 
      : (agency.settings?.costDisplay?.showTotalCost !== undefined 
        ? agency.settings.costDisplay.showTotalCost 
        : true),
    showAvgPricePerCall: showAvgPricePerCall !== undefined 
      ? showAvgPricePerCall 
      : (agency.settings?.costDisplay?.showAvgPricePerCall !== undefined 
        ? agency.settings.costDisplay.showAvgPricePerCall 
        : true),
  };

  // Create user with 0 credits (credits will be allocated separately)
  const newUser = await User.create({
    email,
    password: hashedPassword,
    firstName,
    lastName,
    role: "agency_user",
    agencyId: targetAgencyId,
    companyName: companyName || agency.name,
    credits: 0, // Users start with 0 credits, allocated from agency pool
    costFactor: userCostFactor, // User's costFactor (must be >= agency's costFactor)
    isActive: true,
    localization, // Always save localization settings (inherited from agency if not provided)
  });

  // Create default configuration
  const Configuration = require("../models/configurationModel.js");
  await Configuration.create({
    user: newUser._id,
    agencyId: targetAgencyId,
    newLeadAction: "immediate",
    maxAttempts: 3,
    retryInterval: "fifteensec",
    callFreqCap: 5,
    holidayCall: false,
    startTime: "09:00",
    endTime: "18:00",
    responseActions: {
      retry: { action: "retry" },
    },
  });

  // Initialize default features for new user (field schema, outcomes)
  try {
    await initializeUserFeatures(newUser._id, targetAgencyId);
    console.log(`All features initialized for user: ${newUser.email}`);
  } catch (initError) {
    console.error("Error initializing features for user:", initError);
    // Don't fail user creation if initialization fails - features can be initialized later
  }

  // Note: Categories are user-specific and created manually by users
  // Each user (including agency owner) can create their own categories

  return res.status(201).json({
    message: "User created successfully",
    user: {
      id: newUser._id,
      email: newUser.email,
      firstName: newUser.firstName,
      lastName: newUser.lastName,
      role: newUser.role,
      credits: newUser.credits,
    },
  });
});

// @desc Update user in agency
// @route PUT /api/agency/users/:id
// @access Agency Owner only
const updateAgencyUser = asyncHandler(async (req, res) => {
  const { role, agencyId, isSuperAdmin } = req.body.user;
  const { id } = req.params;
  const { 
    email, 
    firstName, 
    lastName, 
    companyName, 
    isActive, 
    password, 
    costFactor, 
    timezone,
    dateFormat,
    timeFormat,
    currency,
    language,
    showTotalCost, 
    showAvgPricePerCall 
  } = req.body;
  const bcrypt = require("bcrypt");

  // Verify agency owner
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  // For super admin, use activeAgencyId if set
  const targetAgencyId = isSuperAdmin 
    ? req.body.user.activeAgencyId || agencyId
    : agencyId;

  if (!targetAgencyId) {
    return res.status(400).json({ 
      message: "Agency context required" 
    });
  }

  // Find user and verify they belong to agency
  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({ 
      message: "User not found" 
    });
  }

  if (user.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ 
      message: "User does not belong to this agency" 
    });
  }

  // Prevent changing agency owner role or costFactor
  if (user.role === "agency_owner" && role !== "super_admin") {
    return res.status(403).json({ 
      message: "Cannot modify agency owner" 
    });
  }

  // Get agency to validate costFactor
  const agency = await Agency.findById(targetAgencyId);
  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  // Validate and update costFactor (only for agency_user, not agency_owner)
  if (costFactor !== undefined && user.role === "agency_user") {
    const userCostFactor = parseFloat(costFactor);
    if (isNaN(userCostFactor) || userCostFactor < 0) {
      return res.status(400).json({ 
        message: "Cost factor must be a valid number greater than or equal to 0" 
      });
    }

    if (userCostFactor < agency.costFactor) {
      return res.status(400).json({ 
        message: `Cost factor must be greater than or equal to agency's cost factor (${agency.costFactor})` 
      });
    }

    user.costFactor = userCostFactor;
  }

  // Update fields
  if (email && email !== user.email) {
    // Check if new email is already taken
    const emailExists = await User.findOne({ email, _id: { $ne: id } });
    if (emailExists) {
      return res.status(400).json({ 
        message: "Email already in use" 
      });
    }
    user.email = email;
  }

  if (firstName) user.firstName = firstName;
  if (lastName) user.lastName = lastName;
  if (companyName) user.companyName = companyName;
  if (isActive !== undefined) user.isActive = isActive;

  // Update password if provided
  if (password) {
    user.password = await bcrypt.hash(password, 10);
  }

  // Update localization settings
  if (timezone || dateFormat || timeFormat || currency || language || showTotalCost !== undefined || showAvgPricePerCall !== undefined) {
    if (!user.localization) user.localization = {};
    
    // Basic localization settings
    if (timezone) user.localization.timezone = timezone;
    if (dateFormat) user.localization.dateFormat = dateFormat;
    if (timeFormat) user.localization.timeFormat = timeFormat;
    if (currency) user.localization.currency = currency;
    if (language) user.localization.language = language;
    
    // Cost display settings
    if (showTotalCost !== undefined || showAvgPricePerCall !== undefined) {
      if (!user.localization.costDisplay) user.localization.costDisplay = {};
      if (showTotalCost !== undefined) {
        user.localization.costDisplay.showTotalCost = showTotalCost;
      }
      if (showAvgPricePerCall !== undefined) {
        user.localization.costDisplay.showAvgPricePerCall = showAvgPricePerCall;
      }
    }
  }

  await user.save();

  return res.status(200).json({
    message: "User updated successfully",
    user: {
      id: user._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      credits: user.credits,
      costFactor: user.costFactor,
      isActive: user.isActive,
    },
  });
});

// @desc Activate/Deactivate user
// @route PATCH /api/agency/users/:id/activate
// @access Agency Owner only
const toggleUserStatus = asyncHandler(async (req, res) => {
  const { role, agencyId, isSuperAdmin } = req.body.user;
  const { id } = req.params;
  const { isActive } = req.body;

  // Verify agency owner
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  if (typeof isActive !== "boolean") {
    return res.status(400).json({ 
      message: "isActive must be a boolean value" 
    });
  }

  // For super admin, use activeAgencyId if set
  const targetAgencyId = isSuperAdmin 
    ? req.body.user.activeAgencyId || agencyId
    : agencyId;

  if (!targetAgencyId) {
    return res.status(400).json({ 
      message: "Agency context required" 
    });
  }

  // Find user and verify they belong to agency
  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({ 
      message: "User not found" 
    });
  }

  if (user.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ 
      message: "User does not belong to this agency" 
    });
  }

  // Prevent deactivating agency owner
  if (user.role === "agency_owner" && !isActive) {
    return res.status(403).json({ 
      message: "Cannot deactivate agency owner" 
    });
  }

  user.isActive = isActive;
  await user.save();

  return res.status(200).json({
    message: `User ${isActive ? "activated" : "deactivated"} successfully`,
    user: {
      id: user._id,
      email: user.email,
      isActive: user.isActive,
    },
  });
});

// @desc Delete user in agency
// @route DELETE /api/agency/users/:id
// @access Agency Owner only
const deleteAgencyUser = asyncHandler(async (req, res) => {
  const { role, agencyId, isSuperAdmin } = req.body.user;
  const { id } = req.params;

  // Verify agency owner
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  // For super admin, use activeAgencyId if set
  const targetAgencyId = isSuperAdmin 
    ? req.body.user.activeAgencyId || agencyId
    : agencyId;

  if (!targetAgencyId) {
    return res.status(400).json({ 
      message: "Agency context required" 
    });
  }

  // Find user and verify they belong to agency
  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({ 
      message: "User not found" 
    });
  }

  if (user.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ 
      message: "User does not belong to this agency" 
    });
  }

  // Prevent deleting agency owner
  if (user.role === "agency_owner") {
    return res.status(403).json({ 
      message: "Cannot delete agency owner" 
    });
  }

  // Delete user's configuration
  const Configuration = require("../models/configurationModel.js");
  await Configuration.deleteOne({ user: id });

  // Delete user
  await User.deleteOne({ _id: id });

  return res.status(200).json({
    message: "User deleted successfully",
  });
});

// @desc Allocate credits from agency owner to user
// @route POST /api/agency/users/:id/allocate-credits
// @access Agency Owner only
const allocateCreditsToUser = asyncHandler(async (req, res) => {
  const { role, agencyId, email, isSuperAdmin } = req.body.user;
  const { id } = req.params;
  const { amount } = req.body;

  // Verify agency owner
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  // For super admin, use activeAgencyId if set
  const targetAgencyId = isSuperAdmin 
    ? req.body.user.activeAgencyId || agencyId
    : agencyId;

  if (!targetAgencyId) {
    return res.status(400).json({ 
      message: "Agency context required" 
    });
  }

  // Validate amount
  if (!amount || amount <= 0) {
    return res.status(400).json({ 
      message: "Valid credit amount is required" 
    });
  }

  // Get agency owner (the person making the allocation)
  // For super admin, we need to find the actual agency owner of the target agency
  let agencyOwner;
  if (isSuperAdmin) {
    agencyOwner = await User.findOne({ 
      agencyId: targetAgencyId,
      role: "agency_owner"
    });
  } else {
    agencyOwner = await User.findOne({ 
      email: email, 
      agencyId: targetAgencyId,
      role: "agency_owner"
    });
  }

  if (!agencyOwner) {
    return res.status(403).json({ 
      message: "Agency owner not found" 
    });
  }

  // Check if agency owner has enough credits
  if (agencyOwner.credits < amount) {
    return res.status(400).json({ 
      message: `Insufficient credits. Available: ${agencyOwner.credits}, Requested: ${amount}` 
    });
  }

  // Find user and verify they belong to agency
  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({ 
      message: "User not found" 
    });
  }

  if (user.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ 
      message: "User does not belong to this agency" 
    });
  }

  // Prevent allocating to self
  if (user._id.toString() === agencyOwner._id.toString()) {
    return res.status(400).json({ 
      message: "Cannot allocate credits to yourself" 
    });
  }

  // Allocate credits: deduct from agency owner, add to user
  agencyOwner.credits -= amount;
  user.credits += amount;

  await agencyOwner.save();
  await user.save();

  return res.status(200).json({
    message: `Successfully allocated ${amount} credits to user`,
    agencyOwner: {
      id: agencyOwner._id,
      email: agencyOwner.email,
      credits: agencyOwner.credits,
    },
    user: {
      id: user._id,
      email: user.email,
      credits: user.credits,
    },
  });
});

// @desc Update calling provider token (Agency Owner, if allowed by super admin)
// @route PUT /api/agency/calling-token
// @access Agency Owner (gated by allowAgencyTokenEdit flag)
const updateAgencyToken = asyncHandler(async (req, res) => {
  const { role, agencyId, isSuperAdmin } = req.body.user;

  // Verify agency owner or super admin
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ 
      message: "Agency owner access required" 
    });
  }

  // For super admin, use activeAgencyId if set
  const targetAgencyId = isSuperAdmin 
    ? req.body.user.activeAgencyId || agencyId
    : agencyId;

  if (!targetAgencyId) {
    return res.status(400).json({ 
      message: "Agency context required" 
    });
  }

  const agency = await Agency.findById(targetAgencyId);
  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  // Check if agency owner is allowed to edit token (super admin always can)
  if (!isSuperAdmin && !agency.allowAgencyTokenEdit) {
    return res.status(403).json({ 
      message: "Token editing is not enabled for this agency. Contact your administrator." 
    });
  }

  const { token } = req.body;
  if (!token || typeof token !== "string" || !token.trim()) {
    return res.status(400).json({ 
      message: "A valid token is required" 
    });
  }

  agency.bolchoToken = token.trim();
  await agency.save();

  return res.status(200).json({
    message: "Calling provider token updated successfully",
  });
});

/*
 * ── AI provider keys ────────────────────────────────────────────────────────
 * Workspace Groq/Gemini keys are encrypted at rest and only returned masked.
 */

// Resolve which agency the request acts on (owner → own; super admin → active).
function resolveTargetAgencyId(reqUser) {
  const { agencyId, isSuperAdmin } = reqUser;
  return isSuperAdmin ? reqUser.activeAgencyId || agencyId : agencyId;
}

// Keep a recognisable prefix and suffix without returning the credential.
function maskKey(key) {
  if (!key) return null;
  if (key.length <= 12) return "•".repeat(key.length);
  return `${key.slice(0, 5)}…${key.slice(-4)}`;
}

// @desc  Report AI provider key status without exposing credentials
// @route GET /api/agency/ai-key
// @access Agency owner / super admin
const getAiKeyStatus = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ message: "Agency owner access required" });
  }

  const targetAgencyId = resolveTargetAgencyId(req.body.user);
  if (!targetAgencyId) {
    return res.status(400).json({ message: "Agency context required" });
  }

  const agency = await Agency.findById(targetAgencyId).select("+groqApiKey +geminiApiKey");
  if (!agency) {
    return res.status(404).json({ message: "Agency not found" });
  }

  const providerStatus = (provider) => {
    const encrypted = agency[`${provider}ApiKey`];
    let maskedKey = null;
    if (encrypted) {
      try { maskedKey = maskKey(decrypt(encrypted)); }
      catch { maskedKey = "•••• (unreadable — re-enter your key)"; }
    }
    return { hasWorkspaceKey: Boolean(encrypted), maskedKey, envFallbackAvailable: Boolean(process.env[`${provider.toUpperCase()}_API_KEY`]) };
  };
  return res.status(200).json({ groq: providerStatus("groq"), gemini: providerStatus("gemini") });
});

// @desc  Set/replace this workspace's Groq or Gemini key
// @route PUT /api/agency/ai-key
// @access Agency owner / super admin
const updateAiKey = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ message: "Agency owner access required" });
  }

  const targetAgencyId = resolveTargetAgencyId(req.body.user);
  if (!targetAgencyId) {
    return res.status(400).json({ message: "Agency context required" });
  }

  const { apiKey } = req.body;
  const provider = req.body.provider;
  if (!["groq", "gemini"].includes(provider)) return res.status(400).json({ message: "Choose Groq or Gemini" });
  if (!apiKey || typeof apiKey !== "string" || !apiKey.trim()) {
    return res.status(400).json({ message: `A ${provider} API key is required` });
  }
  if (provider === "groq" && !apiKey.trim().startsWith("gsk_")) return res.status(400).json({ message: "That doesn't look like a Groq API key" });
  if (provider === "gemini" && !/^(AQ\.|AIza)/.test(apiKey.trim())) return res.status(400).json({ message: "That doesn't look like a Gemini API key" });

  const agency = await Agency.findById(targetAgencyId);
  if (!agency) {
    return res.status(404).json({ message: "Agency not found" });
  }

  agency[`${provider}ApiKey`] = encrypt(apiKey.trim());
  await agency.save();

  return res.status(200).json({
    message: `${provider} API key saved. Call analysis will use it as ${provider === "groq" ? "the primary provider" : "a fallback provider"}.`,
    maskedKey: maskKey(apiKey.trim()),
  });
});

// @desc  Remove a workspace AI key (revert to env fallback, if any)
// @route DELETE /api/agency/ai-key
// @access Agency owner / super admin
const deleteAiKey = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;
  if (role !== "agency_owner" && !isSuperAdmin) {
    return res.status(403).json({ message: "Agency owner access required" });
  }

  const targetAgencyId = resolveTargetAgencyId(req.body.user);
  if (!targetAgencyId) {
    return res.status(400).json({ message: "Agency context required" });
  }

  const agency = await Agency.findById(targetAgencyId);
  if (!agency) {
    return res.status(404).json({ message: "Agency not found" });
  }

  const provider = req.query.provider;
  if (!["groq", "gemini"].includes(provider)) return res.status(400).json({ message: "Choose Groq or Gemini" });
  agency[`${provider}ApiKey`] = undefined;
  await agency.save();
  return res.status(200).json({ message: `${provider} API key removed.` });
});


// @desc   Plan, limits and live usage for the caller's workspace
// @route  GET /api/agency/usage
const getWorkspaceUsage = asyncHandler(async (req, res) => {
  const { agencyId, activeAgencyId } = req.user || {};
  const target = activeAgencyId || agencyId;
  if (!target) return res.status(400).json({ message: "No workspace in scope" });
  try {
    const usage = await getUsage(target);
    return res.status(200).json(usage);
  } catch (error) {
    return res.status(404).json({ message: error.message });
  }
});

module.exports = {
  getWorkspaceUsage,
  getAgencyByDomain,
  getAgencyDetails,
  switchUser,
  resetUserView,
  getAgencyUsers,
  createAgencyUser,
  updateAgencyUser,
  toggleUserStatus,
  deleteAgencyUser,
  allocateCreditsToUser,
  updateAgencyToken,
  getAiKeyStatus,
  updateAiKey,
  deleteAiKey,
};
