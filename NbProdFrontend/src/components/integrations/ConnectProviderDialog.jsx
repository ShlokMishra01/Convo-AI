"use client";
import React, { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  Mail,
  MessageSquare,
  Smartphone,
  RefreshCw,
  ExternalLink,
  ArrowLeft,
  Check,
  Shield,
  ChevronRight,
  Eye,
  EyeOff,
} from "lucide-react";
import ProviderLogo from "./ProviderLogo";

const ConnectProviderDialog = ({ open, onOpenChange, onSuccess, initialProvider = null }) => {
  const api = useApi();
  const [step, setStep] = useState(initialProvider ? 3 : 1);
  const [showCredentials, setShowCredentials] = useState({});
  const [formData, setFormData] = useState({
    displayName: initialProvider ? `${initialProvider.name} ${initialProvider.type}` : "",
    type: initialProvider?.type || "",
    provider: initialProvider?.id || "",
    credentials: {},
    isDefault: false,
  });

  // Reset when dialog opens with initialProvider
  useEffect(() => {
    if (open && initialProvider) {
      setStep(3);
      // Support both 'provider' (from integrations page) and 'id' (from other sources)
      const providerId = initialProvider.provider || initialProvider.id;
      setFormData({
        displayName: `${initialProvider.name || ''} ${initialProvider.type || ''}`.trim() || `${providerId} ${initialProvider.type || 'email'}`,
        type: initialProvider.type || 'email',
        provider: providerId,
        credentials: {},
        isDefault: false,
      });
      console.log('[ConnectProviderDialog] Initialized with:', {
        initialProvider,
        providerId,
        selectedProviderConfig: providers[initialProvider.type || 'email']?.find(
          (p) => p.value === providerId
        )
      });
    }
  }, [open, initialProvider]);

  const providers = {
    email: [
      { value: "mailchimp", label: "Mailchimp", description: "Email marketing with automation", fields: ["apiKey", "serverPrefix"] },
      { value: "sendgrid", label: "SendGrid", description: "Transactional email delivery", fields: ["apiKey", "fromEmail"] },
      { value: "resend", label: "Resend", description: "Modern email API", fields: ["apiKey", "fromEmail"] },
    ],
    whatsapp: [
      { value: "gupshup", label: "Gupshup", description: "Conversational messaging", fields: ["apiKey", "appName", "sourceNumber"] },
      { value: "aisensy", label: "AiSensy", description: "WhatsApp Business API", fields: ["apiKey"] },
      { value: "twilio_whatsapp", label: "Twilio WhatsApp", description: "WhatsApp via Twilio", fields: ["accountSid", "authToken", "fromNumber"] },
    ],
    sms: [
      { value: "twilio", label: "Twilio", description: "Cloud SMS & voice", fields: ["accountSid", "authToken", "fromNumber"] },
      { value: "plivo", label: "Plivo", description: "SMS and voice API", fields: ["authId", "authToken", "src"] },
    ],
  };

  const fieldLabels = {
    apiKey: "API Key",
    serverPrefix: "Server Prefix",
    appName: "App Name",
    sourceNumber: "Source Phone Number",
    apiEndpoint: "API Endpoint URL",
    fromEmail: "Default From Email",
    accountSid: "Account SID",
    authToken: "Auth Token",
    fromNumber: "From Phone Number",
    originator: "Originator",
    apiSecret: "API Secret",
    from: "From Name/Number",
    domain: "Domain",
    authId: "Auth ID",
    src: "Source Number",
  };

  const fieldPlaceholders = {
    apiKey: "Enter your API key",
    serverPrefix: "e.g., us12 (found at the end of your API key)",
    appName: "Your Gupshup app name",
    sourceNumber: "e.g., 917XXXXXXXXX",
    apiEndpoint: "e.g., https://live-mt-server.wati.io",
    fromEmail: "e.g., noreply@yourdomain.com",
    accountSid: "Starts with AC...",
    authToken: "Your auth token",
    fromNumber: "e.g., +1XXXXXXXXXX",
    originator: "Sender name or number (max 11 chars)",
    apiSecret: "Your API secret",
    from: "Sender name or number",
  };

  const fieldHints = {
    serverPrefix: "Found at the end of your API key after the dash (e.g., key-us12)",
    apiEndpoint: "Your Wati dashboard URL (each account has a unique endpoint)",
    fromEmail: "Must be a verified sender/domain in your account",
    sourceNumber: "Your registered WhatsApp Business phone number",
    accountSid: "Found in your Twilio Console dashboard",
    originator: "Alphanumeric sender ID, max 11 characters",
  };

  const helpLinks = {
    mailchimp: "https://mailchimp.com/help/about-api-keys/",
    gupshup: "https://www.gupshup.io/developer/docs",
    twilio: "https://www.twilio.com/docs/iam/keys/api-key",
    sendgrid: "https://docs.sendgrid.com/ui/account-and-settings/api-keys",
    wati: "https://docs.wati.io/reference/introduction",
    resend: "https://resend.com/docs/dashboard/api-keys/introduction",
    interakt: "https://developer.interakt.ai/",
    aisensy: "https://docs.aisensy.com/",
    "360dialog": "https://docs.360dialog.com/",
    vonage: "https://developer.vonage.com/en/getting-started",
    messagebird: "https://developers.messagebird.com/quickstarts/sms/send-sms-curl/",
    mailerlite: "https://developers.mailerlite.com/docs/getting-started",
  };

  const typeConfig = {
    email: { icon: Mail, label: "Email", description: "Send emails via marketing & transactional providers" },
    whatsapp: { icon: MessageSquare, label: "WhatsApp", description: "Send WhatsApp messages via Business API" },
    sms: { icon: Smartphone, label: "SMS", description: "Send SMS via cloud communication platforms" },
  };

  const connectMutation = useMutation({
    mutationFn: async (data) => {
      console.log('[Frontend] Connect Provider - Sending:', { 
        type: data.type, 
        provider: data.provider, 
        displayName: data.displayName,
        credentialKeys: Object.keys(data.credentials || {}),
        isDefault: data.isDefault
      });
      const response = await api.post("/api/integrations/connect", data);
      console.log('[Frontend] Connect Provider - Response:', response.data);
      return response.data;
    },
    onSuccess: () => {
      toast.success("Provider connected successfully!");
      resetForm();
      onSuccess();
    },
    onError: (error) => {
      console.error('[Frontend] Connect Provider Error:', {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status,
        stack: error.stack
      });
      toast.error(error.response?.data?.message || "Failed to connect provider");
    },
  });

  const testConnectionMutation = useMutation({
    mutationFn: async (data) => {
      // Send only provider and credentials for test endpoint
      const payload = {
        provider: data.provider,
        credentials: data.credentials
      };
      console.log('[Frontend] Test Connection - Sending:', { provider: payload.provider, credentialKeys: Object.keys(payload.credentials || {}) });
      const response = await api.post("/api/integrations/test-credentials", payload);
      console.log('[Frontend] Test Connection - Response:', response.data);
      return response.data;
    },
    onSuccess: (data) => {
      if (data.success) {
        toast.success("Connection verified successfully!");
      } else {
        toast.error(data.message || "Connection test failed");
      }
    },
    onError: (error) => {
      console.error('[Frontend] Test Connection Error:', {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status
      });
      toast.error(error.response?.data?.message || "Connection test failed");
    },
  });

  const resetForm = () => {
    setShowCredentials({});
    if (initialProvider) {
      setStep(3);
      setFormData({
        displayName: `${initialProvider.name} ${initialProvider.type}`,
        type: initialProvider.type,
        provider: initialProvider.id,
        credentials: {},
        isDefault: false,
      });
    } else {
      setStep(1);
      setFormData({
        displayName: "",
        type: "",
        provider: "",
        credentials: {},
        isDefault: false,
      });
    }
  };

  const handleClose = () => {
    resetForm();
    onOpenChange(false);
  };

  const handleTypeSelect = (type) => {
    setFormData({ ...formData, type, provider: "" });
    setStep(2);
  };

  const handleProviderSelect = (provider) => {
    const providerConfig = providers[formData.type]?.find((p) => p.value === provider);
    const defaultName = `${providerConfig?.label || provider} ${formData.type}`;
    setFormData({
      ...formData,
      provider,
      displayName: defaultName,
      credentials: {},
    });
    setStep(3);
  };

  const handleCredentialChange = (field, value) => {
    setFormData({
      ...formData,
      credentials: { ...formData.credentials, [field]: value },
    });
  };

  const handleTestConnection = () => {
    testConnectionMutation.mutate(formData);
  };

  const handleConnect = () => {
    connectMutation.mutate(formData);
  };

  const selectedProviderConfig = providers[formData.type]?.find(
    (p) => p.value === formData.provider
  );

  const isFormValid = () => {
    if (!formData.displayName || !formData.type || !formData.provider) return false;
    const requiredFields = selectedProviderConfig?.fields || [];
    return requiredFields.every((field) => formData.credentials[field]);
  };

  const isSensitiveField = (field) => {
    return ["apiKey", "authToken", "apiSecret", "accountSid"].includes(field);
  };

  const toggleFieldVisibility = (field) => {
    setShowCredentials((prev) => ({ ...prev, [field]: !prev[field] }));
  };

  // Step indicators
  const steps = [
    { num: 1, label: "Type" },
    { num: 2, label: "Provider" },
    { num: 3, label: "Configure" },
  ];

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg p-0 gap-0 overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-semibold">Connect Provider</DialogTitle>
          </DialogHeader>

          {/* Step indicator */}
          <div className="flex items-center gap-2 mt-4">
            {steps.map((s, i) => (
              <React.Fragment key={s.num}>
                <div className="flex items-center gap-2">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${
                      step >= s.num
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {step > s.num ? <Check className="h-3 w-3" /> : s.num}
                  </div>
                  <span className={`text-xs font-medium ${step >= s.num ? "text-foreground" : "text-muted-foreground"}`}>
                    {s.label}
                  </span>
                </div>
                {i < steps.length - 1 && (
                  <div className={`flex-1 h-px ${step > s.num ? "bg-primary" : "bg-border"}`} />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className="border-t" />

        {/* Content */}
        <div className="px-6 py-5 max-h-[60vh] overflow-y-auto">
          {/* Step 1: Select Type */}
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground mb-4">What type of provider do you want to connect?</p>
              {Object.entries(typeConfig).map(([type, config]) => {
                const Icon = config.icon;
                return (
                  <button
                    key={type}
                    onClick={() => handleTypeSelect(type)}
                    className="w-full flex items-center gap-4 p-4 border border-border rounded-xl hover:border-border hover:bg-accent transition-all text-left group"
                  >
                    <div className="w-10 h-10 bg-muted border border-border rounded-xl flex items-center justify-center">
                      <Icon className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div className="flex-1">
                      <h4 className="text-sm font-semibold text-foreground">{config.label}</h4>
                      <p className="text-xs text-muted-foreground mt-0.5">{config.description}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground/60 group-hover:text-muted-foreground transition-colors" />
                  </button>
                );
              })}
            </div>
          )}

          {/* Step 2: Select Provider */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">Choose your {formData.type} provider</p>
                <button
                  onClick={() => setStep(1)}
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Back
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {providers[formData.type]?.map((provider) => (
                  <button
                    key={provider.value}
                    onClick={() => handleProviderSelect(provider.value)}
                    className="flex items-center gap-3 p-3 border border-border rounded-xl hover:border-border hover:bg-accent transition-all text-left group"
                  >
                    <ProviderLogo provider={provider.value} size="md" />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-semibold text-foreground truncate">{provider.label}</h4>
                      <p className="text-xs text-muted-foreground truncate">{provider.description}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 3: Configure */}
          {step === 3 && (
            <div className="space-y-5">
              {/* Provider header card */}
              <div className="flex items-center gap-3 p-3 bg-muted rounded-xl border border-hairline">
                <ProviderLogo provider={formData.provider} size="lg" />
                <div className="flex-1">
                  <h4 className="text-sm font-semibold text-foreground">
                    {selectedProviderConfig?.label}
                  </h4>
                  <p className="text-xs text-muted-foreground">{selectedProviderConfig?.description}</p>
                </div>
                {!initialProvider && (
                  <button
                    onClick={() => setStep(2)}
                    className="text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-background transition-colors"
                  >
                    Change
                  </button>
                )}
              </div>

              {/* Display Name */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-foreground">Display Name</Label>
                <Input
                  value={formData.displayName}
                  onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
                  placeholder="Give this integration a name"
                  className="h-9 text-sm"
                />
              </div>

              {/* Credentials */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-muted-foreground" />
                    <Label className="text-xs font-medium text-foreground">Credentials</Label>
                  </div>
                  {helpLinks[formData.provider] && (
                    <a
                      href={helpLinks[formData.provider]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                    >
                      Help
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                {selectedProviderConfig?.fields && selectedProviderConfig.fields.length > 0 ? (
                  selectedProviderConfig.fields.map((field) => (
                  <div key={field} className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">{fieldLabels[field]}</Label>
                    <div className="relative">
                      <Input
                        type={isSensitiveField(field) && !showCredentials[field] ? "password" : "text"}
                        value={formData.credentials[field] || ""}
                        onChange={(e) => handleCredentialChange(field, e.target.value)}
                        placeholder={fieldPlaceholders[field] || `Enter ${fieldLabels[field].toLowerCase()}`}
                        className="h-9 text-sm pr-9"
                      />
                      {isSensitiveField(field) && (
                        <button
                          type="button"
                          onClick={() => toggleFieldVisibility(field)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          {showCredentials[field] ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                    {fieldHints[field] && (
                      <p className="text-[11px] text-muted-foreground">{fieldHints[field]}</p>
                    )}
                  </div>
                  ))
                ) : (
                  <div className="text-xs text-muted-foreground p-3 bg-muted rounded-lg">
                    No credentials required for this provider.
                  </div>
                )}
              </div>

              {/* Default toggle */}
              <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                <Checkbox
                  id="isDefault"
                  checked={formData.isDefault}
                  onCheckedChange={(checked) => setFormData({ ...formData, isDefault: checked })}
                />
                <label htmlFor="isDefault" className="text-xs text-muted-foreground cursor-pointer">
                  Set as default {formData.type} provider
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {step === 3 && (
          <>
            <div className="border-t" />
            <div className="px-6 py-4 flex gap-3">
              <Button
                variant="outline"
                onClick={handleTestConnection}
                disabled={!isFormValid() || testConnectionMutation.isPending}
                className="flex-1 h-9 text-sm"
              >
                {testConnectionMutation.isPending ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    Testing...
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5 mr-1.5" />
                    Test Connection
                  </>
                )}
              </Button>
              <Button
                onClick={handleConnect}
                disabled={!isFormValid() || connectMutation.isPending}
                className="flex-1 h-9 text-sm"
              >
                {connectMutation.isPending ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    Connecting...
                  </>
                ) : (
                  "Connect"
                )}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ConnectProviderDialog;
