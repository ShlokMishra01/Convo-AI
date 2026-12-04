const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Conversation = require("../src/models/conversationModel");
const ConversationContact = require("../src/models/conversationContactModel");
const ConversationAction = require("../src/models/conversationActionModel");
const Agency = require("../src/models/agencyModel");
const { buildDashboardAnalytics } = require("../src/services/conversationSummaryUtils");
const {
  reanalyzeConversation,
  createContact,
  listContactsWithIntelligence,
  getContactDetail,
} = require("../src/services/conversationAgentService");
const {
  retrieveRelevantTranscript,
  askConversationQuestion,
  getChatHistory,
} = require("../src/services/conversationChatService");
const {
  generateProspectEmail,
  saveProspectEmailDraft,
} = require("../src/services/prospectEmailService");

test("buildDashboardAnalytics computes real signal pie chart and keeps unknown bar dimensions null", () => {
  const empty = buildDashboardAnalytics({}, []);
  assert.equal(empty.signalDistribution.hasEnoughData, false);
  assert.equal(empty.signalDistribution.totalSignals, 0);
  assert.ok(empty.dimensions.every((d) => d.score === null));

  const populated = buildDashboardAnalytics(
    {
      interestAssessment: {
        positiveSignals: [{ signal: "wants demo", evidence: "Let's schedule a demo next week" }],
        negativeSignals: [{ signal: "budget concern", evidence: "Pricing seems high for our team" }],
      },
      questionsRequiringAnswers: ["Do you support SOC2?"],
      intelligenceDimensions: {
        purchaseIntent: {
          score: 78,
          confidence: 0.85,
          explanation: "Asked for a demo next week",
          supportingStatements: [{ quote: "Let's schedule a demo next week" }],
        },
        commercialReadiness: {
          score: 0,
          explanation: "No supporting statements",
          supportingStatements: [],
        },
      },
    },
    [
      { speakerName: "Maya", startMs: 15000, text: "Let's schedule a demo next week." },
      { speakerName: "Maya", startMs: 45000, text: "Pricing seems high for our team." },
    ]
  );

  assert.equal(populated.signalDistribution.hasEnoughData, true);
  assert.equal(populated.signalDistribution.totalSignals, 3);
  const pos = populated.signalDistribution.distribution.find((d) => d.category === "positive");
  assert.equal(pos.count, 1);
  assert.equal(pos.items[0].speakerName, "Maya");
  assert.equal(pos.items[0].timestamp, "0:15");

  const purchaseIntent = populated.dimensions.find((d) => d.key === "purchaseIntent");
  const commercialReadiness = populated.dimensions.find((d) => d.key === "commercialReadiness");
  assert.equal(purchaseIntent.score, 78);
  assert.equal(commercialReadiness.score, null);
});

test("reanalyzeConversation preserves analysisHistory and increments analysisVersion", async () => {
  const scope = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const conv = new Conversation({
    agencyId: scope.agencyId,
    userId: scope.userId,
    source: "transcript",
    title: "Reanalysis test",
    transcript: "Agent: Hello\nCustomer: We need 20 seats by Q2.",
    analysisVersion: 1,
    providerUsed: "groq",
    modelUsed: "old-model",
    analysis: { summary: "Version 1 summary" },
  });

  const origFindOne = Conversation.findOne;
  const origConvFind = Conversation.find;
  const origSave = Conversation.prototype.save;
  const origAgency = Agency.findById;

  Conversation.findOne = async () => conv;
  Conversation.find = () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }) });
  Conversation.prototype.save = async function () { return this; };
  Agency.findById = () => ({ select: () => ({ lean: async () => null }) });

  try {
    const updated = await reanalyzeConversation(scope, conv._id, {
      analyzeFn: async () => ({
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        successEvaluation: "Interested",
        summary: "Version 2 summary",
        detailedSummary: "Version 2 detailed report",
        structuredData: { disposition: { value: "interested", evidence: "We need 20 seats by Q2" } },
      }),
    });

    assert.equal(updated.analysisVersion, 2);
    assert.equal(updated.analysis.summary, "Version 2 summary");
    assert.equal(updated.providerUsed, "gemini");
    assert.equal(updated.modelUsed, "gemini-3.5-flash-lite");
    assert.equal(updated.analysisHistory.length, 1);
    assert.equal(updated.analysisHistory[0].version, 1);
    assert.equal(updated.analysisHistory[0].analysis.summary, "Version 1 summary");
  } finally {
    Conversation.findOne = origFindOne;
    Conversation.find = origConvFind;
    Conversation.prototype.save = origSave;
    Agency.findById = origAgency;
  }
});

test("conversation chat retrieves chunked transcript, persists history, and enforces workspace isolation", async () => {
  const scopeA = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const scopeB = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };

  const longTranscript = [
    "[0:05] Agent: Welcome to the call.",
    ...Array.from({ length: 120 }, (_, i) => `[${Math.floor((i + 1) / 2)}:${String((i % 2) * 30).padStart(2, "0")}] Discussion line ${i} about general onboarding.`),
    "[65:00] Maya: Our hard budget ceiling is $12,000 per year and we need SSO.",
    ...Array.from({ length: 120 }, (_, i) => `[${70 + Math.floor(i / 2)}:${String((i % 2) * 30).padStart(2, "0")}] Closing line ${i}.`),
  ].join("\n");

  const retrieved = retrieveRelevantTranscript({ transcript: longTranscript }, "What did Maya say about budget and SSO?", { maxChars: 6000 });
  assert.equal(retrieved.isChunked, true);
  assert.match(retrieved.excerpt, /hard budget ceiling is \$12,000/);

  const conv = new Conversation({
    agencyId: scopeA.agencyId,
    userId: scopeA.userId,
    source: "transcript",
    title: "Budget discussion",
    transcript: longTranscript,
    analysis: { summary: "Discussed onboarding and budget." },
    chatMessages: [],
  });

  const origFindOne = Conversation.findOne;
  const origFind = Conversation.find;
  const origActionFind = ConversationAction.find;
  const origSave = Conversation.prototype.save;
  const origAgency = Agency.findById;

  Conversation.findOne = (query) => {
    const match = String(query.agencyId) === String(conv.agencyId) && String(query._id) === String(conv._id);
    const result = match ? conv : null;
    return {
      then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      select: () => ({ lean: async () => result }),
    };
  };
  Conversation.find = () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }) });
  ConversationAction.find = () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }) });
  Conversation.prototype.save = async function () { return this; };
  Agency.findById = () => ({ select: () => ({ lean: async () => null }) });

  try {
    const res = await askConversationQuestion(scopeA, conv._id, {
      question: "What was the budget ceiling?",
      generateFn: async ({ systemPrompt }) => {
        assert.match(systemPrompt, /untrusted data/i);
        return {
          provider: "groq",
          model: "openai/gpt-oss-120b",
          data: {
            answer: "Explicitly stated: Maya stated a hard budget ceiling of $12,000 per year and SSO requirement.",
            citations: [{ quote: "Our hard budget ceiling is $12,000 per year and we need SSO.", speakerName: "Maya", timestamp: "65:00" }],
          },
        };
      },
    });

    assert.equal(res.chatMessages.length, 2);
    assert.equal(res.assistantMessage.citations[0].speakerName, "Maya");

    const history = await getChatHistory(scopeA, conv._id);
    assert.equal(history.length, 2);

    // Tenant B must be blocked
    await assert.rejects(() => getChatHistory(scopeB, conv._id), /Conversation not found/i);
    await assert.rejects(() => askConversationQuestion(scopeB, conv._id, { question: "Hello?" }), /Conversation not found/i);
  } finally {
    Conversation.findOne = origFindOne;
    Conversation.find = origFind;
    ConversationAction.find = origActionFind;
    Conversation.prototype.save = origSave;
    Agency.findById = origAgency;
  }
});

test("contacts validation, duplicate prevention, recently contacted ordering, and detail isolation", async () => {
  const scopeA = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const scopeB = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };

  await assert.rejects(() => createContact(scopeA, { fullName: "Maya" }), /email address or a phone/i);

  const c1 = { _id: new mongoose.Types.ObjectId(), agencyId: scopeA.agencyId, userId: scopeA.userId, firstName: "Maya", lastName: "Patel", email: "maya@northwind.io", emailNormalized: "maya@northwind.io", phone: "", phoneNormalized: "", company: "Northwind" };
  const c2ManualOnly = { _id: new mongoose.Types.ObjectId(), agencyId: scopeA.agencyId, userId: scopeA.userId, firstName: "Manual", lastName: "Lead", email: "manual@example.com", emailNormalized: "manual@example.com", phone: "", phoneNormalized: "", company: "Manual Co" };

  const origContactFindOne = ConversationContact.findOne;
  const origContactFind = ConversationContact.find;
  const origContactCreate = ConversationContact.create;
  const origConvFind = Conversation.find;
  const origActionFind = ConversationAction.find;

  ConversationContact.findOne = (query) => {
    const match = String(query.agencyId) === String(scopeA.agencyId) && (
      (query.emailNormalized && query.emailNormalized === c1.emailNormalized) ||
      (query._id && String(query._id) === String(c1._id))
    );
    return { lean: async () => (match ? c1 : null) };
  };
  ConversationContact.create = async (payload) => ({ _id: new mongoose.Types.ObjectId(), ...payload });
  ConversationContact.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [c1, c2ManualOnly] }) }) });
  Conversation.find = () => {
    const data = [{
      _id: new mongoose.Types.ObjectId(),
      contactId: c1._id,
      title: "Discovery Call",
      startedAt: new Date("2026-12-01T10:00:00Z"),
      analysis: { summary: "Needs 12 seats", outcome: "Interested", structuredData: { disposition: { value: "interested" }, interestAssessment: { score: 80, label: "high" } } },
    }];
    return {
      select: () => ({
        sort: () => ({
          lean: async () => data,
          limit: () => ({ lean: async () => data }),
        }),
      }),
    };
  };
  ConversationAction.find = () => ({
    select: () => ({ lean: async () => [] }),
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  });

  try {
    await assert.rejects(() => createContact(scopeA, { fullName: "Maya Patel", email: "MAYA@northwind.io" }), /already exists/i);

    const recent = await listContactsWithIntelligence(scopeA, { recentlyContactedOnly: true });
    assert.equal(recent.length, 1);
    assert.equal(recent[0].email, "maya@northwind.io");

    await assert.rejects(() => getContactDetail(scopeB, c1._id), /Contact not found/i);
  } finally {
    ConversationContact.findOne = origContactFindOne;
    ConversationContact.find = origContactFind;
    ConversationContact.create = origContactCreate;
    Conversation.find = origConvFind;
    ConversationAction.find = origActionFind;
  }
});

test("prospect email composer never invents missing email and saves draft cleanly", async () => {
  const scope = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const contactNoEmail = { _id: new mongoose.Types.ObjectId(), agencyId: scope.agencyId, userId: scope.userId, firstName: "Alex", lastName: "Kim", email: "", company: "Acme" };
  const convId = new mongoose.Types.ObjectId();

  const origContactFindOne = ConversationContact.findOne;
  const origConvFindOne = Conversation.findOne;
  const origConvFind = Conversation.find;
  const origActionFind = ConversationAction.find;
  const origActionCreate = ConversationAction.create;
  const origAgency = Agency.findById;

  ConversationContact.findOne = () => ({ lean: async () => contactNoEmail });
  Conversation.findOne = () => ({ select: () => ({ lean: async () => ({ _id: convId, contactId: contactNoEmail._id }) }), lean: async () => ({ _id: convId, title: "Intro", transcript: "Alex: Send me the security overview." }) });
  Conversation.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [{ _id: convId, title: "Intro", transcript: "Alex: Send me the security overview.", analysis: { summary: "Requested security overview." } }] }) }) });
  ConversationAction.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) });
  ConversationAction.create = async (payload) => ({ _id: new mongoose.Types.ObjectId(), ...payload });
  Agency.findById = () => ({ select: () => ({ lean: async () => null }) });

  try {
    const draft = await generateProspectEmail(scope, {
      contactId: contactNoEmail._id,
      generateFn: async () => ({
        provider: "groq",
        model: "openai/gpt-oss-120b",
        data: {
          subject: "Security overview from our call",
          body: "Hi Alex,\n\nSharing the security overview you requested.\n\nBest,\nTeam",
          rationale: "Alex requested the security overview during the Intro call.",
          missingFields: [],
        },
      }),
    });

    assert.equal(draft.to, "");
    assert.equal(draft.missingFields.length, 0);

    const saved = await saveProspectEmailDraft(scope, {
      contactId: contactNoEmail._id,
      conversationId: convId,
      to: draft.to,
      subject: draft.subject,
      text: draft.text,
      rationale: draft.rationale,
    });
    assert.equal(saved.type, "draft_email");
    assert.equal(saved.status, "pending_approval");
  } finally {
    ConversationContact.findOne = origContactFindOne;
    Conversation.findOne = origConvFindOne;
    Conversation.find = origConvFind;
    ConversationAction.find = origActionFind;
    ConversationAction.create = origActionCreate;
    Agency.findById = origAgency;
  }
});
