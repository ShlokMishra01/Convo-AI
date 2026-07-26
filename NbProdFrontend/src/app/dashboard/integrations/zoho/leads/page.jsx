"use client";
import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from "@/components/ui/card";
import { toast } from "sonner";
import api from "@/app/allutils/lib/api";
import { Loader2, RefreshCw, Clock } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

const ZohoLeads = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [isSyncing, setIsSyncing] = useState(true);
  const [lastSynced, setLastSynced] = useState(null);

  // Fetch leads using React Query
  const { data: leads = [], isLoading, error, refetch } = useQuery({
    queryKey: ["zohoLeads"],
    queryFn: async () => {
      try {
        const response = await api.get("/zoho/leads");
        console.log("Leads response:", response.data.data);
        setIsSyncing(response.data.sync);
        return response.data.data || [];
      } catch (error) {
        toast.error(error.response?.data?.message || "Failed to fetch leads");
        throw error;
      }
    },
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchInterval: 60000, // Refetch every 60 seconds
  });

  // Memoize filtered leads
  const filteredLeads = useMemo(() => {
    if (!leads) return [];
    return leads.filter((lead) => {
      const searchString = searchTerm.toLowerCase();
      return (
        lead.firstName?.toLowerCase().includes(searchString) ||
        lead.lastName?.toLowerCase().includes(searchString) ||
        lead.email?.toLowerCase().includes(searchString) ||
        lead.phone?.includes(searchString) ||
        lead.company?.toLowerCase().includes(searchString) ||
        lead.city?.toLowerCase().includes(searchString) ||
        lead.country?.toLowerCase().includes(searchString) ||
        lead.leadSource?.toLowerCase().includes(searchString)
      );
    });
  }, [searchTerm, leads]);

  const handleImportLead = async (lead) => {
    try {
      await api.post("/api/leads", {
        firstName: lead.firstName,
        lastName: lead.lastName,
        email: lead.email,
        phone: lead.phone,
        company: lead.company,
        city: lead.city,
        country: lead.country,
        leadSource: lead.leadSource,
        source: "Zoho CRM",
      });
      toast.success("Lead imported successfully");
    } catch (error) {
      toast.error("Failed to import lead");
    }
  };

  const handleSyncToggle = async (checked) => {
    setIsSyncing(prev => !prev);
    try {
      await api.post("/zoho/sync-leads",{
          syncStatus: checked,
      });
      if (checked) {
        setLastSynced(new Date());
        toast.success("Leads synced successfully");
      }
      else {
        toast.success("Sync disabled");
      }
      refetch();
    } catch (error) {
      toast.error("Failed to sync leads");
    }
  };

  if (error) {
    return (
      <Card className="m-4">
        <CardContent className="pt-6">
          <div className="text-center text-destructive">
            <p>Error loading leads: {error.message}</p>
            <Button onClick={() => refetch()} className="mt-4">
              Retry
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="m-4">
      <CardHeader>
        <div className="flex justify-between items-center">
          <div>
            <CardTitle>Zoho CRM Leads</CardTitle>
            <CardDescription>View and import leads from Zoho CRM</CardDescription>
          </div>
          
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex justify-between items-center mb-4">
          <Input
            placeholder="Search leads..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="max-w-sm"
          />
          <div className="flex items-center gap-4">
            <div className="flex items-center space-x-2">
            </div>
            {lastSynced && (
              <div className="flex items-center text-sm text-muted-foreground">
                <Clock className="h-4 w-4 mr-1" />
                Last synced: {lastSynced.toLocaleString()}
              </div>
            )}
            <Switch
              id="sync-mode"
              checked={isSyncing}
              onCheckedChange={handleSyncToggle}
            />
            <Label htmlFor="sync-mode">Sync with Main Leads</Label>
            <Button 
              variant="ghost" 
              size="icon" 
              onClick={() => {
                refetch();
                setLastSynced(new Date());
              }} 
              disabled={isLoading}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Voice Agent</TableHead>
                <TableHead>First Name</TableHead>
                <TableHead>Last Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>City</TableHead>
                <TableHead>Country</TableHead>
                <TableHead>Lead Source</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto" />
                    <p className="mt-2">Loading leads...</p>
                  </TableCell>
                </TableRow>
              ) : filteredLeads.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10">
                    No leads found
                  </TableCell>
                </TableRow>
              ) : (
                filteredLeads.map((lead) => (
                  <TableRow key={lead.firstName}>
                    <TableCell>
                      {lead.category}
                    </TableCell>
                    <TableCell>
                      {lead.firstName}
                    </TableCell>
                    <TableCell>
                      {lead.lastName}
                    </TableCell>
                    <TableCell>{lead.phone}</TableCell>
                    <TableCell>{lead.email}</TableCell>
                    <TableCell>{lead.city}</TableCell>
                    <TableCell>{lead.country}</TableCell>
                    <TableCell>{lead.leadSource}</TableCell>
                    
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
};

export default ZohoLeads; 