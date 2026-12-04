const DEFAULT_API_URL = "http://localhost:5000";
const DEFAULT_APP_URL = "http://localhost:3000";

let captureState = {
  status: "idle",
  tabId: null,
  conversationId: null,
  sessionId: null,
  meetingCode: null,
  startedAtMs: null,
  uploadedChunks: 0,
  totalSegments: 0,
  pendingChunks: [],
  error: "",
};

async function getConfig() {
  const stored = await chrome.storage.local.get(["apiUrl", "appUrl", "authToken"]);
  return {
    apiUrl: (stored.apiUrl || DEFAULT_API_URL).replace(/\/+$/, ""),
    appUrl: (stored.appUrl || DEFAULT_APP_URL).replace(/\/+$/, ""),
    authToken: stored.authToken || "",
  };
}

function broadcastState() {
  const publicState = {
    status: captureState.status,
    tabId: captureState.tabId,
    conversationId: captureState.conversationId,
    meetingCode: captureState.meetingCode,
    startedAtMs: captureState.startedAtMs,
    uploadedChunks: captureState.uploadedChunks,
    totalSegments: captureState.totalSegments,
    pendingChunksCount: captureState.pendingChunks.length,
    error: captureState.error,
  };
  chrome.runtime.sendMessage({ type: "CAPTURE_STATE", state: publicState }).catch(() => {});
  if (captureState.tabId) {
    chrome.tabs.sendMessage(captureState.tabId, { type: "CAPTURE_STATE", state: publicState }).catch(() => {});
  }
}

async function ensureOffscreenDocument() {
  const existing = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
  });
  if (existing.length > 0) return;
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["USER_MEDIA"],
    justification: "Capture user-authorized Google Meet tab audio for batch transcription.",
  });
}

async function apiFetch(path, options = {}) {
  const { apiUrl, authToken } = await getConfig();
  if (!authToken) {
    throw new Error("Add your workspace auth token in the extension popup first.");
  }
  const headers = {
    Authorization: `Bearer ${authToken}`,
    ...(options.headers || {}),
  };
  const response = await fetch(`${apiUrl}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }
  return data;
}

async function uploadPendingChunks() {
  if (!captureState.conversationId || !captureState.pendingChunks.length) return;
  const { apiUrl, authToken } = await getConfig();

  while (captureState.pendingChunks.length > 0) {
    const next = captureState.pendingChunks[0];
    const form = new FormData();
    const blob = new Blob([new Uint8Array(next.bytes)], { type: "audio/webm" });
    form.append("audio", blob, `meet-chunk-${next.offsetMs}.webm`);
    form.append("offsetMs", String(next.offsetMs));

    const response = await fetch(`${apiUrl}/api/integrations/google-meet/capture/${captureState.conversationId}/chunk`, {
      method: "POST",
      headers: { Authorization: `Bearer ${authToken}` },
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.message || `Chunk upload failed (${response.status})`);
    }
    captureState.pendingChunks.shift();
    captureState.uploadedChunks += 1;
    captureState.totalSegments = data.data?.totalSegments || captureState.totalSegments;
    captureState.error = "";
    broadcastState();
  }
}

async function finalizeCapture() {
  if (!captureState.conversationId) {
    captureState.status = "idle";
    broadcastState();
    return;
  }
  try {
    captureState.status = "finalizing";
    broadcastState();
    await uploadPendingChunks();
    const durationSeconds = captureState.startedAtMs
      ? Math.max(1, Math.round((Date.now() - captureState.startedAtMs) / 1000))
      : undefined;
    const completed = await apiFetch(`/api/integrations/google-meet/capture/${captureState.conversationId}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durationSeconds }),
    });
    if (!completed.success) {
      captureState.status = "error";
      captureState.error = completed.error || "No usable speech was captured.";
    } else {
      captureState.status = "saved";
      captureState.error = "";
    }
  } catch (error) {
    captureState.status = captureState.pendingChunks.length ? "connection_interrupted" : "error";
    captureState.error = error.message || "Could not finalize meeting capture.";
  }
  broadcastState();
}

async function stopCaptureImmediately(reason = "") {
  if (!["capturing", "starting", "connection_interrupted"].includes(captureState.status)) {
    return;
  }
  captureState.status = "stopping";
  if (reason) captureState.error = reason;
  broadcastState();
  await chrome.runtime.sendMessage({ type: "OFFSCREEN_STOP" }).catch(() => {});
}

chrome.tabs.onRemoved.addListener((tabId) => {
  if (captureState.tabId === tabId && ["capturing", "starting", "connection_interrupted"].includes(captureState.status)) {
    stopCaptureImmediately("Meeting tab closed; stopping capture and saving recorded segments.");
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (
    captureState.tabId === tabId &&
    changeInfo.url &&
    !changeInfo.url.startsWith("https://meet.google.com/") &&
    ["capturing", "starting"].includes(captureState.status)
  ) {
    stopCaptureImmediately("Navigated away from Google Meet; stopping capture.");
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_STATE") {
    sendResponse({
      state: {
        status: captureState.status,
        tabId: captureState.tabId,
        conversationId: captureState.conversationId,
        meetingCode: captureState.meetingCode,
        startedAtMs: captureState.startedAtMs,
        uploadedChunks: captureState.uploadedChunks,
        totalSegments: captureState.totalSegments,
        pendingChunksCount: captureState.pendingChunks.length,
        error: captureState.error,
      },
    });
    return false;
  }

  if (message.type === "CHECK_STATUS") {
    (async () => {
      try {
        const config = await getConfig();
        const result = await apiFetch("/api/integrations/google-meet/status");
        sendResponse({ ok: true, status: result.data, appUrl: config.appUrl });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }

  if (message.type === "SYNC_MEET_TRANSCRIPTS") {
    (async () => {
      try {
        const result = await apiFetch("/api/integrations/google-meet/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ days: 30, consentConfirmed: Boolean(message.consentConfirmed) }),
        });
        sendResponse({ ok: true, data: result.data });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }

  if (message.type === "START_CAPTURE") {
    (async () => {
      const tabId = message.tabId || sender.tab?.id;
      if (!tabId) {
        sendResponse({ ok: false, error: "Could not determine the active Meet tab." });
        return;
      }
      if (["capturing", "starting"].includes(captureState.status)) {
        sendResponse({ ok: false, error: "Capture is already running." });
        return;
      }
      if (!message.consentConfirmed) {
        sendResponse({ ok: false, error: "Confirm participant consent before starting capture." });
        return;
      }

      const sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      captureState = {
        status: "starting",
        tabId,
        conversationId: null,
        sessionId,
        meetingCode: message.meetingCode || null,
        startedAtMs: Date.now(),
        uploadedChunks: 0,
        totalSegments: 0,
        pendingChunks: [],
        error: "",
      };
      broadcastState();

      try {
        const startRes = await apiFetch("/api/integrations/google-meet/capture/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            consentConfirmed: true,
            meetingCode: message.meetingCode,
            meetingUrl: message.meetingUrl,
            title: message.title,
            sessionId,
            idempotencyKey: `meet-companion:${message.meetingCode || "meeting"}:${sessionId}`,
            participants: message.participants || [],
            startedAt: new Date().toISOString(),
          }),
        });
        captureState.conversationId = startRes.data?._id;

        const streamId = await new Promise((resolve, reject) => {
          chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (id) => {
            if (chrome.runtime.lastError || !id) {
              reject(new Error(chrome.runtime.lastError?.message || "Tab capture permission is unavailable. Click the extension icon on this Meet tab first, or use Meet Transcript Sync."));
            } else {
              resolve(id);
            }
          });
        });

        await ensureOffscreenDocument();
        const offscreenRes = await chrome.runtime.sendMessage({ type: "OFFSCREEN_START", streamId });
        if (!offscreenRes?.ok) {
          throw new Error(offscreenRes?.error || "Could not start tab audio capture.");
        }

        captureState.status = "capturing";
        broadcastState();
        sendResponse({ ok: true, conversationId: captureState.conversationId });
      } catch (error) {
        captureState.status = "fallback_available";
        captureState.error = error.message || "Live tab capture could not start.";
        broadcastState();
        sendResponse({ ok: false, error: captureState.error });
      }
    })();
    return true;
  }

  if (message.type === "OFFSCREEN_CHUNK") {
    captureState.pendingChunks.push({ bytes: message.bytes, offsetMs: message.offsetMs });
    uploadPendingChunks().catch((error) => {
      captureState.status = "connection_interrupted";
      captureState.error = error.message || "Connection interrupted while uploading audio.";
      broadcastState();
    });
    return false;
  }

  if (message.type === "OFFSCREEN_STOPPED") {
    finalizeCapture();
    return false;
  }

  if (message.type === "RETRY_PENDING_CHUNKS") {
    (async () => {
      try {
        await uploadPendingChunks();
        if (captureState.status === "connection_interrupted") {
          await finalizeCapture();
        }
        sendResponse({ ok: true });
      } catch (error) {
        captureState.error = error.message;
        broadcastState();
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }

  if (message.type === "STOP_CAPTURE" || message.type === "TAB_UNLOADING") {
    stopCaptureImmediately();
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "DISCARD_CAPTURE") {
    (async () => {
      await chrome.runtime.sendMessage({ type: "OFFSCREEN_STOP" }).catch(() => {});
      captureState = {
        status: "idle",
        tabId: captureState.tabId,
        conversationId: null,
        sessionId: null,
        meetingCode: null,
        startedAtMs: null,
        uploadedChunks: 0,
        totalSegments: 0,
        pendingChunks: [],
        error: "",
      };
      broadcastState();
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});
