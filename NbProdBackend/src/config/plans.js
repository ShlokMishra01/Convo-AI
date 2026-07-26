/**
 * Subscription plans.
 *
 * Metered primarily on **calls analysed per month**, because that is the only
 * meaningful variable cost the platform bears: the customer's own calling key
 * pays for telephony, but every answered call runs an OpenAI analysis pass on
 * our account (callHandler.js). Stored leads are close to free, so they act as a
 * generous secondary cap rather than the primary lever.
 *
 * `null` means unlimited.
 */

const PLANS = {
  free: {
    id: "free",
    name: "Free",
    priceUsd: 0,
    tagline: "Prove it works on your own leads.",
    limits: {
      voiceAgents: 1,
      callsAnalysedPerMonth: 250,
      leads: 1000,
      workflows: 1,
      humanAgents: 1,
    },
    features: [
      "1 voice agent, inbound or outbound",
      "All 8 industry templates",
      "Webhook, Meta Lead Ads, HubSpot & Zoho",
      "WhatsApp, email and SMS providers",
      "Bring your own calling key",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    priceUsd: 29,
    tagline: "For a small team working one pipeline.",
    limits: {
      voiceAgents: 3,
      callsAnalysedPerMonth: 2000,
      leads: 10000,
      workflows: 5,
      humanAgents: 3,
    },
    features: [
      "Everything in Free",
      "3 voice agents",
      "Google Calendar booking",
      "Do Not Call list import",
      "Email support",
    ],
  },
  growth: {
    id: "growth",
    name: "Growth",
    priceUsd: 99,
    popular: true,
    tagline: "For teams running voice at real volume.",
    limits: {
      voiceAgents: 10,
      callsAnalysedPerMonth: 8000,
      leads: 50000,
      workflows: null,
      humanAgents: 10,
    },
    features: [
      "Everything in Starter",
      "10 voice agents",
      "Unlimited workflows",
      "Two-way HubSpot sync",
      "Priority support",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    priceUsd: 499,
    tagline: "For high-volume and multi-team operations.",
    limits: {
      voiceAgents: null,
      callsAnalysedPerMonth: 50000,
      leads: 300000,
      workflows: null,
      humanAgents: null,
    },
    features: [
      "Everything in Growth",
      "Unlimited voice agents and human agents",
      "300,000 leads",
      "Custom onboarding",
      "Dedicated support",
    ],
  },
};

const DEFAULT_PLAN = "free";

/** Human labels for each metered limit, used in errors and the usage screen. */
const LIMIT_LABELS = {
  voiceAgents: "voice agents",
  callsAnalysedPerMonth: "calls analysed this month",
  leads: "leads",
  workflows: "workflows",
  humanAgents: "human agents",
};

const getPlan = (id) => PLANS[id] || PLANS[DEFAULT_PLAN];

/** The numeric cap for one limit on a plan. null = unlimited. */
const limitFor = (planId, key) => getPlan(planId).limits[key] ?? null;

/**
 * Where a workspace sits against one limit.
 * `blocked` is true only once usage has actually reached the cap.
 */
function evaluateLimit(planId, key, current) {
  const limit = limitFor(planId, key);
  if (limit === null) {
    return { key, limit: null, current, unlimited: true, blocked: false, warn: false, ratio: 0 };
  }
  const ratio = limit === 0 ? 1 : current / limit;
  return {
    key,
    limit,
    current,
    unlimited: false,
    blocked: current >= limit,
    warn: ratio >= 0.8 && current < limit, // nudge before it bites
    ratio: Math.min(ratio, 1),
  };
}

/** Plans as an ordered list for pricing pages. */
const listPlans = () => [PLANS.free, PLANS.starter, PLANS.growth, PLANS.enterprise];

module.exports = { PLANS, DEFAULT_PLAN, LIMIT_LABELS, getPlan, limitFor, evaluateLimit, listPlans };
