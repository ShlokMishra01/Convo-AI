"use client"
import { RegisterForm } from "@/components/register-form"
import ProtectedLoginRoute from "@/utils/ProtectedLoginRoute"
import { useBranding } from "@/contexts/BrandingContext"
import { useEffect, useState } from "react"
import Image from "next/image"
import { useTheme } from "next-themes"
import { BolchoLogo } from "@/components/BolchoLogo"
import { Phone, Cable, Workflow, Users } from "lucide-react"

export default function RegisterPageClient() {
  const { branding } = useBranding()
  const [mounted, setMounted] = useState(false)
  const { theme } = useTheme()

  useEffect(() => { setMounted(true) }, [])
  if (!mounted) return null

  const companyName = branding?.companyName || "Bolcho"

  /* What you get, in the order onboarding actually walks you through. */
  const steps = [
    { icon: Phone, title: "Your voice agents", desc: "Bring your API key and go live" },
    { icon: Cable, title: "Your lead sources", desc: "Webhooks, Facebook, HubSpot" },
    { icon: Workflow, title: "Your workflows", desc: "Follow up automatically" },
    { icon: Users, title: "Your team", desc: "Invite colleagues to the workspace" },
  ]

  return (
    <ProtectedLoginRoute>
      <div className="flex min-h-screen">
        {/* Left panel */}
        <div className="hidden lg:flex lg:w-[45%] xl:w-[40%] relative overflow-hidden bg-muted">
          <div className="absolute inset-0 dotgrid" aria-hidden="true" />

          <div className="relative z-10 flex flex-col justify-between w-full p-10 xl:p-14">
            <div>
              <div className="flex items-center gap-3 mb-16">
                {branding?.logoUrl ? (
                  <img src={branding.logoUrl} alt={companyName} className="h-10 w-auto object-contain" />
                ) : (
                  <BolchoLogo size={40} />
                )}
              </div>

              <div className="space-y-4">
                <h1 className="text-3xl xl:text-4xl font-semibold text-foreground leading-tight">
                  A CRM built around<br />
                  <span className="text-primary">your voice agents</span>
                </h1>
                <p className="text-base text-muted-foreground max-w-sm leading-relaxed">
                  Bring your own calling key, connect your lead sources, and let your
                  agents work the pipeline. Set up in minutes.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-10">
              {steps.map((step) => (
                <div key={step.title} className="p-4 rounded-lg bg-card border border-border">
                  <step.icon className="w-5 h-5 mb-2 text-muted-foreground" />
                  <h3 className="text-sm font-medium text-foreground mb-0.5">{step.title}</h3>
                  <p className="text-xs text-muted-foreground">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right panel */}
        <div className="flex-1 flex flex-col bg-background">
          <div className="lg:hidden p-6 border-b border-hairline">
            <div className="flex items-center justify-center">
              {branding?.logoUrl ? (
                <img src={branding.logoUrl} alt={companyName} className="h-8 w-auto object-contain" />
              ) : (
                <BolchoLogo size={32} />
              )}
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center p-6 md:p-10 lg:p-16">
            <div className="w-full max-w-[460px]">
              <RegisterForm />
            </div>
          </div>
        </div>
      </div>
    </ProtectedLoginRoute>
  )
}
