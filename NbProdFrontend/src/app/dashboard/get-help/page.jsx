"use client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Mail, BookOpen, LifeBuoy, Clock, MessageCircle, ArrowRight,
} from "lucide-react";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import { SettingsSection, SettingRow } from "@/components/ui/settings-section";

// Set NEXT_PUBLIC_SUPPORT_EMAIL to route in-app help to your own team.
const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@example.com";

const FAQS = [
  {
    question: "How do I connect my CRM?",
    answer:
      "Open Lead Sources to bring leads in from HubSpot, Facebook or a webhook, or open Integrations to push results back out to Zoho, Mailchimp, AiSensy or Google. Each one walks you through connecting the account.",
  },
  {
    question: "Why isn't my voice agent placing calls?",
    answer:
      "Three things have to be true: your workspace needs a valid API key (Account → API Key), the current time has to fall inside your calling window (Settings → Calling window), and the lead's number must not be on the Do Not Call list.",
  },
  {
    question: "How do I get more credits?",
    answer:
      "Credits are issued to your workspace. If you are the workspace owner, allocate them to a teammate from the Users page. If you are a member, ask your owner to top you up.",
  },
  {
    question: "How do I manage my leads?",
    answer:
      "Everything lives on the Leads page — filter, edit, change status and sub-status, and open any lead to see its full call history and recordings.",
  },
  {
    question: "What do the pricing plans cost?",
    answer:
      "Pricing depends on call volume and the number of voice agents you run. Email us and we will put a quote together.",
  },
];

export default function GetHelpPage() {
  return (
    <div className="p-6 pb-16 max-w-4xl mx-auto space-y-8">

      {/* Header */}
      <div className="flex items-center gap-3 animate-fadeInUp">
        <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <LifeBuoy className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Get Help</h1>
          <p className="text-sm text-muted-foreground">
            Answers to the common questions, and a way to reach a human.
          </p>
        </div>
      </div>

      {/* ── Contact ─────────────────────────────────────────── */}
      <SettingsSection
        id="contact"
        title="Contact support"
        description="Written support, staffed during Indian business hours."
        className="animate-fadeInUp"
      >
        <SettingRow
          label="Email support"
          description="Include your workspace name and, if it is about a specific call, the lead's phone number — it gets you an answer in one reply instead of three."
          control={
            <Button asChild size="sm" className="gap-1.5">
              <a href={`mailto:${SUPPORT_EMAIL}`}>
                <Mail className="h-3.5 w-3.5" /> Email us
              </a>
            </Button>
          }
        />
        <SettingRow
          label="Support address"
          control={
            <span className="font-mono text-xs text-foreground">{SUPPORT_EMAIL}</span>
          }
        />
        <SettingRow
          label="Hours"
          control={
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              Mon–Fri, 9:00–18:00 IST
            </span>
          }
        />
        <SettingRow
          label="Typical response"
          control={
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <MessageCircle className="h-3.5 w-3.5 shrink-0" />
              Within 24 business hours
            </span>
          }
        />
      </SettingsSection>

      {/* ── FAQ ─────────────────────────────────────────────── */}
      <SettingsSection
        id="faq"
        title="Frequently asked questions"
        description="The things people ask most often, answered in full."
        className="animate-fadeInUp"
      >
        <div className="px-5">
          <Accordion type="single" collapsible className="w-full">
            {FAQS.map((item, index) => (
              <AccordionItem
                key={item.question}
                value={`item-${index}`}
                className="border-b border-hairline last:border-b-0"
              >
                <AccordionTrigger className="text-[13px] font-medium hover:no-underline text-foreground py-4 text-left">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="text-xs text-muted-foreground leading-relaxed pb-4">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </SettingsSection>

      {/* ── Documentation ───────────────────────────────────── */}
      <SettingsSection
        id="docs"
        title="Documentation"
        description="Long-form guides for setting up voice agents, workflows and integrations."
        className="animate-fadeInUp"
      >
        {/*
          This used to be a clickable card with a "View Documentation" link that
          only fired a "Coming Soon" toast — a control that looked live and did
          nothing. It now states the status plainly and offers the action that
          does work.
        */}
        <SettingRow
          label={
            <span className="flex items-center gap-2">
              Knowledge base
              {/* dot-pill Badge renders a <span>; the legacy `variant` path
                  renders a <div>, which cannot legally sit inside SettingRow's
                  <label>. */}
              <Badge color="gray" dot={false}>Not yet available</Badge>
            </span>
          }
          description="The written guides are still being put together. Until they are published, email support is the fastest route to an answer."
          control={
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <a href={`mailto:${SUPPORT_EMAIL}?subject=Question%20about%20Bolcho`}>
                <BookOpen className="h-3.5 w-3.5" /> Ask instead <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </Button>
          }
        />
      </SettingsSection>
    </div>
  );
}
