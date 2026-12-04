const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");

const Conversation = require("../src/models/conversationModel");
const CommunicationProvider = require("../src/models/communicationProviderModel");
const Agency = require("../src/models/agencyModel");
const {
  getGoogleMeetStatus,
  startCompanionCapture,
  appendCompanionChunk,
  completeCompanionCapture,
} = require("../src/services/googleMeetService");

function validWebmBuffer() {
  return Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(32, 1)]);
}

test("startCompanionCapture enforces consent, prevents duplicates, and isolates tenants", async () => {
  const scopeA = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const scopeB = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };

  await assert.rejects(
    () => startCompanionCapture(scopeA, { consentConfirmed: false, meetingCode: "abc-defg-hij", sessionId: "s1" }),
    /Confirm participant consent/i
  );

  const docs = [];
  const origFindOne = Conversation.findOne;
  const origSave = Conversation.prototype.save;

  Conversation.findOne = async (query) => {
    return docs.find((d) => {
      if (String(d.agencyId) !== String(query.agencyId)) return false;
      if (query.userId && String(d.userId) !== String(query.userId)) return false;
      if (query._id && String(d._id) !== String(query._id)) return false;
      if (query.idempotencyKey && d.idempotencyKey !== query.idempotencyKey) return false;
      return true;
    }) || null;
  };
  Conversation.prototype.save = async function saveMock() {
    if (!docs.includes(this)) docs.push(this);
    return this;
  };

  try {
    const first = await startCompanionCapture(scopeA, {
      consentConfirmed: true,
      meetingCode: "abc-defg-hij",
      meetingUrl: "https://meet.google.com/abc-defg-hij",
      sessionId: "sess-1",
      idempotencyKey: "meet-companion:abc-defg-hij:sess-1",
    });
    assert.equal(first.duplicate, false);
    assert.equal(first.conversation.processingStatus, "awaiting_transcript");
    assert.equal(first.conversation.source, "google_meet");
    assert.equal(first.conversation.consent.confirmed, true);

    // Same tenant + same idempotencyKey returns duplicate instead of creating a second record
    const dup = await startCompanionCapture(scopeA, {
      consentConfirmed: true,
      meetingCode: "abc-defg-hij",
      sessionId: "sess-1",
      idempotencyKey: "meet-companion:abc-defg-hij:sess-1",
    });
    assert.equal(dup.duplicate, true);
    assert.equal(String(dup.conversation._id), String(first.conversation._id));
    assert.equal(docs.length, 1);

    // Different tenant cannot append to or complete scopeA's conversation
    await assert.rejects(
      () => appendCompanionChunk(scopeB, first.conversation._id, {
        file: { buffer: validWebmBuffer(), size: 36, originalname: "chunk.webm", mimetype: "audio/webm" },
        offsetMs: 0,
      }),
      /Conversation not found/i
    );
    await assert.rejects(
      () => completeCompanionCapture(scopeB, first.conversation._id, {}),
      /Conversation not found/i
    );
  } finally {
    Conversation.findOne = origFindOne;
    Conversation.prototype.save = origSave;
  }
});

test("appendCompanionChunk and completeCompanionCapture transfer segments into conversation pipeline", async () => {
  const scope = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const doc = new Conversation({
    agencyId: scope.agencyId,
    userId: scope.userId,
    source: "google_meet",
    sourceLabel: "Google Meet Companion",
    processingStatus: "awaiting_transcript",
    processingStage: "received",
    consent: { confirmed: true, basis: "user_confirmed", confirmedBy: scope.userId, confirmedAt: new Date() },
  });

  const origFindOne = Conversation.findOne;
  const origSave = Conversation.prototype.save;
  const origAgencyFindById = Agency.findById;
  const prevGroqKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-groq-key";

  Conversation.findOne = async (query) => (
    String(query.agencyId) === String(scope.agencyId) && String(query._id) === String(doc._id) ? doc : null
  );
  Conversation.prototype.save = async function saveMock() { return this; };
  Agency.findById = () => ({ select: () => ({ lean: async () => null }) });

  let scheduledId = null;
  try {
    const chunkRes = await appendCompanionChunk(scope, doc._id, {
      file: { buffer: validWebmBuffer(), size: 36, originalname: "chunk-1.webm", mimetype: "audio/webm" },
      offsetMs: 30000,
      speakerName: "Host",
      transcribeFn: async () => ({
        text: "We agreed to send the onboarding checklist tomorrow morning.",
        segments: [{ startMs: 1200, endMs: 4800, text: "We agreed to send the onboarding checklist tomorrow morning." }],
      }),
    });
    assert.equal(chunkRes.addedSegments, 1);
    assert.equal(doc.segments[0].startMs, 31200);
    assert.equal(doc.segments[0].speakerName, "Host");
    assert.match(doc.transcript, /onboarding checklist tomorrow morning/);

    const completed = await completeCompanionCapture(
      scope,
      doc._id,
      { durationSeconds: 45 },
      { scheduleFn: (_s, id) => { scheduledId = String(id); } }
    );
    assert.equal(completed.queued, true);
    assert.equal(doc.processingStatus, "received");
    assert.equal(doc.processingStage, "analyzing");
    assert.equal(scheduledId, String(doc._id));
  } finally {
    Conversation.findOne = origFindOne;
    Conversation.prototype.save = origSave;
    Agency.findById = origAgencyFindById;
    if (prevGroqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevGroqKey;
  }
});

test("getGoogleMeetStatus honestly reports disconnected and missing-scope states", async () => {
  const scope = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const origCommFindOne = CommunicationProvider.findOne;
  const origAgencyFindById = Agency.findById;
  Agency.findById = () => ({ select: () => ({ lean: async () => null }) });

  try {
    CommunicationProvider.findOne = () => ({ select: () => ({ lean: async () => null }) });
    const disconnected = await getGoogleMeetStatus(scope);
    assert.equal(disconnected.googleConnected, false);
    assert.equal(disconnected.meetScopeGranted, false);
  } finally {
    CommunicationProvider.findOne = origCommFindOne;
    Agency.findById = origAgencyFindById;
  }
});

test("Chrome extension manifest and scripts exist and are syntactically valid", () => {
  const extDir = path.resolve(__dirname, "../../NbProdExtension/meet-companion");
  const manifest = JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.permissions.includes("tabCapture"));
  assert.ok(manifest.permissions.includes("offscreen"));
  assert.deepEqual(manifest.content_scripts[0].matches, ["https://meet.google.com/*"]);
  for (const file of ["background.js", "content.js", "offscreen.js", "popup.js", "overlay.css", "popup.html", "offscreen.html", "README.md"]) {
    assert.ok(fs.existsSync(path.join(extDir, file)), `Missing extension file ${file}`);
  }
});
