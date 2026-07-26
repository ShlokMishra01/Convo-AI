const asyncHandler = require("express-async-handler");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const Agency = require("../models/agencyModel.js");
const User = require("../models/userModel.js");
const Configuration = require("../models/configurationModel.js");
const OutcomeDefinition = require("../models/outcomeDefinitionModel.js");
const CategoryLeadSchemaConfig = require("../models/categoryLeadSchemaConfigModel.js");
const SystemConfig = require("../models/systemConfigModel.js");
const { getFeatureFlags, setFeatureFlag } = require("../utils/featureFlags.js");
const { invalidateAgencyDomainsCache } = require("../config/corsOptions.js");
const { setupDomain, removeDomain } = require("../utils/domainAutomation.js");
const { defaultOutcomes } = require("../scripts/seedDefaultOutcomes.js");
const { defaultFieldDefinitions } = require("../scripts/seedDefaultFieldDefinitions.js");
const { initializeDefaultSchemas } = require("../scripts/initializeDefaultSchemas.js");
const { initializeUserFeatures } = require("../services/userInitializationService");

// @desc Switch agency (Super Admin)
// @route POST /super-admin/switch-agency
// @access Super Admin only
const switchAgency = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin, email } = req.body.user;
  const { agencyId } = req.body;

  // Verify super admin
  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  if (!agencyId) {
    return res.status(400).json({ 
      message: "Agency ID is required" 
    });
  }

  // Verify agency exists
  const agency = await Agency.findById(agencyId);
  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  // Create new JWT with activeAgencyId
  const accessToken = jwt.sign(
    {
      user: {
        email: email,
        role: "super_admin",
        agencyId: null,
        activeAgencyId: agencyId.toString(),
        activeUserId: null,
        isSuperAdmin: true,
      },
    },
    process.env.ACCESS_TOKEN,
    { expiresIn: "1d" }
  );

  return res.status(200).json({
    accessToken,
    agency: {
      id: agency._id,
      name: agency.name,
      credits: agency.credits,
      branding: agency.branding,
    },
    message: "Switched to agency view",
  });
});

// @desc Switch to agency and user (Super Admin)
// @route POST /super-admin/switch-agency-user
// @access Super Admin only
// @description Switch to any agency and any user in one go
const switchAgencyAndUser = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin, email } = req.body.user;
  const { agencyId, userId } = req.body;

  // Verify super admin
  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  if (!agencyId) {
    return res.status(400).json({ 
      message: "Agency ID is required" 
    });
  }

  if (!userId) {
    return res.status(400).json({ 
      message: "User ID is required" 
    });
  }

  // Verify agency exists
  const agency = await Agency.findById(agencyId);
  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  // Verify user exists
  const targetUser = await User.findById(userId);
  if (!targetUser) {
    return res.status(404).json({ 
      message: "User not found" 
    });
  }

  // Verify user belongs to the specified agency
  if (!targetUser.agencyId || targetUser.agencyId.toString() !== agencyId.toString()) {
    return res.status(403).json({ 
      message: "User does not belong to the specified agency" 
    });
  }

  // Verify user is active
  if (!targetUser.isActive) {
    return res.status(403).json({ 
      message: "User account is inactive" 
    });
  }

  // Create new JWT with activeAgencyId and activeUserId
  const accessToken = jwt.sign(
    {
      user: {
        email: email,
        role: "super_admin",
        agencyId: null,
        activeAgencyId: agencyId.toString(),
        activeUserId: userId.toString(),
        isSuperAdmin: true,
      },
    },
    process.env.ACCESS_TOKEN,
    { expiresIn: "1d" }
  );

  return res.status(200).json({
    accessToken,
    agency: {
      id: agency._id,
      name: agency.name,
      credits: agency.credits,
      branding: agency.branding,
    },
    user: {
      id: targetUser._id,
      email: targetUser.email,
      role: targetUser.role,
      credits: targetUser.credits,
    },
    message: "Switched to agency and user view",
  });
});

// @desc Reset agency view (Super Admin)
// @route POST /super-admin/reset-view
// @access Super Admin only
const resetAgencyView = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin, email } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  // Create new JWT without activeAgencyId
  const accessToken = jwt.sign(
    {
      user: {
        email: email,
        role: "super_admin",
        agencyId: null,
        activeAgencyId: null,
        activeUserId: null,
        isSuperAdmin: true,
      },
    },
    process.env.ACCESS_TOKEN,
    { expiresIn: "1d" }
  );

  return res.status(200).json({
    accessToken,
    message: "Reset to super admin view",
  });
});

// @desc Create agency
// @route POST /super-admin/agencies
// @access Super Admin only
const createAgency = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin, email } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const {
    name,
    email: agencyEmail,
    domain,
    domainType, // "default" or "custom"
    credits,
    maxUsers,
    maxLeads,
    bolchoToken,
    costFactor,
    primaryColor,
    secondaryColor,
    accentColor,
    footerText,
    logoUrl,
    timezone,
    dateFormat,
    currency,
    language,
    timeFormat,
    // Cost display settings
    showTotalCost,
    showAvgPricePerCall,
    // Agency owner credentials
    ownerEmail,
    ownerPassword,
    ownerFirstName,
    ownerLastName,
    ownerCompanyName,
    // Token edit permission for agency
    allowAgencyTokenEdit,
  } = req.body;

  // Validation
  if (!name || !agencyEmail || !domain || costFactor === undefined || costFactor === null) {
    return res.status(400).json({ 
      message: "Name, email, domain, and cost factor are required" 
    });
  }

  // If default domain, ensure it's exactly agency.bolcho.ai
  if (domainType === "default" && domain !== "agency.bolcho.ai") {
    return res.status(400).json({ 
      message: "Default domain must be agency.bolcho.ai" 
    });
  }

  if (costFactor < 0) {
    return res.status(400).json({ 
      message: "Cost factor must be greater than or equal to 0" 
    });
  }

  if (!ownerEmail || !ownerPassword || !ownerFirstName) {
    return res.status(400).json({ 
      message: "Agency owner credentials are required" 
    });
  }

  // Check if agency email already exists
  const existingAgency = await Agency.findOne({ email: agencyEmail });
  if (existingAgency) {
    return res.status(400).json({ 
      message: "Agency with this email already exists" 
    });
  }

  // Check if domain already exists (only for custom domains)
  // Default domain agencies all share agency.bolcho.ai, so skip uniqueness check for them
  if (domainType !== "default") {
    const existingDomain = await Agency.findOne({ "domains.domain": domain });
    if (existingDomain) {
      return res.status(400).json({ 
        message: "Domain already in use" 
      });
    }
  }

  // Check if owner email already exists
  const existingOwner = await User.findOne({ email: ownerEmail });
  if (existingOwner) {
    return res.status(400).json({ 
      message: "Owner email already registered" 
    });
  }

  try {
    // Get super admin user
    const superAdmin = await User.findOne({ email });

    // Create agency
    const agency = await Agency.create({
      name,
      email: agencyEmail,
      status: "active",
      credits: credits || 0,
      maxUsers: maxUsers || 10,
      maxLeads: maxLeads || 1000,
      bolchoToken: bolchoToken ? bolchoToken.trim() : undefined,
      costFactor: parseFloat(costFactor) || 18.7,
      allowAgencyTokenEdit: allowAgencyTokenEdit === true, // Defaults to false
      domains: [
        {
          domain: domain.trim().toLowerCase(),
          isActive: true,
          isVerified: false, // Will be verified later
          sslStatus: "pending",
        },
      ],
      branding: {
        logoUrl: logoUrl || null,
        primaryColor: primaryColor || "#2e98a4",
        secondaryColor: secondaryColor || "#e6f7f9",
        accentColor: accentColor || "#0284c7",
        footerText: footerText || null,
      },
      settings: {
        timezone: timezone || "UTC",
        dateFormat: dateFormat || "MM/DD/YYYY",
        currency: currency || "USD",
        language: language || "en",
        timeFormat: timeFormat || "12-hour",
        costDisplay: {
          showTotalCost: showTotalCost !== undefined ? showTotalCost : true, // Default: show costs
          showAvgPricePerCall: showAvgPricePerCall !== undefined ? showAvgPricePerCall : true, // Default: show costs
        },
      },
      createdBy: superAdmin._id,
    });

    // Create agency owner user with localization settings inherited from agency
    const hashedPassword = await bcrypt.hash(ownerPassword, 10);
    
    // Inherit localization settings from agency (same as we do for regular users)
    const ownerLocalization = {
      timezone: agency.settings?.timezone || "UTC",
      dateFormat: agency.settings?.dateFormat || "MM/DD/YYYY",
      timeFormat: agency.settings?.timeFormat || "12-hour",
      currency: agency.settings?.currency || "USD",
      language: agency.settings?.language || "en",
      costDisplay: {
        showTotalCost: agency.settings?.costDisplay?.showTotalCost !== undefined 
          ? agency.settings.costDisplay.showTotalCost 
          : true,
        showAvgPricePerCall: agency.settings?.costDisplay?.showAvgPricePerCall !== undefined 
          ? agency.settings.costDisplay.showAvgPricePerCall 
          : true,
      },
    };
    
    const owner = await User.create({
      email: ownerEmail,
      password: hashedPassword,
      role: "agency_owner",
      agencyId: agency._id,
      firstName: ownerFirstName,
      lastName: ownerLastName || "",
      companyName: ownerCompanyName || name,
      credits: agency.credits || 0, // Agency owner gets the same credits as agency
      costFactor: agency.costFactor, // Agency owner's costFactor = agency's costFactor (fixed)
      isActive: true,
      localization: ownerLocalization, // Save agency's localization settings in owner's user model
    });

    // Create configuration for owner
    await Configuration.create({
      user: owner._id,
      agencyId: agency._id,
      newLeadAction: "immediate",
      maxAttempts: 3,
      retryInterval: "fifteensec",
      callFreqCap: 5,
      holidayCall: false,
      startTime: "09:00",
      endTime: "18:00",
      responseActions: {
        retry: {
          action: "retry",
        },
      },
    });

    // Initialize default features for agency owner (field schema, outcomes)
    try {
      await initializeUserFeatures(owner._id, agency._id);
      console.log(`All features initialized for agency owner: ${owner.email}`);
    } catch (initError) {
      console.error("Error initializing features for owner:", initError);
      // Don't fail agency creation if initialization fails - features can be initialized later
    }

    // Create default category for owner (optional - can be created later)
    // Categories are user-specific, so owner can create their own

    // Invalidate CORS cache to include new agency domain
    invalidateAgencyDomainsCache();

    // Setup domain automatically (nginx + SSL) - run in background
    // Only setup SSL for custom domains, default domains use wildcard SSL
    // Skip setup in development mode
    const domainToSetup = agency.domains[0].domain;
    const agencyId = agency._id;
    const isDefaultDomain = domainType === "default" || domain === "agency.bolcho.ai";
    const isDevelopment = process.env.NODE_ENV !== 'production';
    const isLocalhostDomain = domainToSetup.includes('localhost') || domainToSetup.includes('127.0.0.1') || domainToSetup.includes('.local');
    
    // Skip domain setup in development or for localhost domains
    if (isDevelopment || isLocalhostDomain) {
      // Mark as active immediately (no SSL/Nginx needed in dev)
      await Agency.findByIdAndUpdate(
        agencyId,
        {
          $set: {
            'domains.0.isActive': true,
            'domains.0.isVerified': true,
            'domains.0.sslStatus': 'active',
            'domains.0.setupError': null,
          }
        }
      );
      console.log(`[Agency Creation] Development mode: Domain ${domainToSetup} marked as active (no SSL/Nginx setup needed)`);
    } else if (!isDefaultDomain) {
      // For custom domains in production, set up SSL via Certbot
      setupDomain(domainToSetup, true)
      .then(async (result) => {
        try {
          if (result.success) {
            // Update agency domain status using findByIdAndUpdate for reliability
            await Agency.findByIdAndUpdate(
              agencyId,
              {
                $set: {
                  'domains.0.isActive': true,
                  'domains.0.isVerified': true,
                  'domains.0.sslStatus': result.sslStatus || 'active',
                  'domains.0.setupError': null,
                }
              },
              { new: true }
            );
            console.log(`[Agency Creation] Domain ${domainToSetup} setup completed successfully`);
          } else {
            console.error(`[Agency Creation] Domain ${domainToSetup} setup failed:`, result.error);
            // Update domain status to error
            await Agency.findByIdAndUpdate(
              agencyId,
              {
                $set: {
                  'domains.0.sslStatus': 'error',
                  'domains.0.setupError': result.error || 'Unknown error',
                }
              }
            );
          }
        } catch (err) {
          console.error("Error updating domain status in database:", err);
        }
      })
      .catch(async (error) => {
        console.error(`[Agency Creation] Error setting up domain ${domainToSetup}:`, error);
        try {
          await Agency.findByIdAndUpdate(
            agencyId,
            {
              $set: {
                'domains.0.sslStatus': 'error',
                'domains.0.setupError': error.message || 'Unknown error',
              }
            }
          );
        } catch (err) {
          console.error("Error updating domain status:", err);
        }
      });
    } else {
      // For default domains, mark as active (assuming wildcard SSL is already configured)
      await Agency.findByIdAndUpdate(
        agencyId,
        {
          $set: {
            'domains.0.isActive': true,
            'domains.0.isVerified': true,
            'domains.0.sslStatus': 'active',
            'domains.0.setupError': null,
          }
        }
      );
      console.log(`[Agency Creation] Default domain ${domainToSetup} marked as active (using wildcard SSL)`);
    }

    return res.status(201).json({
      message: isDefaultDomain 
        ? "Agency created successfully with default domain." 
        : "Agency created successfully. Domain setup is in progress.",
      agency: {
        id: agency._id,
        name: agency.name,
        email: agency.email,
        domain: agency.domains[0].domain,
        credits: agency.credits,
        status: agency.status,
      },
      owner: {
        id: owner._id,
        email: owner.email,
        firstName: owner.firstName,
        lastName: owner.lastName,
      },
    });
  } catch (error) {
    console.error("Error creating agency:", error);
    return res.status(500).json({ 
      message: "Error creating agency", 
      error: error.message 
    });
  }
});

// @desc Get all agencies
// @route GET /super-admin/agencies
// @access Super Admin only
const getAllAgencies = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const { page = 1, limit = 10, search = "", status = "" } = req.query;
  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);
  const skip = (pageNum - 1) * limitNum;

  // Build query
  const query = {};
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { "domains.domain": { $regex: search, $options: "i" } },
    ];
  }
  if (status) {
    query.status = status;
  }

  const agencies = await Agency.find(query)
    .select("name email status isActive credits maxUsers maxLeads domains branding settings createdAt")
    .populate("createdBy", "email firstName lastName")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limitNum)
    .exec();

  const total = await Agency.countDocuments(query);

  // Get user count for each agency
  const agenciesWithStats = await Promise.all(
    agencies.map(async (agency) => {
      const userCount = await User.countDocuments({ agencyId: agency._id });
      return {
        ...agency.toObject(),
        userCount,
      };
    })
  );

  return res.status(200).json({
    agencies: agenciesWithStats,
    pagination: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    },
  });
});

// @desc Get agency by ID
// @route GET /super-admin/agencies/:id
// @access Super Admin only
const getAgencyById = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const { id } = req.params;
  const agency = await Agency.findById(id)
    .populate("createdBy", "email firstName lastName")
    .exec();

  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  // Get user count and list
  const users = await User.find({ agencyId: id })
    .select("email firstName lastName role credits isActive createdAt")
    .exec();

  return res.status(200).json({
    agency,
    users,
    userCount: users.length,
  });
});

// @desc Update agency
// @route PUT /super-admin/agencies/:id
// @access Super Admin only
const updateAgency = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const { id } = req.params;
  const agency = await Agency.findById(id);

  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  const {
    name,
    email: agencyEmail,
    status,
    credits,
    maxUsers,
    maxLeads,
    bolchoToken,
    costFactor,
    domain,
    primaryColor,
    secondaryColor,
    accentColor,
    footerText,
    logoUrl,
    timezone,
    dateFormat,
    timeFormat,
    currency,
    language,
    showTotalCost,
    showAvgPricePerCall,
    // Token edit permission for agency
    allowAgencyTokenEdit,
  } = req.body;

  // Update basic fields
  if (name) agency.name = name;
  if (agencyEmail) agency.email = agencyEmail;
  if (status) agency.status = status;
  if (credits !== undefined) {
    const newCredits = parseInt(credits);
    if (!isNaN(newCredits) && newCredits >= 0) {
      agency.credits = newCredits;
      // Sync credits to the agency owner user so the dashboard header reflects the change
      const agencyOwnerForCredits = await User.findOne({ agencyId: agency._id, role: "agency_owner" });
      if (agencyOwnerForCredits) {
        agencyOwnerForCredits.credits = newCredits;
        await agencyOwnerForCredits.save();
      }
    }
  }
  if (maxUsers) agency.maxUsers = maxUsers;
  if (maxLeads) agency.maxLeads = maxLeads;
  if (bolchoToken) agency.bolchoToken = bolchoToken.trim();
  if (allowAgencyTokenEdit !== undefined) agency.allowAgencyTokenEdit = allowAgencyTokenEdit;
  if (costFactor !== undefined) {
    const newCostFactor = parseFloat(costFactor);
    if (isNaN(newCostFactor) || newCostFactor < 0) {
      return res.status(400).json({
        message: "Cost factor must be a valid number greater than or equal to 0"
      });
    }
    agency.costFactor = newCostFactor;
    // Update agency owner's costFactor to match agency's costFactor
    const agencyOwner = await User.findOne({ agencyId: agency._id, role: "agency_owner" });
    if (agencyOwner) {
      agencyOwner.costFactor = newCostFactor;
      await agencyOwner.save();
    }
  }

  // Update domain
  let newDomainAdded = false;
  if (domain) {
    const domainIndex = agency.domains.findIndex(d => d.domain === domain);
    if (domainIndex === -1) {
      // Add new domain
      agency.domains.push({
        domain: domain.trim().toLowerCase(),
        isActive: true,
        isVerified: false,
        sslStatus: "pending",
      });
      newDomainAdded = true;
    }
  }

  // Update branding
  if (primaryColor || secondaryColor || accentColor || footerText !== undefined || logoUrl !== undefined) {
    if (!agency.branding) agency.branding = {};
    if (primaryColor) agency.branding.primaryColor = primaryColor;
    if (secondaryColor) agency.branding.secondaryColor = secondaryColor;
    if (accentColor) agency.branding.accentColor = accentColor;
    if (footerText !== undefined) agency.branding.footerText = footerText;
    if (logoUrl !== undefined) agency.branding.logoUrl = logoUrl;
  }

  // Update settings
  if (timezone || dateFormat || timeFormat || currency || language || showTotalCost !== undefined || showAvgPricePerCall !== undefined) {
    if (!agency.settings) {
      agency.settings = {
        timezone: timezone || "UTC",
        dateFormat: dateFormat || "MM/DD/YYYY",
        timeFormat: timeFormat || "12-hour",
        currency: currency || "USD",
        language: language || "en",
        costDisplay: {
          showTotalCost: showTotalCost !== undefined ? showTotalCost : true,
          showAvgPricePerCall: showAvgPricePerCall !== undefined ? showAvgPricePerCall : true,
        }
      };
    } else {
      if (timezone) agency.settings.timezone = timezone;
      if (dateFormat) agency.settings.dateFormat = dateFormat;
      if (timeFormat) agency.settings.timeFormat = timeFormat;
      if (currency) agency.settings.currency = currency;
      if (language) agency.settings.language = language;
      
      // Update cost display settings
      if (showTotalCost !== undefined || showAvgPricePerCall !== undefined) {
        if (!agency.settings.costDisplay) agency.settings.costDisplay = {};
        if (showTotalCost !== undefined) agency.settings.costDisplay.showTotalCost = showTotalCost;
        if (showAvgPricePerCall !== undefined) agency.settings.costDisplay.showAvgPricePerCall = showAvgPricePerCall;
      }
    }
    agency.markModified('settings');
    
    // Sync localization settings to agency owner
    const agencyOwnerForLoc = await User.findOne({ agencyId: agency._id, role: "agency_owner" });
    if (agencyOwnerForLoc) {
      if (!agencyOwnerForLoc.localization) agencyOwnerForLoc.localization = {};
      if (timezone) agencyOwnerForLoc.localization.timezone = timezone;
      if (dateFormat) agencyOwnerForLoc.localization.dateFormat = dateFormat;
      if (timeFormat) agencyOwnerForLoc.localization.timeFormat = timeFormat;
      if (currency) agencyOwnerForLoc.localization.currency = currency;
      if (language) agencyOwnerForLoc.localization.language = language;
      if (showTotalCost !== undefined || showAvgPricePerCall !== undefined) {
        if (!agencyOwnerForLoc.localization.costDisplay) agencyOwnerForLoc.localization.costDisplay = {};
        if (showTotalCost !== undefined) agencyOwnerForLoc.localization.costDisplay.showTotalCost = showTotalCost;
        if (showAvgPricePerCall !== undefined) agencyOwnerForLoc.localization.costDisplay.showAvgPricePerCall = showAvgPricePerCall;
      }
      agencyOwnerForLoc.markModified('localization');
      await agencyOwnerForLoc.save();
    }
  }

  await agency.save();

  // Invalidate CORS cache if domain or status changed (affects active domains)
  if (domain || status) {
    invalidateAgencyDomainsCache();
  }

  // Setup new domain automatically (nginx + SSL) - run in background
  // Skip in development mode
  if (newDomainAdded && domain) {
    const domainToSetup = domain.trim().toLowerCase();
    const isDevelopment = process.env.NODE_ENV !== 'production';
    const isLocalhostDomain = domainToSetup.includes('localhost') || domainToSetup.includes('127.0.0.1') || domainToSetup.includes('.local');
    
    // Skip domain setup in development
    if (isDevelopment || isLocalhostDomain) {
      // Mark as active immediately (no SSL/Nginx needed in dev)
      await Agency.findByIdAndUpdate(
        agency._id,
        {
          $set: {
            'domains.0.isActive': true,
            'domains.0.isVerified': true,
            'domains.0.sslStatus': 'active',
            'domains.0.setupError': null,
          }
        }
      );
      console.log(`[Agency Update] Development mode: Domain ${domainToSetup} marked as active (no SSL/Nginx setup needed)`);
    } else {
      setupDomain(domainToSetup, true)
        .then(async (result) => {
          if (result.success) {
            // Update agency domain status
            await Agency.findByIdAndUpdate(
              agency._id,
              {
                $set: {
                  'domains.0.isActive': true,
                  'domains.0.isVerified': true,
                  'domains.0.sslStatus': result.sslStatus || 'active',
                  'domains.0.setupError': null,
                }
              }
            );
            console.log(`[Agency Update] Domain ${domainToSetup} setup completed successfully`);
          } else {
            console.error(`[Agency Update] Domain ${domainToSetup} setup failed:`, result.error);
            // Update domain status to error with error message
            await Agency.findByIdAndUpdate(
              agency._id,
              {
                $set: {
                  'domains.0.sslStatus': 'error',
                  'domains.0.setupError': result.error || 'Unknown error',
                }
              }
            );
          }
        })
        .catch(async (error) => {
          console.error(`[Agency Update] Error setting up domain ${domainToSetup}:`, error);
          try {
            await Agency.findByIdAndUpdate(
              agency._id,
              {
                $set: {
                  'domains.0.sslStatus': 'error',
                  'domains.0.setupError': error.message || 'Unknown error',
                }
              }
            );
          } catch (err) {
            console.error("Error updating domain status:", err);
          }
        });
    }
  }

  return res.status(200).json({
    message: newDomainAdded ? "Agency updated successfully. Domain setup is in progress." : "Agency updated successfully",
    agency,
  });
});

// @desc Delete agency
// @route DELETE /super-admin/agencies/:id
// @access Super Admin only
const deleteAgency = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const { id } = req.params;
  const agency = await Agency.findById(id);

  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  // Get all domains before deletion for cleanup
  const domainsToRemove = agency.domains?.map(d => d.domain) || [];
  
  // Find all users associated with this agency (both agency_owner and agency_user)
  const agencyUsers = await User.find({ agencyId: id });
  const userIds = agencyUsers.map(user => user._id);
  
  // Delete all configurations for these users
  const Configuration = require("../models/configurationModel.js");
  if (userIds.length > 0) {
    await Configuration.deleteMany({ user: { $in: userIds } });
    console.log(`[Agency Deletion] Deleted ${userIds.length} user configuration(s) for agency ${id}`);
  }
  
  // Delete all users associated with this agency (agency_owner and agency_user)
  if (agencyUsers.length > 0) {
    await User.deleteMany({ agencyId: id });
    console.log(`[Agency Deletion] Deleted ${agencyUsers.length} user(s) (including agency owner) for agency ${id}`);
  }
  
  // Delete the agency
  await Agency.findByIdAndDelete(id);

  // Clean up Nginx configurations and domain files for each domain
  if (domainsToRemove.length > 0) {
    console.log(`[Agency Deletion] Cleaning up ${domainsToRemove.length} domain(s) for agency ${id}`);
    
    // Remove each domain's Nginx configuration
    const cleanupPromises = domainsToRemove.map(async (domain) => {
      try {
        const removed = await removeDomain(domain);
        if (removed) {
          console.log(`[Agency Deletion] Successfully removed domain configuration for ${domain}`);
        } else {
          console.warn(`[Agency Deletion] Failed to remove domain configuration for ${domain}`);
        }
      } catch (error) {
        console.error(`[Agency Deletion] Error removing domain ${domain}:`, error);
        // Continue with other domains even if one fails
      }
    });
    
    // Wait for all cleanup operations to complete (or fail gracefully)
    await Promise.allSettled(cleanupPromises);
    console.log(`[Agency Deletion] Domain cleanup completed for agency ${id}`);
  }

  // Invalidate CORS cache since agency domain is removed
  invalidateAgencyDomainsCache();

  return res.status(200).json({
    message: "Agency deleted successfully. Domain configurations have been removed.",
  });
});

// @desc Upload logo
// @route POST /super-admin/upload-logo
// @access Super Admin only
const uploadLogo = asyncHandler(async (req, res) => {
  // Note: req.user is set by the route middleware before multer processes the file
  // File validation is done in the route middleware
  
  if (!req.file) {
    return res.status(400).json({ 
      message: "No file uploaded. Please ensure you're sending a file with the field name 'logo' as multipart/form-data." 
    });
  }

  try {
    // File is already saved to disk by multer
    // Construct the full public URL
    // The file is saved in src/assets/logos/ and served via /assets/logos/
    const fileName = req.file.filename;
    
    // Get the backend base URL from environment or construct from request
    let backendUrl;
    if (process.env.NODE_ENV === 'production') {
      backendUrl = process.env.BACKEND_URL || 'https://agency-backend.bolcho.ai';
    } else {
      // In development, use the request origin or localhost
      const protocol = req.protocol || 'http';
      const host = req.get('host') || 'localhost:3500';
      backendUrl = `${protocol}://${host}`;
    }
    
    const logoUrl = `${backendUrl}/assets/logos/${fileName}`;

    return res.status(200).json({
      message: "Logo uploaded successfully",
      logoUrl,
    });
  } catch (error) {
    console.error("Error uploading logo:", error);
    return res.status(500).json({ 
      message: "Error uploading logo", 
      error: error.message 
    });
  }
});

// @desc Retry domain setup
// @route POST /super-admin/agencies/:id/retry-domain
// @access Super Admin only
const retryDomainSetup = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const { id } = req.params;
  const agency = await Agency.findById(id);

  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  if (!agency.domains || agency.domains.length === 0) {
    return res.status(400).json({ 
      message: "No domain configured for this agency" 
    });
  }

  const domainToSetup = agency.domains[0].domain;
  const isDevelopment = process.env.NODE_ENV !== 'production';
  const isLocalhostDomain = domainToSetup.includes('localhost') || domainToSetup.includes('127.0.0.1') || domainToSetup.includes('.local');

  // Skip domain setup in development
  if (isDevelopment || isLocalhostDomain) {
    // Mark as active immediately (no SSL/Nginx needed in dev)
    await Agency.findByIdAndUpdate(
      id,
      {
        $set: {
          'domains.0.isActive': true,
          'domains.0.isVerified': true,
          'domains.0.sslStatus': 'active',
          'domains.0.setupError': null,
        }
      }
    );
    return res.status(200).json({
      message: "Domain setup completed (development mode - no SSL/Nginx setup needed).",
    });
  }

  // Update domain status to pending
  await Agency.findByIdAndUpdate(
    id,
    {
      $set: {
        'domains.0.sslStatus': 'pending',
        'domains.0.isVerified': false,
      }
    }
  );

  // Setup domain automatically (nginx + SSL) - run in background
  setupDomain(domainToSetup, true)
    .then(async (result) => {
      try {
        if (result.success) {
          // Update agency domain status
          await Agency.findByIdAndUpdate(
            id,
            {
              $set: {
                'domains.0.isActive': true,
                'domains.0.isVerified': true,
                'domains.0.sslStatus': result.sslStatus || 'active',
              }
            }
          );
          console.log(`[Domain Retry] Domain ${domainToSetup} setup completed successfully`);
        } else {
          console.error(`[Domain Retry] Domain ${domainToSetup} setup failed:`, result.error);
          // Update domain status to error with error message
          await Agency.findByIdAndUpdate(
            id,
            {
              $set: {
                'domains.0.sslStatus': 'error',
                'domains.0.setupError': result.error || 'Unknown error',
              }
            }
          );
        }
      } catch (err) {
        console.error("Error updating domain status:", err);
      }
    })
    .catch((error) => {
      console.error(`[Domain Retry] Error setting up domain ${domainToSetup}:`, error);
      Agency.findByIdAndUpdate(
        id,
        {
          $set: {
            'domains.0.sslStatus': 'error',
            'domains.0.setupError': error.message || 'Unknown error',
          }
        }
      ).catch(err => console.error("Error updating domain status:", err));
    });

  return res.status(200).json({
    message: "Domain setup retry initiated. This may take a few minutes.",
  });
});

// @desc Activate/Deactivate agency
// @route PATCH /super-admin/agencies/:id/activate
// @access Super Admin only
const toggleAgencyStatus = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const { id } = req.params;
  const { isActive } = req.body;

  if (typeof isActive !== "boolean") {
    return res.status(400).json({ 
      message: "isActive must be a boolean value" 
    });
  }

  const agency = await Agency.findById(id);
  if (!agency) {
    return res.status(404).json({ 
      message: "Agency not found" 
    });
  }

  agency.isActive = isActive;
  await agency.save();

  // Cascade to all users in this agency
  const userResult = await User.updateMany(
    { agencyId: id },
    { $set: { isActive } }
  );

  return res.status(200).json({
    message: `Agency ${isActive ? "activated" : "deactivated"} successfully`,
    agency: {
      id: agency._id,
      name: agency.name,
      isActive: agency.isActive,
    },
    affectedUsers: userResult.modifiedCount,
  });
});

// @desc Get default outcome schema
// @route GET /super-admin/default-schemas/outcomes
// @access Super Admin only
const getDefaultOutcomeSchema = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ message: "Super admin access required" });
  }

  try {
    // Find system default outcomes (category: null)
    // Use a special system identifier - find first super admin user
    const systemUser = await User.findOne({ role: "super_admin" });
    if (!systemUser) {
      return res.status(404).json({ message: "System user not found. Please create a super admin user first." });
    }

    // Find or create system default outcome definition
    // For system defaults: category = null, user = system user, agencyId = null
    let defaultOutcomeDef = await OutcomeDefinition.findOne({
      category: null,
      user: systemUser._id,
      $or: [{ agencyId: null }, { agencyId: { $exists: false } }],
    });

    // If not found, create it with default outcomes
    if (!defaultOutcomeDef) {
      defaultOutcomeDef = await OutcomeDefinition.create({
        category: null,
        user: systemUser._id,
        agencyId: null,
        outcomes: defaultOutcomes,
        useDefaultOutcomes: false,
      });
    }

    return res.status(200).json({
      success: true,
      data: defaultOutcomeDef,
    });
  } catch (error) {
    console.error("Error getting default outcome schema:", error);
    return res.status(500).json({
      message: "Error retrieving default outcome schema",
      error: error.message,
    });
  }
});

// @desc Update default outcome schema
// @route PUT /super-admin/default-schemas/outcomes
// @access Super Admin only
const updateDefaultOutcomeSchema = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;
  const { outcomes } = req.body;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ message: "Super admin access required" });
  }

  if (!outcomes || !Array.isArray(outcomes)) {
    return res.status(400).json({ message: "Outcomes array is required" });
  }

  try {
    const systemUser = await User.findOne({ role: "super_admin" });
    if (!systemUser) {
      return res.status(404).json({ message: "System user not found" });
    }

    // Find or create system default outcome definition
    let defaultOutcomeDef = await OutcomeDefinition.findOne({
      category: null,
      user: systemUser._id,
      $or: [{ agencyId: null }, { agencyId: { $exists: false } }],
    });

    if (!defaultOutcomeDef) {
      defaultOutcomeDef = await OutcomeDefinition.create({
        category: null,
        user: systemUser._id,
        agencyId: null,
        outcomes: outcomes,
        useDefaultOutcomes: false,
      });
    } else {
      defaultOutcomeDef.outcomes = outcomes;
      await defaultOutcomeDef.save();
    }

    return res.status(200).json({
      success: true,
      message: "Default outcome schema updated successfully",
      data: defaultOutcomeDef,
    });
  } catch (error) {
    console.error("Error updating default outcome schema:", error);
    return res.status(500).json({
      message: "Error updating default outcome schema",
      error: error.message,
    });
  }
});

// @desc Get default lead schema
// @route GET /super-admin/default-schemas/lead-fields
// @access Super Admin only
const getDefaultLeadSchema = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ message: "Super admin access required" });
  }

  try {
    // Try to get from SystemConfig first
    let systemConfig = await SystemConfig.findOne({ configType: 'default_lead_schema' });
    
    if (!systemConfig) {
      // If not found, create with default field definitions
      systemConfig = await SystemConfig.create({
        configType: 'default_lead_schema',
        fieldConfigurations: defaultFieldDefinitions,
      });
      console.log(`Created default lead schema with ${defaultFieldDefinitions.length} fields`);
    }

    // Ensure fieldConfigurations exists and has data
    const fieldConfigurations = systemConfig.fieldConfigurations && systemConfig.fieldConfigurations.length > 0 
      ? systemConfig.fieldConfigurations 
      : defaultFieldDefinitions;

    console.log(`Returning ${fieldConfigurations.length} field configurations`);

    return res.status(200).json({
      success: true,
      data: {
        fieldConfigurations: fieldConfigurations,
        useDefaultSchema: true,
      },
    });
  } catch (error) {
    console.error("Error getting default lead schema:", error);
    return res.status(500).json({
      message: "Error retrieving default lead schema",
      error: error.message,
    });
  }
});

// @desc Update default lead schema
// @route PUT /super-admin/default-schemas/lead-fields
// @access Super Admin only
const updateDefaultLeadSchema = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;
  const { fieldConfigurations } = req.body;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ message: "Super admin access required" });
  }

  if (!fieldConfigurations || !Array.isArray(fieldConfigurations)) {
    return res.status(400).json({ message: "Field configurations array is required" });
  }

  try {
    // Find or create system config for default lead schema
    let systemConfig = await SystemConfig.findOne({ configType: 'default_lead_schema' });
    
    if (!systemConfig) {
      systemConfig = await SystemConfig.create({
        configType: 'default_lead_schema',
        fieldConfigurations: fieldConfigurations,
      });
    } else {
      systemConfig.fieldConfigurations = fieldConfigurations;
      await systemConfig.save();
    }
    
    return res.status(200).json({
      success: true,
      message: "Default lead schema updated successfully",
      data: {
        fieldConfigurations: systemConfig.fieldConfigurations,
        useDefaultSchema: true,
      },
    });
  } catch (error) {
    console.error("Error updating default lead schema:", error);
    return res.status(500).json({
      message: "Error updating default lead schema",
      error: error.message,
    });
  }
});

// @desc Initialize default schemas (creates if don't exist)
// @route POST /super-admin/default-schemas/initialize
// @access Super Admin only
const initializeDefaultSchemasHandler = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ message: "Super admin access required" });
  }

  try {
    const result = await initializeDefaultSchemas();
    
    if (result.success) {
      return res.status(200).json({
        success: true,
        message: "Default schemas initialized successfully",
        data: result,
      });
    } else {
      return res.status(500).json({
        success: false,
        message: "Failed to initialize default schemas",
        error: result.error,
      });
    }
  } catch (error) {
    console.error("Error initializing default schemas:", error);
    return res.status(500).json({
      success: false,
      message: "Error initializing default schemas",
      error: error.message,
    });
  }
});

// @desc Get platform branding
// @route GET /super-admin/platform-branding
// @access Super Admin only
const getPlatformBranding = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;
  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ message: "Super admin access required" });
  }

  const config = await SystemConfig.findOne({ configType: "platform_branding" });
  const defaults = {
    primaryColor: "#2e98a4",
    secondaryColor: "#e6f7f9",
    companyName: "Bolcho CRM",
    footerText: "Powered by Bolcho",
    logoUrl: null,
  };

  return res.status(200).json({
    success: true,
    branding: config?.configData || defaults,
  });
});

// @desc Update platform branding
// @route PUT /super-admin/platform-branding
// @access Super Admin only
const updatePlatformBranding = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;
  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ message: "Super admin access required" });
  }

  const { primaryColor, secondaryColor, accentColor, companyName, footerText, logoUrl } = req.body;

  const branding = { primaryColor, secondaryColor, accentColor, companyName, footerText, logoUrl };

  const config = await SystemConfig.findOneAndUpdate(
    { configType: "platform_branding" },
    { configType: "platform_branding", configData: branding },
    { upsert: true, new: true }
  );

  return res.status(200).json({
    success: true,
    branding: config.configData,
  });
});


// @desc   Read platform feature flags
// @route  GET /super-admin/feature-flags
// @access Super admin
const getFeatureFlagsHandler = asyncHandler(async (req, res) => {
  const flags = await getFeatureFlags({ fresh: true });
  return res.status(200).json({ flags });
});

// @desc   Turn a platform feature on or off
// @route  PUT /super-admin/feature-flags
// @access Super admin
const updateFeatureFlagHandler = asyncHandler(async (req, res) => {
  const { name, enabled } = req.body;
  if (!name || typeof enabled !== "boolean") {
    return res.status(400).json({ message: "Provide a flag name and enabled true/false" });
  }
  try {
    const flags = await setFeatureFlag(name, enabled);
    return res.status(200).json({
      message: `${name} ${enabled ? "enabled" : "disabled"}`,
      flags,
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

module.exports = {
  getFeatureFlagsHandler,
  updateFeatureFlagHandler,
  switchAgency,
  switchAgencyAndUser,
  resetAgencyView,
  createAgency,
  getAllAgencies,
  getAgencyById,
  updateAgency,
  deleteAgency,
  uploadLogo,
  retryDomainSetup,
  toggleAgencyStatus,
  getDefaultOutcomeSchema,
  updateDefaultOutcomeSchema,
  getDefaultLeadSchema,
  updateDefaultLeadSchema,
  initializeDefaultSchemas: initializeDefaultSchemasHandler,
  getPlatformBranding,
  updatePlatformBranding,
};

