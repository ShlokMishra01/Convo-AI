"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LoginForm } from "@/components/login-form";
import ProtectedLoginRoute from "@/utils/ProtectedLoginRoute";
import { useBranding } from "@/contexts/BrandingContext";
import { BolchoLogo } from "@/components/BolchoLogo";
import { APP_NAME } from "@/lib/brand";

export default function LoginPageClient() {
  const { branding } = useBranding();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const name = branding?.companyName || APP_NAME;
  return <ProtectedLoginRoute><main className="grid min-h-screen lg:grid-cols-2"><section className="flex flex-col justify-between border-r bg-muted/30 p-8 lg:p-12"><Link href="/" className="w-fit">{branding?.logoUrl ? <img src={branding.logoUrl} alt={name} className="h-8 w-auto"/> : <BolchoLogo size={28}/>}</Link><div className="my-16 max-w-lg"><p className="text-sm font-medium text-primary">Conversation-to-action agent</p><h1 className="mt-4 text-4xl font-semibold tracking-tight">Keep the context. Finish the follow-through.</h1><p className="mt-4 leading-relaxed text-muted-foreground">Bring an authorized transcript or recording into one workspace. Review what the agent learned and choose which actions to take.</p></div><p className="text-xs text-muted-foreground">{branding?.footerText || name}</p></section><section className="flex flex-col items-center justify-center p-6 md:p-12"><div className="mb-8 lg:hidden">{branding?.logoUrl ? <img src={branding.logoUrl} alt={name} className="h-8 w-auto"/> : <BolchoLogo size={25}/>}</div><div className="w-full max-w-md"><LoginForm/></div></section></main></ProtectedLoginRoute>;
}
