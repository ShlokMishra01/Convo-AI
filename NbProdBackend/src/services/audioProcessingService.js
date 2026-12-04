const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const { normalizeSegments, assembleTranscript } = require("./conversationSummaryUtils");

const execFileAsync = promisify(execFile);

const MAX_AUDIO_BYTES = Number(process.env.CONVERSATION_MAX_AUDIO_BYTES) || 1024 * 1024 * 1024; // 1 GB default
const UPLOAD_CHUNK_BYTES = Number(process.env.CONVERSATION_UPLOAD_CHUNK_BYTES) || 8 * 1024 * 1024; // 8 MB
const GROQ_TRANSCRIPTION_MAX_BYTES = Number(process.env.GROQ_TRANSCRIPTION_MAX_BYTES) || 24 * 1024 * 1024; // 24 MB
const CHUNK_DURATION_SECONDS = Number(process.env.GROQ_TRANSCRIPTION_CHUNK_SECONDS) || 600; // 10 min
const CHUNK_OVERLAP_SECONDS = Number(process.env.GROQ_TRANSCRIPTION_OVERLAP_SECONDS) || 10; // 10 s

const ALLOWED_EXTENSIONS = new Set([
  ".flac", ".mp3", ".mp4", ".mpeg", ".mpga", ".m4a", ".ogg", ".oga", ".wav", ".webm", ".aac", ".opus",
]);

function getFfmpegPath() {
  try {
    return require("ffmpeg-static");
  } catch {
    return process.env.FFMPEG_PATH || "ffmpeg";
  }
}

function getFfprobePath() {
  try {
    return require("ffprobe-static")?.path || "ffprobe";
  } catch {
    return process.env.FFPROBE_PATH || "ffprobe";
  }
}

function canonicalMimeForExtension(extension) {
  if (extension === ".wav") return "audio/wav";
  if ([".mp3", ".mpga", ".mpeg"].includes(extension)) return "audio/mpeg";
  if ([".ogg", ".oga", ".opus"].includes(extension)) return "audio/ogg";
  if (extension === ".flac") return "audio/flac";
  if (extension === ".webm") return "audio/webm";
  if (extension === ".aac") return "audio/aac";
  return "audio/mp4";
}

function parseWavHeaderBuffer(header) {
  if (!Buffer.isBuffer(header) || header.length < 44) return null;
  if (header.toString("ascii", 0, 4) !== "RIFF" || header.toString("ascii", 8, 12) !== "WAVE") return null;
  let offset = 12;
  let sampleRate = null;
  let channels = null;
  let byteRate = null;
  let dataSize = null;
  while (offset + 8 <= header.length) {
    const id = header.toString("ascii", offset, offset + 4);
    const size = header.readUInt32LE(offset + 4);
    if (id === "fmt " && offset + 24 <= header.length) {
      channels = header.readUInt16LE(offset + 10);
      sampleRate = header.readUInt32LE(offset + 12);
      byteRate = header.readUInt32LE(offset + 16);
    }
    if (id === "data") {
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const durationSeconds = byteRate && dataSize ? Math.round((dataSize / byteRate) * 100) / 100 : null;
  return {
    codec: "pcm",
    sampleRate,
    channels,
    bitRate: byteRate ? byteRate * 8 : null,
    durationSeconds,
    trackCount: 1,
    formatName: "wav",
  };
}

async function validateAudioFileHeader(filePath, originalName) {
  const stat = await fsp.stat(filePath);
  if (!stat.isFile() || stat.size < 12) {
    throw Object.assign(new Error("The uploaded audio is empty or was not received correctly"), { status: 400 });
  }
  if (stat.size > MAX_AUDIO_BYTES) {
    throw Object.assign(new Error(`Audio files must be ${Math.round(MAX_AUDIO_BYTES / (1024 * 1024))} MB or smaller`), { status: 413 });
  }
  const extension = path.extname(String(originalName || filePath)).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    throw Object.assign(new Error("Unsupported audio format"), { status: 400 });
  }

  const fd = await fsp.open(filePath, "r");
  const header = Buffer.alloc(64);
  try {
    await fd.read(header, 0, 64, 0);
  } finally {
    await fd.close();
  }

  const sig = header.toString("ascii", 0, 4);
  if (extension === ".wav" && (sig !== "RIFF" || header.toString("ascii", 8, 12) !== "WAVE")) {
    throw Object.assign(new Error("This file is not a valid WAV recording (expected RIFF/WAVE audio)"), { status: 400 });
  }
  if ([".ogg", ".oga", ".opus"].includes(extension) && sig !== "OggS") {
    throw Object.assign(new Error("The uploaded OGG/Opus file does not have a valid Ogg container signature"), { status: 400 });
  }
  if (extension === ".flac" && sig !== "fLaC") {
    throw Object.assign(new Error("The uploaded FLAC file has an invalid audio signature"), { status: 400 });
  }
  if ([".mp4", ".m4a"].includes(extension) && header.toString("ascii", 4, 8) !== "ftyp") {
    throw Object.assign(new Error("The uploaded MP4/M4A file does not have a valid MP4 container signature"), { status: 400 });
  }
  if ([".mp3", ".mpga", ".mpeg"].includes(extension)) {
    const isId3 = header.toString("ascii", 0, 3) === "ID3";
    const isMpegFrame = header[0] === 0xff && (header[1] & 0xe0) === 0xe0;
    if (!isId3 && !isMpegFrame) {
      throw Object.assign(new Error("The uploaded MP3 file does not contain an ID3 tag or MPEG audio frame"), { status: 400 });
    }
  }
  if (extension === ".webm" && (header[0] !== 0x1a || header[1] !== 0x45 || header[2] !== 0xdf || header[3] !== 0xa3)) {
    throw Object.assign(new Error("The uploaded WebM file does not have a valid WebM container signature"), { status: 400 });
  }

  return { extension, mimeType: canonicalMimeForExtension(extension), sizeBytes: stat.size };
}

async function inspectAudioFile(filePath) {
  const stat = await fsp.stat(filePath);
  const ffprobePath = getFfprobePath();
  try {
    const { stdout } = await execFileAsync(ffprobePath, [
      "-v", "quiet",
      "-print_format", "json",
      "-show_format",
      "-show_streams",
      filePath,
    ], { timeout: 30000 });
    const parsed = JSON.parse(stdout || "{}");
    const audioStreams = (parsed.streams || []).filter((s) => s.codec_type === "audio");
    if (!audioStreams.length) {
      throw Object.assign(new Error("No audio stream found in uploaded file"), { status: 400 });
    }
    const primary = audioStreams[0];
    const duration = Number(parsed.format?.duration || primary.duration || 0);
    if (!Number.isFinite(duration) || duration <= 0) {
      throw Object.assign(new Error("Uploaded audio has zero or invalid duration"), { status: 400 });
    }
    return {
      durationSeconds: Math.round(duration * 100) / 100,
      sampleRate: primary.sample_rate ? Number(primary.sample_rate) : null,
      channels: primary.channels ? Number(primary.channels) : null,
      codec: primary.codec_name || null,
      bitRate: parsed.format?.bit_rate ? Number(parsed.format.bit_rate) : (primary.bit_rate ? Number(primary.bit_rate) : null),
      trackCount: audioStreams.length,
      formatName: parsed.format?.format_name || null,
      sizeBytes: stat.size,
    };
  } catch (err) {
    if (err.status === 400) throw err;
    // Fallback for PCM WAV if ffprobe is unavailable in constrained environments
    if (path.extname(filePath).toLowerCase() === ".wav") {
      const fd = await fsp.open(filePath, "r");
      const buf = Buffer.alloc(Math.min(256, stat.size));
      try {
        await fd.read(buf, 0, buf.length, 0);
      } finally {
        await fd.close();
      }
      const wav = parseWavHeaderBuffer(buf);
      if (wav) return { ...wav, sizeBytes: stat.size };
    }
    return {
      durationSeconds: null,
      sampleRate: null,
      channels: null,
      codec: null,
      bitRate: null,
      trackCount: 1,
      formatName: path.extname(filePath).replace(".", ""),
      sizeBytes: stat.size,
    };
  }
}

function planAudioChunks({
  durationSeconds,
  fileSize,
  chunkDurationSeconds = CHUNK_DURATION_SECONDS,
  overlapSeconds = CHUNK_OVERLAP_SECONDS,
  maxChunkBytes = GROQ_TRANSCRIPTION_MAX_BYTES,
}) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return [{ index: 0, startSec: 0, durationSec: null }];
  }

  let effectiveChunkSec = Math.max(30, chunkDurationSeconds);
  if (fileSize > maxChunkBytes && durationSeconds > 0) {
    const bytesPerSec = fileSize / durationSeconds;
    const safeSec = Math.floor((maxChunkBytes * 0.85) / Math.max(1, bytesPerSec));
    effectiveChunkSec = Math.max(30, Math.min(effectiveChunkSec, safeSec));
  }

  if (durationSeconds <= effectiveChunkSec && fileSize <= maxChunkBytes) {
    return [{ index: 0, startSec: 0, durationSec: durationSeconds }];
  }

  const step = Math.max(15, effectiveChunkSec - Math.min(overlapSeconds, Math.floor(effectiveChunkSec / 4)));
  const chunks = [];
  let start = 0;
  let index = 0;
  while (start < durationSeconds) {
    const remaining = durationSeconds - start;
    const dur = Math.min(effectiveChunkSec, remaining);
    chunks.push({ index, startSec: start, durationSec: Math.round(dur * 100) / 100 });
    if (start + dur >= durationSeconds) break;
    start += step;
    index += 1;
  }
  return chunks;
}

async function normalizeToMonoFlac(inputPath, outputPath, streamIndex = 0) {
  const ffmpegPath = getFfmpegPath();
  await execFileAsync(ffmpegPath, [
    "-y",
    "-i", inputPath,
    "-map", `0:a:${streamIndex}`,
    "-ar", "16000",
    "-ac", "1",
    "-c:a", "flac",
    outputPath,
  ], { timeout: 300000 });
  return outputPath;
}

async function extractAudioChunkWithFfmpeg(inputPath, outputPath, startSec, durationSec) {
  const ffmpegPath = getFfmpegPath();
  const args = ["-y", "-ss", String(startSec), "-i", inputPath];
  if (durationSec != null) args.push("-t", String(durationSec));
  args.push("-ar", "16000", "-ac", "1", "-c:a", "flac", outputPath);
  await execFileAsync(ffmpegPath, args, { timeout: 180000 });
  return outputPath;
}

function deduplicateBoundaryWords(prevText, nextText) {
  const prevWords = String(prevText || "").trim().split(/\s+/).filter(Boolean);
  const nextWords = String(nextText || "").trim().split(/\s+/).filter(Boolean);
  if (!prevWords.length || !nextWords.length) return String(nextText || "").trim();

  const maxCheck = Math.min(20, prevWords.length, nextWords.length);
  const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

  for (let overlap = maxCheck; overlap >= 3; overlap -= 1) {
    const tail = prevWords.slice(-overlap).map(norm).join(" ");
    const head = nextWords.slice(0, overlap).map(norm).join(" ");
    if (tail && tail === head) {
      return nextWords.slice(overlap).join(" ").trim();
    }
  }
  return String(nextText || "").trim();
}

function mergeChunkTranscripts(chunkResults = [], { overlapSeconds = CHUNK_OVERLAP_SECONDS } = {}) {
  const ordered = [...chunkResults].sort((a, b) => (a.chunkIndex - b.chunkIndex) || (a.trackIndex - b.trackIndex));
  const mergedSegments = [];
  let mergedText = "";

  for (const chunk of ordered) {
    const offsetMs = Math.round((chunk.startSec || 0) * 1000);
    const speakerName = chunk.trackCount > 1 ? `Track ${chunk.trackIndex + 1}` : null;
    const chunkSegs = Array.isArray(chunk.segments) && chunk.segments.length
      ? chunk.segments
      : (chunk.text ? [{ startMs: 0, endMs: undefined, text: chunk.text }] : []);

    for (let segIdx = 0; segIdx < chunkSegs.length; segIdx += 1) {
      const seg = chunkSegs[segIdx];
      const globalStart = offsetMs + (Number.isFinite(Number(seg.startMs)) ? Number(seg.startMs) : 0);
      const globalEnd = seg.endMs != null ? offsetMs + Number(seg.endMs) : undefined;
      const lastSeg = mergedSegments[mergedSegments.length - 1];
      let text = String(seg.text || "").trim();
      if (!text) continue;

      // Deduplicate overlap window when same track overlaps previous chunk
      if (
        lastSeg &&
        lastSeg.speakerName === speakerName &&
        (segIdx === 0 || globalStart <= (lastSeg.endMs ?? lastSeg.startMs) + overlapSeconds * 1000)
      ) {
        text = deduplicateBoundaryWords(lastSeg.text, text);
        if (!text) continue;
      }

      mergedSegments.push({
        speakerId: chunk.trackCount > 1 ? `track-${chunk.trackIndex + 1}` : null,
        speakerName,
        startMs: globalStart,
        ...(globalEnd !== undefined ? { endMs: globalEnd } : {}),
        text,
      });
    }

    const dedupedChunkText = deduplicateBoundaryWords(mergedText, chunk.text || "");
    if (dedupedChunkText) {
      mergedText = mergedText ? `${mergedText} ${dedupedChunkText}` : dedupedChunkText;
    }
  }

  const normalized = normalizeSegments(mergedSegments);
  const assembled = assembleTranscript({ segments: normalized });
  return {
    text: normalized.length ? (assembled.rawTranscript || mergedText).trim() : mergedText.trim(),
    segments: normalized,
  };
}

async function transcribeLargeAudio({
  conversation,
  filePath,
  credentials,
  transcribeFn,
  language,
  onProgress,
}) {
  if (!credentials?.groq) {
    throw new Error("Configure a Groq API key before transcribing audio");
  }

  const metadata = await inspectAudioFile(filePath);
  conversation.audio.durationSeconds = metadata.durationSeconds;
  conversation.audio.sampleRate = metadata.sampleRate;
  conversation.audio.channels = metadata.channels;
  conversation.audio.codec = metadata.codec;
  conversation.audio.bitRate = metadata.bitRate;
  conversation.audio.trackCount = metadata.trackCount || 1;
  if (metadata.durationSeconds && !conversation.durationSeconds) {
    conversation.durationSeconds = Math.round(metadata.durationSeconds);
  }

  const workDir = `${filePath}.work`;
  await fsp.mkdir(workDir, { recursive: true });

  try {
    const trackFiles = [];
    const trackCount = Math.max(1, metadata.trackCount || 1);
    for (let t = 0; t < trackCount; t += 1) {
      const normalizedPath = path.join(workDir, `normalized_track_${t}.flac`);
      try {
        await normalizeToMonoFlac(filePath, normalizedPath, t);
        const normStat = await fsp.stat(normalizedPath);
        trackFiles.push({ trackIndex: t, filePath: normalizedPath, sizeBytes: normStat.size, mimeType: "audio/flac" });
      } catch {
        // Fallback to original file if FFmpeg fails for an already-supported container
        if (t === 0) {
          trackFiles.push({ trackIndex: 0, filePath, sizeBytes: metadata.sizeBytes, mimeType: conversation.audio.mimeType || "audio/wav" });
        }
      }
    }

    const jobs = [];
    for (const track of trackFiles) {
      const chunkPlan = planAudioChunks({
        durationSeconds: metadata.durationSeconds,
        fileSize: track.sizeBytes,
      });
      for (const c of chunkPlan) {
        jobs.push({
          jobIndex: jobs.length,
          trackIndex: track.trackIndex,
          trackCount,
          sourcePath: track.filePath,
          mimeType: track.mimeType,
          chunkIndex: c.index,
          startSec: c.startSec,
          durationSec: c.durationSec,
          singleFile: chunkPlan.length === 1 && track.sizeBytes <= GROQ_TRANSCRIPTION_MAX_BYTES,
        });
      }
    }

    const existingResults = Array.isArray(conversation.audio.transcriptionProgress?.chunkResults)
      ? conversation.audio.transcriptionProgress.chunkResults
      : [];
    const resultsByJob = new Map(existingResults.map((r) => [r.jobIndex, r]));

    conversation.audio.transcriptionProgress = {
      completedChunks: resultsByJob.size,
      totalChunks: jobs.length,
      lastCompletedChunkIndex: resultsByJob.size - 1,
      chunkResults: [...resultsByJob.values()],
    };
    await conversation.save();

    for (const job of jobs) {
      if (resultsByJob.has(job.jobIndex)) continue;

      let chunkPath = job.sourcePath;
      let chunkMime = job.mimeType;
      if (!job.singleFile) {
        chunkPath = path.join(workDir, `chunk_${job.trackIndex}_${job.chunkIndex}.flac`);
        await extractAudioChunkWithFfmpeg(job.sourcePath, chunkPath, job.startSec, job.durationSec);
        chunkMime = "audio/flac";
      }

      const chunkStat = await fsp.stat(chunkPath);
      if (chunkStat.size > GROQ_TRANSCRIPTION_MAX_BYTES) {
        throw new Error(`Audio chunk ${job.jobIndex + 1} (${Math.round(chunkStat.size / (1024 * 1024))} MB) exceeds provider limit`);
      }

      const buffer = await fsp.readFile(chunkPath);
      const transcription = await transcribeFn(
        credentials.groq,
        buffer,
        path.basename(chunkPath),
        chunkMime,
        { includeSegments: true, language }
      );

      const entry = {
        jobIndex: job.jobIndex,
        trackIndex: job.trackIndex,
        trackCount: job.trackCount,
        chunkIndex: job.chunkIndex,
        startSec: job.startSec,
        durationSec: job.durationSec,
        text: transcription.text,
        segments: transcription.segments || [],
      };
      resultsByJob.set(job.jobIndex, entry);

      conversation.audio.transcriptionProgress = {
        completedChunks: resultsByJob.size,
        totalChunks: jobs.length,
        lastCompletedChunkIndex: job.jobIndex,
        chunkResults: [...resultsByJob.values()],
      };
      await conversation.save();
      if (onProgress) await onProgress(resultsByJob.size, jobs.length);
    }

    return {
      metadata,
      merged: mergeChunkTranscripts([...resultsByJob.values()]),
    };
  } finally {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = {
  MAX_AUDIO_BYTES,
  UPLOAD_CHUNK_BYTES,
  GROQ_TRANSCRIPTION_MAX_BYTES,
  CHUNK_DURATION_SECONDS,
  CHUNK_OVERLAP_SECONDS,
  ALLOWED_EXTENSIONS,
  canonicalMimeForExtension,
  parseWavHeaderBuffer,
  validateAudioFileHeader,
  inspectAudioFile,
  planAudioChunks,
  mergeChunkTranscripts,
  transcribeLargeAudio,
};
