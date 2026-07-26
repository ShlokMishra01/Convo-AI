const Agency = require("../models/agencyModel");
const Lead = require("../models/leadModel");
const Category = require("../models/categoryModel");
const Workflow = require("../models/workflowModel");
const User = require("../models/userModel");
const { getPlan, evaluateLimit, LIMIT_LABELS } = require("../config/plans");

/**
 * Plan enforcement.
 *
 * One place that answers "may this workspace do X?", so a new endpoint cannot
 * quietly bypass a limit the way `maxLeads` was bypassed — it existed on the
 * model for months and was never read anywhere.
 *
 * Counts are read live rather than kept as denormalised totals: a stale counter
 * that drifts high locks a paying customer out of their own account, which is a
 * far worse failure than an extra count query on write.
 */

const currentPeriod = () => new Date().toISOString().slice(0, 7); // "YYYY-MM"

/** Live usage for a workspace, with the monthly counter lazily rolled over. */
async function getUsage(agencyId) {
  const agency = await Agency.findById(agencyId).select("plan usage").lean();
  if (!agency) throw new Error("Workspace not found");

  const planId = agency.plan || "free";
  const period = currentPeriod();

  // A counter from a previous month reads as zero without needing a cron job.
  const callsAnalysed = agency.usage?.period === period ? agency.usage.callsAnalysed || 0 : 0;

  /*
   * `humanAgents` counts the people the owner has added — colleagues who work
   * leads by hand rather than through a voice agent. The owner is excluded on
   * purpose: a workspace always has exactly one, so counting it would mean the
   * free plan's allowance of one was consumed before anyone could be invited.
   * The number on the plan is therefore the number you can actually add.
   */
  const [leads, voiceAgents, workflows, humanAgents] = await Promise.all([
    Lead.countDocuments({ agencyId }),
    Category.countDocuments({ agencyId }),
    Workflow.countDocuments({ agencyId }),
    User.countDocuments({ agencyId, role: { $ne: "agency_owner" } }),
  ]);

  const counts = { leads, voiceAgents, workflows, humanAgents, callsAnalysedPerMonth: callsAnalysed };

  return {
    plan: getPlan(planId),
    period,
    counts,
    limits: Object.keys(counts).reduce((acc, key) => {
      acc[key] = evaluateLimit(planId, key, counts[key]);
      return acc;
    }, {}),
  };
}

/**
 * Throw-free check used before a create. Returns null when allowed, or an
 * object describing the refusal.
 *
 * @param {string} key   one of voiceAgents | leads | workflows | humanAgents
 * @param {number} adding how many are about to be created (bulk imports pass n)
 */
async function checkLimit(agencyId, key, adding = 1) {
  const usage = await getUsage(agencyId);
  const state = usage.limits[key];
  if (!state || state.unlimited) return null;

  if (state.current + adding > state.limit) {
    const plural = LIMIT_LABELS[key] || key;
    // Labels are written plural; a limit of one would otherwise read
    // "allows 1 human agents" in the message a user is most likely to see,
    // since the free plan's allowance is one of nearly everything.
    const label = state.limit === 1 ? plural.replace(/s$/, "") : plural;
    const remaining = Math.max(0, state.limit - state.current);
    return {
      key,
      plan: usage.plan.id,
      limit: state.limit,
      current: state.current,
      message:
        adding === 1
          ? `Your ${usage.plan.name} plan allows ${state.limit} ${label}. Upgrade to add more.`
          : `Your ${usage.plan.name} plan allows ${state.limit} ${label} and you have ${state.current}. ` +
            (remaining > 0 ? `You can add ${remaining} more.` : "Upgrade to add more."),
    };
  }
  return null;
}

/** Express helper: send the standard 402 for a refused limit. */
function sendLimitError(res, refusal) {
  return res.status(402).json({
    message: refusal.message,
    limitReached: refusal.key,
    plan: refusal.plan,
    limit: refusal.limit,
    current: refusal.current,
  });
}

/**
 * Record one analysed call against the month, and report whether the workspace
 * has now exhausted its allowance.
 *
 * Called after an analysis completes rather than before, because the cost has
 * already been incurred by then — refusing here would mean paying for the work
 * and discarding it.
 */
async function recordCallAnalysed(agencyId) {
  if (!agencyId) return null;
  const period = currentPeriod();

  // $inc when the period matches, otherwise start the new month at 1.
  const agency = await Agency.findById(agencyId).select("plan usage");
  if (!agency) return null;

  if (agency.usage?.period === period) {
    agency.usage.callsAnalysed = (agency.usage.callsAnalysed || 0) + 1;
  } else {
    agency.usage = { callsAnalysed: 1, period };
  }
  await agency.save();

  return evaluateLimit(agency.plan || "free", "callsAnalysedPerMonth", agency.usage.callsAnalysed);
}

/**
 * Whether this workspace may still have calls analysed this month.
 * Checked before dispatching a call, so we don't place calls we cannot process.
 */
async function canAnalyseCall(agencyId) {
  if (!agencyId) return true; // no workspace context — don't block the queue
  const agency = await Agency.findById(agencyId).select("plan usage").lean();
  if (!agency) return true;
  const period = currentPeriod();
  const used = agency.usage?.period === period ? agency.usage.callsAnalysed || 0 : 0;
  return !evaluateLimit(agency.plan || "free", "callsAnalysedPerMonth", used).blocked;
}

module.exports = { getUsage, checkLimit, sendLimitError, recordCallAnalysed, canAnalyseCall, currentPeriod };
