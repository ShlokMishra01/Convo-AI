"use client";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import api from "@/app/allutils/lib/api";

const GoogleCallback = () => {
    const router = useRouter();

    useEffect(() => {
        const handleCallback = async () => {
            console.log('Google Callback URL:', window.location.href);
            const searchParams = new URLSearchParams(window.location.search);
            const code = searchParams.get('code');
            const error = searchParams.get('error');
            if (error) {
                toast.error(`Error connecting to Google: ${error}`);
                router.push('/dashboard/integrations');
                return;
            }
            if (!code) {
                toast.error('No authorization code received');
                router.push('/dashboard/integrations');
                return;
            }
            try {
                const response = await api.post('/communication/google/callback', { code });
                console.log('Google Callback Response:', response);
                toast.success('Successfully connected to Google');
                router.push('/dashboard/integrations');
            } catch (error) {
                toast.error('Failed to connect to Google');
                console.error('Error handling Google callback:', error);
                router.push('/dashboard/integrations');
            }
        };
        
        handleCallback();
    }, [router]);
    
    return (
        <div className="flex items-center justify-center min-h-screen">
            <div className="text-center">
                <h2 className="text-2xl font-semibold mb-4">Connecting to Google...</h2>
                <p>Please wait while we complete the connection process.</p>
            </div>
        </div>
    )
}

export default GoogleCallback;