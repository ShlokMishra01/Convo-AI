const apiUrlInput = document.getElementById("apiUrl");
const appUrlInput = document.getElementById("appUrl");
const authTokenInput = document.getElementById("authToken");
const statusEl = document.getElementById("status");

chrome.storage.local.get(["apiUrl", "appUrl", "authToken"], (stored) => {
  apiUrlInput.value = stored.apiUrl || "http://localhost:5000";
  appUrlInput.value = stored.appUrl || "http://localhost:3000";
  authTokenInput.value = stored.authToken || "";
  if (stored.authToken) verify();
});

function verify() {
  statusEl.textContent = "Verifying workspace connection…";
  chrome.runtime.sendMessage({ type: "CHECK_STATUS" }, (res) => {
    if (!res?.ok) {
      statusEl.textContent = `Not connected: ${res?.error || "Check API URL and token."}`;
      return;
    }
    const s = res.status;
    statusEl.textContent = [
      `Workspace connected.`,
      `Google Meet API: ${s.meetScopeGranted ? "Authorized" : s.needsReauth ? "Missing Meet scope (reauthorize)" : "Not connected"}`,
      `Audio transcription (Groq): ${s.aiTranscriptionReady ? "Ready" : "Groq key not configured"}`,
      `AI summary: ${s.aiAnalysisReady ? "Ready" : "No AI key configured"}`,
    ].join(" ");
  });
}

document.getElementById("save").addEventListener("click", () => {
  chrome.storage.local.set(
    {
      apiUrl: apiUrlInput.value.trim() || "http://localhost:5000",
      appUrl: appUrlInput.value.trim() || "http://localhost:3000",
      authToken: authTokenInput.value.trim(),
    },
    verify
  );
});

document.getElementById("openApp").addEventListener("click", () => {
  const base = (appUrlInput.value.trim() || "http://localhost:3000").replace(/\/+$/, "");
  chrome.tabs.create({ url: `${base}/dashboard/connections` });
});
