/**
 * Plan catalogue, mirrored for server rendering.
 *
 * The authoritative definition is `NbProdBackend/src/config/plans.js`, and the
 * pricing page still fetches `/api/agency/plans` at runtime and prefers that
 * response. This mirror exists for two reasons the API cannot serve:
 *
 *  1. JSON-LD is emitted during server rendering and cannot await a fetch.
 *  2. Without it the pricing table only existed after hydration, so the page
 *     Google indexed contained no prices, no limits and no plan names at all.
 *
 * Keep in sync when plans change; the runtime fetch means a drift here shows a
 * brief stale flash, not a wrong price.
 */
export const SEO_PLANS = [
  {
    id: "free", name: "Free", priceUsd: 0, tagline: "Prove it works on your own leads.",
    limits: { voiceAgents: 1, callsAnalysedPerMonth: 250, leads: 1000, workflows: 1, humanAgents: 1 },
    features: [
      "1 voice agent, inbound or outbound",
      "All 8 industry templates",
      "Webhook, Meta Lead Ads, HubSpot & Zoho",
      "WhatsApp, email and SMS providers",
      "Bring your own calling key",
    ],
  },
  {
    id: "starter", name: "Starter", priceUsd: 29, tagline: "For a small team working one pipeline.",
    limits: { voiceAgents: 3, callsAnalysedPerMonth: 2000, leads: 10000, workflows: 5, humanAgents: 3 },
    features: ["Everything in Free", "3 voice agents", "Google Calendar booking", "Do Not Call list import", "Email support"],
  },
  {
    id: "growth", name: "Growth", priceUsd: 99, popular: true, tagline: "For teams running voice at real volume.",
    limits: { voiceAgents: 10, callsAnalysedPerMonth: 8000, leads: 50000, workflows: null, humanAgents: 10 },
    features: ["Everything in Starter", "10 voice agents", "Unlimited workflows", "Two-way HubSpot sync", "Priority support"],
  },
  {
    id: "enterprise", name: "Enterprise", priceUsd: 499, tagline: "For high-volume and multi-team operations.",
    limits: { voiceAgents: null, callsAnalysedPerMonth: 50000, leads: 300000, workflows: null, humanAgents: null },
    features: ["Everything in Growth", "Unlimited voice agents and human agents", "300,000 leads", "Custom onboarding", "Dedicated support"],
  },
]

export function listPlansForSeo() {
  return SEO_PLANS.map(({ name, priceUsd }) => ({ name, priceUsd }))
}
