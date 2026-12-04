const crypto = require("crypto");
const Groq = require("groq-sdk");
const { toFile } = require("groq-sdk");
const { GoogleGenAI } = require("@google/genai");
const path = require("path");

const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const GEMINI_MODEL_PREFERENCE = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
];

const GROQ_KNOWN_LIMITS = {
  "openai/gpt-oss-120b": { contextWindow: 131072, maxCompletionTokens: 65536 },
  "openai/gpt-oss-20b": { contextWindow: 131072, maxCompletionTokens: 65536 },
  "qwen/qwen3.8-27b": { contextWindow: 131072, maxCompletionTokens: 16384 },
  "llama-3.3-70b-versatile": { contextWindow: 131072, maxCompletionTokens: 32768 },
};

const modelCache = {
  groq: new Map(),
  gemini: new Map(),
};
const MODEL_CACHE_TTL_MS = 10 * 60 * 1000;

const diagnosticsState = {
  groq: { lastSuccessAt: null, lastError: null, lastErrorAt: null, lastModel: null, lastUsage: null },
  gemini: { lastSuccessAt: null, lastError: null, lastErrorAt: null, lastModel: null, lastUsage: null, discoveryWarning: null },
};

const keyFingerprint = (key) => (key ? crypto.createHash("sha256").update(String(key)).digest("hex").slice(0, 12) : "none");
const sanitizeErrorMessage = (err, keys = []) => {
  let msg = String(err?.message || err || "Unknown error").slice(0, 500);
  for (const k of keys) {
    if (k && k.length > 6) msg = msg.replaceAll(k, "[redacted]");
  }
  return msg;
};

const estimateTokens = (text) => Math.ceil(String(text || "").length / 3.5);

const enumValue = (value, options, fallback = "unknown") =>
  options.includes(String(value || "").toLowerCase()) ? String(value).toLowerCase() : fallback;

const confidenceValue = (value) =>
  Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1 ? Number(value) : null;

const evidenceQuote = (value) =>
  typeof value === "string"
    ? value.trim().replace(/\\["']/g, "").replace(/^["'`]+|["'`]+$/g, "").trim().slice(0, 1000)
    : "";

const normalizeWhitespace = (value) => String(value || "").toLowerCase().replace(/\s+/g, " ").trim();

function buildTranscriptMatcher(transcript) {
  const raw = normalizeWhitespace(transcript);
  const withoutTimestamps = normalizeWhitespace(
    String(transcript || "").replace(/^\s*\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/gm, "")
  );
  return (quote) => {
    const cleaned = evidenceQuote(quote);
    if (!cleaned) return false;
    const normalizedQuote = normalizeWhitespace(cleaned);
    if (raw.includes(normalizedQuote) || withoutTimestamps.includes(normalizedQuote)) {
      return true;
    }
    const strippedPrefix = normalizeWhitespace(
      cleaned.replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/, "").replace(/^[^:\n]{1,60}:\s+/, "")
    );
    return Boolean(
      strippedPrefix &&
      strippedPrefix.length >= 4 &&
      (raw.includes(strippedPrefix) || withoutTimestamps.includes(strippedPrefix))
    );
  };
}

function formatDetailedSummary(value) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const sections = [];
  for (const [key, content] of Object.entries(value)) {
    if (content == null || content === "") continue;
    const heading = key.replace(/([A-Z])/g, " $1").replace(/[_-]+/g, " ").trim();
    const formattedHeading = heading.charAt(0).toUpperCase() + heading.slice(1);
    if (typeof content === "string") {
      sections.push(`## ${formattedHeading}\n${content.trim()}`);
    } else if (Array.isArray(content)) {
      const lines = content
        .map((item) => (typeof item === "string" ? `- ${item}` : `- ${JSON.stringify(item)}`))
        .join("\n");
      if (lines) sections.push(`## ${formattedHeading}\n${lines}`);
    } else if (typeof content === "object") {
      sections.push(`## ${formattedHeading}\n${JSON.stringify(content, null, 2)}`);
    }
  }
  return sections.join("\n\n").trim();
}

function normalizeEvidenceList(items, supportedQuote, mapper) {
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, 50)
    .filter((item) => item != null)
    .map((item) => mapper(item, supportedQuote))
    .filter(Boolean);
}

function normalizeStructuredData(value, transcript = "") {
  const structuredData = value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
  const supportedQuote = buildTranscriptMatcher(transcript);

  const disposition = structuredData.disposition;
  const dispositionEvidence = evidenceQuote(disposition?.evidence);
  const dispositionIsSupported = supportedQuote(dispositionEvidence);
  structuredData.disposition = {
    ...(disposition && typeof disposition === "object" ? disposition : {}),
    value: dispositionIsSupported
      ? enumValue(typeof disposition === "string" ? disposition : disposition?.value, ["interested", "accepted", "stalled", "rejected", "unknown"])
      : "unknown",
    reason: dispositionIsSupported && typeof disposition?.reason === "string" ? disposition.reason.slice(0, 1000) : "",
    evidence: dispositionIsSupported ? dispositionEvidence : "",
    confidence: dispositionIsSupported ? confidenceValue(disposition?.confidence) : null,
  };

  const connection = structuredData.connectionOutcome;
  const connectionEvidence = evidenceQuote(connection?.evidence);
  const connectionSupported = supportedQuote(connectionEvidence);
  structuredData.connectionOutcome = {
    ...(connection && typeof connection === "object" ? connection : {}),
    value: connectionSupported
      ? enumValue(typeof connection === "string" ? connection : connection?.value, ["answered", "no_answer", "voicemail", "failed", "unknown"])
      : "unknown",
    evidence: connectionSupported ? connectionEvidence : "",
  };

  const followUp = structuredData.followUpStatus;
  const followUpEvidence = evidenceQuote(followUp?.evidence);
  const followUpSupported = supportedQuote(followUpEvidence);
  structuredData.followUpStatus = {
    ...(followUp && typeof followUp === "object" ? followUp : {}),
    value: followUpSupported
      ? enumValue(typeof followUp === "string" ? followUp : followUp?.value, ["required", "scheduled", "completed", "not_required", "unknown"])
      : "unknown",
    evidence: followUpSupported ? followUpEvidence : "",
  };

  const interest = structuredData.interestAssessment;
  const score = interest?.score == null ? Number.NaN : Number(interest.score);
  const interestEvidence = evidenceQuote(interest?.evidence);
  const interestIsSupported = supportedQuote(interestEvidence);
  const interestLabel = interestIsSupported ? enumValue(interest?.label, ["low", "moderate", "high", "unknown"]) : "unknown";
  const normalizedScore = Number.isFinite(score) && score >= 0 && score <= 100
    ? score <= 1 && ["moderate", "high"].includes(interestLabel) ? Math.round(score * 100) : score
    : null;
  structuredData.interestAssessment = {
    ...(interest && typeof interest === "object" ? interest : {}),
    score: interestIsSupported ? normalizedScore : null,
    label: interestLabel,
    confidence: interestIsSupported ? confidenceValue(interest?.confidence) : null,
    evidence: interestIsSupported ? interestEvidence : "",
    positiveSignals: Array.isArray(interest?.positiveSignals)
      ? interest.positiveSignals
          .slice(0, 20)
          .filter((item) => item && typeof item === "object" && supportedQuote(evidenceQuote(item.evidence)))
          .map((item) => ({
            signal: String(item.signal || "").slice(0, 300),
            evidence: evidenceQuote(item.evidence),
            ...(typeof item.timestamp === "string" && item.timestamp.trim() ? { timestamp: item.timestamp.trim().slice(0, 32) } : {}),
            confidence: confidenceValue(item.confidence),
          }))
      : [],
    negativeSignals: Array.isArray(interest?.negativeSignals)
      ? interest.negativeSignals
          .slice(0, 20)
          .filter((item) => item && typeof item === "object" && supportedQuote(evidenceQuote(item.evidence)))
          .map((item) => ({
            signal: String(item.signal || "").slice(0, 300),
            evidence: evidenceQuote(item.evidence),
            ...(typeof item.timestamp === "string" && item.timestamp.trim() ? { timestamp: item.timestamp.trim().slice(0, 32) } : {}),
            confidence: confidenceValue(item.confidence),
          }))
      : [],
  };

  const sentiment = structuredData.sentiment;
  const sentimentEvidence = evidenceQuote(sentiment?.evidence);
  const sentimentIsSupported = supportedQuote(sentimentEvidence);
  structuredData.sentiment = {
    ...(sentiment && typeof sentiment === "object" ? sentiment : {}),
    label: sentimentIsSupported
      ? enumValue(typeof sentiment === "string" ? sentiment : sentiment?.label, ["positive", "neutral", "hesitant", "frustrated", "negative", "mixed", "unknown"])
      : "unknown",
    confidence: sentimentIsSupported ? confidenceValue(sentiment?.confidence) : null,
    evidence: sentimentIsSupported ? sentimentEvidence : "",
  };

  structuredData.engagementTimeline = Array.isArray(structuredData.engagementTimeline)
    ? structuredData.engagementTimeline
        .slice(0, 100)
        .filter((item) => item && typeof item === "object" && supportedQuote(evidenceQuote(item.evidence)))
        .map((item) => ({
          startMs: Number.isFinite(Number(item.startMs)) && Number(item.startMs) >= 0 ? Number(item.startMs) : null,
          endMs: Number.isFinite(Number(item.endMs)) && Number(item.endMs) >= 0 ? Number(item.endMs) : null,
          signal: enumValue(item.signal, ["positive", "neutral", "hesitation", "objection", "agreement"]),
          evidence: evidenceQuote(item.evidence),
        }))
    : [];

  if (typeof structuredData.meetingPurpose === "string") {
    structuredData.meetingPurpose = structuredData.meetingPurpose.trim().slice(0, 1000) || "unknown";
  }

  if (Array.isArray(structuredData.participantSummaries)) {
    structuredData.participantSummaries = structuredData.participantSummaries
      .slice(0, 50)
      .filter((item) => item && typeof item === "object")
      .map((item) => ({
        participant: String(item.participant || "Unknown speaker").trim().slice(0, 150),
        role: String(item.role || "unknown").trim().slice(0, 100),
        discussed: String(item.discussed || "").trim().slice(0, 1000),
        wanted: String(item.wanted || "unknown").trim().slice(0, 1000),
      }));
  }

  for (const [listKey, textKey] of [
    ["agreements", "agreement"],
    ["decisions", "decision"],
    ["objections", "objection"],
  ]) {
    if (Array.isArray(structuredData[listKey])) {
      structuredData[listKey] = normalizeEvidenceList(structuredData[listKey], supportedQuote, (item) => {
        if (typeof item === "string") return item.trim().slice(0, 500);
        if (!item || typeof item !== "object") return null;
        const text = String(item[textKey] || item.text || item.summary || "").trim().slice(0, 500);
        if (!text) return null;
        const ev = evidenceQuote(item.evidence || item.quote);
        return {
          [textKey]: text,
          evidence: supportedQuote(ev) ? ev : "",
          ...(typeof item.timestamp === "string" && item.timestamp.trim() ? { timestamp: item.timestamp.trim().slice(0, 32) } : {}),
        };
      });
    }
  }

  if (Array.isArray(structuredData.intentChanges)) {
    structuredData.intentChanges = normalizeEvidenceList(structuredData.intentChanges, supportedQuote, (item) => {
      if (!item || typeof item !== "object") return null;
      const ev = evidenceQuote(item.evidence || item.quote);
      return {
        who: String(item.who || "unknown").trim().slice(0, 150),
        from: String(item.from || "unknown").trim().slice(0, 200),
        to: String(item.to || "unknown").trim().slice(0, 200),
        reason: String(item.reason || "").trim().slice(0, 500),
        evidence: supportedQuote(ev) ? ev : "",
        ...(typeof item.timestamp === "string" && item.timestamp.trim() ? { timestamp: item.timestamp.trim().slice(0, 32) } : {}),
      };
    });
  }

  if (Array.isArray(structuredData.commitments)) {
    structuredData.commitments = normalizeEvidenceList(structuredData.commitments, supportedQuote, (item) => {
      if (typeof item === "string") return item.trim().slice(0, 500);
      if (!item || typeof item !== "object") return null;
      const ev = evidenceQuote(item.quote || item.evidence);
      return {
        who: String(item.who || "unknown").trim().slice(0, 150),
        what: String(item.what || "").trim().slice(0, 500),
        dueAt: item.dueAt ? String(item.dueAt).trim().slice(0, 100) : null,
        quote: supportedQuote(ev) ? ev : "",
        ...(typeof item.timestamp === "string" && item.timestamp.trim() ? { timestamp: item.timestamp.trim().slice(0, 32) } : {}),
      };
    });
  }

  if (Array.isArray(structuredData.unresolvedMatters)) {
    structuredData.unresolvedMatters = normalizeEvidenceList(structuredData.unresolvedMatters, supportedQuote, (item) => {
      if (typeof item === "string") return item.trim().slice(0, 500);
      if (!item || typeof item !== "object") return null;
      const label = String(item.item || item.matter || item.text || "").trim().slice(0, 500);
      if (!label) return null;
      const ev = evidenceQuote(item.evidence || item.quote);
      return {
        item: label,
        context: String(item.context || "").trim().slice(0, 500),
        evidence: supportedQuote(ev) ? ev : "",
      };
    });
  }

  if (structuredData.factsVsInterpretation && typeof structuredData.factsVsInterpretation === "object") {
    const fvi = structuredData.factsVsInterpretation;
    structuredData.factsVsInterpretation = {
      transcriptFacts: normalizeEvidenceList(fvi.transcriptFacts, supportedQuote, (item) => {
        if (typeof item === "string") return { fact: item.trim().slice(0, 500), evidence: "" };
        if (!item || typeof item !== "object") return null;
        const fact = String(item.fact || item.statement || "").trim().slice(0, 500);
        if (!fact) return null;
        const ev = evidenceQuote(item.evidence || item.quote);
        return {
          fact,
          evidence: supportedQuote(ev) ? ev : "",
          ...(typeof item.timestamp === "string" && item.timestamp.trim() ? { timestamp: item.timestamp.trim().slice(0, 32) } : {}),
        };
      }),
      aiInterpretations: Array.isArray(fvi.aiInterpretations)
        ? fvi.aiInterpretations.slice(0, 30).map((item) => {
            if (typeof item === "string") return { interpretation: item.trim().slice(0, 500), basis: "" };
            if (!item || typeof item !== "object") return null;
            return {
              interpretation: String(item.interpretation || item.text || "").trim().slice(0, 500),
              basis: String(item.basis || "").trim().slice(0, 500),
            };
          }).filter((item) => item && item.interpretation)
        : [],
    };
  }

  if (structuredData.followUpStatus.value === "unknown" && structuredData.followUp?.nextAction && supportedQuote(evidenceQuote(structuredData.followUp.evidence))) {
    structuredData.followUpStatus = {
      value: "required",
      evidence: evidenceQuote(structuredData.followUp.evidence),
      method: "action_recommended",
    };
  }

  return structuredData;
}

const parseJson = (value, transcript = "", options = {}) => {
  const {
    mode = "analysis",
    requireSummary = true,
    requireDetailedSummary = false,
  } = options;

  const text = String(value || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("AI provider returned invalid JSON");
  const parsed = JSON.parse(text.slice(start, end + 1));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("AI response must be a JSON object");
  }

  if (mode === "report_only") {
    const detailedSummary = formatDetailedSummary(parsed.detailedSummary || parsed.report || parsed);
    if (!detailedSummary) throw new Error("AI response is missing a valid detailedSummary");
    return { detailedSummary, provider: parsed.provider };
  }

  const summary = typeof parsed.summary === "string" ? parsed.summary.trim() : "";
  if (requireSummary && !summary) {
    throw new Error("AI response is missing a valid summary");
  }

  if (mode === "chunk") {
    return {
      ...parsed,
      summary,
      successEvaluation: typeof parsed.successEvaluation === "string" ? parsed.successEvaluation.trim() : "chunk_analyzed",
      provider: parsed.provider,
    };
  }

  if (parsed.successEvaluation == null || typeof parsed.successEvaluation !== "string" || !parsed.successEvaluation.trim()) {
    throw new Error("AI response is missing a valid successEvaluation");
  }
  if (parsed.structuredData != null && (typeof parsed.structuredData !== "object" || Array.isArray(parsed.structuredData))) {
    throw new Error("AI response structuredData must be an object");
  }

  const detailedSummary = formatDetailedSummary(parsed.detailedSummary);
  if (requireDetailedSummary && !detailedSummary) {
    throw new Error("AI response is missing a valid detailedSummary");
  }

  return {
    ...parsed,
    summary: summary || null,
    detailedSummary: detailedSummary || null,
    structuredData: normalizeStructuredData(parsed.structuredData, transcript),
    analysis: parsed.analysis && typeof parsed.analysis === "object" ? parsed.analysis : {},
    provider: parsed.provider,
  };
};

function isRetryableError(error) {
  if (error instanceof SyntaxError) return true;
  const status = Number(error?.status || error?.statusCode || error?.code);
  if ([408, 429, 500, 502, 503, 504].includes(status)) return true;
  if ([400, 401, 403, 404].includes(status)) return false;
  const code = String(error?.code || "");
  if (["ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "UND_ERR_CONNECT_TIMEOUT", "EAI_AGAIN"].includes(code)) return true;
  const message = String(error?.message || "");
  return /timeout|timed out|rate limit|429|temporarily unavailable|overloaded|invalid json|truncated/i.test(message);
}

async function withRetry(fn, { maxAttempts = 2, baseDelayMs = 300 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isRetryableError(error)) {
        throw error;
      }
      const delayMs = baseDelayMs * attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

async function resolveGroqModel(client, apiKey) {
  const configured = process.env.GROQ_ANALYSIS_MODEL || DEFAULT_GROQ_MODEL;
  const fp = keyFingerprint(apiKey);
  const cached = modelCache.groq.get(fp);
  if (cached && Date.now() - cached.fetchedAt < MODEL_CACHE_TTL_MS) {
    const match = cached.models.find((m) => m.id === configured) || cached.models[0];
    return match || { id: configured, ...(GROQ_KNOWN_LIMITS[configured] || { contextWindow: 131072, maxCompletionTokens: 16384 }) };
  }
  if (typeof client?.models?.list === "function") {
    try {
      const list = await client.models.list();
      const models = (list?.data || []).map((m) => ({
        id: m.id,
        contextWindow: m.context_window || 131072,
        maxCompletionTokens: m.max_completion_tokens || 16384,
      }));
      if (models.length) {
        modelCache.groq.set(fp, { fetchedAt: Date.now(), models });
        const match = models.find((m) => m.id === configured) || models.find((m) => m.id === DEFAULT_GROQ_MODEL) || models[0];
        return match;
      }
    } catch {
      // Fall back to known specs if models.list fails
    }
  }
  return { id: configured, ...(GROQ_KNOWN_LIMITS[configured] || { contextWindow: 131072, maxCompletionTokens: 16384 }) };
}

async function resolveGeminiModel(client, apiKey) {
  const configured = (process.env.GEMINI_ANALYSIS_MODEL || "").replace(/^models\//, "");
  const fp = keyFingerprint(apiKey);
  let cached = modelCache.gemini.get(fp);

  if (!cached || Date.now() - cached.fetchedAt >= MODEL_CACHE_TTL_MS) {
    if (typeof client?.models?.list === "function") {
      const pager = await client.models.list();
      const models = [];
      for await (const m of pager) {
        const actions = m.supportedActions || m.supportedGenerationMethods || [];
        if (actions.includes("generateContent")) {
          const shortName = String(m.name || "").replace(/^models\//, "");
          models.push({
            id: shortName,
            fullName: m.name,
            inputTokenLimit: m.inputTokenLimit || 1048576,
            outputTokenLimit: m.outputTokenLimit || 65536,
            supportedActions: actions,
          });
        }
      }
      if (models.length) {
        cached = { fetchedAt: Date.now(), models };
        modelCache.gemini.set(fp, cached);
      }
    }
  }

  const available = cached?.models || [];
  if (available.length) {
    const exact = configured && available.find((m) => m.id === configured);
    if (exact) {
      diagnosticsState.gemini.discoveryWarning = null;
      return exact;
    }
    let preferred = null;
    for (const candidate of GEMINI_MODEL_PREFERENCE) {
      preferred = available.find((m) => m.id === candidate);
      if (preferred) break;
    }
    preferred = preferred || available.find((m) => /^gemini-/i.test(m.id)) || available[0];
    if (configured && configured !== preferred.id) {
      diagnosticsState.gemini.discoveryWarning = `Configured GEMINI_ANALYSIS_MODEL '${configured}' does not support generateContent or was not found; using verified model '${preferred.id}'.`;
    }
    return preferred;
  }

  return {
    id: configured && configured !== "gemini-flash-latest" ? configured : GEMINI_MODEL_PREFERENCE[0],
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
    supportedActions: ["generateContent"],
  };
}

async function analyzeWithGroq(apiKey, prompt, transcript, options = {}) {
  const timeoutMs = options.timeoutMs || Number(process.env.AI_REQUEST_TIMEOUT_MS) || 90000;
  const client = options.client || new Groq({ apiKey, timeout: timeoutMs, maxRetries: 1 });
  const modelInfo = options.client
    ? { id: process.env.GROQ_ANALYSIS_MODEL || DEFAULT_GROQ_MODEL, contextWindow: 131072, maxCompletionTokens: 65536 }
    : await resolveGroqModel(client, apiKey);

  const inputTokens = estimateTokens((options.systemPrompt || "") + prompt);
  const availableHeadroom = Math.max(2048, modelInfo.contextWindow - inputTokens - 512);
  const baseBudget = options.maxTokens || Number(process.env.GROQ_MAX_TOKENS) || (options.mode === "analysis" ? 12288 : 6144);
  const budgets = [
    Math.min(baseBudget, modelInfo.maxCompletionTokens, availableHeadroom),
    Math.min(Math.max(baseBudget * 2, 24576), modelInfo.maxCompletionTokens, availableHeadroom),
  ];

  const messages = options.systemPrompt
    ? [{ role: "system", content: options.systemPrompt }, { role: "user", content: prompt }]
    : [{ role: "user", content: prompt }];

  let lastChoice = null;
  let lastUsage = null;
  for (let i = 0; i < budgets.length; i += 1) {
    const budget = budgets[i];
    if (i > 0 && budget <= budgets[i - 1]) break;
    const response = await client.chat.completions.create({
      model: modelInfo.id,
      messages,
      response_format: { type: "json_object" },
      temperature: options.temperature ?? 0.1,
      max_completion_tokens: budget,
    });
    lastChoice = response.choices?.[0];
    lastUsage = response.usage
      ? {
          promptTokens: response.usage.prompt_tokens ?? null,
          completionTokens: response.usage.completion_tokens ?? null,
          totalTokens: response.usage.total_tokens ?? null,
        }
      : null;
    if (lastChoice?.finish_reason !== "length") {
      if (options.rawJson) {
        const text = String(lastChoice?.message?.content || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
        return { data: JSON.parse(text), model: modelInfo.id, usage: lastUsage };
      }
      const parsed = parseJson(lastChoice?.message?.content, transcript, options);
      parsed.model = modelInfo.id;
      parsed.usage = lastUsage;
      return parsed;
    }
  }

  throw Object.assign(new Error(`Groq response truncated at max_completion_tokens (${budgets[budgets.length - 1]})`), {
    code: "GROQ_TRUNCATED",
    usage: lastUsage,
  });
}

async function analyzeWithGemini(apiKey, prompt, transcript, options = {}) {
  const timeoutMs = options.timeoutMs || Number(process.env.AI_REQUEST_TIMEOUT_MS) || 90000;
  const client = options.client || new GoogleGenAI({ apiKey });
  const modelInfo = options.client
    ? { id: GEMINI_MODEL_PREFERENCE[0], outputTokenLimit: 65536 }
    : await resolveGeminiModel(client, apiKey);

  const requestedTokens = options.maxTokens || Number(process.env.GEMINI_MAX_TOKENS) || (options.mode === "analysis" ? 16384 : 8192);
  const maxOutputTokens = Math.min(requestedTokens, modelInfo.outputTokenLimit || 65536);
  const contents = options.systemPrompt ? `${options.systemPrompt}\n\n${prompt}` : prompt;

  const response = await client.models.generateContent({
    model: modelInfo.id,
    contents,
    config: {
      responseMimeType: "application/json",
      temperature: options.temperature ?? 0.1,
      maxOutputTokens,
      httpOptions: { timeout: timeoutMs },
    },
  });

  const finishReason = response.candidates?.[0]?.finishReason;
  const usage = response.usageMetadata
    ? {
        promptTokens: response.usageMetadata.promptTokenCount ?? null,
        completionTokens: response.usageMetadata.candidatesTokenCount ?? null,
        totalTokens: response.usageMetadata.totalTokenCount ?? null,
      }
    : null;

  if (finishReason === "MAX_TOKENS") {
    throw Object.assign(new Error(`Gemini response truncated at maxOutputTokens (${maxOutputTokens})`), {
      code: "GEMINI_TRUNCATED",
      usage,
    });
  }

  if (options.rawJson) {
    const text = String(response.text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    return { data: JSON.parse(text), model: modelInfo.id, usage };
  }
  const parsed = parseJson(response.text, transcript, options);
  parsed.model = modelInfo.id;
  parsed.usage = usage;
  return parsed;
}

async function transcribeWithGroq(apiKey, buffer, filename, mimeType, { includeSegments = false, language } = {}) {
  const client = new Groq({ apiKey, timeout: 120000, maxRetries: 1 });
  const extension = path.extname(String(filename || "")).toLowerCase();
  const canonicalMime = extension === ".wav" ? "audio/wav"
    : [".mp3", ".mpga", ".mpeg"].includes(extension) ? "audio/mpeg"
      : [".mp4", ".m4a"].includes(extension) ? "audio/mp4"
        : [".ogg", ".oga", ".opus"].includes(extension) ? "audio/ogg"
          : extension === ".flac" ? "audio/flac"
            : extension === ".webm" ? "audio/webm"
              : mimeType;
  const file = await toFile(buffer, filename, { type: canonicalMime });
  const result = await client.audio.transcriptions.create({
    file,
    model: process.env.GROQ_TRANSCRIPTION_MODEL || "whisper-large-v3-turbo",
    response_format: includeSegments ? "verbose_json" : "json",
    ...(includeSegments ? { timestamp_granularities: ["segment"] } : {}),
    ...(language ? { language } : {}),
  });
  if (typeof result.text !== "string" || !result.text.trim()) throw new Error("Groq returned an empty transcript");
  if (includeSegments) {
    return {
      text: result.text.trim(),
      segments: Array.isArray(result.segments)
        ? result.segments.filter((segment) => typeof segment.text === "string" && segment.text.trim()).map((segment) => ({
            speakerId: null,
            speakerName: null,
            startMs: Number.isFinite(Number(segment.start)) ? Math.max(0, Math.round(Number(segment.start) * 1000)) : undefined,
            endMs: Number.isFinite(Number(segment.end)) ? Math.max(0, Math.round(Number(segment.end) * 1000)) : undefined,
            text: segment.text.trim(),
          }))
        : [],
    };
  }
  return result.text.trim();
}

function extractTranscriptFromPrompt(prompt) {
  const text = String(prompt || "");
  if (text.includes("\n\nTranscript:\n")) {
    return text.split("\n\nTranscript:\n").pop() || "";
  }
  if (text.includes("\ntranscript: ")) {
    return text.split("\ntranscript: ").pop() || "";
  }
  return "";
}

async function analyzeConversation({
  credentials = {},
  prompt,
  transcript,
  mode = "analysis",
  requireSummary = true,
  requireDetailedSummary = false,
  timeoutMs,
  maxTokens,
  clients = {},
  maxRetries = 2,
  retryDelayMs = 300,
}) {
  const resolvedTranscript = typeof transcript === "string" ? transcript : extractTranscriptFromPrompt(prompt);
  const failures = [];
  const options = { mode, requireSummary, requireDetailedSummary, timeoutMs, maxTokens };
  const secretList = [credentials.groq, credentials.gemini, process.env.GROQ_API_KEY, process.env.GEMINI_API_KEY].filter(Boolean);

  for (const [provider, key, run, injectedClient] of [
    ["groq", credentials.groq, analyzeWithGroq, clients.groqClient],
    ["gemini", credentials.gemini, analyzeWithGemini, clients.geminiClient],
  ]) {
    if (!key && !injectedClient) continue;
    try {
      const result = await withRetry(
        () => run(key, prompt, resolvedTranscript, { ...options, client: injectedClient }),
        { maxAttempts: maxRetries, baseDelayMs: retryDelayMs }
      );
      result.provider = provider;
      diagnosticsState[provider].lastSuccessAt = new Date().toISOString();
      diagnosticsState[provider].lastModel = result.model || null;
      diagnosticsState[provider].lastUsage = result.usage || null;
      diagnosticsState[provider].lastError = null;
      return result;
    } catch (error) {
      const sanitized = sanitizeErrorMessage(error, secretList);
      diagnosticsState[provider].lastError = sanitized;
      diagnosticsState[provider].lastErrorAt = new Date().toISOString();
      failures.push(`${provider}: ${sanitized}`);
      console.error(`[aiProvider] ${provider} analysis failed:`, error.status || error.code || error.name || sanitized);
    }
  }
  const message = failures.length
    ? `AI analysis failed for all configured providers (${failures.join("; ")})`
    : "No Groq or Gemini API key is configured for this workspace";
  throw new Error(message);
}

async function generateJsonCompletion({
  credentials = {},
  systemPrompt = "",
  prompt,
  timeoutMs,
  maxTokens = 4096,
  temperature = 0.2,
  clients = {},
  maxRetries = 2,
  retryDelayMs = 300,
}) {
  const failures = [];
  const options = { rawJson: true, systemPrompt, timeoutMs, maxTokens, temperature };
  const secretList = [credentials.groq, credentials.gemini, process.env.GROQ_API_KEY, process.env.GEMINI_API_KEY].filter(Boolean);

  for (const [provider, key, run, injectedClient] of [
    ["groq", credentials.groq, analyzeWithGroq, clients.groqClient],
    ["gemini", credentials.gemini, analyzeWithGemini, clients.geminiClient],
  ]) {
    if (!key && !injectedClient) continue;
    try {
      const result = await withRetry(
        () => run(key, prompt, "", { ...options, client: injectedClient }),
        { maxAttempts: maxRetries, baseDelayMs: retryDelayMs }
      );
      if (!result?.data || typeof result.data !== "object") {
        throw new Error(`${provider} returned non-object JSON`);
      }
      diagnosticsState[provider].lastSuccessAt = new Date().toISOString();
      diagnosticsState[provider].lastModel = result.model || null;
      diagnosticsState[provider].lastUsage = result.usage || null;
      diagnosticsState[provider].lastError = null;
      return { data: result.data, provider, model: result.model || null, usage: result.usage || null };
    } catch (error) {
      const sanitized = sanitizeErrorMessage(error, secretList);
      diagnosticsState[provider].lastError = sanitized;
      diagnosticsState[provider].lastErrorAt = new Date().toISOString();
      failures.push(`${provider}: ${sanitized}`);
    }
  }

  const message = failures.length
    ? `AI completion failed for all configured providers (${failures.join("; ")})`
    : "No Groq or Gemini API key is configured for this workspace";
  throw new Error(message);
}

async function getProviderDiagnostics(credentials = {}) {
  const groqConfigured = Boolean(credentials.groq);
  const geminiConfigured = Boolean(credentials.gemini);
  const secretList = [credentials.groq, credentials.gemini, process.env.GROQ_API_KEY, process.env.GEMINI_API_KEY].filter(Boolean);

  let groqInfo = {
    configured: groqConfigured,
    configuredModel: process.env.GROQ_ANALYSIS_MODEL || DEFAULT_GROQ_MODEL,
    resolvedModel: null,
    available: false,
    supportedMethod: "chat.completions",
    contextWindow: null,
    maxCompletionTokens: null,
    ...diagnosticsState.groq,
  };

  if (groqConfigured) {
    try {
      const client = new Groq({ apiKey: credentials.groq, timeout: 15000 });
      const resolved = await resolveGroqModel(client, credentials.groq);
      groqInfo.resolvedModel = resolved.id;
      groqInfo.available = true;
      groqInfo.contextWindow = resolved.contextWindow;
      groqInfo.maxCompletionTokens = resolved.maxCompletionTokens;
    } catch (err) {
      groqInfo.lastError = sanitizeErrorMessage(err, secretList);
    }
  }

  let geminiInfo = {
    configured: geminiConfigured,
    configuredModel: process.env.GEMINI_ANALYSIS_MODEL || GEMINI_MODEL_PREFERENCE[0],
    resolvedModel: null,
    available: false,
    supportedMethod: "generateContent",
    inputTokenLimit: null,
    outputTokenLimit: null,
    ...diagnosticsState.gemini,
  };

  if (geminiConfigured) {
    try {
      const client = new GoogleGenAI({ apiKey: credentials.gemini });
      const resolved = await resolveGeminiModel(client, credentials.gemini);
      geminiInfo.resolvedModel = resolved.id;
      geminiInfo.available = Boolean(resolved.supportedActions?.includes("generateContent"));
      geminiInfo.inputTokenLimit = resolved.inputTokenLimit;
      geminiInfo.outputTokenLimit = resolved.outputTokenLimit;
      geminiInfo.discoveryWarning = diagnosticsState.gemini.discoveryWarning;
    } catch (err) {
      geminiInfo.lastError = sanitizeErrorMessage(err, secretList);
    }
  }

  return { groq: groqInfo, gemini: geminiInfo };
}

module.exports = {
  DEFAULT_GROQ_MODEL,
  GEMINI_MODEL_PREFERENCE,
  estimateTokens,
  resolveGroqModel,
  resolveGeminiModel,
  analyzeConversation,
  generateJsonCompletion,
  getProviderDiagnostics,
  parseJson,
  normalizeStructuredData,
  formatDetailedSummary,
  buildTranscriptMatcher,
  transcribeWithGroq,
};
