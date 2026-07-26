"use client";
import BillingUnavailable from "../_components/billing-unavailable";

export default function RechargePage() {
  return (
    <BillingUnavailable
      title="Add credits"
      description="Top up the credit balance for this workspace."
    />
  );
}

// Original Recharge component code preserved below (commented out):
/*
"use client";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "@/app/allutils/lib/api";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { toast } from "sonner";
import Image from "next/image";

const { Card, CardHeader, CardTitle, CardContent, CardDescription } = require("@/components/ui/card")

const Recharge = () => {
    const [selectedAmount, setSelectedAmount] = useState(5000);
    const [customAmount, setCustomAmount] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const { activeEmail, user, token } = useAuthStore();

    // Load Razorpay script
    useEffect(() => {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.async = true;
        document.body.appendChild(script);

        return () => {
            document.body.removeChild(script);
        };
    }, []);

    const fetchWallet = async () => {
        try {
            console.log(user, token)
            const response = await api.get('/payments/get-wallet', {
                headers: {
                    userEmail: activeEmail,
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });
            return response.data.credits??0;
        } catch (error) {
            toast.error(error.message);
            console.log("Error fetching wallet:", error);
            return 0;
        }
    };

    const { data: credits = 0, isLoading: walletLoading } = useQuery({
        queryKey: ['wallet'],
        queryFn: fetchWallet
    });

    const initPayment = async (data) => {
        const options = {
            key: process.env.NEXT_PUBLIC_RAZORPAY_KEY,
            amount: data.amount * 100, 
            currency: data.currency,
            description: `Wallet Recharge - ${selectedAmount} Credits`,
            order_id: data.orderId,
            handler: async (response) => {
                try {
                    console.log(response);
                    // Verify payment on backend
                    const verifyResponse = await api.post('/payments/verify-payment', {
                        razorpay_order_id: response.razorpay_order_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature,
                        amount: data.amount,
                        currency: data.currency,
                        orderId: data.orderId,
                        userEmail: activeEmail
                    }, {
                        headers: {
                            'Authorization': `Bearer ${token}`,
                            'Content-Type': 'application/json'
                        }
                    });
                    console.log("verify: ", verifyResponse);
                    if (verifyResponse.status === 200) {
                        toast.success('Payment successful! Your wallet has been recharged.');
                        // Refresh wallet data
                    } else {
                        toast.error('Payment verification failed');
                    }
                } catch (error) {
                    toast.error('Payment verification failed');
                    console.error('Payment verification error:', error);
                } finally {
                    setIsLoading(false);
                }
            },
            theme: {
                color: "#1A1A1A"
            },
        };
        
        // Use the global Razorpay object from the script
        if (window.Razorpay) {
            const rzp1 = new window.Razorpay(options);
            console.log("rzp1: ", rzp1);
            rzp1.open();
        } else {
            toast.error('Razorpay is not loaded. Please try again.');
        }
    };

    const handleRecharge = async () => {
        if (!selectedAmount || selectedAmount < 2000) {
            toast.error('Please select a valid amount (minimum ₹2000)');
            return;
        }

        setIsLoading(true);

        try {
            // Create order on backend
            const orderResponse = await api.post('/payments/create-order', {
                amount: selectedAmount,
                currency: 'INR',
                description: `Wallet recharge for ${selectedAmount} credits`,
                userEmail: activeEmail
            }, {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            if (orderResponse.status === 201) {
                toast.error(orderResponse.data.message);
                setIsLoading(false);
                return;
            }

            // Initialize payment with order data
            const response = await initPayment(orderResponse.data);
            console.log(response);
            
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to create payment order');
            setIsLoading(false);
        }
    }

    return (
        <Card className="m-6 shadow-lg rounded-xl bg-card border border-border dark:border-border">
            <CardHeader className="pb-4 border-b border-border dark:border-border">
                <CardTitle className="text-2xl font-bold flex items-center gap-2">
                    <Image src="/wallet.svg" width={24} height={24} alt="wallet" className={`w-6 h-6 dark:invert`} /> Wallet Recharge
                </CardTitle>
                <CardDescription className="text-muted-foreground">Recharge your wallet to continue making calls</CardDescription>
            </CardHeader>

            <div className="p-6">
                <div className="flex flex-col gap-6">
                    <div className="flex-1">
                        <Card className="bg-card border border-border shadow-sm">
                            <CardContent className="p-6">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <p className="text-sm font-medium text-muted-foreground">Current Balance</p>
                                        <p className="text-3xl font-bold text-foreground">
                                            {walletLoading ? '...' : credits?.toFixed(2) || '0.00'}
                                        </p>
                                        <p className="text-xs text-muted-foreground mt-1">Available credits for calls</p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    <div className="flex-1">
                        <Card className="bg-card border border-border shadow-sm">
                            <CardHeader className="pb-3">
                                <CardTitle className="text-lg font-semibold">Quick Recharge</CardTitle>
                                <CardDescription className="text-muted-foreground">Select an amount to recharge your wallet</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="grid grid-cols-2 gap-3 mb-4">
                                    {[
                                        { amount: 2000, credits: 2000, popular: false },
                                        { amount: 5000, credits: 5000, popular: true },
                                        { amount: 10000, credits: 10000, popular: false },
                                        { amount: 20000, credits: 20000, popular: false }
                                    ].map((option) => (
                                        <button
                                            key={option.amount}
                                            onClick={() => {
                                                setSelectedAmount(option.amount);
                                                setCustomAmount(option.amount.toString());
                                            }}
                                            className={`relative p-4 rounded-lg border-2 transition-all ${
                                                selectedAmount === option.amount
                                                    ? 'border-primary bg-primary/10 dark:bg-primary/20 ring-2 ring-primary/20'
                                                    : 'border-border hover:border-primary/50 bg-card'
                                            }`}
                                        >
                                            {option.popular && (
                                                <span className="absolute -top-2 -right-2 bg-primary text-primary-foreground text-xs px-2 py-1 rounded-full">
                                                    Popular
                                                </span>
                                            )}
                                            <div className="text-center">
                                                <p className="text-lg font-bold text-foreground">₹{option.amount}</p>
                                                <p className="text-sm text-muted-foreground">{option.credits} Credits</p>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                                
                                <div className="space-y-3">
                                    <div>
                                        <label className="text-sm font-medium text-foreground">Custom Amount</label>
                                        <div className="flex gap-2 mt-1">
                                            <input
                                                type="number"
                                                placeholder="Enter amount"
                                                min="2000"
                                                value={customAmount}
                                                onChange={(e) => {
                                                    setCustomAmount(e.target.value);
                                                    if (e.target.value) {
                                                        setSelectedAmount(parseInt(e.target.value));
                                                    } else {
                                                        setSelectedAmount(0);
                                                    }
                                                }}
                                                className="flex-1 px-3 py-2 border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-background text-foreground"
                                                step="10"
                                            />
                                            <button 
                                                onClick={() => {
                                                    if (customAmount) {
                                                        setSelectedAmount(parseInt(customAmount));
                                                    }
                                                }}
                                                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-md hover:bg-accent transition-colors"
                                            >
                                                Update
                                            </button>
                                        </div>
                                    </div>
                                    
                                    <div className="mt-6">
                                        <button 
                                            onClick={handleRecharge}
                                            disabled={!selectedAmount || selectedAmount < 2000 || isLoading}
                                            className="w-full py-3 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                        >
                                            {isLoading ? (
                                                <>
                                                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                                    Processing...
                                                </>
                                            ) : (
                                                `Proceed to Payment - ₹${selectedAmount.toLocaleString()}`
                                            )}
                                        </button>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>
        </Card>
    )
}
*/
