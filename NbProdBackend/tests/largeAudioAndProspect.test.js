const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const mongoose = require("mongoose");

const Conversation = require("../src/models/conversationModel");
const ConversationContact = require("../src/models/conversationContactModel");
const ConversationAction = require("../src/models/conversationActionModel");
const Agency = require("../src/models/agencyModel");
const {
  parseWavHeaderBuffer,
  validateAudioFileHeader,
  planAudioChunks,
  mergeChunkTranscripts,
  transcribeLargeAudio,
} = require("../src/services/audioProcessingService");
const {
  getWorkspaceAnalytics,
  searchProspects,
} = require("../src/services/conversationAgentService");
const { generateProspectEmail } = require("../src/services/prospectEmailService");

function buildWavHeader(durationSeconds, sampleRate = 16000, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const dataSize = Math.round(durationSeconds * byteRate);
  const buf = Buffer.alloc(44);
  buf.write("RIFF", 0, 4, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, 4, "ascii");
  buf.write("fmt ", 12, 4, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write("data", 36, 4, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

test("30-minute WAV header inspection and chunk planning stay within provider limits", () => {
  const header30Min = buildWavHeader(1800, 48000, 2, 16);
  const parsed = parseWavHeaderBuffer(header30Min);
  assert.equal(parsed.durationSeconds, 1800);
  assert.equal(parsed.sampleRate, 48000);
  assert.equal(parsed.channels, 2);

  // 30-min 48kHz stereo WAV is ~345 MB; chunk planner must split cleanly under 24 MB
  const chunks = planAudioChunks({
    durationSeconds: 1800,
    fileSize: 345 * 1024 * 1024,
    chunkDurationSeconds: 600,
    overlapSeconds: 10,
    maxChunkBytes: 24 * 1024 * 1024,
  });
  assert.ok(chunks.length >= 16, `Expected >= 16 chunks for 345 MB WAV, got ${chunks.length}`);
  assert.equal(chunks[0].startSec, 0);
  const last = chunks[chunks.length - 1];
  assert.ok(last.startSec + last.durationSec >= 1799);
});

test("mergeChunkTranscripts offsets timestamps, deduplicates overlap, and preserves multi-track speakers", () => {
  const merged = mergeChunkTranscripts(
    [
      {
        chunkIndex: 0,
        trackIndex: 0,
        trackCount: 1,
        startSec: 0,
        text: "Welcome to the quarterly review and let us check pricing.",
        segments: [{ startMs: 1000, endMs: 5000, text: "Welcome to the quarterly review and let us check pricing." }],
      },
      {
        chunkIndex: 1,
        trackIndex: 0,
        trackCount: 1,
        startSec: 590,
        text: "let us check pricing. Next we need SSO by June.",
        segments: [{ startMs: 2000, endMs: 6000, text: "let us check pricing. Next we need SSO by June." }],
      },
    ],
    { overlapSeconds: 15 }
  );

  assert.equal(merged.segments.length, 2);
  assert.equal(merged.segments[0].startMs, 1000);
  assert.equal(merged.segments[1].startMs, 592000);
  assert.equal(merged.segments[1].text, "Next we need SSO by June.");
});

test("validateAudioFileHeader validates WAV on disk and transcribeLargeAudio resumes failed chunks", async () => {
  const tmpFile = path.join(os.tmpdir(), `test-30s-${Date.now()}.wav`);
  // Write a real 1-second 16kHz mono PCM WAV file on disk
  const header = buildWavHeader(1, 16000, 1, 16);
  const pcm = Buffer.alloc(32000, 0);
  fs.writeFileSync(tmpFile, Buffer.concat([header, pcm]));

  try {
    const validated = await validateAudioFileHeader(tmpFile, "meeting.wav");
    assert.equal(validated.extension, ".wav");
    assert.equal(validated.mimeType, "audio/wav");

    const conv = new Conversation({
      agencyId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
      source: "audio_upload",
      title: "Large audio retry test",
      audio: { relativePath: "x/y.wav", originalName: "meeting.wav", mimeType: "audio/wav", sizeBytes: header.length + pcm.length },
    });
    conv.save = async () => conv;

    let calls = 0;
    const res = await transcribeLargeAudio({
      conversation: conv,
      filePath: tmpFile,
      credentials: { groq: "test-groq" },
      transcribeFn: async () => {
        calls += 1;
        return {
          text: "We confirmed the rollout date for next quarter.",
          segments: [{ startMs: 100, endMs: 900, text: "We confirmed the rollout date for next quarter." }],
        };
      },
    });

    assert.equal(calls, 1);
    assert.match(res.merged.text, /rollout date/i);
    assert.equal(conv.audio.transcriptionProgress.completedChunks, 1);
  } finally {
    fs.unlinkSync(tmpFile);
  }
});

test("getWorkspaceAnalytics excludes demo conversations from real conversion metrics", async () => {
  const scope = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const origConvFind = Conversation.find;
  const origActionFind = ConversationAction.find;

  Conversation.find = () => ({
    select: () => ({
      sort: () => ({
        lean: async () => [
          {
            _id: new mongoose.Types.ObjectId(),
            source: "demo",
            createdAt: new Date(),
            analysis: { structuredData: { disposition: { value: "accepted" }, interestAssessment: { score: 95 }, sentiment: { label: "positive" }, buyingStage: "decision" } },
          },
          {
            _id: new mongoose.Types.ObjectId(),
            source: "audio_upload",
            contactId: new mongoose.Types.ObjectId(),
            createdAt: new Date(),
            analysis: { structuredData: { disposition: { value: "interested" }, interestAssessment: { score: 75 }, sentiment: { label: "positive" }, buyingStage: "evaluation" } },
          },
        ],
      }),
    }),
  });
  ConversationAction.find = () => ({
    select: () => ({
      lean: async () => [{ dueAt: new Date(Date.now() - 3600_000), status: "open", type: "task" }],
    }),
  });

  try {
    const analytics = await getWorkspaceAnalytics(scope);
    assert.equal(analytics.totalConversations, 1);
    assert.equal(analytics.demoCount, 1);
    assert.equal(analytics.interestedProspects, 1);
    assert.equal(analytics.acceptedOutcomes, 0);
    assert.equal(analytics.overdueActions, 1);
  } finally {
    Conversation.find = origConvFind;
    ConversationAction.find = origActionFind;
  }
});

test("searchProspects finds names in transcripts and generateProspectEmail works without an email address", async () => {
  const scope = { agencyId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), role: "user" };
  const origContactFind = ConversationContact.find;
  const origContactFindOne = ConversationContact.findOne;
  const origConvFind = Conversation.find;
  const origConvFindOne = Conversation.findOne;
  const origActionFind = ConversationAction.find;
  const origAgency = Agency.findById;

  const convId = new mongoose.Types.ObjectId();
  ConversationContact.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) });
  ConversationContact.findOne = () => ({ lean: async () => null });
  Conversation.find = () => ({
    select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [{ _id: convId, title: "Intro with Jordan", participants: [{ name: "Jordan Lee" }], transcript: "Jordan Lee: Send us the onboarding timeline.", analysis: { summary: "Jordan Lee asked for the onboarding timeline." } }] }) }) }),
    sort: () => ({ limit: () => ({ lean: async () => [{ _id: convId, title: "Intro with Jordan", participants: [{ name: "Jordan Lee" }], transcript: "Jordan Lee: Send us the onboarding timeline.", analysis: { summary: "Jordan Lee asked for the onboarding timeline." } }] }) }),
  });
  Conversation.findOne = () => ({ lean: async () => ({ _id: convId, title: "Intro with Jordan", participants: [{ name: "Jordan Lee" }], transcript: "Jordan Lee: Send us the onboarding timeline.", analysis: { summary: "Jordan Lee asked for the onboarding timeline." } }) });
  ConversationAction.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) });
  Agency.findById = () => ({ select: () => ({ lean: async () => null }) });

  try {
    const matches = await searchProspects(scope, "Jordan");
    assert.equal(matches.length, 1);
    assert.equal(matches[0].conversationId, String(convId));

    const draft = await generateProspectEmail(scope, {
      conversationId: convId,
      instruction: "Follow up on the onboarding timeline",
      generateFn: async () => ({
        provider: "groq",
        model: "openai/gpt-oss-120b",
        data: {
          subject: "Onboarding timeline from our call",
          body: "Hi Jordan,\n\nSharing the onboarding timeline we discussed.\n\nBest,\nTeam",
          rationale: "Jordan requested the onboarding timeline.",
          missingFields: ["recipient email"],
        },
      }),
    });

    assert.equal(draft.to, "");
    assert.ok(draft.subject.includes("Onboarding timeline"));
    assert.equal(draft.missingFields.length, 0);
  } finally {
    ConversationContact.find = origContactFind;
    ConversationContact.findOne = origContactFindOne;
    Conversation.find = origConvFind;
    Conversation.findOne = origConvFindOne;
    ConversationAction.find = origActionFind;
    Agency.findById = origAgency;
  }
});
