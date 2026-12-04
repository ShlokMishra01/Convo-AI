const asyncHandler = require("express-async-handler");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const User = require("../models/userModel.js");
const Agency = require("../models/agencyModel.js");
const Partner = require("../models/partnerModel.js");
const { isFeatureEnabled } = require("../utils/featureFlags.js");
const VerificationToken = require("../models/verificationModel.js");
const { generateCookieName, getDomainFromRequest } = require("../utils/cookieUtils.js");
const nodemailer = require("nodemailer");
const Configuration = require("../models/configurationModel");
const { v4: uuidv4 } = require('uuid');

//@desc Register a user
//@route POST /api/register
//@access public
/*
 * Self-serve signup.
 *
 * Creates a workspace (Agency) and its owner together. Previously this endpoint:
 *
 *   - took `role` straight from the request body, and `super_admin` is a valid
 *     enum value — so any anonymous caller could mint themselves a platform
 *     super admin. That is the reason this rewrite exists.
 *   - never set `agencyId`, leaving every self-registered user orphaned and
 *     unable to see anything.
 *   - assigned a random uuid as `volaToken`, which is not a real calling key.
 *
 * The role is now hardcoded. A signup always produces the owner of a brand-new
 * workspace, and nothing about the request can change that.
 */

const registerUser = asyncHandler(async (req, res) => {
  const { companyName, firstName, lastName, email, password } = req.body;

  if (!companyName || !firstName || !email || !password) {
    return res.status(400).json({
      message: "Company name, first name, email and password are required",
    });
  }
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters" });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  const userAvailable = await User.findOne({ email: normalizedEmail });
  if (userAvailable) {
    return res.status(400).json({ message: "That email is already registered" });
  }

  let agency = null;
  let user = null;

  try {
    /*
     * The workspace.
     *
     * Deliberately NO domain entry. Direct customers are not white-label: they
     * all use the platform's own app domain, and per-tenant subdomains would
     * imply a custom URL that does not exist. `domains` is an array of
     * subdocuments, so an empty array is valid, and getAgencyByDomain already
     * falls back to platform branding when a host matches no workspace.
     *
     * Custom domains remain a Partner-tier capability, gated in domainController.
     *
     * Self-serve customers bring their own calling key and are billed by their
     * provider, so no credits are issued here.
     */
    agency = await Agency.create({
      name: String(companyName).trim(),
      email: normalizedEmail,
      status: "active",
      credits: 0,
      allowAgencyTokenEdit: true, // direct customers manage their own API key
      domains: [],
    });

    const hashedPassword = await bcrypt.hash(password, 10);

    user = await User.create({
      email: normalizedEmail,
      password: hashedPassword,
      role: "agency_owner", // hardcoded — never taken from the request
      agencyId: agency._id,
      firstName,
      lastName,
      activeEmail: normalizedEmail,
      companyName: String(companyName).trim(),
    });

    await Configuration.create({
      user: user._id,
      agencyId: agency._id,
      newLeadAction: "immediate",
      maxAttempts: 3,
      retryInterval: "fifteensec",
      callFreqCap: 5,
      holidayCall: false,
      startTime: "09:00",
      endTime: "18:00",
      responseActions: { retry: { action: "retry" } },
    });

    // Email verification. Mongo has no cross-document transaction here, so a
    // failure to send is not fatal — the account exists and the code can be
    // resent — but we surface it so the client can prompt.
    let verificationSent = false;
    try {
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      await VerificationToken.findOneAndDelete({ email: normalizedEmail });
      await VerificationToken.create({
        email: normalizedEmail,
        otp,
        expires: new Date(Date.now() + 10 * 60 * 1000),
      });
      verificationSent = await sendResetEmail(normalizedEmail, otp);
    } catch (mailError) {
      console.error("Signup verification email failed:", mailError.message);
    }

    return res.status(201).json({
      message: "Workspace created",
      workspace: { id: agency._id, name: agency.name },
      verificationSent,
    });
  } catch (error) {
    // Best-effort rollback so a half-built workspace doesn't block the email
    // from being reused.
    try {
      if (user?._id) await User.findByIdAndDelete(user._id);
      if (agency?._id) await Agency.findByIdAndDelete(agency._id);
    } catch (cleanupError) {
      console.error("Signup rollback failed:", cleanupError.message);
    }
    console.error("Error registering user:", error);
    return res.status(500).json({ message: "Could not create your workspace" });
  }
});

//@desc Login user
//@route POST auth/login
//@access public
const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: "All fields are mandatory" });
  }

  // Get domain from request and generate cookie name
  const domain = getDomainFromRequest(req);
  const cookieName = generateCookieName(domain);

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(403).json({ message: "User not found" });
  }

  if (!await bcrypt.compare(password, user.password)) {
    console.error("Invalid credentials");
    return res.status(401).json({ message: "Email or password is not valid" });
  }

  // Verify user is active
  if (!user.isActive) {
    return res.status(403).json({ message: "User account is inactive" });
  }

  // ===== SUPER ADMIN LOGIN =====
  if (user.role === "super_admin") {
    const accessToken = jwt.sign(
      {
        user: {
          email: user.email,
          role: user.role,
          agencyId: null,
          activeAgencyId: null,
          activeUserId: null,
          isSuperAdmin: true,
        },
      },
      process.env.ACCESS_TOKEN,
      { expiresIn: "1d" }
    );

    const refreshToken = jwt.sign(
      {
        email: user.email,
        role: user.role,
      },
      process.env.REFRESH_TOKEN,
      { expiresIn: "7d" }
    );

    res.cookie(cookieName, refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      accessToken,
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
        agencyId: null,
        isSuperAdmin: true,
      },
      cookieName, // Return cookie name so frontend knows which cookie to read
    });
  }

  // ===== PARTNER STAFF LOGIN =====
  // Partner staff do not belong to a workspace; they land in the partner
  // console and switch into a client from there.
  if (user.role === "partner_owner" || user.role === "partner_admin") {
    // The reseller tier is switchable. While it is off these accounts exist but
    // cannot sign in — the same message as a wrong password, so a disabled tier
    // is not discoverable from the login form.
    if (!(await isFeatureEnabled("partnerTier"))) {
      return res.status(401).json({ message: "Email or password is not valid" });
    }
    if (!user.partnerId) {
      return res.status(403).json({ message: "This account is not linked to a partner" });
    }
    const partner = await Partner.findById(user.partnerId);
    if (!partner) {
      return res.status(403).json({ message: "Partner not found" });
    }
    if (partner.status !== "active") {
      return res.status(403).json({ message: "Partner account is suspended" });
    }

    const accessToken = jwt.sign(
      {
        user: {
          email: user.email,
          role: user.role,
          agencyId: null,
          partnerId: String(user.partnerId),
          activeAgencyId: null,
          activeUserId: null,
          isSuperAdmin: false,
        },
      },
      process.env.ACCESS_TOKEN,
      { expiresIn: "1d" }
    );

    const refreshToken = jwt.sign(
      { email: user.email, role: user.role },
      process.env.REFRESH_TOKEN,
      { expiresIn: "7d" }
    );

    res.cookie(cookieName, refreshToken, {
      httpOnly: true, secure: true, sameSite: "none",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      accessToken,
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
        agencyId: null,
        partnerId: user.partnerId,
        isSuperAdmin: false,
      },
      partner: { id: partner._id, name: partner.name, credits: partner.credits },
      cookieName,
    });
  }

  // ===== AGENCY USER LOGIN =====
  // Verify user has agencyId
  if (!user.agencyId) {
    return res.status(403).json({ 
      message: "User is not assigned to an agency" 
    });
  }

  // Verify agency exists and is active
  const agency = await Agency.findById(user.agencyId);
  if (!agency) {
    return res.status(403).json({ 
      message: "Agency not found" 
    });
  }

  // Check if agency is deactivated
  if (agency.isActive === false) {
    return res.status(403).json({ 
      message: "Agency account is deactivated. Please contact support." 
    });
  }

  if (agency.status !== "active") {
    return res.status(403).json({ 
      message: "Agency is suspended or inactive" 
    });
  }

  // Create JWT with agencyId
  const accessToken = jwt.sign(
    {
      user: {
        email: user.email,
        role: user.role,
        agencyId: user.agencyId.toString(),
        activeAgencyId: null,
        activeUserId: null,
        isSuperAdmin: false,
      },
    },
    process.env.ACCESS_TOKEN,
    { expiresIn: "1d" }
  );

  const refreshToken = jwt.sign(
    {
      email: user.email,
      role: user.role,
      agencyId: user.agencyId.toString(),
    },
    process.env.REFRESH_TOKEN,
    { expiresIn: "7d" }
  );

  res.cookie(cookieName, refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return res.status(200).json({
    accessToken,
    user: {
      id: user._id,
      email: user.email,
      role: user.role,
      agencyId: user.agencyId,
      credits: user.credits,
      isSuperAdmin: false,
    },
    agency: {
      id: agency._id,
      name: agency.name,
      credits: agency.credits,
      branding: agency.branding,
    },
    cookieName, // Return cookie name so frontend knows which cookie to read
  });
});

//@desc Get user info
//@route POST /api/user/get-user
//@access private
const getUser = asyncHandler(async (req, res) => {
  const { email, role, agencyId, activeUserId, isSuperAdmin } = req.body.user;
  const activeEmail = req.body.activeEmail;
  
  // Determine target user
  let targetUser = null;
  let targetEmail = email;

  // For agency owner switching views
  if (role === "agency_owner" && activeUserId) {
    const activeUser = await User.findById(activeUserId);
    if (activeUser && activeUser.agencyId && activeUser.agencyId.toString() === agencyId.toString()) {
      targetUser = activeUser;
      targetEmail = activeUser.email;
    }
  } 
  // For super admin switching to specific user
  else if (isSuperAdmin && activeUserId) {
    const activeUser = await User.findById(activeUserId);
    if (activeUser) {
      targetUser = activeUser;
      targetEmail = activeUser.email;
    }
  }
  // For super admin switching to agency (no specific user) - use agency owner
  else if (isSuperAdmin && req.body.user?.activeAgencyId && !activeUserId) {
    const activeAgencyId = req.body.user.activeAgencyId;
    const agencyOwner = await User.findOne({ 
      agencyId: activeAgencyId, 
      role: "agency_owner" 
    });
    if (agencyOwner) {
      targetUser = agencyOwner;
      targetEmail = agencyOwner.email;
    }
  }
  // If activeEmail is provided, use it (for backward compatibility)
  else if (activeEmail && activeEmail !== email) {
    // Verify access based on role
    if (role === "agency_owner" || role === "agency_user") {
      // Agency users can only access users in their agency
      const requestedUser = await User.findOne({ email: activeEmail });
      if (!requestedUser) {
        return res.status(404).json({ message: "User not found" });
      }
      if (requestedUser.agencyId && requestedUser.agencyId.toString() !== agencyId.toString()) {
        return res.status(403).json({ message: "Access denied: User does not belong to this agency" });
      }
      targetEmail = activeEmail;
    } else if (role === "super_admin") {
      // Super admin can access any user
      targetEmail = activeEmail;
    } else {
      // Other roles can only access their own email
      return res.status(403).json({ message: "Access denied" });
    }
  }
  // If no activeEmail or activeUserId, use current user's email
  else {
    targetEmail = email;
  }

  // Find the target user
  if (!targetUser) {
    targetUser = await User.findOne({ email: targetEmail }).select('-password');
  } else {
    // Remove password from already fetched user
    targetUser = targetUser.toObject();
    delete targetUser.password;
  }

  if (!targetUser) {
    return res.status(404).json({ message: "User not found" });
  }

  // Build response data
  const responseData = {
    id: targetUser._id,
    email: targetUser.email,
    companyName: targetUser.companyName,
    role: targetUser.role,
    firstName: targetUser?.firstName,
    lastName: targetUser?.lastName,
    credits: targetUser?.credits || 0, // User's individual credits
    volaToken: targetUser.volaToken,
    agencyId: targetUser.agencyId, // Include agencyId
    localization: targetUser.localization || {}, // Include localization settings
  };

  // Include costFactor for admin/super_admin
  if (role === 'admin' || isSuperAdmin) {
    responseData.costFactor = targetUser.costFactor;
  }

  return res.status(200).json(responseData);
});

// @desc Update user info
// @route PUT /api/user/update
// @access private
const updateUser = asyncHandler(async (req, res) => {
  const { companyName, firstName, lastName, volaToken, costFactor } = req.body;
  const { email:tokenEmail, role } = req.body.user; 
 
  const email = req.body.email|| tokenEmail; // Default to the logged-in user's email
   // If the user is an admin, they can specify a different email
  if (role !== 'admin' && email !== tokenEmail) {
      return res.status(403).json({ message: "Access denied" });}
  const user = await User.findOne({ email });

  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  // Check if the user is an admin
  if (role === 'admin') {
    user.companyName = companyName || user.companyName;
    user.firstName = firstName || user.firstName;
    user.lastName = lastName || user.lastName;
    user.volaToken = volaToken || user.volaToken;
    user.costFactor = costFactor || user.costFactor;
    // Admin can update volaToken
  } else {
    user.companyName = companyName || user.companyName;
    user.firstName = firstName || user.firstName;
    user.lastName = lastName || user.lastName;
    // Non-admins cannot update volaToken
  }

  await user.save();

  /*
   * "Company name" has to rename the workspace, not just this user's copy of the
   * label.
   *
   * The header renders `agency.name || user.companyName`, so with an agency in
   * scope the user field is dead weight — editing it saved successfully and
   * changed nothing visible, which reads as a broken form. Only the owner can
   * rename the workspace; a member editing their profile still only writes
   * their own record.
   */
  let agencyName;
  if (companyName && user.agencyId && user.role === "agency_owner") {
    const agency = await Agency.findByIdAndUpdate(
      user.agencyId,
      { name: companyName },
      { new: true }
    );
    agencyName = agency?.name;
  }

  return res.status(200).json({
    message: "User updated successfully",
    user: {
      id: user._id,
      companyName: user.companyName,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    },
    // Present only when the workspace was renamed, so the client can refresh
    // the header without forcing a re-login.
    ...(agencyName ? { agency: { id: user.agencyId, name: agencyName } } : {}),
  });
});

// @desc Update Password
// @route PUT /api/user/update-password
// @access private
const updatePassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  const { email:tokenEmail, role } = req.body.user; 
 
  const email = req.body.email|| tokenEmail; // Default to the logged-in user's email
   // If the user is an admin, they can specify a different email
  if (role !== 'admin' && email !== tokenEmail) {
      return res.status(403).json({ message: "Access denied" });}
  const user = await User.findOne({ email });

  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  // Check if the old password is correct
  if (!(await bcrypt.compare(oldPassword, user.password))) {
    return res.status(403).json({ message: "Old password is incorrect" });
  }

  // Validate new password
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: "New password must be at least 6 characters long" });
  }

  // Hash new password
  user.password = await bcrypt.hash(newPassword, 10);
  await user.save();

  return res.status(200).json({
    message: "Password updated successfully",
  });
});

//@desc Current user info
//@route POST /api/user/current
//@access private
const currentUser = asyncHandler(async (req, res) => {
  return res.json(req.user);
});

// @desc Logout
// @route POST /api/user/logout
// @access Public - just to clear cookie if exists
const logoutUser = (req, res) => {
  // Get domain from request and generate cookie name
  const domain = getDomainFromRequest(req);
  const cookieName = generateCookieName(domain);
  
  const cookie = req.cookies;
  if (!cookie?.[cookieName] && !cookie?.jwt) {
    return res.status(203).json({ message: "Cookie not present" }); // No content
  }
  
  // Clear both the domain-specific cookie and the default jwt cookie (for backward compatibility)
  res.clearCookie(cookieName, { httpOnly: true, secure: true, sameSite: "none" });
  res.clearCookie("jwt", { httpOnly: true, secure: true, sameSite: "none" });
  return res.json({ message: "Cookie cleared" });
};

// @desc refresh token
// @route GET /api/user/refresh
// @access Public - because access token has expired
const refresh = asyncHandler(async (req, res) => {
  // Get domain from request and generate cookie name
  const domain = getDomainFromRequest(req);
  const cookieName = generateCookieName(domain);
  
  const cookie = req.cookies;
  // Try domain-specific cookie first, fallback to default jwt cookie for backward compatibility
  const refreshToken = cookie?.[cookieName] || cookie?.jwt;
  
  if (!refreshToken) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  // Try to decode current access token to preserve activeAgencyId and activeUserId
  let preservedActiveAgencyId = null;
  let preservedActiveUserId = null;
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (authHeader) {
    const currentToken = authHeader.split(" ")[1];
    if (currentToken) {
      try {
        // Try to decode even if expired (we only need the payload)
        const decoded = jwt.decode(currentToken);
        if (decoded && decoded.user) {
          preservedActiveAgencyId = decoded.user.activeAgencyId || null;
          preservedActiveUserId = decoded.user.activeUserId || null;
        }
      } catch (err) {
        // Token might be expired or invalid, ignore and use null
      }
    }
  }

  try {
    const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN);
    const foundUser = await User.findOne({ email: decoded.email }).exec();

    if (!foundUser) {
      return res.status(401).json({ message: "Person Unauthorized" });
    }

    if (!foundUser.isActive) {
      return res.status(403).json({ message: "User account is inactive" });
    }

    // ===== SUPER ADMIN REFRESH =====
    if (foundUser.role === "super_admin") {
      // If super admin has activeAgencyId, verify agency exists and is active
      let agency = null;
      if (preservedActiveAgencyId) {
        agency = await Agency.findById(preservedActiveAgencyId);
        if (!agency || !agency.isActive || agency.status !== "active") {
          // Agency is invalid or inactive, clear the activeAgencyId
          preservedActiveAgencyId = null;
          preservedActiveUserId = null;
        }
      }

      const accessToken = jwt.sign(
        {
          user: {
            email: foundUser.email,
            role: foundUser.role,
            agencyId: null,
            activeAgencyId: preservedActiveAgencyId,
            activeUserId: preservedActiveUserId,
            isSuperAdmin: true,
          },
        },
        process.env.ACCESS_TOKEN,
        { expiresIn: "1d" }
      );

      return res.status(200).json({
        accessToken,
        user: {
          id: foundUser._id,
          email: foundUser.email,
          role: foundUser.role,
          agencyId: null,
          activeAgencyId: preservedActiveAgencyId,
          activeUserId: preservedActiveUserId,
          isSuperAdmin: true,
        },
        agency: agency ? {
          id: agency._id,
          name: agency.name,
          credits: agency.credits,
          branding: agency.branding,
        } : null,
      });
    }

    // ===== AGENCY USER REFRESH =====
    if (!foundUser.agencyId) {
      return res.status(403).json({ 
        message: "User is not assigned to an agency" 
      });
    }

    const agency = await Agency.findById(foundUser.agencyId);
    if (!agency || agency.status !== "active") {
      return res.status(403).json({ 
        message: "Agency is inactive or suspended" 
      });
    }

    // For agency users, preserve activeUserId if set
    const accessToken = jwt.sign(
      {
        user: {
          email: foundUser.email,
          role: foundUser.role,
          agencyId: foundUser.agencyId.toString(),
          activeAgencyId: null,
          activeUserId: preservedActiveUserId,
          isSuperAdmin: false,
        },
      },
      process.env.ACCESS_TOKEN,
      { expiresIn: "1d" }
    );

    return res.status(200).json({
      accessToken,
      user: {
        id: foundUser._id,
        email: foundUser.email,
        role: foundUser.role,
        agencyId: foundUser.agencyId,
        activeUserId: preservedActiveUserId,
        credits: foundUser.credits,
        isSuperAdmin: false,
      },
      agency: {
        id: agency._id,
        name: agency.name,
        credits: agency.credits,
        branding: agency.branding,
      },
    });
  } catch (err) {
    return res.status(403).json({ message: "Forbidden" });
  }
});

// @desc Check if email exists in database
// @route POST /api/user/check-email
// @access Public
const checkEmail = asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ message: "Email is required" });
  }

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: "Email not found" });
  }

  return res.status(200).json({
    message: "Email found",
    email: user.email,
  });
});

// @desc Send Reset Password OTP
// @route POST /api/user/send-reset-otp
// @access Public
const sendResetOTP = asyncHandler(async (req, res) => {
  const { email } = req.body;

  // Check if user exists
  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  // Generate OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  // Check for existing token
  const existingToken = await VerificationToken.findOne({ email });

  if (existingToken) {
    // Check resend limits
    if (!existingToken.canResendOTP()) {
      return res.status(429).json({ message: "Please wait before requesting another OTP" });
    }

    // Update existing token
    existingToken.otp = otp;
    existingToken.expires = otpExpires;
    existingToken.isVerified = false;
    existingToken.resendCount += 1;
    existingToken.lastResendTime = new Date();
    await existingToken.save();
  } else {
    // Create new token
    await VerificationToken.create({
      email,
      otp,
      expires: otpExpires,
    });
  }

  // Send email
  const emailSent = await sendResetEmail(email, otp);
  if (!emailSent) {
    // Cleanup token if email fails
    await VerificationToken.findOneAndDelete({ email });
    return res.status(500).json({ message: "Failed to send OTP email" });
  }

  return res.status(200).json({
    message: "OTP sent successfully",
    email,
  });
});

// @desc Verify Reset Password OTP
// @route POST /api/user/verify-reset-otp
// @access Public
const verifyResetOTP = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;

  const verificationToken = await VerificationToken.findOne({ email });

  if (!verificationToken) {
    return res.status(404).json({ message: "OTP not found or expired" });
  }

  if (verificationToken.isExpired()) {
    await VerificationToken.deleteOne({ email });
    return res.status(400).json({ message: "OTP has expired" });
  }

  if (verificationToken.otp !== otp) {
    return res.status(400).json({ message: "Invalid OTP" });
  }

  verificationToken.isVerified = true;
  await verificationToken.save();

  return res.status(200).json({
    message: "OTP verified successfully",
    email,
  });
});

// @desc Reset Password
// @route POST /api/user/reset-password
// @access Public
const resetPassword = asyncHandler(async (req, res) => {
  const { email, newPassword } = req.body;

  // Validate password
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters long" });
  }

  // Check if OTP was verified
  const verificationToken = await VerificationToken.findOne({
    email,
    isVerified: true,
  });

  if (!verificationToken) {
    return res.status(400).json({ message: "Please verify OTP first" });
  }

  // Hash new password
  const hashedPassword = await bcrypt.hash(newPassword, 10);

  // Update user's password
  const updatedUser = await User.findOneAndUpdate(
    { email },
    { password: hashedPassword },
    { new: true }
  );

  if (!updatedUser) {
    return res.status(404).json({ message: "User not found" });
  }

  // Delete verification token
  await VerificationToken.deleteOne({ email });

  return res.status(200).json({
    message: "Password reset successful",
  });
});

// Helper function to send email
const sendResetEmail = async (email, otp) => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD) {
    console.warn("Email delivery is not configured; set EMAIL_USER and EMAIL_PASSWORD to send verification or reset codes.");
    return false;
  }

  try {
    const transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST || "smtp.gmail.com",
      port: Number(process.env.EMAIL_PORT) || 587,
      secure: false, // true for port 465, false for other ports
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD,
      },
    });

    const mailOptions = {
      from: `${process.env.APP_NAME || 'Voice CRM'} <${process.env.EMAIL_USER}>`, // sender address
      to: email, // list of receivers
      subject: 'Password Reset OTP', // Subject line
      text: `Your password reset OTP is: ${otp}. This OTP will expire in 10 minutes.`, // plain text body
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1 style="color: #333;">Password Reset Request</h1>
          <p>Your password reset OTP is: <strong style="font-size: 24px; color: #4CAF50;">${otp}</strong></p>
          <p>This OTP will expire in 10 minutes.</p>
          <p style="color: #666;">If you didn't request this password reset, please ignore this email.</p>
          <div style="margin-top: 20px; padding: 20px; background-color: #f8f8f8; border-radius: 5px;">
            <p style="margin: 0; color: #666;">For security reasons:</p>
            <ul style="color: #666;">
              <li>Never share this OTP with anyone</li>
              <li>Our team will never ask for this OTP</li>
              <li>The OTP is valid for one use only</li>
            </ul>
          </div>
        </div>
      `, // html body
    };

    const info = await transporter.sendMail(mailOptions);
 
    return true;
  } catch (error) {
    console.error('Email sending error:', error);
    return false;
  }
};

const getAllUserEmails = asyncHandler(async (req, res) => {
  const { role, agencyId, activeAgencyId, isSuperAdmin } = req.body.user;

  // Allow super_admin, agency_owner
  if (role !== 'super_admin' && role !== 'agency_owner') {
    return res.status(403).json({ message: "Access denied" });
  }

  // Build query with agency scoping
  const query = {};

  if (isSuperAdmin && activeAgencyId) {
    // Super admin viewing a specific agency
    query.agencyId = activeAgencyId;
  } else if (isSuperAdmin && !activeAgencyId) {
    // Super admin without agency context — return all users
    // (no filter)
  } else if (role === 'agency_owner' && agencyId) {
    // Agency owner — only their agency's users
    query.agencyId = agencyId;
  }

  const users = await User.find(query, 'email role');
  if (users.length === 0) {
    return res.status(404).json({ message: "No users found" });
  }

  const emails = users.map(user => user.email);
  res.status(200).json({
    emails: emails,
  });
});

const updateActiveEmail = asyncHandler(async (req, res) => {
  const { role, email } = req.body.user;
  const { activeEmail } = req.body;

  // Allow super_admin and agency_owner
  if (role !== 'super_admin' && role !== 'agency_owner') {
    return res.status(403).json({ message: "Access denied" });
  }

  // Validate if activeEmail is provided
  if (!activeEmail) {
    return res.status(400).json({ message: "Active email is required" });
  }

  try {
    // Find the user by email
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Update the user's activeEmail field
    user.activeEmail = activeEmail;
    // Save the updated user to the database
    await user.save();

    res.status(200).json({ message: "Active email updated successfully"});
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
});

module.exports = { registerUser, loginUser, getUser, updateUser, updatePassword, currentUser, logoutUser,updateActiveEmail, refresh, checkEmail,getAllUserEmails, sendResetOTP, verifyResetOTP, resetPassword };
