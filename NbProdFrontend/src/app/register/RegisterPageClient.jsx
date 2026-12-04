"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RegisterForm } from "@/components/register-form";
import ProtectedLoginRoute from "@/utils/ProtectedLoginRoute";
import { useBranding } from "@/contexts/BrandingContext";
import { BolchoLogo } from "@/components/BolchoLogo";
import { APP_NAME } from "@/lib/brand";
import { AudioLines, BrainCircuit, ClipboardCheck } from "lucide-react";

const steps = [
  { icon: AudioLines, title: "Import a conversation", text: "Upload audio or paste a transcript." },
  { icon: BrainCircuit, title: "Review its context", text: "See the summary, facts, and commitments." },
  { icon: ClipboardCheck, title: "Choose what happens", text: "Complete tasks and approve external actions." },
];

export default function RegisterPageClient() {
  const { branding } = useBranding();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const name = branding?.companyName || APP_NAME;
  return <ProtectedLoginRoute><main className="grid min-h-screen lg:grid-cols-2"><section className="flex flex-col justify-between border-r bg-muted/30 p-8 lg:p-12"><Link href="/" className="w-fit">{branding?.logoUrl ? <img src={branding.logoUrl} alt={name} className="h-8 w-auto"/> : <BolchoLogo size={28}/>}</Link><div className="my-12 max-w-lg"><p className="text-sm font-medium text-primary">Start with one conversation</p><h1 className="mt-4 text-4xl font-semibold tracking-tight">Give every conversation a useful next step.</h1><p className="mt-4 leading-relaxed text-muted-foreground">Create a private workspace for contact context, transcripts, and the work that follows.</p><div className="mt-8 space-y-3">{steps.map(({ icon: Icon, title, text }) => <div key={title} className="flex items-start gap-3 rounded-lg border bg-card p-3"><Icon className="mt-0.5 h-4 w-4 text-primary"/><div><p className="text-sm font-medium">{title}</p><p className="text-xs text-muted-foreground">{text}</p></div></div>)}</div></div><p className="text-xs text-muted-foreground">{branding?.footerText || name}</p></section><section className="flex flex-col items-center justify-center p-6 md:p-12"><div className="mb-8 lg:hidden">{branding?.logoUrl ? <img src={branding.logoUrl} alt={name} className="h-8 w-auto"/> : <BolchoLogo size={25}/>}</div><div className="w-full max-w-md"><RegisterForm/></div></section></main></ProtectedLoginRoute>;
}
