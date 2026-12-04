let mediaStream = null;
let audioContext = null;
let mediaRecorder = null;
let cycleTimer = null;
let captureStartMs = 0;
let segmentStartMs = 0;
let stopping = false;

function stopTracks() {
  if (cycleTimer) {
    clearInterval(cycleTimer);
    cycleTimer = null;
  }
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    try {
      mediaRecorder.stop();
    } catch {}
  }
  mediaRecorder = null;
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      track.stop();
    }
    mediaStream = null;
  }
  if (audioContext) {
    audioContext.close().catch(() => {});
    audioContext = null;
  }
}

function startRecorderCycle() {
  if (!mediaStream || stopping) return;
  const chunks = [];
  segmentStartMs = Date.now() - captureStartMs;
  const recorder = new MediaRecorder(mediaStream, { mimeType: "audio/webm;codecs=opus" });
  mediaRecorder = recorder;

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.onstop = async () => {
    const offsetMs = segmentStartMs;
    if (chunks.length > 0) {
      const blob = new Blob(chunks, { type: "audio/webm" });
      if (blob.size > 64) {
        const buffer = await blob.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buffer));
        chrome.runtime.sendMessage({
          type: "OFFSCREEN_CHUNK",
          bytes,
          offsetMs,
          final: stopping,
        });
      }
    }
    if (stopping) {
      stopTracks();
      chrome.runtime.sendMessage({ type: "OFFSCREEN_STOPPED" });
    } else if (mediaStream) {
      startRecorderCycle();
    }
  };

  recorder.start();
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "OFFSCREEN_START") {
    stopping = false;
    (async () => {
      try {
        stopTracks();
        mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            mandatory: {
              chromeMediaSource: "tab",
              chromeMediaSourceId: message.streamId,
            },
          },
          video: false,
        });
        // Preserve tab audio playback for the user while capturing.
        audioContext = new AudioContext();
        const source = audioContext.createMediaStreamSource(mediaStream);
        source.connect(audioContext.destination);

        captureStartMs = Date.now();
        startRecorderCycle();
        cycleTimer = setInterval(() => {
          if (mediaRecorder && mediaRecorder.state === "recording" && !stopping) {
            mediaRecorder.stop();
          }
        }, 30000);

        sendResponse({ ok: true });
      } catch (error) {
        stopTracks();
        sendResponse({ ok: false, error: error.message || "Tab audio capture failed" });
      }
    })();
    return true;
  }

  if (message.type === "OFFSCREEN_STOP") {
    stopping = true;
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
    } else {
      stopTracks();
      chrome.runtime.sendMessage({ type: "OFFSCREEN_STOPPED" });
    }
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
