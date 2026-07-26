import { permanentRedirect } from "next/navigation";

// Legacy path. Voice Agents now lives at /dashboard/voice-agents.
// Kept permanently so old bookmarks and deep links keep working.
export default function CategoriesRedirect() {
  permanentRedirect("/dashboard/voice-agents");
}
