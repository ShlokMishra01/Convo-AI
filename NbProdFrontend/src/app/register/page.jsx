import RegisterPageClient from "./RegisterPageClient"
import { pageMeta, breadcrumbSchema, JsonLd } from "@/lib/seo"

export const metadata = pageMeta({
  title: "Create your free workspace",
  description:
    "Start free on Bolcho CRM. Create a workspace in under a minute, bring your own calling key, and point an AI voice agent at your leads. No credit card required.",
  path: "/register",
  keywords: ["free CRM signup", "start free voice AI CRM"],
})

export default function Page() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Sign up", path: "/register" }])} />
      <RegisterPageClient />
    </>
  )
}
