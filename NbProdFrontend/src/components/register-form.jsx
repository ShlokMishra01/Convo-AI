"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Callout } from "@/components/ui/settings-section"
import {
  Mail, Lock, User, Building2, Eye, EyeOff, ArrowRight, Loader2, AlertTriangle,
} from "lucide-react"
import { useRegister, useLogin } from "@/app/allutils/services/authService"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

export function RegisterForm() {
  const router = useRouter()
  const register = useRegister()
  const login = useLogin()

  const [form, setForm] = useState({
    firstName: "", lastName: "", companyName: "", email: "", password: "",
  })
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState("")

  const set = (key) => (e) => {
    setForm((p) => ({ ...p, [key]: e.target.value }))
    if (errors[key]) setErrors((p) => ({ ...p, [key]: undefined }))
  }

  // Mirrors the server's checks so the user is told before a round trip.
  const validate = () => {
    const next = {}
    if (!form.firstName.trim()) next.firstName = "Enter your first name"
    if (!form.companyName.trim()) next.companyName = "Enter your company name"
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) next.email = "Enter a valid email address"
    if (form.password.length < 8) next.password = "Use at least 8 characters"
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const pending = register.isPending || login.isPending

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError("")
    if (!validate()) return

    try {
      const registration = await register.mutateAsync({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        companyName: form.companyName.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
      })

      // Sign in with the credentials just created so the user lands inside their
      // new workspace rather than on a second form.
      await login.mutateAsync({
        email: form.email.trim().toLowerCase(),
        password: form.password,
      })

      if (registration?.verificationSent === false) {
        toast.warning("Workspace created and signed in, but the verification email was not sent. Configure SMTP in the backend .env to enable email delivery.")
      } else {
        toast.success("Workspace created — welcome")
      }
      router.push("/dashboard")
    } catch (err) {
      const message =
        err?.message || err?.response?.data?.message || "Could not create your workspace"
      setFormError(message)
    }
  }

  return (
    <div className="w-full">
      <div className="mb-8">
        <h1 className="text-2xl md:text-3xl font-bold text-foreground mb-2">
          Create your workspace
        </h1>
        <p className="text-muted-foreground">
          Import a conversation, understand its context, and organize the follow-through.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="firstName" className="text-sm font-medium text-foreground">
              First name
            </Label>
            <div className="relative">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none">
                <User className="h-[18px] w-[18px] text-muted-foreground" />
              </div>
              <Input
                id="firstName" autoComplete="given-name" value={form.firstName}
                onChange={set("firstName")} placeholder="Asha"
                className={cn(
                  "h-12 pl-12 pr-4 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground",
                  errors.firstName && "border-destructive"
                )}
              />
            </div>
            {errors.firstName && <p className="text-xs text-destructive">{errors.firstName}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="lastName" className="text-sm font-medium text-foreground">
              Last name
            </Label>
            <Input
              id="lastName" autoComplete="family-name" value={form.lastName}
              onChange={set("lastName")} placeholder="Verma"
              className="h-12 px-4 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="companyName" className="text-sm font-medium text-foreground">
            Company
          </Label>
          <div className="relative">
            <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none">
              <Building2 className="h-[18px] w-[18px] text-muted-foreground" />
            </div>
            <Input
              id="companyName" autoComplete="organization" value={form.companyName}
              onChange={set("companyName")} placeholder="Acme Sales"
              className={cn(
                "h-12 pl-12 pr-4 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground",
                errors.companyName && "border-destructive"
              )}
            />
          </div>
          {errors.companyName ? (
            <p className="text-xs text-destructive">{errors.companyName}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              This names your workspace. Teammates you invite will join it.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="email" className="text-sm font-medium text-foreground">
            Work email
          </Label>
          <div className="relative">
            <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none">
              <Mail className="h-[18px] w-[18px] text-muted-foreground" />
            </div>
            <Input
              id="email" type="email" autoComplete="email" value={form.email}
              onChange={set("email")} placeholder="name@company.com"
              className={cn(
                "h-12 pl-12 pr-4 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground",
                errors.email && "border-destructive"
              )}
            />
          </div>
          {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="password" className="text-sm font-medium text-foreground">
            Password
          </Label>
          <div className="relative">
            <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none">
              <Lock className="h-[18px] w-[18px] text-muted-foreground" />
            </div>
            <Input
              id="password" type={showPassword ? "text" : "password"}
              autoComplete="new-password" value={form.password} onChange={set("password")}
              placeholder="At least 8 characters"
              className={cn(
                "h-12 pl-12 pr-12 bg-muted border-border rounded-xl text-base placeholder:text-muted-foreground",
                errors.password && "border-destructive"
              )}
            />
            <button
              type="button" onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-0 top-0 bottom-0 w-12 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            >
              {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
        </div>

        {formError && (
          <Callout tone="destructive" icon={AlertTriangle}>{formError}</Callout>
        )}

        <Button type="submit" disabled={pending} className="w-full h-12 text-base gap-2">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {pending ? "Creating your workspace…" : "Create workspace"}
          {!pending && <ArrowRight className="h-4 w-4" />}
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="text-primary font-medium hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  )
}
