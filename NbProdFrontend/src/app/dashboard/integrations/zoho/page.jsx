"use client";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import api from "@/app/allutils/lib/api";
import { toast } from "sonner";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import SchemaMapping from "../../../../components/zoho/zoho-mapping";

const ZohoIntegration = () => {
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState(null);
  // Self Client form — the no-platform-app path.
  const [selfClient, setSelfClient] = useState({ clientId: "", clientSecret: "", grantToken: "", region: "in" });
  const [savingSelfClient, setSavingSelfClient] = useState(false);
  // Whether "Sign in with Zoho" can work here — hidden unless the platform app
  // is configured, so it never errors on click.
  const [oauthAvailable, setOauthAvailable] = useState(false);
  const [showSelfClient, setShowSelfClient] = useState(false);


  const checkConnectionStatus = async () => {
    try {
      const response = await api.get('/zoho/status', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      setConnectionStatus(response.data.connected ? 'connected' : null);
    } catch (error) {
      console.error('Error checking Zoho status:', error);
      setConnectionStatus(null);
    }
  };

  const checkOAuthAvailable = async () => {
    try {
      const res = await api.get('/api/lead-sources/catalog', {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
      });
      const zoho = (res.data?.providers || []).find((p) => p.id === 'zoho');
      setOauthAvailable(Boolean(zoho?.oauthConfigured));
    } catch {
      setOauthAvailable(false);
    }
  };

  useEffect(() => {
    checkConnectionStatus();
    checkOAuthAvailable();
  }, []);

  const initiateZohoConnection = async () => {
    try {
      setIsConnecting(true);
      const response = await api.post('/zoho/initiate-auth');
      if (response.data.authUrl) {
        // Store the current URL to return to after OAuth
        localStorage.setItem('returnUrl', window.location.href);
        // Redirect to Zoho OAuth page
        window.location.href = response.data.authUrl;
      }
    } catch (error) {
      toast.error('Failed to initiate Zoho connection');
      console.error('Error initiating Zoho connection:', error);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleCallback = async (code) => {
    try {
      setIsConnecting(true);
      const response = await api.post('/zoho/callback', {
        code,
      });

      if (response.data.code === 'SUCCESS') {
        toast.success('Successfully connected to Zoho CRM');
        setConnectionStatus('connected');
      } else if (response.data.code === 'EXPIRED_CODE') {
        toast.error('Authorization code expired. Please try again.');
        // If we have a retry URL, use it
        if (response.data.retryUrl) {
          window.location.href = response.data.retryUrl;
        } else {
          // Otherwise, initiate a new connection
          await initiateZohoConnection();
        }
      } else {
        toast.error(response.data.message || 'Failed to connect to Zoho CRM');
      }
    } catch (error) {
      console.error('Error in Zoho callback:', error);
      if (error.response?.data?.code === 'EXPIRED_CODE' && error.response?.data?.retryUrl) {
        window.location.href = error.response.data.retryUrl;
      } else {
        toast.error(error.response?.data?.message || 'Failed to connect to Zoho CRM');
      }
    } finally {
      setIsConnecting(false);
    }
  };

  useEffect(() => {
    // Check if we're returning from Zoho OAuth
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const error = urlParams.get('error');

    if (code) {
      // Immediately handle the code
      handleCallback(code);
    } else if (error) {
      toast.error('Authorization failed. Please try again.');
      // Return to the original page
      const returnUrl = localStorage.getItem('returnUrl');
      if (returnUrl) {
        localStorage.removeItem('returnUrl');
        window.location.href = returnUrl;
      }
    }
  }, []);

  const connectSelfClient = async () => {
    const { clientId, clientSecret, grantToken } = selfClient;
    if (!clientId.trim() || !clientSecret.trim() || !grantToken.trim()) {
      toast.error("Fill in the Client ID, Client Secret and grant token");
      return;
    }
    try {
      setSavingSelfClient(true);
      const res = await api.post("/zoho/connect-self-client", selfClient);
      if (res.data.code === "SUCCESS") {
        toast.success("Zoho CRM connected");
        setConnectionStatus("connected");
        setSelfClient({ clientId: "", clientSecret: "", grantToken: "", region: "in" });
      } else {
        toast.error(res.data.message || "Could not connect Zoho");
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not connect Zoho");
    } finally {
      setSavingSelfClient(false);
    }
  };

  const disconnectZoho = async () => {
    try {
      await api.post('/zoho/disconnect');
      setConnectionStatus(null);
      toast.success('Successfully disconnected from Zoho CRM');
    } catch (error) {
      toast.error('Failed to disconnect from Zoho CRM');
      console.error('Error disconnecting from Zoho:', error);
    }
  };

  return (
    <Card className="m-4">
      <CardHeader>
        <CardTitle>Zoho CRM Integration</CardTitle>
        <CardDescription>Connect your Zoho CRM account to sync data</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          {connectionStatus !== 'connected' && (
            <div className="space-y-5">
              {/*
                When the platform Zoho app is configured, "Sign in with Zoho" is
                the whole story — one click, no credentials. The Self Client form
                is then an advanced fallback behind a disclosure. When it is not
                configured (no ZOHO_CLIENT_ID here), the Self Client form is shown
                outright because it is the only path that works.
              */}
              {oauthAvailable && (
                <>
                  <Button onClick={initiateZohoConnection} disabled={isConnecting} className="w-full">
                    {isConnecting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    Sign in with Zoho
                  </Button>
                  <button
                    type="button"
                    onClick={() => setShowSelfClient((o) => !o)}
                    className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
                  >
                    {showSelfClient ? "Hide" : "Use a Self Client instead"}
                  </button>
                </>
              )}

              {(!oauthAvailable || showSelfClient) && (
              <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium">Connect with a Self Client</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    In Zoho: <span className="text-foreground">api-console.zoho.in › Add Client › Self Client</span>.
                    Generate a grant token with scopes{" "}
                    <code className="text-foreground text-[11px]">ZohoCRM.modules.ALL, ZohoCRM.settings.ALL, ZohoCRM.users.ALL</code>,
                    then paste the three values below.
                  </p>
                </div>

                <div className="grid gap-3">
                  <div className="grid gap-1.5">
                    <Label className="text-xs text-muted-foreground">Client ID</Label>
                    <Input value={selfClient.clientId}
                      onChange={(e) => setSelfClient((s) => ({ ...s, clientId: e.target.value }))}
                      placeholder="1000.XXXXXXXX" className="h-9 font-mono text-xs" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label className="text-xs text-muted-foreground">Client Secret</Label>
                    <Input type="password" value={selfClient.clientSecret}
                      onChange={(e) => setSelfClient((s) => ({ ...s, clientSecret: e.target.value }))}
                      placeholder="••••••••" className="h-9 font-mono text-xs" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label className="text-xs text-muted-foreground">Grant token</Label>
                    <Input value={selfClient.grantToken}
                      onChange={(e) => setSelfClient((s) => ({ ...s, grantToken: e.target.value }))}
                      placeholder="1000.XXXXXXXX" className="h-9 font-mono text-xs" />
                    <p className="text-[11px] text-muted-foreground">
                      Single-use and expires fast — paste it right after generating.
                    </p>
                  </div>
                  <div className="grid gap-1.5">
                    <Label className="text-xs text-muted-foreground">Data centre</Label>
                    <Select value={selfClient.region}
                      onValueChange={(v) => setSelfClient((s) => ({ ...s, region: v }))}>
                      <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="in">India (.in)</SelectItem>
                        <SelectItem value="com">US (.com)</SelectItem>
                        <SelectItem value="eu">Europe (.eu)</SelectItem>
                        <SelectItem value="au">Australia (.com.au)</SelectItem>
                        <SelectItem value="jp">Japan (.jp)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <Button onClick={connectSelfClient} disabled={savingSelfClient} className="w-full">
                  {savingSelfClient && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Connect Zoho CRM
                </Button>
              </div>
              )}
            </div>
          )}

          {connectionStatus === 'connected' && (
            <div className="text-success">
              Successfully connected to Zoho CRM
            </div>
          )}
        </div>
        {connectionStatus === 'connected' && (
          <div className="flex gap-4 mt-4">
            <Link href="/dashboard/integrations/zoho/leads">
              <Button variant="outline">View Leads</Button>
            </Link>
            <Button variant="destructive" onClick={disconnectZoho} disabled={isConnecting}>
              Disconnect
            </Button>
          </div>
        )}
        {connectionStatus && <SchemaMapping />}
      </CardContent>
    </Card>
  );
};

export default ZohoIntegration; 