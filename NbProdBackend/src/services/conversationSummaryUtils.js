const DEFAULT_SINGLE_PASS_MAX_CHARS = 24000;
const DEFAULT_CHUNK_MAX_CHARS = 18000;
const DEFAULT_CHUNK_OVERLAP_CHARS = 1500;

const cleanString = (value, max = 500) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function formatTimestamp(ms) {
  const totalSeconds = Math.max(0, Math.floor(Number(ms) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function normalizeSegments(segments) {
  if (!Array.isArray(segments)) return [];
  const indexed = segments
    .slice(0, 10000)
    .map((segment, index) => {
      if (!segment || typeof segment !== "object") return null;
      const text = typeof segment.text === "string" ? segment.text.trim() : "";
      if (!text) return null;
      const startMs = segment.startMs != null && Number.isFinite(Number(segment.startMs)) && Number(segment.startMs) >= 0
        ? Math.round(Number(segment.startMs))
        : undefined;
      const endMs = segment.endMs != null && Number.isFinite(Number(segment.endMs)) && Number(segment.endMs) >= 0
        ? Math.round(Number(segment.endMs))
        : undefined;
      return {
        index,
        speakerId: cleanString(segment.speakerId, 200) || null,
        speakerName: cleanString(segment.speakerName, 150) || null,
        ...(startMs !== undefined ? { startMs } : {}),
        ...(endMs !== undefined ? { endMs } : {}),
        text,
      };
    })
    .filter(Boolean);

  indexed.sort((a, b) => {
    const aHas = a.startMs !== undefined;
    const bHas = b.startMs !== undefined;
    if (aHas && bHas && a.startMs !== b.startMs) return a.startMs - b.startMs;
    if (aHas !== bHas) return aHas ? -1 : 1;
    return a.index - b.index;
  });

  return indexed.map(({ index: _index, ...segment }) => segment);
}

function formatSegmentLine(segment) {
  const timestamp = segment.startMs !== undefined ? `[${formatTimestamp(segment.startMs)}] ` : "";
  const speaker = segment.speakerName ? `${segment.speakerName}: ` : "";
  return `${timestamp}${speaker}${segment.text}`;
}

function assembleTranscript(conversation = {}) {
  const normalizedSegments = normalizeSegments(conversation.segments);
  const rawTranscript = typeof conversation.transcript === "string" ? conversation.transcript.trim() : "";

  if (normalizedSegments.length > 0) {
    const formattedTranscript = normalizedSegments.map(formatSegmentLine).join("\n");
    const plainSegmentTranscript = normalizedSegments
      .map((segment) => `${segment.speakerName ? `${segment.speakerName}: ` : ""}${segment.text}`)
      .join("\n");
    return {
      formattedTranscript,
      rawTranscript: rawTranscript || plainSegmentTranscript,
      segments: normalizedSegments,
      hasTimestamps: normalizedSegments.some((s) => s.startMs !== undefined),
      hasSpeakerLabels: normalizedSegments.some((s) => Boolean(s.speakerName)),
    };
  }

  return {
    formattedTranscript: rawTranscript,
    rawTranscript,
    segments: [],
    hasTimestamps: /\[\d{1,2}:\d{2}(?::\d{2})?\]/.test(rawTranscript),
    hasSpeakerLabels: /^[^:\n]{1,60}:\s+\S/m.test(rawTranscript),
  };
}

function splitLongLine(line, maxChars) {
  if (line.length <= maxChars) return [line];
  const parts = [];
  let cursor = 0;
  while (cursor < line.length) {
    let end = Math.min(cursor + maxChars, line.length);
    if (end < line.length) {
      const lastSpace = line.lastIndexOf(" ", end);
      if (lastSpace > cursor + Math.floor(maxChars * 0.5)) {
        end = lastSpace;
      }
    }
    const piece = line.slice(cursor, end).trim();
    if (piece) parts.push(piece);
    cursor = end;
    while (cursor < line.length && line[cursor] === " ") cursor += 1;
  }
  return parts;
}

function chunkTranscript(
  transcript,
  { maxChars = DEFAULT_CHUNK_MAX_CHARS, overlapChars = DEFAULT_CHUNK_OVERLAP_CHARS } = {}
) {
  const text = String(transcript || "").trim();
  if (!text) return [];
  if (text.length <= maxChars) {
    return [{ index: 0, total: 1, text, startOffset: 0, endOffset: text.length }];
  }

  const rawLines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const lines = [];
  for (const line of rawLines) {
    lines.push(...splitLongLine(line, maxChars));
  }

  const chunks = [];
  let startLine = 0;
  while (startLine < lines.length) {
    let currentLength = 0;
    let endLine = startLine;
    while (endLine < lines.length) {
      const nextLen = lines[endLine].length + (endLine > startLine ? 1 : 0);
      if (endLine > startLine && currentLength + nextLen > maxChars) break;
      currentLength += nextLen;
      endLine += 1;
    }

    const chunkLines = lines.slice(startLine, endLine);
    const chunkText = chunkLines.join("\n");
    chunks.push({
      index: chunks.length,
      text: chunkText,
      startLine,
      endLine: endLine - 1,
    });

    if (endLine >= lines.length) break;

    let overlapLen = 0;
    let nextStart = endLine;
    while (nextStart > startLine + 1 && overlapLen < overlapChars) {
      nextStart -= 1;
      overlapLen += lines[nextStart].length + 1;
    }
    startLine = nextStart < endLine ? nextStart : endLine;
  }

  return chunks.map((chunk, idx) => ({ ...chunk, index: idx, total: chunks.length }));
}

function sharedInstructions() {
  return [
    "Adapt naturally to the conversation's language, industry, meeting type, length, and transcript quality. Do not apply hardcoded industry assumptions or keyword-based conclusions.",
    "Explain the meeting's actual purpose and what each participant discussed or wanted. If speaker labels are missing or generic, refer to participants neutrally without inventing names or roles.",
    "Capture requirements, questions, decisions, objections, agreements, commitments, intent changes, positive and negative signals, unresolved matters, and a useful next step.",
    "Strictly separate transcript-supported facts from AI interpretation. When information is not supported by the transcript, mark it as unknown or null. Never invent names, dates, budgets, decisions, commitments, quotes, or confidence claims.",
    "Avoid generic filler, duplicated points, and unsupported confidence claims. Preserve verbatim evidence quotes and timestamps (mm:ss or h:mm:ss) where available. Do not treat an AI interpretation as a quoted fact.",
    "Disposition values: interested=meaningful interest without explicit acceptance; accepted=explicit acceptance of an offer, proposal, meeting, or next step; stalled=interested but postponing/hesitating; rejected=explicit refusal; unknown=insufficient/conflicting evidence. Connection outcome is separate from disposition.",
    "Keep sentiment (text tone only, never claimed voice emotion) separate from purchase/adoption intent. Every non-unknown disposition, connectionOutcome, followUpStatus, interestAssessment, sentiment, engagementTimeline item, and positive/negative signal MUST include verbatim contiguous spoken words from the transcript as evidence (no surrounding quote marks, backslashes, timestamp, or speaker prefix). If timestamps are present, return startMs/endMs in milliseconds for engagementTimeline.",
    "Action type may only be task, draft_email, or calendar_event. Tasks are internal. draft_email and calendar_event require human approval before execution. Only propose draft_email or calendar_event if explicitly supported by the transcript; use empty string for email 'to' or calendar 'startAt' unless explicitly stated.",
  ];
}

function outputSchemaInstruction() {
  return [
    "Return one JSON object with:",
    "- successEvaluation (short outcome string)",
    "- summary (concise professional default summary: 2-4 factual sentences covering purpose, key participants/wants, main outcomes/decisions, and next step; no filler)",
    "- detailedSummary (comprehensive, adaptive, evidence-backed business report in clean markdown adapting to the actual conversation type—sales, support, consultation, negotiation, project, or general meeting—never inserting irrelevant filler or raw JSON. Structure with clear headings where supported by the transcript: ## A. Executive Summary, ## B. Conversation Context, ## C. Participant Contributions, ## D. Customer Intent, ## E. Requirements and Needs (Explicit vs. Inferred), ## F. Interest and Buying Signals, ## G. Mood and Sentiment, ## H. Objections and Risks, ## I. Questions and Unresolved Matters, ## J. Decisions and Commitments, ## K. Customer and Opportunity Assessment, ## L. Recommended Strategy, ## M. Next Best Actions. Label claims clearly as Identified, Inferred, Not mentioned, Ambiguous, or Requires confirmation, and cite verbatim quotes with speaker names and timestamps.)",
    "- structuredData {",
    "    buyingStage (discovery|evaluation|negotiation|decision|closed_won|closed_lost|unknown),",
    "    opportunity (string or 'unknown'),",
    "    risk (string or 'unknown'),",
    "    intelligenceDimensions {",
    "      purchaseIntent {score: 0-100|null, confidence: 0-1|null, explanation, supportingStatements [{quote, speakerName, timestamp}]},",
    "      customerEngagement {score: 0-100|null, confidence: 0-1|null, explanation, supportingStatements [{quote, speakerName, timestamp}]},",
    "      requirementClarity {score: 0-100|null, confidence: 0-1|null, explanation, supportingStatements [{quote, speakerName, timestamp}]},",
    "      commercialReadiness {score: 0-100|null, confidence: 0-1|null, explanation, supportingStatements [{quote, speakerName, timestamp}]},",
    "      decisionReadiness {score: 0-100|null, confidence: 0-1|null, explanation, supportingStatements [{quote, speakerName, timestamp}]},",
    "      commitmentStrength {score: 0-100|null, confidence: 0-1|null, explanation, supportingStatements [{quote, speakerName, timestamp}]}",
    "    },",
    "    meetingPurpose (string or 'unknown'),",
    "    participantSummaries [{participant, role, discussed, wanted}],",
    "    identity {firstName, lastName, email, phone, company, location},",
    "    requirements {productsOrServices, needs, budget, timeline, preferences, businessContext},",
    "    customerIntelligence {painPoints [], preferences [], purchaseIntent, decisionAuthority, competitors [], questions [], objections [], negotiationSignals []},",
    "    disposition {value: interested|accepted|stalled|rejected|unknown, reason, evidence, confidence},",
    "    connectionOutcome {value: answered|no_answer|voicemail|failed|unknown, evidence},",
    "    followUpStatus {value: required|scheduled|completed|not_required|unknown, evidence},",
    "    interestAssessment {score: 0-100|null, label: low|moderate|high|unknown, confidence, evidence, positiveSignals [{signal, evidence, timestamp, confidence}], negativeSignals [{signal, evidence, timestamp, confidence}]},",
    "    sentiment {label: positive|neutral|hesitant|frustrated|negative|mixed|unknown, confidence, evidence},",
    "    engagementTimeline [{startMs, endMs, signal: positive|neutral|hesitation|objection|agreement, evidence}],",
    "    agreements [{agreement, evidence, timestamp}],",
    "    decisions [{decision, evidence, timestamp}],",
    "    objections [{objection, evidence, timestamp}],",
    "    commitments [{who, what, dueAt, quote, timestamp}],",
    "    intentChanges [{who, from, to, reason, evidence, timestamp}],",
    "    questionsRequiringAnswers [],",
    "    unresolvedMatters [{item, context, evidence}],",
    "    nextStep {action, owner, timeline, evidence},",
    "    factsVsInterpretation {transcriptFacts [{fact, evidence, timestamp}], aiInterpretations [{interpretation, basis}]},",
    "    followUp {nextAction, suggestedDate, priority, evidence, confidence},",
    "    competitors []",
    "  }",
    "- fieldEvidence {firstName, lastName, email, phone, company, location each either null or {value, quote, confidence}}",
    "- suggestedActions [{type, title, description, evidence, confidence, dueAt, payload}]",
  ].join("\n");
}

function buildSinglePassPrompt(conversation, memory, formattedTranscript) {
  return [
    "You are a careful conversation intelligence analyst. Analyze only the transcript and explicitly labeled prior-interaction memory below.",
    outputSchemaInstruction(),
    ...sharedInstructions(),
    `Source: ${conversation.sourceLabel || "Conversation"}. Started: ${conversation.startedAt ? new Date(conversation.startedAt).toISOString() : "unknown"}.`,
    `Participants supplied by the user or platform: ${JSON.stringify(conversation.participants || [])}.`,
    memory ? `Prior interaction memory (context only; do not treat as current-conversation facts):\n${memory}` : "No previous interaction memory is available.",
    `Transcript:\n${formattedTranscript}`,
  ].join("\n\n");
}

function buildChunkExtractionPrompt(conversation, chunk, totalChunks) {
  return [
    `You are analyzing chunk ${chunk.index + 1} of ${totalChunks} from a single conversation. Preserve all key facts, speaker attributions, timestamps, and verbatim evidence quotes from this chunk without inventing anything.`,
    "Return one JSON object with:",
    "- successEvaluation (short string summarizing this chunk's state)",
    "- summary (concise factual summary of this chunk)",
    "- chunkIndex (number)",
    "- timeRange (string or null)",
    "- meetingPurposeSignals (string or null)",
    "- participantNotes [{participant, discussed, wanted}]",
    "- requirements {productsOrServices, needs, budget, timeline, preferences, businessContext}",
    "- questions []",
    "- decisions [{decision, evidence, timestamp}]",
    "- objections [{objection, evidence, timestamp}]",
    "- agreements [{agreement, evidence, timestamp}]",
    "- commitments [{who, what, dueAt, quote, timestamp}]",
    "- intentChanges [{who, from, to, reason, evidence, timestamp}]",
    "- positiveSignals [{signal, evidence, timestamp, confidence}]",
    "- negativeSignals [{signal, evidence, timestamp, confidence}]",
    "- unresolvedMatters [{item, context, evidence}]",
    "- engagementTimeline [{startMs, endMs, signal, evidence}]",
    "- keyFacts [{fact, evidence, timestamp}]",
    "- fieldEvidence {firstName, lastName, email, phone, company, location each either null or {value, quote, confidence}}",
    "- nextSteps [{action, owner, timeline, evidence}]",
    "Copy all evidence and quote fields verbatim from this chunk (spoken words only, no surrounding quotes, timestamps, or speaker prefixes). Mark unsupported fields as null or empty.",
    `Source: ${conversation.sourceLabel || "Conversation"}. Participants: ${JSON.stringify(conversation.participants || [])}.`,
    `Transcript:\n${chunk.text}`,
  ].join("\n\n");
}

function buildSynthesisPrompt(conversation, memory, chunkResults) {
  return [
    "You are synthesizing ordered chunk analyses from a complete conversation into one unified, grounded report. Reconcile any contradictions or intent changes chronologically across chunks, deduplicate overlapping points, and ensure the final summary reflects the full conversation from start to finish.",
    outputSchemaInstruction(),
    ...sharedInstructions(),
    `Source: ${conversation.sourceLabel || "Conversation"}. Started: ${conversation.startedAt ? new Date(conversation.startedAt).toISOString() : "unknown"}.`,
    `Participants supplied by the user or platform: ${JSON.stringify(conversation.participants || [])}.`,
    memory ? `Prior interaction memory (context only; do not treat as current-conversation facts):\n${memory}` : "No previous interaction memory is available.",
    `Ordered Chunk Analyses (${chunkResults.length} chunks):\n${JSON.stringify(chunkResults)}`,
  ].join("\n\n");
}

function findMatchingSegment(quote, segments = []) {
  if (!quote || !Array.isArray(segments) || !segments.length) return null;
  const normQuote = String(quote).toLowerCase().replace(/\s+/g, " ").trim();
  if (!normQuote) return null;
  return segments.find((seg) => String(seg.text || "").toLowerCase().replace(/\s+/g, " ").includes(normQuote)) || null;
}

function buildDashboardAnalytics(structuredData = {}, segments = []) {
  const sd = structuredData && typeof structuredData === "object" ? structuredData : {};
  const positiveItems = [];
  const neutralItems = [];
  const negativeItems = [];

  const pushUnique = (list, statement, speakerName = null, timestamp = null, startMs = null) => {
    const cleanText = String(statement || "").trim();
    if (!cleanText) return;
    if (list.some((item) => item.statement.toLowerCase() === cleanText.toLowerCase())) return;
    const seg = startMs == null ? findMatchingSegment(cleanText, segments) : null;
    const resolvedStartMs = startMs != null ? startMs : (seg?.startMs ?? null);
    const resolvedSpeaker = speakerName || seg?.speakerName || null;
    const resolvedTs = timestamp || (resolvedStartMs != null ? formatTimestamp(resolvedStartMs) : null);
    list.push({
      statement: cleanText,
      speakerName: resolvedSpeaker,
      timestamp: resolvedTs,
      startMs: resolvedStartMs,
    });
  };

  for (const sig of sd.interestAssessment?.positiveSignals || []) {
    pushUnique(positiveItems, sig.evidence || sig.signal, sig.speakerName, sig.timestamp);
  }
  for (const sig of sd.interestAssessment?.negativeSignals || []) {
    pushUnique(negativeItems, sig.evidence || sig.signal, sig.speakerName, sig.timestamp);
  }
  for (const obj of sd.objections || []) {
    if (typeof obj === "string") pushUnique(negativeItems, obj);
    else if (obj && typeof obj === "object") pushUnique(negativeItems, obj.evidence || obj.objection, null, obj.timestamp);
  }
  for (const evt of sd.engagementTimeline || []) {
    const sigType = String(evt.signal || "").toLowerCase();
    if (["positive", "agreement"].includes(sigType)) {
      pushUnique(positiveItems, evt.evidence, null, evt.startMs != null ? formatTimestamp(evt.startMs) : null, evt.startMs);
    } else if (["objection", "hesitation"].includes(sigType)) {
      pushUnique(negativeItems, evt.evidence, null, evt.startMs != null ? formatTimestamp(evt.startMs) : null, evt.startMs);
    } else {
      pushUnique(neutralItems, evt.evidence, null, evt.startMs != null ? formatTimestamp(evt.startMs) : null, evt.startMs);
    }
  }
  for (const q of sd.questionsRequiringAnswers || sd.customerIntelligence?.questions || []) {
    if (typeof q === "string") pushUnique(neutralItems, q);
    else if (q && typeof q === "object") pushUnique(neutralItems, q.question || q.text || q.evidence);
  }

  const totalSignals = positiveItems.length + neutralItems.length + negativeItems.length;
  const pct = (count) => (totalSignals > 0 ? Math.round((count / totalSignals) * 100) : 0);
  const distribution = [
    {
      category: "positive",
      label: "Positive interest signals",
      count: positiveItems.length,
      percentage: pct(positiveItems.length),
      description: "Statements showing interest, agreement, or forward momentum.",
      items: positiveItems,
    },
    {
      category: "neutral",
      label: "Neutral & exploratory",
      count: neutralItems.length,
      percentage: pct(neutralItems.length),
      description: "Questions, clarifications, and neutral informational exchanges.",
      items: neutralItems,
    },
    {
      category: "negative",
      label: "Objections & friction",
      count: negativeItems.length,
      percentage: pct(negativeItems.length),
      description: "Concerns, hesitations, blockers, or explicit rejections.",
      items: negativeItems,
    },
  ];

  const dimensionKeys = [
    ["purchaseIntent", "Purchase intent"],
    ["customerEngagement", "Customer engagement"],
    ["requirementClarity", "Requirement clarity"],
    ["commercialReadiness", "Commercial readiness"],
    ["decisionReadiness", "Decision readiness"],
    ["commitmentStrength", "Commitment strength"],
  ];

  const rawDims = sd.intelligenceDimensions && typeof sd.intelligenceDimensions === "object" ? sd.intelligenceDimensions : {};
  const dimensions = dimensionKeys.map(([key, label]) => {
    const dim = rawDims[key];
    const statements = Array.isArray(dim?.supportingStatements)
      ? dim.supportingStatements.filter((s) => s && (s.quote || s.statement)).map((s) => {
          const quote = String(s.quote || s.statement || "").trim();
          const seg = findMatchingSegment(quote, segments);
          return {
            quote,
            speakerName: s.speakerName || seg?.speakerName || null,
            timestamp: s.timestamp || (seg?.startMs != null ? formatTimestamp(seg.startMs) : null),
          };
        })
      : [];
    const hasScore = dim && Number.isFinite(Number(dim.score)) && Number(dim.score) >= 0 && Number(dim.score) <= 100 && statements.length > 0;
    return {
      key,
      label,
      score: hasScore ? Math.round(Number(dim.score)) : null,
      confidence: hasScore && Number.isFinite(Number(dim.confidence)) ? Number(dim.confidence) : null,
      evidenceCoverage: statements.length,
      explanation: typeof dim?.explanation === "string" && dim.explanation.trim() ? dim.explanation.trim() : (hasScore ? "Derived from transcript evidence." : "Insufficient transcript evidence to score."),
      supportingStatements: statements,
    };
  });

  return {
    signalDistribution: {
      hasEnoughData: totalSignals > 0,
      totalSignals,
      distribution,
    },
    dimensions,
  };
}

module.exports = {
  DEFAULT_SINGLE_PASS_MAX_CHARS,
  DEFAULT_CHUNK_MAX_CHARS,
  DEFAULT_CHUNK_OVERLAP_CHARS,
  formatTimestamp,
  normalizeSegments,
  formatSegmentLine,
  assembleTranscript,
  chunkTranscript,
  buildSinglePassPrompt,
  buildChunkExtractionPrompt,
  buildSynthesisPrompt,
  buildDashboardAnalytics,
};
