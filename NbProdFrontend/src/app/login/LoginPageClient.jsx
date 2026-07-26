"use client"
import { LoginForm } from "@/components/login-form"
import ProtectedLoginRoute from "@/utils/ProtectedLoginRoute";
import { useBranding } from "@/contexts/BrandingContext";
import { useEffect, useState } from "react";
import Image from "next/image";
import { useTheme } from "next-themes";
import { BolchoLogo } from "@/components/BolchoLogo"
import { LiveCallFeed } from "@/components/login/LiveCallFeed";

export default function LoginPageClient() {
  const { branding, isLoading: brandingLoading, isDefault } = useBranding();
  const [mounted, setMounted] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  const companyName = branding?.companyName || "Bolcho CRM";

  return (
    <ProtectedLoginRoute>
      <div className="flex min-h-screen">
        {/* Left Panel - Branding & Features (Subtle, Light Design) */}
        <div 
          className="hidden lg:flex lg:w-[45%] xl:w-[40%] relative overflow-hidden bg-muted"
        >
          {/* Subtle dotted texture — shared with voxa's hero surfaces */}
          <div className="absolute inset-0 dotgrid" aria-hidden="true" />
          
          <div className="relative z-10 flex flex-col justify-between w-full p-10 xl:p-14">
            {/* Logo */}
            <div>
              <div className="flex items-center gap-3 mb-16">
                {branding?.logoUrl ? (
                  <img 
                    src={branding.logoUrl} 
                    alt={companyName}
                    className="h-10 w-auto object-contain"
                  />
                ) : (
                  <BolchoLogo size={40} />
                )}
              </div>

              {/* Main heading */}
              <div className="space-y-4">
                <h1 className="text-3xl xl:text-4xl font-semibold text-foreground leading-tight">
                  Your agents are<br />
                  <span className="text-primary">already on the phone.</span>
                </h1>
                <p className="text-base text-muted-foreground max-w-sm leading-relaxed">
                  {companyName} places the calls, holds the conversation and
                  writes the outcome back to the record. Sign in to pick up
                  where the floor left off.
                </p>
              </div>

              {/* Ambient illustration of calls being placed and outcomes
                  landing. Replaces the old static feature grid. */}
              <div className="mt-12">
                <LiveCallFeed />
              </div>
            </div>

            {/* Footer */}
            <div className="mt-10">
              <p className="text-xs text-muted-foreground">
                {branding?.footerText || `© ${new Date().getFullYear()} ${companyName}. All rights reserved.`}
              </p>
            </div>
          </div>
        </div>

        {/* Right Panel - Login Form */}
        <div className="flex-1 flex flex-col bg-background">
          {/* Mobile header */}
          <div className="lg:hidden p-6 border-b border-hairline">
            <div className="flex items-center justify-center">
              {branding?.logoUrl ? (
                <img 
                  src={branding.logoUrl} 
                  alt={companyName}
                  className="h-8 w-auto object-contain"
                />
              ) : (
                <BolchoLogo size={32} />
              )}
            </div>
          </div>

          {/* Form container */}
          <div className="flex-1 flex items-center justify-center p-6 md:p-10 lg:p-16">
            <div className="w-full max-w-[420px]">
              <LoginForm isDefault={isDefault} />
            </div>
          </div>

          {/* Mobile footer */}
          <div className="lg:hidden p-6 text-center border-t border-hairline">
            <p className="text-xs text-muted-foreground">
              {branding?.footerText || `© ${new Date().getFullYear()} ${companyName}`}
            </p>
            </div>
        </div>
    </div>
    </ProtectedLoginRoute>
  );
}
