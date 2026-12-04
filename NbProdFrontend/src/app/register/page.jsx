import RegisterPageClient from "./RegisterPageClient"
import { pageMeta, breadcrumbSchema, JsonLd } from "@/lib/seo"

export const metadata = pageMeta({
  title: "Create your workspace",
  description:
    "Create a private workspace for authorized conversation processing, contact history, and follow-up actions.",
  path: "/register",
  keywords: ["conversation agent signup", "conversation intelligence workspace"],
})

export default function Page() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Sign up", path: "/register" }])} />
      <RegisterPageClient />
    </>
  )
}
