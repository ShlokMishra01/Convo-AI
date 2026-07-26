"use client"
import Link from "next/link"
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail, Lock, ArrowLeft, Eye, EyeOff, Loader2, ArrowRight, CheckCircle2 } from "lucide-react";

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useApi } from "@/app/allutils/hooks/useApi";
import { useLogin } from "@/app/allutils/services/authService";
import { loginSchema, resetPasswordSchema } from "@/app/login/schemas";
import { useBranding } from "@/contexts/BrandingContext";

export function LoginForm({ isDefault = true }) {
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetPasswordStep, setResetPasswordStep] = useState(1);
  const [isEmailRegistered, setIsEmailRegistered] = useState(true);
  const [otpError, setOtpError] = useState(null);
  const [resendOtpTimer, setResendOtpTimer] = useState(null);
  const [otpSent, setOtpSent] = useState(false);
  const [passwordMatchError, setPasswordMatchError] = useState(null);
  const [otherError, setOtherError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const api = useApi();
  const login = useLogin();
  const router = useRouter();
  const { branding } = useBranding();

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(showForgotPassword ? resetPasswordSchema : loginSchema),
  });

  const onSubmit = async (data) => {
    if (!showForgotPassword) {
      try {
        const response = await login.mutateAsync({ email: data.email, password: data.password });
        if (response) {
          const role = response.user?.role;
          if (response.user?.isSuperAdmin) {
            router.push('/super-admin/dashboard');
          } else if (role === 'partner_owner' || role === 'partner_admin') {
            // Partner staff have no workspace of their own; they pick a client first.
            router.push('/partner/clients');
          } else {
            router.push('/dashboard');
          }
        }
      } catch (error) {
        // Error handling is done in useLogin hook
      }
    } else {
      handleResetPassword(data);
    }
  };

  const handleResetPassword = async (data) => {
    if (resetPasswordStep === 1) {
      try {
        const emailValidationResponse = await api.post('/auth/check-email', { email: data.resetEmail });
        if (emailValidationResponse.status === 200) {
          await api.post('/auth/send-reset-otp', { email: data.resetEmail });
          setResetPasswordStep(2);
          setOtpSent(true);
          startResendOtpTimer();
        } else {
          setIsEmailRegistered(false);
        }
      } catch (error) {
        // Handle error
      }
    } else if (resetPasswordStep === 2) {
      try {
        const verifyOtpResponse = await api.post('/auth/verify-reset-otp', { email: data.resetEmail, otp: data.otp });
        if (verifyOtpResponse.status === 200) {
          setResetPasswordStep(3);
        } else if (verifyOtpResponse.data.status === 401) {
          setOtpError("OTP is incorrect.");
        } else if (verifyOtpResponse.data.status === 403) {
          setOtpError("OTP has expired.");
        }
      } catch (error) {
        // Handle error
      }
    } else if (resetPasswordStep === 3) {
      try {
        const resetResponse = await api.post('/auth/reset-password', { email: data.resetEmail, newPassword: data.newPassword });
        if (resetResponse.status === 200) {
          location.reload();
        }
      } catch (error) {
        // Handle error
      }
    }
  };

  const startResendOtpTimer = () => {
    let timer = 60;
    setResendOtpTimer(timer);
    const interval = setInterval(() => {
      if (timer > 0) {
        setResendOtpTimer(timer);
        timer--;
      } else {
        clearInterval(interval);
        setResendOtpTimer(null);
      }
    }, 1000);
  };

  const resetForgotPassword = () => {
    setShowForgotPassword(false);
    setResetPasswordStep(1);
    setOtpError(null);
    setIsEmailRegistered(true);
    setOtpSent(false);
  };

  // Button component with dynamic colors - solid, vibrant look
  const PrimaryButton = ({ children, disabled, type = "submit", className = "" }) => (
    <button
      type={type}
      disabled={disabled}
      className={`
        w-full h-12 px-6 rounded-xl font-semibold text-white
        flex items-center justify-center gap-2
        transition-all duration-200
        disabled:opacity-60 disabled:cursor-not-allowed
        hover:brightness-110 active:scale-[0.98]
        ${className}
      `}
      style={{
        backgroundColor: "hsl(var(--primary))",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      {children}
    </button>
  );

  return (
    <div className="w-full">
      {/* Header */}
      <div className="mb-8">
        {showForgotPassword && (
          <button
            type="button"
            onClick={resetForgotPassword}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6 group"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
            Back to login
          </button>
        )}
        
        <h1 className="text-2xl md:text-3xl font-bold text-foreground mb-2">
          {showForgotPassword ? "Reset your password" : "Sign in to your account"}
        </h1>
        <p className="text-muted-foreground">
          {showForgotPassword 
            ? resetPasswordStep === 1 
              ? "Enter your email and we'll send you a reset code"
              : resetPasswordStep === 2
                ? "Enter the 6-digit code sent to your email"
                : "Create a new secure password"
            : "Enter your credentials to access your dashboard"}
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {/* Login Form */}
        {!showForgotPassword && (
          <>
            {/* Email Field */}
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium text-foreground">
                Email address
              </Label>
              <div className="relative">
                <div className="absolute left-0 top-0 bottom-0 w-12 flex items-center justify-center pointer-events-none">
                  <Mail className="h-[18px] w-[18px] text-muted-foreground" />
                </div>
                <Input 
                  id="email" 
                  type="email" 
                  placeholder="name@company.com" 
                  className="h-12 pl-12 pr-4 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring transition-all"

                  {...register('email')} 
                />
              </div>
              {errors.email && (
                <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5">
                  <span className="w-1 h-1 rounded-full bg-destructive"></span>
                  {errors.email.message}
                </p>
              )}
            </div>

            {/* Password Field */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-sm font-medium text-foreground">
                  Password
                </Label>
                <button
                  type="button"
                  onClick={() => setShowForgotPassword(true)}
                  className="text-sm font-medium transition-colors"
                  className="text-primary"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <div className="absolute left-0 top-0 bottom-0 w-12 flex items-center justify-center pointer-events-none">
                  <Lock className="h-[18px] w-[18px] text-muted-foreground" />
                </div>
                <Input 
                  id="password" 
                  type={showPassword ? "text" : "password"} 
                  placeholder="Enter your password" 
                  className="h-12 pl-12 pr-12 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring transition-all"
                  {...register('password')} 
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-0 top-0 bottom-0 w-12 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
              {errors.password && (
                <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5">
                  <span className="w-1 h-1 rounded-full bg-destructive"></span>
                  {errors.password.message}
                </p>
              )}
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <PrimaryButton disabled={login.isPending}>
                {login.isPending ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight className="h-5 w-5" />
                  </>
                )}
              </PrimaryButton>

              <p className="text-center text-sm text-muted-foreground">
                New here?{" "}
                <Link href="/register" className="text-primary font-medium hover:underline">
                  Create a workspace
                </Link>
              </p>
            </div>
          </>
        )}

        {/* Forgot Password Flow */}
        {showForgotPassword && (
          <>
            {/* Step 1: Email */}
            {resetPasswordStep === 1 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="resetEmail" className="text-sm font-medium text-foreground">
                    Email address
                  </Label>
                  <div className="relative">
                    <div className="absolute left-0 top-0 bottom-0 w-12 flex items-center justify-center pointer-events-none">
                      <Mail className="h-[18px] w-[18px] text-muted-foreground" />
                    </div>
                    <Input 
                      id="resetEmail" 
                      type="email" 
                      placeholder="name@company.com" 
                      className="h-12 pl-12 pr-4 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring transition-all"
                      {...register('resetEmail')} 
                    />
                  </div>
                  {errors.resetEmail && (
                    <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5">
                      <span className="w-1 h-1 rounded-full bg-destructive"></span>
                      {errors.resetEmail.message}
                    </p>
                  )}
                  {!isEmailRegistered && (
                    <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5">
                      <span className="w-1 h-1 rounded-full bg-destructive"></span>
                      This email is not registered.
                    </p>
                  )}
                </div>
                <PrimaryButton>
                  Send reset code
                  <ArrowRight className="h-5 w-5" />
                </PrimaryButton>
              </div>
            )}

            {/* Step 2: OTP */}
            {resetPasswordStep === 2 && (
              <div className="space-y-5">
                {/* Success message */}
                <div 
                  className="p-4 rounded-xl flex items-start gap-3"
                  style={{ backgroundColor: "hsl(var(--muted))", border: "1px solid hsl(var(--border))" }}
                >
                  <CheckCircle2 className="h-5 w-5 mt-0.5 flex-shrink-0" className="text-primary" />
                  <div>
                    <p className="text-sm font-medium text-foreground">Code sent successfully</p>
                    <p className="text-sm text-muted-foreground">Check your email for the verification code</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="otp" className="text-sm font-medium text-foreground">
                    Verification code
                  </Label>
                  <Input 
                    id="otp" 
                    type="text" 
                    placeholder="000000" 
                    maxLength={6}
                    className="h-14 text-center text-2xl tracking-[0.4em] font-mono bg-muted border-border rounded-xl placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring transition-all"
                    {...register('otp')} 
                  />
                  {errors.otp && (
                    <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5 justify-center">
                      <span className="w-1 h-1 rounded-full bg-destructive"></span>
                      {errors.otp.message}
                    </p>
                  )}
                  {otpError && (
                    <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5 justify-center">
                      <span className="w-1 h-1 rounded-full bg-destructive"></span>
                      {otpError}
                    </p>
                  )}
                  {resendOtpTimer && (
                    <p className="text-sm text-muted-foreground mt-3 text-center">
                      Resend code in <span className="font-semibold" className="text-primary">{resendOtpTimer}s</span>
                    </p>
                  )}
                </div>
                <PrimaryButton>
                  Verify code
                  <ArrowRight className="h-5 w-5" />
                </PrimaryButton>
              </div>
            )}

            {/* Step 3: New Password */}
            {resetPasswordStep === 3 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="newPassword" className="text-sm font-medium text-foreground">
                    New password
                  </Label>
                  <div className="relative">
                    <div className="absolute left-0 top-0 bottom-0 w-12 flex items-center justify-center pointer-events-none">
                      <Lock className="h-[18px] w-[18px] text-muted-foreground" />
                    </div>
                    <Input 
                      id="newPassword" 
                      type={showNewPassword ? "text" : "password"} 
                      placeholder="Create a strong password" 
                      className="h-12 pl-12 pr-12 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring transition-all"
                      {...register('newPassword')} 
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-0 top-0 bottom-0 w-12 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showNewPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                  {errors.newPassword && (
                    <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5">
                      <span className="w-1 h-1 rounded-full bg-destructive"></span>
                      {errors.newPassword.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmNewPassword" className="text-sm font-medium text-foreground">
                    Confirm new password
                  </Label>
                  <div className="relative">
                    <div className="absolute left-0 top-0 bottom-0 w-12 flex items-center justify-center pointer-events-none">
                      <Lock className="h-[18px] w-[18px] text-muted-foreground" />
                    </div>
                    <Input 
                      id="confirmNewPassword" 
                      type={showConfirmPassword ? "text" : "password"} 
                      placeholder="Confirm your password" 
                      className="h-12 pl-12 pr-12 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring transition-all"
                      {...register('confirmNewPassword')} 
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-0 top-0 bottom-0 w-12 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showConfirmPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                  {errors.confirmNewPassword && (
                    <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5">
                      <span className="w-1 h-1 rounded-full bg-destructive"></span>
                      {errors.confirmNewPassword.message}
                    </p>
                  )}
                  {passwordMatchError && (
                    <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5">
                      <span className="w-1 h-1 rounded-full bg-destructive"></span>
                      {passwordMatchError}
                    </p>
                  )}
                  {otherError && (
                    <p className="text-sm text-destructive flex items-center gap-1.5 mt-1.5">
                      <span className="w-1 h-1 rounded-full bg-destructive"></span>
                      {otherError}
                    </p>
                  )}
                </div>

                <PrimaryButton>
                  Reset password
                  <ArrowRight className="h-5 w-5" />
                </PrimaryButton>
              </div>
            )}
          </>
        )}
      </form>

      {/*
        A trust badge claiming "enterprise-grade security" used to sit here. It
        asserted something no audit backs, on the one screen where a visitor is
        deciding whether to hand over a password — so it was doing the opposite
        of earning trust. Removed rather than reworded; if there is ever a real
        certification to point at, link to it.
      */}
    </div>
  );
}
