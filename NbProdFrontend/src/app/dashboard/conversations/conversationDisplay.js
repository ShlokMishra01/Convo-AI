export function formatSegmentTimestamp(ms) {
  if (ms == null || !Number.isFinite(Number(ms)) || Number(ms) < 0) return "--:--";
  const totalSeconds = Math.floor(Number(ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function buildFallbackSignalDistribution(sd) {
  const pos = (sd.interestAssessment?.positiveSignals || []).map((s) => ({
    statement: s.evidence || s.signal || "",
    speakerName: s.speakerName || null,
    timestamp: s.timestamp || null,
    startMs: null,
  })).filter((s) => s.statement);

  const neg = [
    ...(sd.interestAssessment?.negativeSignals || []).map((s) => ({
      statement: s.evidence || s.signal || "",
      speakerName: s.speakerName || null,
      timestamp: s.timestamp || null,
      startMs: null,
    })),
    ...(sd.objections || []).map((o) => (typeof o === "string" ? { statement: o, speakerName: null, timestamp: null, startMs: null } : { statement: o?.evidence || o?.objection || "", speakerName: null, timestamp: o?.timestamp || null, startMs: null })),
  ].filter((s) => s.statement);

  const neu = (sd.questionsRequiringAnswers || sd.customerIntelligence?.questions || []).map((q) => (
    typeof q === "string"
      ? { statement: q, speakerName: null, timestamp: null, startMs: null }
      : { statement: q?.question || q?.text || q?.evidence || "", speakerName: null, timestamp: null, startMs: null }
  )).filter((s) => s.statement);

  const totalSignals = pos.length + neu.length + neg.length;
  const pct = (n) => (totalSignals > 0 ? Math.round((n / totalSignals) * 100) : 0);

  return {
    hasEnoughData: totalSignals > 0,
    totalSignals,
    distribution: [
      { category: "positive", label: "Positive interest signals", count: pos.length, percentage: pct(pos.length), description: "Statements showing interest, agreement, or forward momentum.", items: pos },
      { category: "neutral", label: "Neutral & exploratory", count: neu.length, percentage: pct(neu.length), description: "Questions, clarifications, and neutral informational exchanges.", items: neu },
      { category: "negative", label: "Objections & friction", count: neg.length, percentage: pct(neg.length), description: "Concerns, hesitations, blockers, or explicit rejections.", items: neg },
    ],
  };
}

export function getConversationSummaryView(conversation) {
  if (!conversation || typeof conversation !== "object") {
    return {
      summary: "",
      detailedSummary: "",
      outcome: "",
      providerUsed: "unknown",
      modelUsed: null,
      analysisVersion: 1,
      analysisHistory: [],
      customerName: "Unknown",
      customerCompany: "",
      buyingStage: "unknown",
      opportunity: "",
      risk: "",
      meetingPurpose: "",
      participantSummaries: [],
      transcriptFacts: [],
      aiInterpretations: [],
      agreements: [],
      decisions: [],
      objections: [],
      commitments: [],
      intentChanges: [],
      unresolvedMatters: [],
      nextStep: null,
      dashboardAnalytics: { signalDistribution: { hasEnoughData: false, totalSignals: 0, distribution: [] }, dimensions: [] },
      chunkCount: 1,
    };
  }

  const analysis = conversation.analysis || {};
  const sd = analysis.structuredData || {};
  const fvi = sd.factsVsInterpretation || {};
  const identity = sd.identity || {};
  const externalParticipant = (conversation.participants || []).find((p) => p.role === "external") || (conversation.participants || [])[0];
  const customerName = [identity.firstName, identity.lastName].filter(Boolean).join(" ").trim() || externalParticipant?.name || "Unknown";
  const customerCompany = identity.company || externalParticipant?.company || "";

  const dashboardAnalytics = analysis.dashboardAnalytics?.signalDistribution
    ? analysis.dashboardAnalytics
    : {
        signalDistribution: buildFallbackSignalDistribution(sd),
        dimensions: [],
      };

  return {
    summary: typeof analysis.summary === "string" ? analysis.summary : "",
    detailedSummary: typeof analysis.detailedSummary === "string" ? analysis.detailedSummary : "",
    outcome: typeof analysis.outcome === "string" ? analysis.outcome : "",
    providerUsed: conversation.providerUsed || "unknown",
    modelUsed: conversation.modelUsed || null,
    analysisVersion: Number(conversation.analysisVersion) || 1,
    analysisHistory: Array.isArray(conversation.analysisHistory) ? conversation.analysisHistory : [],
    customerName,
    customerCompany,
    buyingStage: typeof sd.buyingStage === "string" ? sd.buyingStage : "unknown",
    opportunity: typeof sd.opportunity === "string" ? sd.opportunity : "",
    risk: typeof sd.risk === "string" ? sd.risk : "",
    meetingPurpose: typeof sd.meetingPurpose === "string" ? sd.meetingPurpose : "",
    participantSummaries: Array.isArray(sd.participantSummaries) ? sd.participantSummaries : [],
    transcriptFacts: Array.isArray(fvi.transcriptFacts) ? fvi.transcriptFacts : [],
    aiInterpretations: Array.isArray(fvi.aiInterpretations) ? fvi.aiInterpretations : [],
    agreements: Array.isArray(sd.agreements) ? sd.agreements : [],
    decisions: Array.isArray(sd.decisions) ? sd.decisions : [],
    objections: Array.isArray(sd.objections) ? sd.objections : (Array.isArray(sd.customerIntelligence?.objections) ? sd.customerIntelligence.objections : []),
    commitments: Array.isArray(sd.commitments) ? sd.commitments : [],
    intentChanges: Array.isArray(sd.intentChanges) ? sd.intentChanges : [],
    unresolvedMatters: Array.isArray(sd.unresolvedMatters) ? sd.unresolvedMatters : [],
    nextStep: sd.nextStep && typeof sd.nextStep === "object" ? sd.nextStep : (sd.followUp?.nextAction ? { action: sd.followUp.nextAction, timeline: sd.followUp.suggestedDate || null, evidence: sd.followUp.evidence || "" } : null),
    dashboardAnalytics,
    chunkCount: Number(analysis.chunkCount) || 1,
  };
}
