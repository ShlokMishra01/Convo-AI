import LoginPageClient from "./LoginPageClient"
import { pageMeta } from "@/lib/seo"

// Sign-in has no search value and duplicates across tenant hostnames, so it is
// indexed but low priority — noIndex would break the sitemap's link graph.
export const metadata = pageMeta({
  title: "Sign in",
  description: "Sign in to your Conversation Agent workspace.",
  path: "/login",
})

export default function Page() {
  return <LoginPageClient />
}
