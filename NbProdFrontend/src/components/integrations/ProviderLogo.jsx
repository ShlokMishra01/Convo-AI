import React, { useState } from "react";
import Image from "next/image";
import { Mail } from "lucide-react";

// Provider icon file mapping
const getProviderIconPath = (provider) => {
  const providerLower = provider?.toLowerCase();
  const iconMap = {
    mailchimp: "/integration/mailchimp.jpeg",
    sendgrid: "/integration/sendgrid.svg",
    mailerlite: "/integration/mailerlite.svg",
    resend: "/integration/resendd.svg", // Note: file is named resendd.svg
    gupshup: "/integration/gupshup.jpeg",
    aisensy: "/integration/aisensy.jpeg",
    interakt: "/integration/interakt.png",
    wati: "/integration/wati.jpeg",
    "360dialog": "/integration/360.jpeg",
    twilio: "/integration/twilio.svg",
    messagebird: "/integration/messagebird.svg",
    vonage: "/integration/vonage.jpeg",
  };
  return iconMap[providerLower] || null;
};

const ProviderLogo = ({ provider, size = "md", className = "" }) => {
  const sizes = {
    sm: { box: 32, icon: 14 },
    md: { box: 40, icon: 18 },
    lg: { box: 48, icon: 22 },
    xl: { box: 56, icon: 26 },
  };

  const s = sizes[size] || sizes.md;
  const iconPath = getProviderIconPath(provider);
  const [imageError, setImageError] = useState(false);

  return (
    <div
      className={`flex items-center justify-center rounded-xl bg-white border border-border overflow-hidden ${className}`}
      style={{ width: s.box, height: s.box }}
    >
      {iconPath && !imageError ? (
        <Image
          src={iconPath}
          alt={provider || "Provider"}
          width={s.box}
          height={s.box}
          className="object-contain p-1 rounded-xl"
          style={{ maxWidth: "100%", maxHeight: "100%" }}
          onError={() => setImageError(true)}
          unoptimized
        />
      ) : (
        <Mail size={s.icon} className="text-muted-foreground" />
      )}
    </div>
  );
};

export default ProviderLogo;
