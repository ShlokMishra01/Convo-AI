# Bolcho Google Meet Companion (Chrome Extension)

User-initiated Manifest V3 companion overlay for Google Meet (`https://meet.google.com/*`).

## How it works
- **User-initiated only**: Capture never starts automatically. You must confirm participant consent and click **Start capture**.
- **Batch tab-audio capture**: Uses Chrome `tabCapture` + an offscreen `MediaRecorder` to record 30-second WebM/Opus segments and upload them to `/api/integrations/google-meet/capture/:id/chunk` for Groq Whisper transcription. This is batch segment transcription, not real-time streaming.
- **Immediate stop**: Stops immediately when you click **Stop & Save**, close the Meet tab, or navigate away from Google Meet.
- **Fallbacks**: If `tabCapture` is unavailable, you can sync completed Meet transcripts via the Google Meet API (`meetings.space.readonly`) or import recordings/transcripts in `/dashboard/conversations`.

## Installation (Developer / Unpacked)
1. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select `NbProdExtension/meet-companion`.
4. Click the extension icon, enter your Backend API URL (default `http://localhost:5000`), Dashboard URL (default `http://localhost:3000`), and your workspace Bearer token, then click **Save & Verify**.
5. Join a Google Meet call, click the extension icon once on that tab if Chrome requires activeTab activation, confirm participant consent in the overlay, and click **Start capture**.
