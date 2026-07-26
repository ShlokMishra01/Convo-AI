"use client";

import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi } from "@/app/allutils/hooks/useApi";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

// Our lead schema fields
const ourSchema = [
  { field: "firstName", label: "First Name" },
  { field: "lastName", label: "Last Name" },
  { field: "email", label: "Email" },
  { field: "phone", label: "Phone" },
  { field: "city", label: "City" },
  { field: "country", label: "Country" },
  { field: "leadSource", label: "Lead Source" },
  { field: "category", label: "Voice Agent" }
];

const SchemaMapping = () => {
  const [mappings, setMappings] = useState({});
  const api = useApi();
  

  // Fetch Zoho schema
  const { data: zohoSchema, isLoading: isSchemaLoading, error: schemaError } = useQuery({
    queryKey: ["zohoSchema"],
    queryFn: async () => {
      try {
        const response = await api.get("/zoho/schema", {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("accessToken")}`,
          },
        });
        return response.data.schema;
      } catch (error) {
        toast.error("Failed to fetch Zoho schema");
        throw error;
      }
    },
  });

  // Fetch existing mappings
  const { data: existingMappings, isLoading: isMappingsLoading } = useQuery({
    queryKey: ["zohoMappings"],
    queryFn: async () => {
      try {
        const response = await api.get("/zoho/get-mappings", {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("accessToken")}`,
          },
        });
        return response.data.mappings;
      } catch (error) {
        toast.error("Failed to fetch existing mappings");
        return {};
      }
    },
  });

  // Initialize mappings when schema and existing mappings are loaded
  useEffect(() => {
    if (zohoSchema && existingMappings) {
      const initialMappings = {};
      ourSchema.forEach(field => {
        // Use existing mapping if available, otherwise default to "none"
        initialMappings[field.field] = existingMappings[field.field] || "none";
      });
      setMappings(initialMappings);
    }
  }, [zohoSchema, existingMappings]);

  const handleMappingChange = (ourField, zohoField) => {
    setMappings(prev => ({
      ...prev,
      [ourField]: zohoField
    }));
  };

  const handleSaveMappings = async () => {
    try {
      // Filter out 'none' values before saving
      const filteredMappings = Object.entries(mappings).reduce((acc, [key, value]) => {
        if (value !== "none") {
          acc[key] = value;
        }
        return acc;
      }, {});
      
      await api.post("/zoho/save-mappings", { mappings: filteredMappings }, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("accessToken")}`,
        },
      });
      toast.success("Schema mappings saved successfully");
    } catch (error) {
      toast.error("Failed to save schema mappings");
    }
  };

  if (schemaError) {
    return (
      <Card className="m-4">
        <CardContent className="pt-6">
          <div className="text-center text-destructive">
            <p>Error loading Zoho schema: {schemaError.message}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const isLoading = isSchemaLoading || isMappingsLoading;

  return (
    <Card className="my-4">
      <CardHeader>
        <CardTitle>Zoho CRM Schema Mapping</CardTitle>
        <CardDescription>
          Map Zoho CRM fields to your lead fields
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center items-center py-8">
            <Loader2 className="h-8 w-8 animate-spin" />
            <span className="ml-2">Loading...</span>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="font-semibold">Your Field</div>
              <div className="font-semibold">Zoho CRM Field</div>
            </div>
            {ourSchema.map((field) => (
              <div key={field.field} className="grid grid-cols-2 gap-4">
                <div>{field.label}</div>
                <Select
                  value={mappings[field.field]}
                  onValueChange={(value) => handleMappingChange(field.field, value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Zoho field" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {zohoSchema?.map((zohoField) => (
                      <SelectItem key={zohoField.apiName} value={zohoField.apiName}>
                        {zohoField.displayName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
            <div className="flex justify-end mt-6">
              <Button onClick={handleSaveMappings}>Save Mappings</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default SchemaMapping; 