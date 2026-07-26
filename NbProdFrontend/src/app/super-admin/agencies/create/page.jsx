"use client"
import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"
import api from "@/app/allutils/lib/api"
import { ArrowLeft, Upload, X } from "lucide-react"

export default function CreateAgencyPage() {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [logoPreview, setLogoPreview] = useState(null)
  const [logoFile, setLogoFile] = useState(null)

  const { register, handleSubmit, formState: { errors }, setValue, watch } = useForm({
    defaultValues: {
      domainType: "default", // "default" or "custom"
      primaryColor: "#3B82F6",
      secondaryColor: "#1E40AF",
      timezone: "UTC",
      dateFormat: "MM/DD/YYYY",
      timeFormat: "12-hour",
      currency: "USD",
      language: "en",
      showTotalCost: true,
      showAvgPricePerCall: true,
      credits: 0,
      maxUsers: 10,
      maxLeads: 1000,
    }
  })

  const primaryColor = watch("primaryColor")
  const secondaryColor = watch("secondaryColor")
  const domainType = watch("domainType")

  // Update domain field when domain type changes
  useEffect(() => {
    if (domainType === "default") {
      // Use the main platform domain for default
      setValue("domain", "agency.bolcho.ai")
    } else if (domainType === "custom") {
      setValue("domain", "")
    }
  }, [domainType, setValue])

  const handleLogoUpload = async (e) => {
    const file = e.target.files[0]
    if (!file) return

    // Validate file type
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file")
      return
    }

    // Validate file size (5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size must be less than 5MB")
      return
    }

    setLogoFile(file)
    
    // Create preview
    const reader = new FileReader()
    reader.onloadend = () => {
      setLogoPreview(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const uploadLogoToS3 = async () => {
    if (!logoFile) return null

    try {
      const formData = new FormData()
      formData.append("logo", logoFile)

      // Don't set Content-Type - axios will set it automatically with boundary for FormData
      const response = await api.post("/super-admin/upload-logo", formData)

      return response.data.logoUrl
    } catch (error) {
      const errorMessage = error.response?.data?.message || error.message || "Failed to upload logo"
      toast.error(errorMessage)
      throw error
    }
  }

  const onSubmit = async (data) => {
    setIsSubmitting(true)

    try {
      // Upload logo first if provided
      let logoUrl = null
      if (logoFile) {
        logoUrl = await uploadLogoToS3()
      }

      // Create workspace
      const agencyData = {
        name: data.name,
        email: data.email,
        domain: data.domain,
        domainType: data.domainType, // "default" or "custom"
        bolchoToken: data.bolchoToken,
        costFactor: parseFloat(data.costFactor) || 18.7,
        credits: parseInt(data.credits) || 0,
        maxUsers: parseInt(data.maxUsers) || 10,
        maxLeads: parseInt(data.maxLeads) || 1000,
        primaryColor: data.primaryColor,
        secondaryColor: data.secondaryColor,
        footerText: data.footerText || null,
        logoUrl: logoUrl,
        timezone: data.timezone,
        dateFormat: data.dateFormat,
        timeFormat: data.timeFormat,
        currency: data.currency,
        language: data.language,
        showTotalCost: data.showTotalCost !== undefined ? data.showTotalCost : true,
        showAvgPricePerCall: data.showAvgPricePerCall !== undefined ? data.showAvgPricePerCall : true,
        // Owner credentials
        ownerEmail: data.ownerEmail,
        ownerPassword: data.ownerPassword,
        ownerFirstName: data.ownerFirstName,
        ownerLastName: data.ownerLastName || "",
        ownerCompanyName: data.ownerCompanyName || data.name,
      }

      const response = await api.post("/super-admin/agencies", agencyData)

      toast.success("Workspace created successfully!")
      router.push(`/super-admin/agencies/${response.data.agency.id}`)
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to create workspace")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="container mx-auto p-6 max-w-4xl">
      <Button
        variant="ghost"
        onClick={() => router.back()}
        className="mb-4"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back
      </Button>

      <Card>
        <CardHeader>
          <CardTitle>Create New Workspace</CardTitle>
          <CardDescription>
            Set up a new workspace with branding, domain, and owner credentials
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <Tabs defaultValue="basic" className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="basic">Basic Info</TabsTrigger>
                <TabsTrigger value="branding">Branding</TabsTrigger>
                <TabsTrigger value="owner">Owner Credentials</TabsTrigger>
              </TabsList>

              {/* Basic Info Tab */}
              <TabsContent value="basic" className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="name">Workspace Name *</Label>
                    <Input
                      id="name"
                      {...register("name", { required: "Workspace name is required" })}
                      placeholder="Acme Corporation"
                    />
                    {errors.name && (
                      <p className="text-sm text-destructive">{errors.name.message}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">Workspace Email *</Label>
                    <Input
                      id="email"
                      type="email"
                      {...register("email", { 
                        required: "Email is required",
                        pattern: {
                          value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                          message: "Invalid email address"
                        }
                      })}
                      placeholder="contact@acme.com"
                    />
                    {errors.email && (
                      <p className="text-sm text-destructive">{errors.email.message}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Domain Type *</Label>
                  <div className="flex gap-4">
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        id="domainType-default"
                        value="default"
                        {...register("domainType")}
                        className="h-4 w-4"
                      />
                      <Label htmlFor="domainType-default" className="font-normal cursor-pointer">
                        Use Default Domain (agency.bolcho.ai)
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        id="domainType-custom"
                        value="custom"
                        {...register("domainType")}
                        className="h-4 w-4"
                      />
                      <Label htmlFor="domainType-custom" className="font-normal cursor-pointer">
                        Custom Domain
                      </Label>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="domain">Domain *</Label>
                  <Input
                    id="domain"
                    {...register("domain", { 
                      required: "Domain is required",
                      validate: (value) => {
                        if (domainType === "default" && value !== "agency.bolcho.ai") {
                          return "Default domain must be agency.bolcho.ai"
                        }
                        return true
                      }
                    })}
                    placeholder={domainType === "default" ? "agency.bolcho.ai" : "crm.acme.com"}
                    disabled={domainType === "default"}
                    className={domainType === "default" ? "bg-muted" : ""}
                  />
                  {errors.domain && (
                    <p className="text-sm text-destructive">{errors.domain.message}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {domainType === "default" 
                      ? "This workspace will use the main platform domain (agency.bolcho.ai) with platform branding"
                      : "The custom domain where this workspace will access their CRM"
                    }
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bolchoToken">API Key *</Label>
                  <Input
                    id="bolchoToken"
                    type="text"
                    {...register("bolchoToken", { required: "API key is required" })}
                    placeholder="vak_live_..."
                  />
                  {errors.bolchoToken && (
                    <p className="text-sm text-destructive">{errors.bolchoToken.message}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    The API key for this workspace's calls
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="costFactor">Rate per minute *</Label>
                  <Input
                    id="costFactor"
                    type="number"
                    step="0.1"
                    {...register("costFactor", { 
                      required: "Rate per minute is required",
                      min: { value: 0, message: "Rate per minute must be greater than or equal to 0" }
                    })}
                    placeholder="18.7"
                  />
                  {errors.costFactor && (
                    <p className="text-sm text-destructive">{errors.costFactor.message}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    The cost per minute for calls. The workspace owner will use this rate (fixed).
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="credits">Initial Credits</Label>
                    <Input
                      id="credits"
                      type="number"
                      {...register("credits", { min: 0 })}
                      placeholder="0"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="maxUsers">Max Users</Label>
                    <Input
                      id="maxUsers"
                      type="number"
                      {...register("maxUsers", { min: 1 })}
                      placeholder="10"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="maxLeads">Max Leads</Label>
                    <Input
                      id="maxLeads"
                      type="number"
                      {...register("maxLeads", { min: 1 })}
                      placeholder="1000"
                    />
                  </div>
                </div>
              </TabsContent>

              {/* Branding Tab */}
              <TabsContent value="branding" className="space-y-4">
                <div className="space-y-2">
                  <Label>Logo</Label>
                  <div className="flex items-center gap-4">
                    {logoPreview ? (
                      <div className="relative">
                        <img
                          src={logoPreview}
                          alt="Logo preview"
                          className="h-20 w-20 object-contain border rounded"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute -top-2 -right-2 h-6 w-6 rounded-full"
                          onClick={() => {
                            setLogoPreview(null)
                            setLogoFile(null)
                          }}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <div className="h-20 w-20 border-2 border-dashed rounded flex items-center justify-center">
                        <Upload className="h-6 w-6 text-muted-foreground" />
                      </div>
                    )}
                    <div>
                      <Input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                        id="logo-upload"
                      />
                      <Label htmlFor="logo-upload">
                        <Button type="button" variant="outline" asChild>
                          <span>Upload Logo</span>
                        </Button>
                      </Label>
                      <p className="text-xs text-muted-foreground mt-1">
                        PNG, JPG up to 5MB
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="primaryColor">Primary Color</Label>
                    <div className="flex gap-2">
                      <Input
                        id="primaryColor"
                        type="color"
                        {...register("primaryColor")}
                        className="w-20 h-10"
                      />
                      <Input
                        {...register("primaryColor")}
                        placeholder="#3B82F6"
                        className="flex-1"
                      />
                    </div>
                    <div
                      className="h-10 rounded-md border border-border"
                      style={{ backgroundColor: primaryColor }}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="secondaryColor">Secondary Color</Label>
                    <div className="flex gap-2">
                      <Input
                        id="secondaryColor"
                        type="color"
                        {...register("secondaryColor")}
                        className="w-20 h-10"
                      />
                      <Input
                        {...register("secondaryColor")}
                        placeholder="#1E40AF"
                        className="flex-1"
                      />
                    </div>
                    <div
                      className="h-10 rounded-md border border-border"
                      style={{ backgroundColor: secondaryColor }}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="footerText">Footer Text</Label>
                  <Textarea
                    id="footerText"
                    {...register("footerText")}
                    placeholder="Powered by Acme Corporation"
                    rows={2}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="timezone">Timezone</Label>
                    <select
                      id="timezone"
                      {...register("timezone")}
                      className="w-full px-3 py-2 border rounded-md"
                    >
                      <option value="UTC">UTC</option>
                      <option value="America/New_York">EST</option>
                      <option value="America/Chicago">CST</option>
                      <option value="America/Denver">MST</option>
                      <option value="America/Los_Angeles">PST</option>
                      <option value="Europe/London">GMT</option>
                      <option value="Asia/Kolkata">IST</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="dateFormat">Date Format</Label>
                    <select
                      id="dateFormat"
                      {...register("dateFormat")}
                      className="w-full px-3 py-2 border rounded-md"
                    >
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="timeFormat">Time Format</Label>
                    <select
                      id="timeFormat"
                      {...register("timeFormat")}
                      className="w-full px-3 py-2 border rounded-md"
                    >
                      <option value="12-hour">12-hour (AM/PM)</option>
                      <option value="24-hour">24-hour</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="currency">Currency</Label>
                    <select
                      id="currency"
                      {...register("currency")}
                      className="w-full px-3 py-2 border rounded-md"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="INR">INR (₹)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="language">Language</Label>
                  <select
                    id="language"
                    {...register("language")}
                    className="w-full px-3 py-2 border rounded-md"
                  >
                    <option value="en">English</option>
                    <option value="es">Spanish</option>
                    <option value="fr">French</option>
                    <option value="de">German</option>
                  </select>
                </div>

                <div className="border-t pt-4 mt-4">
                  <h3 className="text-lg font-semibold mb-4">Cost Display Settings</h3>
                  <p className="text-sm text-muted-foreground mb-4">
                    Control which cost-related metrics are shown in the dashboard. Useful for monthly service plans where per-call costs are not relevant.
                  </p>
                  <div className="space-y-3">
                    <div className="flex items-center space-x-2">
                      <input
                        type="checkbox"
                        id="showTotalCost"
                        {...register("showTotalCost")}
                        className="h-4 w-4"
                        defaultChecked={true}
                      />
                      <Label htmlFor="showTotalCost" className="font-normal cursor-pointer">
                        Show Total Cost in dashboard
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="checkbox"
                        id="showAvgPricePerCall"
                        {...register("showAvgPricePerCall")}
                        className="h-4 w-4"
                        defaultChecked={true}
                      />
                      <Label htmlFor="showAvgPricePerCall" className="font-normal cursor-pointer">
                        Show Average Price/Call in dashboard
                      </Label>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* Owner Credentials Tab */}
              <TabsContent value="owner" className="space-y-4">
                <div className="bg-muted p-4 rounded-lg">
                  <p className="text-sm text-muted-foreground">
                    This will create the workspace owner account. The owner will be able to
                    manage their workspace and create additional users.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="ownerEmail">Owner Email *</Label>
                    <Input
                      id="ownerEmail"
                      type="email"
                      {...register("ownerEmail", { 
                        required: "Owner email is required",
                        pattern: {
                          value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                          message: "Invalid email address"
                        }
                      })}
                      placeholder="owner@acme.com"
                    />
                    {errors.ownerEmail && (
                      <p className="text-sm text-destructive">{errors.ownerEmail.message}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ownerPassword">Owner Password *</Label>
                    <Input
                      id="ownerPassword"
                      type="password"
                      {...register("ownerPassword", { 
                        required: "Password is required",
                        minLength: {
                          value: 6,
                          message: "Password must be at least 6 characters"
                        }
                      })}
                      placeholder="••••••••"
                    />
                    {errors.ownerPassword && (
                      <p className="text-sm text-destructive">{errors.ownerPassword.message}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="ownerFirstName">First Name *</Label>
                    <Input
                      id="ownerFirstName"
                      {...register("ownerFirstName", { required: "First name is required" })}
                      placeholder="John"
                    />
                    {errors.ownerFirstName && (
                      <p className="text-sm text-destructive">{errors.ownerFirstName.message}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ownerLastName">Last Name</Label>
                    <Input
                      id="ownerLastName"
                      {...register("ownerLastName")}
                      placeholder="Doe"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="ownerCompanyName">Company Name</Label>
                  <Input
                    id="ownerCompanyName"
                    {...register("ownerCompanyName")}
                    placeholder="Acme Corporation"
                  />
                  <p className="text-xs text-muted-foreground">
                    Leave empty to use the workspace name
                  </p>
                </div>
              </TabsContent>
            </Tabs>

            <div className="flex justify-end gap-4 pt-4 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.back()}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Creating..." : "Create Workspace"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

