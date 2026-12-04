(() => {
  if (document.getElementById("bolcho-meet-companion")) return;

  const root = document.createElement("aside");
  root.id = "bolcho-meet-companion";
  root.setAttribute("aria-label", "Bolcho Google Meet Companion");

  let collapsed = false;
  let consentChecked = false;
  let currentState = { status: "idle", uploadedChunks: 0, totalSegments: 0, pendingChunksCount: 0, error: "" };
  let backendStatus = null;
  let appUrl = "http://localhost:3000";
  let timerInterval = null;

  function getMeetingCode() {
    const match = window.location.pathname.match(/^\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
    return match ? match[1] : "";
  }

  function formatElapsed(startedAtMs) {
    if (!startedAtMs) return "0:00";
    const sec = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function refreshStatus() {
    chrome.runtime.sendMessage({ type: "CHECK_STATUS" }, (res) => {
      if (res?.ok) {
        backendStatus = res.status;
        if (res.appUrl) appUrl = res.appUrl;
      } else {
        backendStatus = { error: res?.error || "Workspace not connected" };
      }
      render();
    });
  }

  function render() {
    const meetingCode = getMeetingCode();
    const isCapturing = currentState.status === "capturing";
    const dotClass = isCapturing ? "bmc-dot recording" : currentState.status === "saved" ? "bmc-dot saved" : "bmc-dot";
    const statusText = {
      idle: "Ready. User action required to start.",
      starting: "Requesting tab audio permission & starting session…",
      capturing: `Listening (${formatElapsed(currentState.startedAtMs)}) · Batch tab-audio capture (not real-time streaming)`,
      stopping: "Stopping capture immediately and uploading final segment…",
      finalizing: "Finalizing transcript and queuing AI summary…",
      connection_interrupted: `Connection interrupted (${currentState.pendingChunksCount} segment(s) queued locally).`,
      fallback_available: "Live tab capture unavailable. Use Meet Transcript Sync or manual import.",
      saved: "Saved to Conversations. AI summary processing started.",
      error: "Capture failed.",
    }[currentState.status] || currentState.status;

    const readinessText = backendStatus?.error
      ? `Auth: ${backendStatus.error}`
      : backendStatus
        ? `Transcription: ${backendStatus.aiTranscriptionReady ? "Groq ready" : "Groq key missing"} · Meet API: ${backendStatus.meetScopeGranted ? "Authorized" : "Not authorized"}`
        : "Checking workspace status…";

    root.className = collapsed ? "collapsed" : "";
    root.innerHTML = `
      <div class="bmc-header">
        <div class="bmc-title">
          <span class="${dotClass}"></span>
          <span>${isCapturing ? `Recording · ${formatElapsed(currentState.startedAtMs)}` : "Bolcho Meet Companion"}</span>
        </div>
        <button type="button" class="bmc-btn-icon" id="bmc-toggle">${collapsed ? "Expand" : "Minimize"}</button>
      </div>
      <div class="bmc-body">
        <div class="bmc-status">${statusText}</div>
        <div class="bmc-meta">${meetingCode ? `Meeting: ${meetingCode} · ` : ""}${readinessText}</div>
        ${currentState.uploadedChunks > 0 || currentState.totalSegments > 0 ? `<div class="bmc-meta">Uploaded batches: ${currentState.uploadedChunks} · Transcribed segments: ${currentState.totalSegments}</div>` : ""}
        ${currentState.error ? `<div class="bmc-error" role="alert">${currentState.error}</div>` : ""}
        ${!isCapturing ? `
          <label class="bmc-consent">
            <input type="checkbox" id="bmc-consent" ${consentChecked ? "checked" : ""} />
            <span>I confirm all meeting participants are informed and authorized for transcript capture.</span>
          </label>
        ` : ""}
        <div class="bmc-actions">
          ${!isCapturing && currentState.status !== "stopping" && currentState.status !== "finalizing" ? `
            <button type="button" class="bmc-btn-primary" id="bmc-start" ${!consentChecked || !meetingCode ? "disabled" : ""}>Start capture</button>
          ` : ""}
          ${isCapturing ? `
            <button type="button" class="bmc-btn-danger" id="bmc-stop">Stop &amp; Save</button>
          ` : ""}
          ${currentState.status === "connection_interrupted" ? `
            <button type="button" class="bmc-btn-primary" id="bmc-retry">Retry upload</button>
          ` : ""}
          ${["fallback_available", "error", "idle"].includes(currentState.status) ? `
            <button type="button" class="bmc-btn-secondary" id="bmc-sync" ${!consentChecked ? "disabled" : ""}>Sync Meet transcript</button>
          ` : ""}
          <button type="button" class="bmc-btn-secondary" id="bmc-open-app">Open CRM</button>
        </div>
      </div>
    `;

    root.querySelector("#bmc-toggle")?.addEventListener("click", () => {
      collapsed = !collapsed;
      render();
    });

    root.querySelector("#bmc-consent")?.addEventListener("change", (e) => {
      consentChecked = e.target.checked;
      render();
    });

    root.querySelector("#bmc-start")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({
        type: "START_CAPTURE",
        consentConfirmed: consentChecked,
        meetingCode,
        meetingUrl: window.location.href,
        title: document.title || `Google Meet · ${meetingCode}`,
      }, (res) => {
        if (!res?.ok && res?.error) {
          currentState.error = res.error;
          render();
        }
      });
    });

    root.querySelector("#bmc-stop")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "STOP_CAPTURE" });
    });

    root.querySelector("#bmc-retry")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "RETRY_PENDING_CHUNKS" });
    });

    root.querySelector("#bmc-sync")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "SYNC_MEET_TRANSCRIPTS", consentConfirmed: consentChecked }, (res) => {
        if (res?.ok) {
          currentState.status = "saved";
          currentState.error = "";
        } else {
          currentState.error = res?.error || "Google Meet sync failed.";
        }
        render();
      });
    });

    root.querySelector("#bmc-open-app")?.addEventListener("click", () => {
      window.open(`${appUrl}/dashboard/conversations`, "_blank", "noopener,noreferrer");
    });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "CAPTURE_STATE" && message.state) {
      currentState = message.state;
      if (currentState.status === "capturing" && !timerInterval) {
        timerInterval = setInterval(render, 1000);
      } else if (currentState.status !== "capturing" && timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
      render();
    }
  });

  const handleUnload = () => {
    if (["capturing", "starting"].includes(currentState.status)) {
      chrome.runtime.sendMessage({ type: "TAB_UNLOADING" });
    }
  };
  window.addEventListener("pagehide", handleUnload);
  window.addEventListener("beforeunload", handleUnload);

  document.body.appendChild(root);
  chrome.runtime.sendMessage({ type: "GET_STATE" }, (res) => {
    if (res?.state) currentState = res.state;
    render();
  });
  refreshStatus();
})();
