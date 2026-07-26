"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import api from "@/app/allutils/lib/api";
import { toast } from "sonner";

const ZohoCallback = () => {
  const router = useRouter();

  useEffect(() => {
    const handleCallback = async () => {
      const urlParams = new URLSearchParams(window.location.search);
      const code = urlParams.get('code');
      const error = urlParams.get('error');

      if (error) {
        toast.error(`Error connecting to Zoho: ${error}`);
        router.push('/dashboard/integrations/zoho');
        return;
      }

      if (!code) {
        toast.error('No authorization code received');
        router.push('/dashboard/integrations/zoho');
        return;
      }

      try {
        await api.post('/zoho/callback', { code });
        toast.success('Successfully connected to Zoho CRM');
        router.push('/dashboard/integrations/zoho');
      } catch (error) {
        toast.error('Failed to connect to Zoho CRM');
        console.error('Error handling Zoho callback:', error);
        router.push('/dashboard/integrations/zoho');
      }
    };

    handleCallback();
  }, [router]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="text-center">
        <h2 className="text-2xl font-semibold mb-4">Connecting to Zoho CRM...</h2>
        <p>Please wait while we complete the connection process.</p>
      </div>
    </div>
  );
};

export default ZohoCallback; 