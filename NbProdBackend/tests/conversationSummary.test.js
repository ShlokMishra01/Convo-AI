const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const {
  formatTimestamp,
  normalizeSegments,
  assembleTranscript,
  chunkTranscript,
  buildSinglePassPrompt,
  buildChunkExtractionPrompt,
  buildSynthesisPrompt,
} = require("../src/services/conversationSummaryUtils");
const {
  analyzeConversation,
  parseJson,
  normalizeStructuredData,
} = require("../src/services/aiProvider");
const {
  analyzeFullConversation,
  buildAnalysisRecord,
} = require("../src/services/conversationAgentService");

// All fixtures below are SYNTHETIC TEST FIXTURES — NOT REAL PROVIDER OUTPUT.
const FIXTURES = {
  healthcareOnboarding: {
    label: "SYNTHETIC TEST FIXTURE: Healthcare clinic onboarding (multi-speaker, timestamps)",
    segments: [
      { speakerName: "Dr. Elena Vance", startMs: 12000, endMs: 18000, text: "We need HIPAA-compliant intake forms for three outpatient clinics." },
      { speakerName: "Alex Rivera", startMs: 3000, endMs: 9000, text: "Thanks for joining today. What is driving the timeline for your clinic?" },
      { speakerName: "Dr. Elena Vance", startMs: 25000, endMs: 32000, text: "Budget is capped at $18,000 annually, and we cannot sign until IT reviews SSO." },
    ],
  },
  bilingualSupport: {
    label: "SYNTHETIC TEST FIXTURE: Bilingual Spanish/English logistics inquiry",
    transcript: "Agente: Buenos días, ¿en qué podemos ayudarle?\nCliente: Necesitamos rastreo en tiempo real para veinte camiones, pero aún no tenemos fecha de lanzamiento.",
  },
  contradictoryIncomplete: {
    label: "SYNTHETIC TEST FIXTURE: Contradictory statements + abrupt incomplete ending",
    transcript: [
      "[0:05] Sam: We are definitely ready to sign the annual contract today.",
      "[0:45] Sam: Actually, wait—our CFO froze all new vendor spend until Q3, so we cannot proceed right now.",
      "[1:10] Jordan: Understood, should we revisit in",
    ].join("\n"),
  },
  noEvidenceMinimal: {
    label: "SYNTHETIC TEST FIXTURE: Minimal transcript with no contact or budget evidence",
    transcript: "Speaker 1: Hello, just checking in on the status.\nSpeaker 2: Thanks, I will get back to you.",
  },
};

test("normalizeSegments sorts by startMs ascending and preserves speaker labels and order", () => {
  const normalized = normalizeSegments(FIXTURES.healthcareOnboarding.segments);
  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].speakerName, "Alex Rivera");
  assert.equal(normalized[0].startMs, 3000);
  assert.equal(normalized[1].speakerName, "Dr. Elena Vance");
  assert.equal(normalized[1].startMs, 12000);
  assert.equal(normalized[2].startMs, 25000);

  const assembled = assembleTranscript({ segments: FIXTURES.healthcareOnboarding.segments });
  assert.equal(assembled.hasTimestamps, true);
  assert.equal(assembled.hasSpeakerLabels, true);
  assert.match(assembled.formattedTranscript, /^\[0:03\] Alex Rivera:/);
  assert.match(assembled.formattedTranscript, /\[0:25\] Dr\. Elena Vance: Budget is capped at \$18,000/);
  assert.equal(formatTimestamp(3725000), "1:02:05");
});

test("chunkTranscript preserves full content, overlap, and never drops middle or end", () => {
  const lines = Array.from({ length: 120 }, (_, i) => `[${formatTimestamp(i * 15000)}] Speaker ${i % 3}: Segment number ${i} discussing requirement ${i} and commitment ${i}.`);
  const full = lines.join("\n");
  const chunks = chunkTranscript(full, { maxChars: 1200, overlapChars: 200 });
  assert.ok(chunks.length >= 5, `Expected >= 5 chunks, got ${chunks.length}`);
  assert.match(chunks[0].text, /Segment number 0/);
  assert.match(chunks[Math.floor(chunks.length / 2)].text, /Segment number 60/);
  assert.match(chunks[chunks.length - 1].text, /Segment number 119/);

  // Verify overlap between consecutive chunks
  const firstTail = chunks[0].text.split("\n").slice(-1)[0];
  assert.ok(chunks[1].text.includes(firstTail), "Expected chunk 1 to overlap with end of chunk 0");
});

test("parseJson validates required fields, rejects empty summary/detailedSummary, and verifies quotes", () => {
  assert.throws(
    () => parseJson(JSON.stringify({ successEvaluation: "ok", summary: "" }), FIXTURES.noEvidenceMinimal.transcript),
    /missing a valid summary/i
  );

  assert.throws(
    () => parseJson(JSON.stringify({ successEvaluation: "ok", summary: "Short summary" }), FIXTURES.noEvidenceMinimal.transcript, { requireDetailedSummary: true }),
    /missing a valid detailedSummary/i
  );

  const parsed = parseJson(
    JSON.stringify({
      successEvaluation: "Needs IT review",
      summary: "Dr. Elena Vance requested HIPAA-compliant intake forms for three clinics pending IT SSO review.",
      detailedSummary: {
        meetingPurpose: "Evaluate HIPAA-compliant intake forms.",
        facts: ["Budget capped at $18,000 annually."],
      },
      structuredData: {
        meetingPurpose: "Evaluate HIPAA-compliant intake forms",
        disposition: {
          value: "stalled",
          reason: "Waiting on IT SSO review",
          evidence: "we cannot sign until IT reviews SSO",
          confidence: 0.9,
        },
        sentiment: {
          label: "positive",
          evidence: "Invented quote that is not in transcript",
          confidence: 0.95,
        },
        factsVsInterpretation: {
          transcriptFacts: [
            { fact: "Budget is capped at $18,000 annually", evidence: "Budget is capped at $18,000 annually", timestamp: "0:25" },
            { fact: "Invented fact", evidence: "Not in transcript at all" },
          ],
          aiInterpretations: [
            { interpretation: "Deal depends on IT security sign-off", basis: "Explicit condition stated at 0:25" },
          ],
        },
      },
    }),
    assembleTranscript({ segments: FIXTURES.healthcareOnboarding.segments }).formattedTranscript,
    { requireDetailedSummary: true }
  );

  assert.match(parsed.detailedSummary, /## Meeting Purpose/);
  assert.equal(parsed.structuredData.disposition.value, "stalled");
  assert.equal(parsed.structuredData.disposition.evidence, "we cannot sign until IT reviews SSO");
  // Unsupported quote must be rejected and marked unknown
  assert.equal(parsed.structuredData.sentiment.label, "unknown");
  assert.equal(parsed.structuredData.sentiment.evidence, "");
  assert.equal(parsed.structuredData.factsVsInterpretation.transcriptFacts[0].evidence, "Budget is capped at $18,000 annually");
  assert.equal(parsed.structuredData.factsVsInterpretation.transcriptFacts[1].evidence, "");
});

test("normalizeStructuredData does not apply hardcoded English keyword conclusions", () => {
  const normalized = normalizeStructuredData(
    {
      disposition: { value: "unknown", evidence: "" },
      interestAssessment: { score: 65, label: "moderate", evidence: "Necesitamos rastreo en tiempo real para veinte camiones" },
    },
    FIXTURES.bilingualSupport.transcript
  );
  // Should remain unknown rather than forcing a hardcoded English keyword rule
  assert.equal(normalized.disposition.value, "unknown");
});

test("analyzeConversation uses Groq primary, retries transient errors, and falls back to Gemini only on verified success", async () => {
  let groqCalls = 0;
  let geminiCalls = 0;

  const validPayload = JSON.stringify({
    successEvaluation: "Follow-up needed",
    summary: "SYNTHETIC TEST SUMMARY: Discussed bilingual fleet tracking.",
    detailedSummary: "SYNTHETIC TEST DETAILED REPORT: Full details.",
    structuredData: { disposition: { value: "unknown", evidence: "" } },
  });

  // 1. Groq succeeds after 1 transient 429 retry
  const retryResult = await analyzeConversation({
    credentials: { groq: "test-groq", gemini: "test-gemini" },
    prompt: "Analyze\n\nTranscript:\n" + FIXTURES.bilingualSupport.transcript,
    retryDelayMs: 1,
    clients: {
      groqClient: {
        chat: {
          completions: {
            create: async () => {
              groqCalls += 1;
              if (groqCalls === 1) throw Object.assign(new Error("Rate limit"), { status: 429 });
              return { choices: [{ finish_reason: "stop", message: { content: validPayload } }] };
            },
          },
        },
      },
      geminiClient: {
        models: {
          generateContent: async () => {
            geminiCalls += 1;
            return { candidates: [{ finishReason: "STOP" }], text: validPayload };
          },
        },
      },
    },
  });
  assert.equal(retryResult.provider, "groq");
  assert.equal(groqCalls, 2);
  assert.equal(geminiCalls, 0);

  // 2. Groq fails with truncated output -> Gemini fallback succeeds
  groqCalls = 0;
  geminiCalls = 0;
  const fallbackResult = await analyzeConversation({
    credentials: { groq: "test-groq", gemini: "test-gemini" },
    prompt: "Analyze\n\nTranscript:\n" + FIXTURES.contradictoryIncomplete.transcript,
    retryDelayMs: 1,
    clients: {
      groqClient: {
        chat: {
          completions: {
            create: async () => {
              groqCalls += 1;
              return { choices: [{ finish_reason: "length", message: { content: '{"summary":"partial' } }] };
            },
          },
        },
      },
      geminiClient: {
        models: {
          generateContent: async () => {
            geminiCalls += 1;
            return { candidates: [{ finishReason: "STOP" }], text: validPayload };
          },
        },
      },
    },
  });
  assert.equal(fallbackResult.provider, "gemini");
  assert.equal(geminiCalls, 1);

  // 3. Both Groq and Gemini fail (Gemini returns malformed JSON) -> throws, does not report fallback success
  await assert.rejects(
    () =>
      analyzeConversation({
        credentials: { groq: "test-groq", gemini: "test-gemini" },
        prompt: "Analyze\n\nTranscript:\n" + FIXTURES.noEvidenceMinimal.transcript,
        retryDelayMs: 1,
        clients: {
          groqClient: {
            chat: {
              completions: {
                create: async () => {
                  throw Object.assign(new Error("Unauthorized"), { status: 401 });
                },
              },
            },
          },
          geminiClient: {
            models: {
              generateContent: async () => ({ candidates: [{ finishReason: "STOP" }], text: "not json" }),
            },
          },
        },
      }),
    /AI analysis failed for all configured providers/i
  );
});

test("analyzeFullConversation chunks long transcripts, synthesizes chronologically, and maps persistence record", async () => {
  const longLines = [];
  for (let i = 0; i < 60; i += 1) {
    longLines.push(`[${formatTimestamp(i * 10000)}] Participant A: Turn ${i} discussing onboarding scope.`);
    longLines.push(`[${formatTimestamp(i * 10000 + 5000)}] Participant B: Turn ${i} response about timeline.`);
  }
  longLines.push("[10:05] Participant B: Actually, our budget is frozen until next quarter.");
  const longTranscript = longLines.join("\n");

  const seenModes = [];
  const mockAnalyzeFn = async ({ mode, prompt, transcript }) => {
    seenModes.push(mode);
    if (mode === "chunk") {
      return {
        provider: "groq",
        summary: "SYNTHETIC CHUNK SUMMARY",
        keyFacts: [{ fact: "Discussed scope", evidence: "Turn 0 discussing onboarding scope" }],
        intentChanges: prompt.includes("budget is frozen")
          ? [{ who: "Participant B", from: "interested", to: "stalled", reason: "budget frozen", evidence: "our budget is frozen until next quarter", timestamp: "10:05" }]
          : [],
      };
    }
    return {
      provider: "groq",
      successEvaluation: "Stalled due to budget freeze",
      summary: "SYNTHETIC SYNTHESIS SUMMARY: Participants reviewed onboarding scope before Participant B paused due to a budget freeze.",
      detailedSummary: "## Meeting Purpose\nOnboarding scope review.\n\n## Unresolved Matters\nBudget frozen until next quarter.",
      structuredData: normalizeStructuredData(
        {
          meetingPurpose: "Onboarding scope review",
          intentChanges: [
            { who: "Participant B", from: "interested", to: "stalled", reason: "budget frozen", evidence: "our budget is frozen until next quarter", timestamp: "10:05" },
          ],
          unresolvedMatters: [
            { item: "Budget approval", context: "Frozen until next quarter", evidence: "our budget is frozen until next quarter" },
          ],
          nextStep: { action: "Revisit next quarter", owner: "Participant A", timeline: "Next quarter", evidence: "our budget is frozen until next quarter" },
        },
        transcript
      ),
    };
  };

  const proposal = await analyzeFullConversation({
    conversation: { sourceLabel: "Synthetic Test", transcript: longTranscript, participants: [] },
    memory: "- 2026-11-01: Prior intro call",
    credentials: { groq: "test-key" },
    analyzeFn: mockAnalyzeFn,
    singlePassMaxChars: 1000,
    chunkMaxChars: 1200,
    chunkOverlapChars: 200,
  });

  assert.ok(proposal.chunkCount > 1, "Expected multi-chunk execution");
  assert.equal(seenModes[seenModes.length - 1], "analysis");
  assert.ok(seenModes.slice(0, -1).every((m) => m === "chunk"));

  const record = buildAnalysisRecord(proposal, { memory: "- 2026-11-01: Prior intro call", memoryCount: 1 });
  assert.equal(record.summary, proposal.summary);
  assert.equal(record.detailedSummary, proposal.detailedSummary);
  assert.equal(record.previousContextUsed, true);
  assert.equal(record.previousContextCount, 1);
  assert.equal(record.chunkCount, proposal.chunkCount);
  assert.equal(record.structuredData.intentChanges[0].evidence, "our budget is frozen until next quarter");

  // Verify frontend display helper produces the exact stored summary & detailedSummary
  const displayModuleUrl = pathToFileURL(
    path.resolve(__dirname, "../../NbProdFrontend/src/app/dashboard/conversations/conversationDisplay.js")
  ).href;
  const { getConversationSummaryView } = await import(displayModuleUrl);
  const view = getConversationSummaryView({ analysis: record, providerUsed: proposal.provider });
  assert.equal(view.summary, record.summary);
  assert.equal(view.detailedSummary, record.detailedSummary);
  assert.equal(view.meetingPurpose, "Onboarding scope review");
  assert.equal(view.intentChanges.length, 1);
  assert.equal(view.unresolvedMatters.length, 1);
  assert.equal(view.nextStep.action, "Revisit next quarter");
});

test("prompt builders include full instructions, memory separation, and transcript", () => {
  const single = buildSinglePassPrompt(
    { sourceLabel: "Google Meet", participants: [{ name: "Maya" }] },
    "- 2026-10-01: Intro",
    "[0:01] Maya: Hello"
  );
  assert.match(single, /Prior interaction memory/);
  assert.match(single, /\[0:01\] Maya: Hello/);
  assert.match(single, /factsVsInterpretation/);

  const chunkPrompt = buildChunkExtractionPrompt({ sourceLabel: "Zoom", participants: [] }, { index: 0, text: "Line 1" }, 3);
  assert.match(chunkPrompt, /chunk 1 of 3/i);

  const synthPrompt = buildSynthesisPrompt({ sourceLabel: "Zoom", participants: [] }, "", [{ chunkIndex: 1, summary: "Chunk 1" }]);
  assert.match(synthPrompt, /Reconcile any contradictions/i);
});
