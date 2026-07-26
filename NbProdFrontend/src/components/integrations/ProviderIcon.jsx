import React from "react";
import { Mail, MessageSquare, Smartphone } from "lucide-react";

const ProviderIcon = ({ provider, size = "md" }) => {
  const sizeClasses = {
    sm: "w-8 h-8",
    md: "w-10 h-10",
    lg: "w-12 h-12",
  };

  const iconSize = {
    sm: "h-4 w-4",
    md: "h-5 w-5",
    lg: "h-6 w-6",
  };

  const providerLogos = {
    mailchimp: {
      bg: "bg-muted",
      icon: "🐵",
      color: "text-muted-foreground",
    },
    mailerlite: {
      bg: "bg-muted",
      icon: "📧",
      color: "text-muted-foreground",
    },
    sendgrid: {
      bg: "bg-muted",
      icon: "📨",
      color: "text-muted-foreground",
    },
    resend: {
      bg: "bg-muted",
      icon: "✉️",
      color: "text-muted-foreground",
    },
    gupshup: {
      bg: "bg-muted",
      icon: "💬",
      color: "text-muted-foreground",
    },
    aisensy: {
      bg: "bg-muted",
      icon: "🤖",
      color: "text-muted-foreground",
    },
    interakt: {
      bg: "bg-muted",
      icon: "💬",
      color: "text-muted-foreground",
    },
    wati: {
      bg: "bg-muted",
      icon: "📱",
      color: "text-muted-foreground",
    },
    "360dialog": {
      bg: "bg-muted",
      icon: "🔄",
      color: "text-muted-foreground",
    },
    twilio: {
      bg: "bg-muted",
      icon: "📞",
      color: "text-muted-foreground",
    },
    messagebird: {
      bg: "bg-muted",
      icon: "🐦",
      color: "text-muted-foreground",
    },
    vonage: {
      bg: "bg-muted",
      icon: "📲",
      color: "text-muted-foreground",
    },
  };

  const providerConfig = providerLogos[provider?.toLowerCase()] || {
    bg: "bg-muted",
    icon: "📦",
    color: "text-muted-foreground",
  };

  return (
    <div
      className={`${sizeClasses[size]} ${providerConfig.bg} rounded-lg flex items-center justify-center text-2xl`}
    >
      {providerConfig.icon}
    </div>
  );
};

export default ProviderIcon;
