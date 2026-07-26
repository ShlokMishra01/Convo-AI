const asyncHandler = require("express-async-handler");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const Partner = require("../models/partnerModel.js");
const Agency = require("../models/agencyModel.js");
const User = require("../models/userModel.js");
const Configuration = require("../models/configurationModel.js");

/**
 * Partner console.
 *
 * A partner resells voice AI to its own clients. Each client is an Agency —
 * the same tenant boundary a direct customer gets — with `partnerId` pointing
 * at the partner. Partner staff never belong to a client workspace; they switch
 * into one, exactly as a super admin does, and every request re-verifies
 * ownership in resolveTenantScope.
 */

/** The partner attached to the caller's token. */
const requirePartnerId = (req, res) => {
  const { partnerId } = req.user || {};
  if (!partnerId) {
    res.status(403).json({ message: "This account is not linked to a partner" });
    return null;
  }
  return partnerId;
};

// @desc   Partner's own profile and commercial terms
// @route  GET /api/partner/me
const getPartner = asyncHandler(async (req, res) => {
  const partnerId = requirePartnerId(req, res);
  if (!partnerId) return;

  const partner = await Partner.findById(partnerId).lean();
  if (!partner) return res.status(404).json({ message: "Partner not found" });

  const clientCount = await Agency.countDocuments({ partnerId });

  return res.status(200).json({
    partner: {
      id: partner._id,
      name: partner.name,
      email: partner.email,
      status: partner.status,
      credits: partner.credits,
      costFactor: partner.costFactor,
      maxAgencies: partner.maxAgencies,
      whiteLabelEnabled: partner.whiteLabelEnabled,
      clientCount,
    },
  });
});

// @desc   List the partner's client workspaces
// @route  GET /api/partner/clients
const listClients = asyncHandler(async (req, res) => {
  const partnerId = requirePartnerId(req, res);
  if (!partnerId) return;

  const clients = await Agency.find({ partnerId })
    .select("name email status isActive credits costFactor domains createdAt bolchoToken")
    .sort({ createdAt: -1 })
    .lean();

  // Never leak the calling key itself — only whether one is configured.
  const shaped = await Promise.all(
    clients.map(async (c) => ({
      id: c._id,
      name: c.name,
      email: c.email,
      status: c.status,
      isActive: c.isActive,
      credits: c.credits,
      costFactor: c.costFactor,
      domain: c.domains?.[0]?.domain || null,
      hasCallingKey: Boolean(c.bolchoToken),
      userCount: await User.countDocuments({ agencyId: c._id }),
      createdAt: c.createdAt,
    }))
  );

  return res.status(200).json({ clients: shaped });
});

// @desc   Onboard a new client workspace under this partner
// @route  POST /api/partner/clients
const createClient = asyncHandler(async (req, res) => {
  const partnerId = requirePartnerId(req, res);
  if (!partnerId) return;

  const { name, ownerEmail, ownerPassword, ownerFirstName, ownerLastName, costFactor, credits } = req.body;

  if (!name || !ownerEmail || !ownerPassword) {
    return res.status(400).json({
      message: "Client name, owner email and owner password are required",
    });
  }
  if (String(ownerPassword).length < 8) {
    return res.status(400).json({ message: "Owner password must be at least 8 characters" });
  }

  const partner = await Partner.findById(partnerId);
  if (!partner) return res.status(404).json({ message: "Partner not found" });

  const existingClients = await Agency.countDocuments({ partnerId });
  if (existingClients >= partner.maxAgencies) {
    return res.status(400).json({
      message: `Your plan allows ${partner.maxAgencies} client workspaces. Contact support to raise the limit.`,
    });
  }

  const email = String(ownerEmail).trim().toLowerCase();
  if (await User.findOne({ email })) {
    return res.status(400).json({ message: "That owner email is already registered" });
  }

  /*
   * Margin: a client is billed at or above the partner's floor rate. Rejecting
   * a lower rate here is what protects the partner's economics — silently
   * clamping it would hide a pricing mistake.
   */
  const clientRate = costFactor !== undefined ? parseFloat(costFactor) : partner.costFactor;
  if (!Number.isFinite(clientRate) || clientRate < partner.costFactor) {
    return res.status(400).json({
      message: `Client rate must be at least your own rate of ${partner.costFactor} per minute`,
    });
  }

  // Credits are drawn from the partner's pool, so it cannot allocate what it
  // does not hold.
  const grant = Number(credits) || 0;
  if (grant > partner.credits) {
    return res.status(400).json({
      message: `You have ${partner.credits} credits available; cannot allocate ${grant}`,
    });
  }

  let agency = null;
  let owner = null;
  try {
    agency = await Agency.create({
      name: String(name).trim(),
      email,
      partnerId,
      status: "active",
      credits: grant,
      costFactor: clientRate,
      // The partner manages the calling key on the client's behalf by default.
      allowAgencyTokenEdit: false,
      /*
       * No domain by default. A client workspace runs on the platform domain
       * until the partner explicitly attaches a custom one — that is the
       * white-label step, gated in domainController. Minting a subdomain here
       * would advertise a URL that nothing serves.
       */
      domains: [],
    });

    owner = await User.create({
      email,
      password: await bcrypt.hash(ownerPassword, 10),
      role: "agency_owner",
      agencyId: agency._id,
      firstName: ownerFirstName || name,
      lastName: ownerLastName || "",
      activeEmail: email,
      companyName: String(name).trim(),
      credits: grant,
      costFactor: clientRate,
    });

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
      responseActions: { retry: { action: "retry" } },
    });

    if (grant > 0) {
      partner.credits -= grant;
      await partner.save();
    }

    return res.status(201).json({
      message: "Client workspace created",
      client: { id: agency._id, name: agency.name, ownerEmail: email, costFactor: clientRate, credits: grant },
    });
  } catch (error) {
    // Best-effort rollback so a half-built client doesn't hold the email.
    try {
      if (owner?._id) await User.findByIdAndDelete(owner._id);
      if (agency?._id) await Agency.findByIdAndDelete(agency._id);
    } catch (cleanupError) {
      console.error("Client rollback failed:", cleanupError.message);
    }
    console.error("Error creating client workspace:", error);
    return res.status(500).json({ message: "Could not create the client workspace" });
  }
});

// @desc   Switch into a client workspace (mints a scoped token)
// @route  POST /api/partner/switch-client
const switchClient = asyncHandler(async (req, res) => {
  const partnerId = requirePartnerId(req, res);
  if (!partnerId) return;

  const { agencyId } = req.body;
  if (!agencyId) return res.status(400).json({ message: "agencyId is required" });

  // Ownership is checked here AND again on every request in resolveTenantScope.
  const agency = await Agency.findOne({ _id: agencyId, partnerId });
  if (!agency) {
    return res.status(403).json({ message: "That workspace does not belong to your partner account" });
  }

  const { email, role } = req.user;
  const accessToken = jwt.sign(
    {
      user: {
        email,
        role,
        agencyId: null,
        partnerId: String(partnerId),
        activeAgencyId: String(agency._id),
        activeUserId: null,
        isSuperAdmin: false,
      },
    },
    process.env.ACCESS_TOKEN,
    { expiresIn: "1d" }
  );

  return res.status(200).json({
    accessToken,
    client: { id: agency._id, name: agency.name, credits: agency.credits, branding: agency.branding },
    message: "Switched to client workspace",
  });
});

// @desc   Leave the client workspace and return to the partner console
// @route  POST /api/partner/reset-view
const resetClientView = asyncHandler(async (req, res) => {
  const partnerId = requirePartnerId(req, res);
  if (!partnerId) return;

  const { email, role } = req.user;
  const accessToken = jwt.sign(
    {
      user: {
        email, role,
        agencyId: null,
        partnerId: String(partnerId),
        activeAgencyId: null,
        activeUserId: null,
        isSuperAdmin: false,
      },
    },
    process.env.ACCESS_TOKEN,
    { expiresIn: "1d" }
  );

  return res.status(200).json({ accessToken, message: "Returned to partner console" });
});

// @desc   Move credits from the partner pool into a client workspace
// @route  POST /api/partner/clients/:id/allocate-credits
const allocateCreditsToClient = asyncHandler(async (req, res) => {
  const partnerId = requirePartnerId(req, res);
  if (!partnerId) return;

  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ message: "Enter a credit amount greater than zero" });
  }

  const partner = await Partner.findById(partnerId);
  if (!partner) return res.status(404).json({ message: "Partner not found" });
  if (partner.credits < amount) {
    return res.status(400).json({
      message: `You have ${partner.credits} credits available; cannot allocate ${amount}`,
    });
  }

  const agency = await Agency.findOne({ _id: req.params.id, partnerId });
  if (!agency) {
    return res.status(403).json({ message: "That workspace does not belong to your partner account" });
  }

  /*
   * Not atomic: Mongo cross-document transactions are not in use anywhere in
   * this codebase, and introducing them here alone would be inconsistent. The
   * partner is debited FIRST so a failure loses the credit rather than minting
   * it — the safe direction to fail. Same caveat applies to the existing
   * agency→user allocation.
   */
  partner.credits -= amount;
  await partner.save();

  agency.credits += amount;
  await agency.save();

  const owner = await User.findOne({ agencyId: agency._id, role: "agency_owner" });
  if (owner) {
    owner.credits = (owner.credits || 0) + amount;
    await owner.save();
  }

  return res.status(200).json({
    message: "Credits allocated",
    partnerCredits: partner.credits,
    clientCredits: agency.credits,
  });
});

module.exports = {
  getPartner,
  listClients,
  createClient,
  switchClient,
  resetClientView,
  allocateCreditsToClient,
};
