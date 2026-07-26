"use client"

import { useState, useEffect } from "react"
import { useApi } from "@/app/allutils/hooks/useApi"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { toast } from "sonner"
import { Settings, FileText, Layers } from "lucide-react"
import { OutcomeEditor } from "@/components/outcome-editor"
import { FieldSchemaEditor } from "@/components/field-schema-editor"

function SchemasSkeleton() {
  return (
    <div className="p-6 space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-96" />
      </div>
      <Skeleton className="h-10 w-72 rounded-xl" />
      <div className="space-y-3">
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
    </div>
  )
}

export default function DefaultSchemasPage() {
  const api = useApi()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [outcomeSchema, setOutcomeSchema] = useState(null)
  const [leadSchema, setLeadSchema] = useState(null)

  useEffect(() => { loadSchemas() }, [])

  const loadSchemas = async () => {
    try {
      setLoading(true)
      const [outcomesRes, fieldsRes] = await Promise.all([
        api.get("/super-admin/default-schemas/outcomes"),
        api.get("/super-admin/default-schemas/lead-fields"),
      ])
      const outcomesData = outcomesRes?.data || outcomesRes
      const fieldsData = fieldsRes?.data || fieldsRes
      if (outcomesData?.success) setOutcomeSchema(outcomesData.data || outcomesData)
      if (fieldsData?.success) setLeadSchema(fieldsData.data || fieldsData)
    } catch (error) {
      console.error("Error loading schemas:", error)
      toast.error("Failed to load default schemas")
    } finally {
      setLoading(false)
    }
  }

  const handleSaveOutcomes = async (outcomes) => {
    try {
      setSaving(true)
      const res = await api.put("/super-admin/default-schemas/outcomes", { outcomes })
      const data = res?.data || res
      if (data?.success) {
        setOutcomeSchema(data.data || data)
        toast.success("Default outcome schema updated")
      } else throw new Error(data?.message || "Failed to save outcomes")
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || "Failed to save outcome schema")
    } finally {
      setSaving(false)
    }
  }

  const handleSaveFields = async (fieldConfigurations) => {
    try {
      setSaving(true)
      const res = await api.put("/super-admin/default-schemas/lead-fields", { fieldConfigurations })
      const data = res?.data || res
      if (data?.success) {
        setLeadSchema(data.data || data)
        toast.success("Default lead schema updated")
      } else throw new Error(data?.message || "Failed to save fields")
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || "Failed to save lead schema")
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <SchemasSkeleton />

  return (
    <div className="p-6 space-y-6">

      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 bg-muted">
          <Settings className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Default Schemas</h1>
          <p className="text-sm text-muted-foreground">
            Configure default lead field and outcome schemas for all categories.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="outcomes" className="space-y-5">
        <TabsList>
          <TabsTrigger value="outcomes" className="gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            Outcome Schema
          </TabsTrigger>
          <TabsTrigger value="fields" className="gap-1.5">
            <Layers className="h-3.5 w-3.5" />
            Lead Field Schema
          </TabsTrigger>
        </TabsList>

        <TabsContent value="outcomes">
          <div className="rounded-xl border border-border bg-card">
            <div className="px-5 py-4 border-b border-border/50">
              <p className="text-sm font-semibold text-foreground">Outcome Schema</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Define default call outcomes for all categories unless customized at the category level.
              </p>
            </div>
            <div className="p-5">
              {outcomeSchema && (
                <OutcomeEditor
                  outcomes={outcomeSchema.outcomes || []}
                  onSave={handleSaveOutcomes}
                  saving={saving}
                />
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="fields">
          <div className="rounded-xl border border-border bg-card">
            <div className="px-5 py-4 border-b border-border/50">
              <p className="text-sm font-semibold text-foreground">Lead Field Schema</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Define default lead fields for all categories unless customized at the category level.
              </p>
            </div>
            <div className="p-5">
              {leadSchema && (
                <FieldSchemaEditor
                  fieldConfigurations={leadSchema.fieldConfigurations || []}
                  onSave={handleSaveFields}
                  saving={saving}
                />
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>

    </div>
  )
}
