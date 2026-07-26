"use client"
import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Search, 
  MoreVertical, 
  ChevronLeft, 
  ChevronRight,
  ArrowUpDown,
  CalendarIcon,
  Phone,
  Trash2,
  Pencil
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../../allutils/store/authStore";
import { useApi } from "@/app/allutils/hooks/useApi";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import EditLeadForm from "@/components/editleadform";
import Modal from 'react-modal';
import '../leads/leads.css';

// Helper function to format date and time
const formatDateTime = (dateString) => {
    if (!dateString) return { date: '', time: '' };
    
    try {
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return { date: '', time: '' };
        
        return {
            date: format(date, 'd/M/yyyy'),
            time: format(date, 'hh:mm a')
        };
    } catch (error) {
        return { date: '', time: '' };
    }
};

const stageToBackend = {
    "Calling Queue": "processing",
    "Qualified": "Meeting Booked",
    "Whatsapp Sent": "Whatsapp details",
    "Not Interested": "Not Interested",
    "Dormant": "Tried Reaching",
    "Junk/Dnd": "junkordnd",
    "Other": "Other"
};

const pipelineStages = [
    { name: "Calling Queue" },
    { name: "Qualified" },
    { name: "Whatsapp Sent" },
    { name: "Not Interested" },
    { name: "Junk/Dnd" },
    { name: "Other" },
    { name: "Dormant" },
];

const LeadPipeline = () => {
    const [activeStage, setActiveStage] = useState("Calling Queue");
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [filters, setFilters] = useState({
        search: '',
        leadOwner: '',
        createDate: '',
        lastActivity: ''
    });
    const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
    const [selectedLeads, setSelectedLeads] = useState([]);
    const [categoryMap, setCategoryMap] = useState({});
    const [stageCounts, setStageCounts] = useState({});
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [isLeadDeleteDialogOpen, setIsLeadDeleteDialogOpen] = useState(false);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [selectedLeadForEdit, setSelectedLeadForEdit] = useState(null);
    const [selectedLeadDetails, setSelectedLeadDetails] = useState(null);
    const [isLeadDetailsModalOpen, setIsLeadDetailsModalOpen] = useState(false);
    const [selectedSection, setSelectedSection] = useState("queueStatus");
    const [totalLeads, setTotalLeads] = useState(0);
    const { token, activeUserId, activeAgencyId } = useAuthStore();
    const api = useApi();

    const fetchLeads = async () => {
        try {
            const backendStage = stageToBackend[activeStage];
            
            // Build query parameters for pagination, sorting, and filtering
            const queryParams = new URLSearchParams({
                stage: backendStage,
                page: currentPage.toString(),
                limit: itemsPerPage.toString()
            });

            // Add search filter if provided
            if (filters.search.trim()) {
                queryParams.append('search', filters.search.trim());
            }

            // Add sorting parameters if configured
            if (sortConfig.key && sortConfig.direction) {
                queryParams.append('sortBy', sortConfig.key);
                queryParams.append('sortOrder', sortConfig.direction);
            }


            const response = await api.get(`/lead/by-pipeline?${queryParams.toString()}`);
            
            if (response.status !== 200) {
                throw new Error(response.data.message);
            }
            
            const categoryMap = response.data.categoryMap;
            const stageCounts = response.data.stageCounts;
            const totalCount = response.data.totalCount || 0;
            
            setCategoryMap(categoryMap);
            setStageCounts(stageCounts);
            setTotalLeads(totalCount);
            
            return response.data.leads || [];
        } catch (error) {
            toast.error(error.response?.data?.message || "Error fetching leads");
            return [];
        }
    };
    const router = useRouter();
    const handleRetryCall = async (lead) => {
        try {
          await api.post('/lead/retry-call', {
            leadId: lead._id,
            phoneNumber: lead.phone
          });
          toast.success("Retry call initiated successfully and will be called as per the configuration");
          refetch();
        } catch (error) {
          toast.error(error.response?.data?.message || "Error initiating retry call");
        }
    };
    
    const {
        data: leads,
        error,
        isLoading,
        refetch
    } = useQuery({
        queryKey: ["leads", activeUserId, activeAgencyId, activeStage, currentPage, itemsPerPage, filters, sortConfig],
        queryFn: fetchLeads,
        staleTime: 5 * 1000,
        refetchOnWindowFocus: false,
        refetchOnMount: true
    });

    const leadsData = leads || [];

    // Set app element for react-modal
    useEffect(() => {
        if (typeof document !== 'undefined') {
            Modal.setAppElement(document.body);
        }
    }, []);

    const handleSort = (key) => {
        let direction = 'asc';
        if (sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
        setCurrentPage(1); // Reset to first page when sorting changes
    };

    // Backend pagination calculations
    const totalPages = Math.ceil(totalLeads / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = Math.min(startIndex + itemsPerPage, totalLeads);

    const handleSelectAll = (checked) => {
        if (checked) {
            setSelectedLeads(leadsData.map(lead => lead._id));
        } else {
            setSelectedLeads([]);
        }
    };

    const handleSelectLead = (leadId) => {
        setSelectedLeads(prev => {
            if (prev.includes(leadId)) {
                return prev.filter(id => id !== leadId);
            } else {
                return [...prev, leadId];
            }
        });
    };

    const handlePageChange = (page) => {
        setCurrentPage(page);
    };

    const handleItemsPerPageChange = (value) => {
        setItemsPerPage(value);
        setCurrentPage(1);
    };

    const handleSearchChange = (value) => {
        setFilters(prev => ({ ...prev, search: value }));
        setCurrentPage(1); // Reset to first page when search changes
    };

    // Debounced search effect
    useEffect(() => {
        const timeoutId = setTimeout(() => {
            // This will trigger a refetch when filters change
        }, 500); // 500ms delay

        return () => clearTimeout(timeoutId);
    }, [filters.search]);

    const handleDelete = async () => {
        try {
            await api.delete('/lead/delete-leads', {
                data: { leadIds: selectedLeads }
            });
            setSelectedLeads([]);
            setIsDeleteDialogOpen(false);
            refetch();
            toast.success("Leads deleted successfully");
        } catch (error) {
            toast.error(error.response?.data?.message || "Error deleting leads");
        }
    };

    const handleDialogClose = () => {
        setIsDeleteDialogOpen(false);
        setSelectedLeads([]);
        setIsLeadDeleteDialogOpen(false);
        setIsLeadDetailsModalOpen(false);
        setSelectedLeadDetails(null);
        refetch();
    };

    const getLeadDetails = async (leadId) => {
        try {
            const response = await api.get(`/lead/get-leadDetails/${leadId}`);
            setSelectedLeadDetails(response.data.data);
            setIsLeadDetailsModalOpen(true);
        } catch (error) {
            console.error("Error fetching lead details:", error);
            toast.error(error.response?.data?.message || "Error fetching lead details");
        }
    };

    const closeModal = () => {
        setIsLeadDetailsModalOpen(false);
        setSelectedLeadDetails(null);
    };

    const handleSectionClick = (section) => {
        setSelectedSection(section);
    };

    const handleEditLead = async (data) => {
        try {
            const response = await api.patch(`/lead/update-lead/${selectedLeadForEdit._id}`, data);
            toast.success("Lead updated successfully");
            setIsEditDialogOpen(false);
            setSelectedLeadForEdit(null);
            refetch();
        } catch (error) {
            console.log("Error updating lead:", error);
            toast.error(error.response?.data?.message || "Error updating lead");
        }
    };

    return (
        <>
            <Card className="m-4 w-auto min-w-2/3 overflow-auto">
            <CardHeader>
                <CardTitle className="flex flex-col gap-4">
                    <div className="flex items-center justify-between">
                        <div className="text-2xl font-bold text-primary">Lead Pipeline</div>
                        <div className="flex items-center gap-1">
                            <Button
                                variant="outline"
                                size="md"
                                disabled={selectedLeads.length === 0}
                                onClick={() => setIsDeleteDialogOpen(true)}
                                className="ml-2 border-destructive/30 hover:border-destructive/50 hover:bg-destructive/10 text-destructive"
                            >
                                Delete ({selectedLeads.length})
                            </Button>
                        </div>
                    </div>

                    {/* Pipeline Stages */}
                    <div className="flex gap-1 bg-muted p-1 rounded-lg border border-border">
                        {pipelineStages.map((stage, index) => (
                            <button
                                key={index}
                                onClick={() => {
                                    setActiveStage(stage.name);
                                    setCurrentPage(1);
                                    setFilters(prev => ({ ...prev, search: '' }));
                                }}
                                className={`flex-1 flex justify-between px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                                    stage.name === activeStage
                                        ? "bg-primary text-primary-foreground shadow-sm"
                                        : "text-primary/70 hover:text-primary hover:bg-primary/5"
                                }`}
                            >
                                <span className="text-sm font-medium">
                                    {stage.name}
                                </span>
                                <span className={`text-xs font-normal ${stage.name === activeStage ? "bg-primary-foreground/20 text-primary-foreground" : "bg-accent text-muted-foreground"} px-2 py-1 rounded-md`}>
                                    {stageCounts[stage.name] || 0}
                                </span>
                            </button>

                        ))}
                    </div>

                    {/* Filters */}
                    <div className="flex gap-4">
                        <Input
                            placeholder="Search name, phone, email"
                            value={filters.search}
                            onChange={(e) => handleSearchChange(e.target.value)}
                            className="max-w-xs border-primary/20 focus:border-primary/40 focus:ring-primary"
                        />
                        {/* <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    className="w-[180px] justify-start text-left font-normal border-primary/20 hover:border-primary/40 hover:bg-primary/5"
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                                    {filters.createDate ? format(new Date(filters.createDate), "PPP") : "Create date"}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0 border-primary/20" align="start">
                                <Calendar
                                    mode="single"
                                    selected={filters.createDate ? new Date(filters.createDate) : undefined}
                                    onSelect={(date) => setFilters(prev => ({ ...prev, createDate: date ? format(date, "yyyy-MM-dd") : "" }))}
                                    initialFocus
                                    className="border-primary/20"
                                />
                            </PopoverContent>
                        </Popover>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    className="w-[180px] justify-start text-left font-normal border-primary/20 hover:border-primary/40 hover:bg-primary/5"
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                                    {filters.lastActivity ? format(new Date(filters.lastActivity), "PPP") : "Last activity date"}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0 border-primary/20" align="start">
                                <Calendar
                                    mode="single"
                                    selected={filters.lastActivity ? new Date(filters.lastActivity) : undefined}
                                    onSelect={(date) => setFilters(prev => ({ ...prev, lastActivity: date ? format(date, "yyyy-MM-dd") : "" }))}
                                    initialFocus
                                    className="border-primary/20"
                                />
                            </PopoverContent>
                        </Popover> */}
                    </div>
                </CardTitle>
            </CardHeader>
            <CardContent className="overflow-y-auto overflow-x-auto min-w-screen max-h-[600px]">
                {isLoading ? (
                    <div className="p-8 text-center text-muted-foreground text-lg">Loading leads...</div>
                ) : error ? (
                    <div className="p-8 text-center text-destructive text-lg">Error loading leads</div>
                ) : leadsData.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16">
                        <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center mb-4">
                            <svg className="w-10 h-10 text-muted-foreground" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
                            </svg>
                        </div>
                        <h3 className="text-xl font-medium text-foreground mb-2">
                            No leads in {activeStage.toLowerCase()}
                        </h3>
                        <p className="text-muted-foreground text-center max-w-md">
                            Leads will appear here once they enter this stage
                        </p>
                    </div>
                ) : (
                    <Table>
                        <TableHeader>
                                                            <TableRow className="hover:bg-accent">
                                <TableHead className="w-[50px] text-primary/90 font-semibold">
                                    <Checkbox
                                        checked={leadsData.length > 0 && selectedLeads.length === leadsData.length}
                                        onCheckedChange={handleSelectAll}
                                        className="border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                                    />
                                </TableHead>
                                <TableHead 
                                    className="text-primary/90 font-semibold cursor-pointer min-w-[120px] whitespace-nowrap"
                                >
                                    <div className="flex items-center gap-1">
                                        <span>Name</span>
                                        
                                    </div>
                                </TableHead>
                                <TableHead 
                                    className="text-primary/90 font-semibold cursor-pointer min-w-[120px] whitespace-nowrap"
                                    
                                >
                                    <div className="flex items-center gap-1">
                                        <span>Email</span>
                                        
                                    </div>
                                </TableHead>
                                <TableHead className="text-primary/90 font-semibold">PHONE NUMBER</TableHead>
                                <TableHead className="text-primary/90 font-semibold">LEAD SOURCE</TableHead>
                                <TableHead 
                                    className="text-primary/90 font-semibold cursor-pointer min-w-[120px] whitespace-nowrap"
                                    onClick={() => handleSort('createdAt')}
                                >
                                    <div className="flex items-center gap-1">
                                        <span>Created At</span>
                                        <ArrowUpDown className="h-4 w-4 text-primary" />
                                        {sortConfig.key === 'createdAt' && (
                                            <span className="ml-1">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>
                                        )}
                                    </div>
                                </TableHead>
                                <TableHead 
                                    className="text-primary/90 font-semibold cursor-pointer min-w-[120px] whitespace-nowrap"
                                    onClick={() => handleSort('updatedAt')}
                                >
                                    <div className="flex items-center gap-1">
                                        <span>Updated At</span>
                                        <ArrowUpDown className="h-4 w-4 text-primary" />
                                        {sortConfig.key === 'updatedAt' && (
                                            <span className="ml-1">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>
                                        )}
                                    </div>
                                </TableHead>
                                <TableHead 
                                    className="text-primary/90 font-semibold min-w-[100px] whitespace-nowrap"
                                >
                                    <div className="flex items-center gap-1">
                                        <span>Attempts</span>
                                    </div>
                                </TableHead>
                                <TableHead className="text-primary/90 font-semibold">ACTIONS</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {leadsData.map((lead) => (
                                <TableRow 
                                    key={lead._id} 
                                    className="cursor-pointer capitalize hover:bg-accent transition-colors border-border"
                                    onClick={() => getLeadDetails(lead._id)}
                                >
                                    <TableCell onClick={(e) => e.stopPropagation()}>
                                        <Checkbox
                                            checked={selectedLeads.includes(lead._id)}
                                            onCheckedChange={() => handleSelectLead(lead._id)}
                                            className="border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                                        />
                                    </TableCell>
                                    <TableCell className="overflow-ellipsis max-w-[180px] whitespace-nowrap">
                                        <div className="flex items-center gap-3 overflow-ellipsis">
                                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-xs font-medium text-muted-foreground">
                                                {lead?.firstName?.charAt(0)}{lead?.lastName?.charAt(0)}
                                            </div>
                                            <div className="flex flex-col gap-1">
                                                <div className="font-medium text-foreground max-w-[155px] truncate overflow-hidden whitespace-nowrap">
                                                    {lead.firstName} {lead.lastName}
                                                </div>
                                                <div className="text-sm text-muted-foreground overflow-ellipsis max-w-[145px] truncate overflow-hidden whitespace-nowrap">
                                                    {categoryMap[lead.category] || 'Unknown voice agent'}
                                                </div>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="font-medium max-w-[150px] truncate overflow-hidden whitespace-nowrap">
                                        <span className="text-foreground max-w-28 truncate normal-case">
                                            {lead.email}
                                        </span>
                                    </TableCell>
                                    <TableCell className="font-medium max-w-[160px] truncate overflow-hidden whitespace-nowrap">
                                        <span className="text-foreground normal-case">{lead.phone}</span>
                                    </TableCell>
                                    <TableCell>
                                        <Badge variant="secondary" className="bg-muted text-muted-foreground">
                                            {lead.leadSource}
                                        </Badge>
                                    </TableCell>
                                    <TableCell className="font-medium text-foreground">
                                        {lead.creationTime ? new Date(lead.creationTime).toLocaleString() : new Date(lead.createdAt).toLocaleString()}
                                    </TableCell>
                                    <TableCell className="font-medium text-foreground">
                                        {lead.lastAttemptTime ? new Date(lead.lastAttemptTime).toLocaleString() : 'N/A'}
                                    </TableCell>
                                    <TableCell className="font-medium text-foreground">
                                        {lead.totalAttempts}
                                    </TableCell>
                                    <TableCell onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                    }}>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" className="h-8 w-8 p-0" onClick={(e) => e.stopPropagation()}>
                                                    <MoreVertical className="h-4 w-4 text-primary" />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent className="cursor-pointer bg-background/95 border-primary/20 backdrop-blur-sm" align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
                                            <DropdownMenuItem 
                          onSelect={(e) => {
                            setTimeout(() => {
                              setSelectedLeadForEdit(lead);
                              setIsEditDialogOpen(true);
                            }, 100); 
                          }}
                          className="text-primary hover:bg-primary/5 cursor-pointer"
                        >
                          <Pencil className="mr-2 h-4 w-4" />
                          Edit
                                               </DropdownMenuItem>
                                                <DropdownMenuItem 
                                                    disabled={lead.leadStage === 'Qualified' || lead.leadStage === 'Whatsapp Sent'}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleRetryCall(lead);
                                                    }}
                                                    className="text-success hover:bg-success/10 cursor-pointer"
                                                    >
                                                    <Phone className="mr-2 h-4 w-4" />
                                                    Retry Again
                                                </DropdownMenuItem>
                                                <DropdownMenuItem 
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setSelectedLeads([lead._id]);
                            setIsLeadDeleteDialogOpen(true);
                          }}
                          className="text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="mr-2 h-4 w-4 text-destructive" />
                          Delete
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}

                {/* Pagination Controls */}
                {leadsData.length > 0 && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-border">
                        <div className="flex items-center gap-4">
                            <div className="flex items-center gap-2">
                                <span className="text-sm text-muted-foreground">Rows per page:</span>
                                <select
                                    value={itemsPerPage}
                                    onChange={(e) => handleItemsPerPageChange(Number(e.target.value))}
                                    className="border border-border rounded px-2 pr-8 py-1 text-sm bg-background"
                                >
                                    <option value={10}>10</option>
                                    <option value={25}>25</option>
                                    <option value={50}>50</option>
                                </select>
                            </div>
                            <span className="text-sm text-muted-foreground">
                                Showing {startIndex + 1} to {endIndex} of {totalLeads} results
                            </span>
                        </div>
                        
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePageChange(currentPage - 1)}
                                disabled={currentPage === 1}
                                className="border-primary/20 hover:border-primary/40 hover:bg-primary/5"
                            >
                                <ChevronLeft className="h-4 w-4" />
                                Previous
                            </Button>
                            
                            <div className="flex items-center gap-1">
                                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                    let pageNumber;
                                    if (totalPages <= 5) {
                                        pageNumber = i + 1;
                                    } else if (currentPage <= 3) {
                                        pageNumber = i + 1;
                                    } else if (currentPage >= totalPages - 2) {
                                        pageNumber = totalPages - 4 + i;
                                    } else {
                                        pageNumber = currentPage - 2 + i;
                                    }
                                    
                                    return (
                                        <Button
                                            key={pageNumber}
                                            variant={currentPage === pageNumber ? "default" : "outline"}
                                            size="sm"
                                            onClick={() => handlePageChange(pageNumber)}
                                            className={
                                                currentPage === pageNumber
                                                    ? "bg-primary text-primary-foreground"
                                                    : "border-primary/20 hover:border-primary/40 hover:bg-primary/5"
                                            }
                                        >
                                            {pageNumber}
                                        </Button>
                                    );
                                })}
                            </div>
                            
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePageChange(currentPage + 1)}
                                disabled={currentPage === totalPages}
                                className="border-primary/20 hover:border-primary/40 hover:bg-primary/5"
                            >
                                Next
                                <ChevronRight className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>

        {/* Delete Confirmation Dialog for Multiple Leads */}
        <AlertDialog 
            open={isDeleteDialogOpen} 
            onOpenChange={(open) => {
                if (!open) handleDialogClose();
            }}
        >
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This action will delete {selectedLeads.length} selected lead(s). This action cannot be undone.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel onClick={(e) => e.stopPropagation()}>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>

        {/* Delete Confirmation Dialog for Single Lead */}
        <AlertDialog 
            open={isLeadDeleteDialogOpen} 
            onOpenChange={(open) => {
                if (!open) handleDialogClose();
            }}
        >
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This action will delete this lead permanently. This action cannot be undone.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel onClick={(e) => e.stopPropagation()}>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>

        <EditLeadForm
            isOpen={isEditDialogOpen}
            onClose={() => {
                setIsEditDialogOpen(false);
                setSelectedLeadForEdit(null);
            }}
            onSubmit={handleEditLead}
            leadData={selectedLeadForEdit}
        />

        <Modal
            id="lead-detail-modal"
            isOpen={isLeadDetailsModalOpen}
            onRequestClose={closeModal}
            contentLabel="Lead Detail Modal"
            className="modal bg-background/95 text-foreground border-primary/20 backdrop-blur-sm"
            overlayClassName="overlay bg-black/50"
        >
            <div className="flex flex-col overflow-auto p-6">
                <div className="flex justify-between items-center mb-6">
                    <h1 className="text-xl font-bold text-primary">Lead Details</h1>
                    <button 
                        onClick={closeModal}
                        className="text-primary hover:text-primary/80 transition-colors text-lg font-medium"
                    >
                        Close
                    </button>
                </div>
                <div className="flex text-md gap-4 my-4 bg-background/80 border-primary/10 justify-center rounded-md">
                    <div
                        className={`m-2 p-1 px-4 cursor-pointer rounded-md transition-colors ${
                            selectedSection === "queueStatus" 
                                ? "bg-primary text-primary-foreground font-medium" 
                                : "hover:bg-primary/10 text-primary/90 font-medium"
                        }`}
                        onClick={() => handleSectionClick("queueStatus")}
                    >
                        Queue Status
                    </div>
                    <div
                        className={`m-2 p-1 px-4 cursor-pointer rounded-md transition-colors ${
                            selectedSection === "callHistory" 
                                ? "bg-primary text-primary-foreground font-medium" 
                                : "hover:bg-primary/10 text-primary/90 font-medium"
                        }`}
                        onClick={() => handleSectionClick("callHistory")}
                    >
                        Call History
                    </div>
                    <div
                        className={`m-2 p-1 px-4 cursor-pointer rounded-md transition-colors ${
                            selectedSection === "finalOutcome" 
                                ? "bg-primary text-primary-foreground font-medium" 
                                : "hover:bg-primary/10 text-primary/90 font-medium"
                        }`}
                        onClick={() => handleSectionClick("finalOutcome")}
                    >
                        Final Outcome
                    </div>
                    <div
                        className={`m-2 p-1 px-4 cursor-pointer rounded-md transition-colors ${
                            selectedSection === "bantScore" 
                                ? "bg-primary text-primary-foreground font-medium" 
                                : "hover:bg-primary/10 text-primary/90 font-medium"
                        }`}
                        onClick={() => handleSectionClick("bantScore")}
                    >
                        Bant Score
                    </div>
                </div>
                <div className="rounded-md bg-background/80 border-primary/10 p-6 overflow-auto">
                    {selectedSection === "queueStatus" && selectedLeadDetails && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-primary">Queue Status</h3>
                                    <p className="text-foreground">{selectedLeadDetails.queueStatus}</p>
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-primary">Total Attempts</h3>
                                    <p className="text-foreground">{selectedLeadDetails.totalAttempts}</p>
                                </div>
                            </div>
                        </div>
                    )}
                    {selectedSection === "callHistory" && selectedLeadDetails?.callHistory && (
                        <div className="space-y-4">
                            {selectedLeadDetails.callHistory.length > 0 ? (
                                selectedLeadDetails.callHistory.map((call, index) => (
                                    <div key={index} className="border border-primary/20 rounded-lg p-4 bg-background shadow-sm">
                                        {/* Call Overview */}
                                        <div className="grid grid-cols-2 gap-4 mb-4">
                                            <div>
                                                <h3 className="text-sm font-semibold text-primary">Call Status</h3>
                                                <p className="text-foreground">{call.status.join(', ')}</p>
                                            </div>
                                            <div>
                                                <h3 className="text-sm font-semibold text-primary">Duration</h3>
                                                <p className="text-foreground">{call.duration} seconds</p>
                                            </div>
                                            <div>
                                                <h3 className="text-sm font-semibold text-primary">Timestamp</h3>
                                                <p className="text-foreground">{new Date(call.timestamp).toLocaleString()}</p>
                                            </div>
                                            <div>
                                                <h3 className="text-sm font-semibold text-primary">Outcome</h3>
                                                <p className="text-foreground capitalize">{call.outcome?.replace(/-/g, ' ')}</p>
                                            </div>
                                        </div>

                                        {/* Call Details */}
                                        <div className="mb-4">
                                            <h3 className="text-sm font-semibold text-primary mb-2">Call Details</h3>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div>
                                                    <p className="text-sm text-muted-foreground">Meeting Booked</p>
                                                    <p className="text-foreground">{call.outcome === 'meeting-booked' ? 'Yes' : 'No'}</p>
                                                </div>
                                                {call.meeting_booked && (
                                                    <>
                                                        <div>
                                                            <p className="text-sm text-muted-foreground">Preferred Date</p>
                                                            <p className="text-foreground">{call.meeting_demo_preferred_date || 'Not specified'}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-sm text-muted-foreground">Preferred Time</p>
                                                            <p className="text-foreground">{call.meeting_demo_preferred_time || 'Not specified'}</p>
                                                        </div>
                                                    </>
                                                )}
                                                {call.call_later_time && (
                                                    <>
                                                        <div>
                                                            <p className="text-sm text-muted-foreground">Callback Time</p>
                                                            <p className="text-foreground">{call.call_late_Time || 'Not specified'}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-sm text-muted-foreground">Callback Date</p>
                                                            <p className="text-foreground">{call.call_later_date || 'Not specified'}</p>
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        </div>

                                        {/* Company Information */}
                                        {(call.company_name || call.company_size) && (
                                            <div className="mb-4">
                                                <h3 className="text-sm font-semibold text-primary mb-2">Company Information</h3>
                                                <div className="grid grid-cols-2 gap-4">
                                                    {call.company_name && (
                                                        <div>
                                                            <p className="text-sm text-muted-foreground">Company Name</p>
                                                            <p className="text-foreground">{call.company_name}</p>
                                                        </div>
                                                    )}
                                                    {call.company_size && (
                                                        <div>
                                                            <p className="text-sm text-muted-foreground">Company Size</p>
                                                            <p className="text-foreground">{call.company_size}</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* BANT Score */}
                                        {call.Bant_score && (
                                            <div className="mb-4">
                                                <h3 className="text-sm font-semibold text-primary mb-2">BANT Score</h3>
                                                <div className="grid grid-cols-2 gap-4">
                                                    <div>
                                                        <p className="text-sm text-muted-foreground">Budget</p>
                                                        <p className="text-foreground">{call.Bant_score.budget || 'N/A'}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-sm text-muted-foreground">Authority</p>
                                                        <p className="text-foreground">{call.Bant_score.authority || 'N/A'}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-sm text-muted-foreground">Need</p>
                                                        <p className="text-foreground">{call.Bant_score.need || 'N/A'}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-sm text-muted-foreground">Timing</p>
                                                        <p className="text-foreground">{call.Bant_score.timing || 'N/A'}</p>
                                                    </div>
                                                    <div className="col-span-2">
                                                        <p className="text-sm text-muted-foreground">Total BANT Score</p>
                                                        <p className="text-foreground font-medium">{call.Bant_score.total_Bant_score || 'N/A'}</p>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Additional Flags */}
                                        <div className="mb-4">
                                            <h3 className="text-sm font-semibold text-primary mb-2">Additional Information</h3>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div>
                                                    <p className="text-sm text-muted-foreground">Category Mismatch</p>
                                                    <p className="text-foreground">{call.category_mismatch ? 'Yes' : 'No'}</p>
                                                </div>
                                                <div>
                                                    <p className="text-sm text-muted-foreground">Already Purchased</p>
                                                    <p className="text-foreground">{call.already_purchased ? 'Yes' : 'No'}</p>
                                                </div>
                                                <div>
                                                    <p className="text-sm text-muted-foreground">Not Interested</p>
                                                    <p className="text-foreground">{call.not_interested ? 'Yes' : 'No'}</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Products Recommended */}
                                        {call.products_recommended && Object.values(call.products_recommended).some(Boolean) && (
                                            <div>
                                                <h3 className="text-sm font-semibold text-primary mb-2">Products Recommended</h3>
                                                <div className="space-y-2">
                                                    {Object.entries(call.products_recommended).map(([key, value]) => (
                                                        value && (
                                                            <div key={key} className="flex items-center gap-2">
                                                                <span className="text-sm text-muted-foreground">{key.replace('_', ' ').toUpperCase()}:</span>
                                                                <span className="text-foreground">{value}</span>
                                                            </div>
                                                        )
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Call Summary */}
                                        {call.callStats?.summary && (
                                            <div className="mt-4">
                                                <h3 className="text-sm font-semibold text-primary mb-2">Call Summary</h3>
                                                {(() => {
                                                    // Try to extract summary, call output, and JSON from the summary string
                                                    const summaryText = call.callStats.summary;
                                                    // Regex to match the JSON block
                                                    const jsonMatch = summaryText.match(/({[\s\S]*})/);
                                                    let summaryPart = summaryText;
                                                    let callOutput = '';
                                                    let structuredData = 'null';
                                                    if (jsonMatch) {
                                                        summaryPart = summaryText.substring(0, jsonMatch.index).trim();
                                                        // Try to extract call output (e.g., 'Call Output: ...')
                                                        const callOutputMatch = summaryPart.match(/Call Output: .*/);
                                                        if (callOutputMatch) {
                                                            callOutput = callOutputMatch[0];
                                                            summaryPart = summaryPart.replace(callOutput, '').trim();
                                                        }
                                                        try {
                                                            structuredData = JSON.parse(jsonMatch[1]);
                                                        } catch (e) {
                                                            structuredData = null;
                                                        }
                                                    }
                                                    return (
                                                        <div className="space-y-4">
                                                            {summaryPart && (
                                                                <div>
                                                                    <h4 className="text-xs font-semibold text-primary mb-1">Summary</h4>
                                                                    <p className="text-foreground whitespace-pre-line">{summaryPart}</p>
                                                                </div>
                                                            )}
                                                            {callOutput && (
                                                                <div>
                                                                    <h4 className="text-xs font-semibold text-primary mb-1">Call Output</h4>
                                                                    <p className="text-foreground">{callOutput.replace('Call Output: ', '')}</p>
                                                                </div>
                                                            )}
                                                            {structuredData && Object.keys(structuredData).length !== 0 && (
                                                                <div>
                                                                    <h4 className="text-xs font-semibold text-primary mb-1">Structured Data</h4>
                                                                    <div className="bg-muted rounded p-3 text-sm text-foreground/90">
                                                                        <div className="mb-2"><strong>Meeting Booked:</strong> {structuredData.meeting_booked ? 'Yes' : 'No'}</div>
                                                                        {structuredData.meeting_booked && (
                                                                            <>
                                                                                <div><strong>Preferred Date:</strong> {structuredData.meeting_demo_preferred_date || 'N/A'}</div>
                                                                                <div><strong>Preferred Time:</strong> {structuredData.meeting_demo_preferred_time || 'N/A'}</div>
                                                                            </>
                                                                        )}
                                                                        <div><strong>Company Name:</strong> {structuredData.company_name || 'N/A'}</div>
                                                                        <div><strong>Company Size:</strong> {structuredData.company_size || 'N/A'}</div>
                                                                        {structuredData.call_later_date && (
                                                                            <div><strong>Callback Date:</strong> {structuredData.call_later_date}</div>
                                                                        )}
                                                                        {structuredData.call_late_Time && (
                                                                            <div><strong>Callback Time:</strong> {structuredData.call_late_Time}</div>
                                                                        )}
                                                                        {structuredData.Bant_score && (
                                                                            <div className="mt-2">
                                                                                <strong>BANT Score:</strong>
                                                                                <ul className="ml-4 list-disc">
                                                                                    <li>Budget: {structuredData.Bant_score.budget}</li>
                                                                                    <li>Authority: {structuredData.Bant_score.authority}</li>
                                                                                    <li>Need: {structuredData.Bant_score.need}</li>
                                                                                    <li>Timing: {structuredData.Bant_score.timing}</li>
                                                                                    <li>Total: {structuredData.Bant_score.total_Bant_score}</li>
                                                                                </ul>
                                                                            </div>
                                                                        )}
                                                                        <div className="mt-2"><strong>Category Mismatch:</strong> {structuredData.category_mismatch ? 'Yes' : 'No'}</div>
                                                                        <div><strong>Already Purchased:</strong> {structuredData.already_purchased ? 'Yes' : 'No'}</div>
                                                                        <div><strong>Not Interested:</strong> {structuredData.not_interested ? 'Yes' : 'No'}</div>
                                                                        {structuredData.products_recommended && Object.values(structuredData.products_recommended).some(Boolean) && (
                                                                            <div className="mt-2">
                                                                                <strong>Products Recommended:</strong>
                                                                                <ul className="ml-4 list-disc">
                                                                                    {Object.entries(structuredData.products_recommended).map(([key, value]) => (
                                                                                        value && <li key={key}>{key.replace('_', ' ')}: {value}</li>
                                                                                    ))}
                                                                                </ul>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {call.callStats?.analysis &&
                                                                (
                                                                <div>
                                                                    <h4 className="text-xs font-semibold text-primary mb-1">Analysis</h4>
                                                                    <div className="bg-muted rounded p-3 text-sm text-foreground/90 space-y-4">
                                                                        {Object.entries(call.callStats.analysis).map(([key, value]) => (
                                                                            <div key={key} className="flex flex-col">
                                                                                <span className="font-semibold text-base text-primary mb-1">{key}</span>
                                                                                <span className="ml-4 text-foreground/80 text-sm">{value ?? 'N/A'}</span>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {/* If parsing fails, fallback to old rendering */}
                                                            {!structuredData && (
                                                                <div className="prose dark:prose-invert max-w-none">
                                                                    {summaryText.split('\n').map((line, i) => {
                                                                        if (line?.startsWith('**')) {
                                                                            return <h4 key={i} className="text-xs font-semibold mt-4 mb-2 text-primary">{line?.replace(/\*\*/g, '')}</h4>;
                                                                        } else if (line?.startsWith('-')) {
                                                                            return <li key={i} className="ml-4 text-foreground">{line?.replace('-', '')}</li>;
                                                                        } else if (line?.trim() === '') {
                                                                            return <br key={i} />;
                                                                        } else {
                                                                            return <p key={i} className="text-foreground">{line??''}</p>;
                                                                        }
                                                                    })}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        )}
                                    </div>
                                ))
                            ) : (
                                <p className="text-foreground">No call history available.</p>
                            )}
                        </div>
                    )}
                    {selectedSection === "finalOutcome" && selectedLeadDetails && (
                        <div className="space-y-4">
                            <div>
                                <h3 className="text-sm font-semibold text-primary">Final Outcome</h3>
                                <p className="text-foreground">{selectedLeadDetails.finalOutcome || "No final outcome recorded."}</p>
                            </div>
                            <div>
                                <h3 className="text-sm font-semibold text-primary">Final Notes</h3>
                                <p className="text-foreground">{selectedLeadDetails.finalNotes || "No final notes available."}</p>
                            </div>
                        </div>
                    )}
                    {selectedSection === "bantScore" && selectedLeadDetails && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-primary">Budget Score</h3>
                                    <p className="text-foreground">{selectedLeadDetails.bantScore?.budget ?? "N/A"}</p>
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-primary">Authority Score</h3>
                                    <p className="text-foreground">{selectedLeadDetails.bantScore?.authority ?? "N/A"}</p>
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-primary">Need Score</h3>
                                    <p className="text-foreground">{selectedLeadDetails.bantScore?.need ?? "N/A"}</p>
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-primary">Timeline Score</h3>
                                    <p className="text-foreground">{selectedLeadDetails.bantScore?.timing ?? "N/A"}</p>
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-primary">Total BANT Score</h3>
                                    <p className="text-foreground">{selectedLeadDetails.bantScore?.total_Bant_score ?? "N/A"}</p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </Modal>
        </>
    );
};

export default LeadPipeline;