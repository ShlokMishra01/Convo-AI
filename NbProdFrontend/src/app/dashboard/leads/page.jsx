"use client";
import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import BulkActionsBar from "@/components/leads/BulkActionsBar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/app/allutils/store/authStore";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ArrowUpDown,
  Plus,
  Search,
  MoreVertical,
  Pencil,
  Ban,
  Trash2,
  Check,
  X,
  Upload,
  Download,
  Phone,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Users,
  FileX,
  Settings,
  Filter,
  Columns,
  PhoneCall,
  Sparkles,
} from "lucide-react";
import ColumnEditorDialog from "@/components/ColumnEditorDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import AddLeadForm from "@/components/addleadform";
import { getOutcomeStyle } from "@/components/ui/outcome-badge";
import EditLeadForm from "@/components/editleadform";
import ExportLeadsDialog from "@/components/ExportLeadsDialog";
import { DateTimeDisplay } from "@/components/DateTimeDisplay";
import { toast } from "sonner";
import Modal from "react-modal";
import "./leads.css";
import { format } from "date-fns";
import Papa from "papaparse";
import { useSearchParams, useRouter } from "next/navigation";
import AdvancedFilterSidebar from "@/components/AdvancedFilterSidebar";
import AdvancedFilterDialog from "@/components/AdvancedFilterDialog";
import CategoryConfigDialog from "@/components/CategoryConfigDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { SummaryStrip, SummaryFact } from "@/components/ui/settings-section";

Modal.setAppElement(document.body);

/*
 * stageCounts comes back from /lead/get-leads keyed by the backend's stage
 * names, whose casing is not guaranteed ("New" vs "new", "processing"). Looking
 * them up case-insensitively — and summing the aliases that mean the same thing
 * to a CRM user — keeps the summary honest instead of silently reading 0.
 */
const countStages = (stageCounts, aliases) => {
  if (!stageCounts) return 0;
  const lookup = {};
  Object.entries(stageCounts).forEach(([k, v]) => {
    lookup[k.toLowerCase()] = (lookup[k.toLowerCase()] || 0) + (Number(v) || 0);
  });
  return aliases.reduce((sum, a) => sum + (lookup[a.toLowerCase()] || 0), 0);
};

/**
 * Loading placeholders that match the shape of what is about to arrive — the
 * four summary facts and the table rows — so the page settles instead of
 * flashing a spinner and then reflowing.
 */
/*
 * Quiet segment row + tucked-away performance.
 *
 * The earlier version was a full card of big-number metrics that pulled the eye
 * away from the list — which is meant to be the star. So the stat card is gone.
 * What remains visible is the one genuinely useful thing here: the pipeline
 * segments, as one slim borderless row of one-click filters. The AI-performance
 * detail (contacted %, outcome %, outcome breakdown) still exists, but behind a
 * small "Performance" button — available on demand, not competing for attention.
 */
function LeadPerformanceBar({ stats, agentName, activeStage, activeOutcome, onStage, onOutcome }) {
  const { total, stages, calling, outcomes = [] } = stats;
  const pct = (n) => (total > 0 ? Math.round((n / total) * 100) : 0);

  const segments = [
    { label: "All", value: total, active: !activeStage && !activeOutcome, onClick: () => onStage(null) },
    { label: "New", value: stages.new, active: activeStage === "New", onClick: () => onStage("New") },
    { label: "In progress", value: stages.inProgress, active: activeStage === "Assigned,processing", onClick: () => onStage("Assigned,processing") },
    { label: "Completed", value: stages.completed, active: activeStage === "Completed", onClick: () => onStage("Completed") },
    { label: "Do Not Call", value: stages.dnd, active: activeStage === "DND", onClick: () => onStage("DND"), muted: true },
  ];

  return (
    <div className="flex items-center gap-1 animate-fadeInUp -mb-1">
      <div className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar">
        {segments.map((s) => (
          <button
            key={s.label}
            onClick={s.onClick}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs whitespace-nowrap transition-colors shrink-0",
              s.active
                ? "bg-foreground text-background font-semibold"
                : cn("hover:bg-muted", s.muted ? "text-muted-foreground" : "text-foreground")
            )}
          >
            {s.label}
            <span className={cn("tabular-nums text-[11px]", s.active ? "text-background/80" : "text-muted-foreground")}>
              {s.value.toLocaleString()}
            </span>
          </button>
        ))}
      </div>

      {/* Performance, on demand. A quiet ghost button, not a card. */}
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-muted-foreground shrink-0">
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Performance</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">AI performance</span>
            <span className="text-[11px] text-muted-foreground truncate max-w-[120px]">{agentName}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <PerfStat label="Contacted" value={`${pct(calling.contacted)}%`}
              sub={`${calling.contacted} of ${total} · ${calling.totalAttempts} calls`} />
            <PerfStat label="Reached outcome" value={`${pct(stages.completed)}%`}
              sub={`${stages.completed} completed`} />
          </div>

          <div className="space-y-1.5 pt-1 border-t border-border/60">
            <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Outcomes
            </span>
            {outcomes.length === 0 ? (
              <p className="text-xs text-muted-foreground">No completed calls yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {outcomes.slice(0, 6).map((o) => {
                  const on = activeOutcome === o.outcome;
                  return (
                    <button
                      key={o.outcome}
                      onClick={() => onOutcome(on ? null : o.outcome)}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] transition-colors",
                        on ? "border-foreground bg-foreground text-background"
                           : "border-border bg-muted/40 hover:bg-muted text-foreground"
                      )}
                    >
                      <span className="truncate max-w-[120px]">{o.outcome}</span>
                      <span className={cn("tabular-nums", on ? "text-background/80" : "text-muted-foreground")}>{o.count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function PerfStat({ label, value, sub }) {
  return (
    <div className="space-y-0.5">
      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{label}</span>
      <div className="text-lg font-bold tabular-nums text-foreground leading-none">{value}</div>
      <span className="text-[10px] text-muted-foreground">{sub}</span>
    </div>
  );
}

function SummaryStripSkeleton() {
  return (
    <div
      className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4"
      aria-hidden="true"
    >
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="bg-card px-4 py-3 space-y-2">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}

function TableSkeleton({ columns = 6, rows = 8 }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading leads…</span>
      {/* header band */}
      <div className="px-3 h-11 flex items-center gap-6 bg-muted border-b border-border/60">
        <Skeleton className="h-3.5 w-4 rounded" />
        {Array.from({ length: columns }).map((_, i) => (
          <Skeleton key={i} className="h-2.5 w-20" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="px-3 py-3.5 flex items-center gap-6 border-b border-hairline last:border-b-0">
          <Skeleton className="h-4 w-4 rounded" />
          {Array.from({ length: columns }).map((_, i) => (
            <Skeleton
              key={i}
              className={cn("h-3.5", i % 3 === 1 ? "w-28" : i % 3 === 2 ? "w-16" : "w-24")}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

const LeadsPage = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [selectedLeads, setSelectedLeads] = useState([]);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  // Category selection state
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [selectedListId, setSelectedListId] = useState(null); // Selected saved view/list
  const [viewFilters, setViewFilters] = useState(null); // Store filters for the selected view
  const [viewCounts, setViewCounts] = useState({}); // Cache for view lead counts
  const [isLoadingViewCounts, setIsLoadingViewCounts] = useState({}); // Track loading state for view counts
  const [isAdvancedFilterOpen, setIsAdvancedFilterOpen] = useState(false);
  const [isDeleteViewDialogOpen, setIsDeleteViewDialogOpen] = useState(false);
  const [editingView, setEditingView] = useState(null);
  const [viewToDelete, setViewToDelete] = useState(null);
  const [isAdvancedFilterDialogOpen, setIsAdvancedFilterDialogOpen] = useState(false);
  const [isCategoryConfigOpen, setIsCategoryConfigOpen] = useState(false);
  const [isDNDDialogOpen, setIsDNDDialogOpen] = useState(false);
  const [selectedLeadForDND, setSelectedLeadForDND] = useState(null);
  const [isRemoveDNDDialogOpen, setIsRemoveDNDDialogOpen] = useState(false);
  const [selectedLeadForRemoveDND, setSelectedLeadForRemoveDND] =
    useState(null);
  const [sortConfig, setSortConfig] = useState({
    key: null,
    direction: "desc",
  });
  
  // Get filter values from URL params - use this as source of truth
  const getFilterFromURL = (key) => searchParams.get(key) || "";
  
  // Helper function to get all filters from URL params
  const getFiltersFromURL = () => {
    const baseFilters = {
    search: getFilterFromURL("search"),
      firstName: getFilterFromURL("firstName"),
      lastName: getFilterFromURL("lastName"),
    city: getFilterFromURL("city"),
    mobile: getFilterFromURL("mobile"),
    email: getFilterFromURL("email"),
    dateFrom: getFilterFromURL("dateFrom"),
    dateTo: getFilterFromURL("dateTo"),
    leadStage: getFilterFromURL("leadStage"),
    finalOutcome: getFilterFromURL("finalOutcome"),
      currentStatus: getFilterFromURL("currentStatus"),
    };
    
    // Add any other params from URL as filters (for dynamic fields)
    const urlParams = new URLSearchParams(searchParams);
    urlParams.forEach((value, key) => {
      if (!baseFilters.hasOwnProperty(key) && 
          !['page', 'limit', 'category', 'sortBy', 'sortDirection', 'id'].includes(key)) {
        baseFilters[key] = value;
      }
    });
    
    return baseFilters;
  };
  
  // Input state for filters - initialize from URL params once
  const [filterInputs, setFilterInputs] = useState(() => getFiltersFromURL());

  // Active filters - read directly from URL params (source of truth)
  // We'll compute this in a useMemo to avoid infinite loops
  const activeFilters = React.useMemo(() => getFiltersFromURL(), [searchParams]);
  
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedLeadForEdit, setSelectedLeadForEdit] = useState(null);
  const [isLeadDeleteDialogOpen, setIsLeadDeleteDialogOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importStep, setImportStep] = useState(1);
  const [csvData, setCsvData] = useState([]);
  const [csvHeaders, setCsvHeaders] = useState([]);
  const [isImporting, setIsImporting] = useState(false);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [isUpdatingOutcome, setIsUpdatingOutcome] = useState(false);
  const [isColumnEditorOpen, setIsColumnEditorOpen] = useState(false);
  // columnPrefs: [{ key, visible }] ordered list saved per category to localStorage
  const [columnPrefs, setColumnPrefs] = useState(null);

  const api = useApi();
  const { user, activeUserId, activeAgencyId, role, isSuperAdmin } = useAuthStore();

  // Fetch field schema for selected category (moved earlier to be available for filter initialization)
  const { data: fieldSchemaData } = useQuery({
    queryKey: ["fieldSchema", selectedCategoryId],
    queryFn: async () => {
      if (!selectedCategoryId) return null;
      try {
        const response = await api.get(`/api/field-schema/category/${selectedCategoryId}`);
        return response.data;
      } catch (error) {
        return null;
      }
    },
    enabled: !!selectedCategoryId,
  });

  const fieldSchema = fieldSchemaData?.schema || fieldSchemaData?.fieldConfigurations || [];

  // Fetch distinct subStage values for "Current Status" filter dropdown
  const { data: subStagesData } = useQuery({
    queryKey: ["distinctSubStages", selectedCategoryId],
    queryFn: async () => {
      if (!selectedCategoryId) return null;
      try {
        const response = await api.get(`/lead/distinct-substages?category=${selectedCategoryId}`);
        return response.data;
      } catch (error) {
        return null;
      }
    },
    enabled: !!selectedCategoryId,
    staleTime: 60 * 1000, // Cache for 1 minute
  });

  const distinctSubStages = subStagesData?.subStages || [];

  // Get pagination and sort from URL params (source of truth)
  const currentPageFromURL = parseInt(searchParams.get("page")) || 1;
  const itemsPerPageFromURL = parseInt(searchParams.get("limit")) || 10;
  const sortByFromURL = searchParams.get("sortBy") || "createdAt";
  const sortDirectionFromURL = searchParams.get("sortDirection") || "desc";

  // Sync local state with URL params only when URL changes (one-way sync)
  React.useEffect(() => {
    setCurrentPage(currentPageFromURL);
    setItemsPerPage(itemsPerPageFromURL);
    setSortConfig({ key: sortByFromURL, direction: sortDirectionFromURL });
    
    // Update filter inputs from URL
    const urlFilters = getFiltersFromURL();
    const leadId = searchParams.get("id");
    if (leadId) {
      urlFilters.search = leadId;
    }
    setFilterInputs(urlFilters);
  }, [searchParams.toString()]); // Only depend on the string representation to avoid infinite loops

  const handleAddLead = async (data) => {
    try {
      // Remove customFields and system fields from payload
      const { customFields, leadStage, currentStatus, finalOutcome, attempt, attempts, totalAttempts, queueStatus, subStage, callStatus, callOutcome, productName, productId, ...leadData } = data;

      const payload = {
        ...leadData,
      };

      const response = await api.post("lead/add-lead", payload);
      toast.success("Lead added successfully");
      setIsAddDialogOpen(false);
      refetch();
    } catch (error) {
      console.log("Error adding lead:", error.data);
      toast.error(error.response?.data?.message || "Error adding lead");
    }
  };

  const handleEditLead = async (data) => {
    try {
      const response = await api.patch(
        `/lead/update-lead/${selectedLeadForEdit._id}`,
        data
      );
      toast.success("Lead updated successfully");
      setIsEditDialogOpen(false);
      setSelectedLeadForEdit(null);
      refetch();
    } catch (error) {
      console.log("Error updating lead:", error);
      toast.error(error.response?.data?.message || "Error updating lead");
    }
  };


  // Build sort config from URL or state
  const effectiveSortConfig = React.useMemo(() => ({
    key: sortByFromURL || sortConfig.key || "createdAt",
    direction: sortDirectionFromURL || sortConfig.direction || "desc",
  }), [sortByFromURL, sortDirectionFromURL, sortConfig]);

  const {
    data: leadsData,
    error,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: [
      "leads",
      activeUserId,
      activeAgencyId,
      selectedCategoryId,
      currentPageFromURL,
      itemsPerPageFromURL,
      activeFilters, // This is now a memoized value from URL params
      effectiveSortConfig,
    ],
    queryFn: async () => {
      try {
        // Build params object with base filters
        const params = {
          page: currentPageFromURL,
          limit: itemsPerPageFromURL,
          category: selectedCategoryId || undefined,
          search: activeFilters.search || undefined,
          city: activeFilters.city || undefined,
          mobile: activeFilters.mobile || undefined,
          emailSearch: activeFilters.email ? encodeURIComponent(activeFilters.email) : undefined,
          dateFrom: activeFilters.dateFrom || undefined,
          dateTo: activeFilters.dateTo || undefined,
          leadStage: activeFilters.leadStage || undefined,
          finalOutcome: activeFilters.finalOutcome || undefined,
          sortBy: effectiveSortConfig.key,
          sortDirection: effectiveSortConfig.direction,
        };

        // Add dynamic filters from schema fields
        Object.keys(activeFilters).forEach((key) => {
          const value = activeFilters[key];
          if (value && value.trim() !== "" && !params.hasOwnProperty(key)) {
            if (key === 'email') {
              return; // Already handled as emailSearch
            }
            params[key] = value;
          }
        });

        // Remove undefined values
        Object.keys(params).forEach(key => {
          if (params[key] === undefined) {
            delete params[key];
          }
        });

      const response = await api.get("/lead/get-leads", {
          params,
      });
      if (response.status !== 200) {
        throw new Error(response.data.message);
      }
        return {
        leads: response.data.leads || [],
        pagination: response.data.pagination,
        categoryMap: response.data.categoryMap,
        stageCounts: response.data.stageCounts,
      };
    } catch (error) {
      toast.error(error.response?.data?.message || "Error fetching leads");
      return {
        leads: [],
          pagination: { total: 0, page: 1, limit: itemsPerPageFromURL, totalPages: 0 },
        categoryMap: {},
        stageCounts: {},
      };
    }
    },
    staleTime: 5 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: true,
    enabled: true,
  });

  const Leads = leadsData?.leads || [];
  // Already returned by /lead/get-leads but previously never rendered.
  const stageCounts = leadsData?.stageCounts || {};

  /*
   * Real pipeline + AI-performance numbers for this workspace/agent, from the
   * dedicated /lead/stats aggregation. The old SummaryStrip read `stageCounts`
   * off the list response, which the list endpoint never returned — so its
   * New / In progress / Completed were permanently zero. This is scoped and
   * unaffected by the table's paging or filters, so it always reflects the whole
   * set, not just the visible page.
   */
  const { data: leadStats } = useQuery({
    queryKey: ["lead-stats", activeUserId, activeAgencyId, selectedCategoryId],
    queryFn: async () => {
      try {
        const res = await api.get("/lead/stats", {
          params: selectedCategoryId ? { category: selectedCategoryId } : {},
        });
        return res.data;
      } catch {
        return null;
      }
    },
    staleTime: 30_000,
  });

  const { data: categories = [], isLoading: isCategoriesLoading } = useQuery({
    queryKey: ["categories", activeUserId, activeAgencyId], // Include activeUserId/activeAgencyId to refetch when switching users
    queryFn: async () => {
      try {
        const response = await api.get("/category/get-categories");
        return response.data.categories || [];
      } catch (error) {
        return [];
      }
    },
  });

  // Set default category on load - check URL, then localStorage, then default to first
  useEffect(() => {
    if (categories.length > 0 && !selectedCategoryId) {
      // Create a scoped localStorage key based on user context
      const storageKey = `selectedCategoryId_${activeAgencyId || 'default'}_${activeUserId || 'default'}`;
      
      // Priority 1: Check URL params
      const categoryFromURL = searchParams.get("category");
      if (categoryFromURL) {
        const category = categories.find(c => c._id === categoryFromURL);
        if (category) {
          setSelectedCategoryId(category._id);
          // Save to localStorage for persistence
          localStorage.setItem(storageKey, category._id);
          return;
        }
      }
      
      // Priority 2: Check localStorage
      const savedCategoryId = localStorage.getItem(storageKey);
      if (savedCategoryId) {
        const category = categories.find(c => c._id === savedCategoryId);
        if (category) {
          setSelectedCategoryId(category._id);
          // Update URL to match localStorage
          const newSearchParams = new URLSearchParams(searchParams);
          newSearchParams.set("category", category._id);
          router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
          return;
        }
      }
      
      // Priority 3: Default to first category
      if (categories[0]) {
        setSelectedCategoryId(categories[0]._id);
        // Save to localStorage
        localStorage.setItem(storageKey, categories[0]._id);
      }
    }
  }, [categories, selectedCategoryId, searchParams, router, activeAgencyId, activeUserId]);

  // Fetch outcomes for selected category
  const { data: outcomesData } = useQuery({
    queryKey: ["outcomes", selectedCategoryId],
    queryFn: async () => {
      if (!selectedCategoryId) return null;
      try {
        const response = await api.get(`/api/outcomes/category/${selectedCategoryId}`);
        return response.data;
      } catch (error) {
        return null;
      }
    },
    enabled: !!selectedCategoryId,
  });

  // Fetch saved lists/views for selected category
  const { data: listsData } = useQuery({
    queryKey: ["lists", selectedCategoryId],
    queryFn: async () => {
      if (!selectedCategoryId) return null;
      try {
        const response = await api.get(`/api/lists/category/${selectedCategoryId}`);
        return response.data;
      } catch (error) {
        return null;
      }
    },
    enabled: !!selectedCategoryId,
  });

  // Update view counts when lists data is fetched
  React.useEffect(() => {
    if (listsData?.lists) {
      const counts = {};
      listsData.lists.forEach(list => {
        if (list.leadCount !== undefined) {
          counts[list._id] = list.leadCount;
        }
      });
      setViewCounts(prev => ({ ...prev, ...counts }));
    }
  }, [listsData]);

  const handleSort = (key) => {
    let direction = "desc";
    if (sortConfig.key === key && sortConfig.direction === "desc") {
      direction = "asc";
    }
    setSortConfig({ key, direction });
    
    // Update URL with new sort config
    const newSearchParams = new URLSearchParams(searchParams);
    newSearchParams.set("sortBy", key);
    newSearchParams.set("sortDirection", direction);
    router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
  };

  // Get pagination data from React Query result
  const {
    total = 0,
    totalPages = 0,
    page = currentPageFromURL,
    limit = itemsPerPageFromURL,
  } = leadsData?.pagination || {};
  
  const startIndex = (page - 1) * limit + 1;
  const endIndex = Math.min(startIndex + limit - 1, total);



  const handlePageChange = (page) => {
    // Update URL with new page number
    const newSearchParams = new URLSearchParams(searchParams);
    if (page > 1) {
      newSearchParams.set("page", page.toString());
    } else {
      newSearchParams.delete("page");
    }
    router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
  };

  const handleItemsPerPageChange = (value) => {
    // Update URL with new limit and reset page
    const newSearchParams = new URLSearchParams(searchParams);
    if (value !== 10) {
      newSearchParams.set("limit", value.toString());
    } else {
      newSearchParams.delete("limit");
    }
    newSearchParams.delete("page"); // Reset to page 1
    router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
  };

  const handleSelectAll = (checked) => {
    if (checked) {
      setSelectedLeads(Leads.map((lead) => lead._id));
    } else {
      setSelectedLeads([]);
    }
  };

  const handleSelectLead = (leadId) => {
    setSelectedLeads((prev) => {
      if (prev.includes(leadId)) {
        return prev.filter((id) => id !== leadId);
      } else {
        return [...prev, leadId];
      }
    });
  };

  const handleDelete = async () => {
    try {
      await api.delete("/lead/delete-leads", {
        data: { leadIds: selectedLeads },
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
    setIsDNDDialogOpen(false);
    setSelectedLeadForDND(null);
    setIsRemoveDNDDialogOpen(false);
    setSelectedLeadForRemoveDND(null);
    setIsEditDialogOpen(false);
    setSelectedLeadForEdit(null);
    setIsLeadDeleteDialogOpen(false);
    refetch();
  };

  const handleDND = async () => {
    try {
      await api.post(
        "/lead/dnd-number",
        {
          phoneNumber: selectedLeadForDND.phone,
        }
      );
      toast.success("Number added to Do Not Call successfully");
      handleDialogClose();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Error in adding the number to Do Not Call"
      );
    }
  };

  const handleRemoveFromDND = async () => {
    try {
      await api.delete("/lead/remove-from-dnd", {
        data: {
          phoneNumber: selectedLeadForRemoveDND.phone,
        },
      });
      toast.success("Number removed from Do Not Call successfully");
      setIsRemoveDNDDialogOpen(false);
      setSelectedLeadForRemoveDND(null);
      handleDialogClose();
      refetch();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Error removing number from Do Not Call"
      );
    }
  };

  const handleRetryCall = async (lead) => {
    try {
      await api.post(
        "/lead/retry-call",
        {
          leadId: lead._id,
          phoneNumber: lead.phone,
        }
      );
      toast.success(
        "Retry call initiated successfully and will be called as per the configuration"
      );
      refetch();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Error initiating retry call"
      );
    }
  };

  const downloadSampleCSV = () => {
    if (!selectedCategoryId) {
      toast.error("Please select a voice agent first");
      return;
    }

    // Generate CSV headers based on field schema
    const headers = [];
    
    // Note: Category is automatically set based on selected category, so it's not included in CSV
    
    // System fields that should not be in CSV (set as defaults)
    const systemFields = ['leadStage', 'currentStatus', 'finalOutcome', 'callStatus', 'callOutcome', 'queueStatus', 'subStage', 'attempt', 'attempts'];
    
    // Add fields from schema (excluding system fields)
    if (fieldSchema && fieldSchema.length > 0) {
      fieldSchema
        .filter(field => !systemFields.includes(field.fieldName))
        .forEach(field => {
          // Map field names to display names for CSV headers
          let headerName = field.displayName || field.fieldName;
          
          // Convert camelCase to Title Case for CSV (only if no spaces exist)
          if (!headerName.includes(' ')) {
            headerName = headerName
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, str => str.toUpperCase())
              .trim();
          } else {
            // If displayName already has spaces, just capitalize first letter
            headerName = headerName.charAt(0).toUpperCase() + headerName.slice(1);
          }
          
          headers.push(headerName);
        });
    } else {
      // Default headers if no schema (excluding system fields)
      headers.push('First Name', 'Last Name', 'Email', 'Mobile Number', 'City', 'Country', 'Lead Source');
    }

    // Create CSV content
    const csvContent = headers.join(',') + '\n';
    
    // Create a blob and download
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `sample_${selectedCategory?.category || 'leads'}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (file) {
      // Check file size (10MB limit)
      const maxSize = 10 * 1024 * 1024; // 10MB in bytes
      if (file.size > maxSize) {
        toast.error("File size exceeds 10MB limit");
        return;
      }

      // Check file type
      if (file.type !== 'text/csv' && !file.name.endsWith('.csv')) {
        toast.error("Please select a valid CSV file");
        return;
      }

      setUploadedFile(file);
      setIsProcessingFile(true);
      Papa.parse(file, {
        complete: (results) => {
          if (results.data && results.data.length > 0) {
            // Get headers from the first row
            const headers = Object.keys(results.data[0]);
            setCsvHeaders(headers);
            // Get data rows (excluding headers)
            const data = results.data.map((row) =>
              headers.map((header) => row[header])
            );
            setCsvData(data);
            setImportStep(2);
            toast.success(`Successfully processed ${data.length} leads from CSV`);
          } else {
            toast.error("No data found in CSV file");
          }
          setIsProcessingFile(false);
        },
        error: (error) => {
          toast.error("Error processing CSV file");
          setIsProcessingFile(false);
        },
        header: true,
        skipEmptyLines: true,
      });
    }
  };

  const handleImportConfirm = async () => {
    try {
      setIsImporting(true);

      // Validate category is selected
      if (!selectedCategoryId) {
        toast.error("Please select a voice agent first");
        setIsImporting(false);
        return;
      }

      // Define mandatory fields based on schema (excluding system fields)
      // Note: Category is automatically set, so it's not required in CSV
      const getMandatoryFields = () => {
        const mandatory = [];
        const systemFields = ['leadStage', 'currentStatus', 'finalOutcome', 'callStatus', 'callOutcome', 'queueStatus', 'subStage', 'attempt', 'attempts'];
        
        if (fieldSchema && fieldSchema.length > 0) {
          fieldSchema
            .filter(field => !systemFields.includes(field.fieldName) && field.isRequired)
            .forEach(field => {
              let headerName = field.displayName || field.fieldName;
              
              // Convert camelCase to Title Case for CSV (only if no spaces exist)
              if (!headerName.includes(' ')) {
                headerName = headerName
                  .replace(/([A-Z])/g, ' $1')
                  .replace(/^./, str => str.toUpperCase())
                  .trim();
              } else {
                // If displayName already has spaces, just capitalize first letter
                headerName = headerName.charAt(0).toUpperCase() + headerName.slice(1);
              }
              
              mandatory.push(headerName);
            });
        } else {
          // Default mandatory fields
          mandatory.push("First Name", "Email", "Mobile Number", "Lead Source");
        }
        return mandatory;
      };

      const mandatoryFields = getMandatoryFields();

      // Check if all mandatory headers are present
      const missingHeaders = mandatoryFields.filter(
        (field) => !csvHeaders.includes(field)
      );
      if (missingHeaders.length > 0) {
        toast.error(`Missing required columns: ${missingHeaders.join(", ")}`);
        setIsImporting(false);
        return;
      }

      // Map CSV field names to API field names
      // Note: Category is automatically set, so it's not mapped from CSV
      const getFieldMapping = () => {
        const mapping = {
          leadId: "leadId",
        };
        
        // System fields that should not be in CSV (set as defaults)
        const systemFields = ['leadStage', 'currentStatus', 'finalOutcome', 'callStatus', 'callOutcome', 'queueStatus', 'subStage', 'attempt', 'attempts'];
        
        if (fieldSchema && fieldSchema.length > 0) {
          fieldSchema
            .filter(field => !systemFields.includes(field.fieldName))
            .forEach(field => {
              let headerName = field.displayName || field.fieldName;
              
              // Convert camelCase to Title Case for CSV (only if no spaces exist)
              if (!headerName.includes(' ')) {
                headerName = headerName
                  .replace(/([A-Z])/g, ' $1')
                  .replace(/^./, str => str.toUpperCase())
                  .trim();
              } else {
                // If displayName already has spaces, just capitalize first letter
                headerName = headerName.charAt(0).toUpperCase() + headerName.slice(1);
              }
              
              mapping[headerName] = field.fieldName;
            });
        } else {
          // Default mapping (excluding system fields)
          Object.assign(mapping, {
            "First Name": "firstName",
            "Last Name": "lastName",
            Email: "email",
            "Mobile Number": "phone",
            City: "city",
            Country: "country",
            "Lead Source": "leadSource",
            "Product Name": "productName",
            "Product ID": "productId",
          });
        }
        return mapping;
      };

      const fieldMapping = getFieldMapping();

      // Validate and format leads
      const validationErrors = [];
      const formattedLeads = [];

      csvData.forEach((row, rowIndex) => {
        const lead = {};
        let hasErrors = false;

        csvHeaders.forEach((header, index) => {
          const apiFieldName = fieldMapping[header] || header;
          const cellValue = row[index]?.toString().trim() || "";

          // Skip the voice-agent column if present in the CSV — it is set from
          // the agent selected in the import dialog, not from the file.
          // "Category" is the legacy header; files exported before the rename
          // still carry it, so both spellings are accepted.
          if (
            apiFieldName === "category" ||
            header === "Category" ||
            header === "Voice Agent"
          ) {
            return;
          }

          // Check if mandatory field is empty
          if (mandatoryFields.includes(header) && !cellValue) {
            validationErrors.push(`Row ${rowIndex + 1}: ${header} is required`);
            hasErrors = true;
          }

          lead[apiFieldName] = cellValue;
        });

        // Automatically set category from selected category
        if (selectedCategoryId) {
          lead.category = selectedCategoryId;
        }

        if (!hasErrors) {
          formattedLeads.push(lead);
        }
      });

      // If there are validation errors, show them and stop
      if (validationErrors.length > 0) {
        const errorMessage = validationErrors.slice(0, 5).join("\n"); // Show first 5 errors
        const additionalErrors =
          validationErrors.length > 5
            ? `\n... and ${validationErrors.length - 5} more errors`
            : "";
        toast.error(`Validation failed:\n${errorMessage}${additionalErrors}`);
        setIsImporting(false);
        return;
      }

      // If no formatted leads (all rows had errors), stop
      if (formattedLeads.length === 0) {
        toast.error("No valid leads to import");
        setIsImporting(false);
        return;
      }

      const response = await api.post("/lead/bulk-leads", {
        leads: formattedLeads,
      });

      toast.success(`${formattedLeads.length} leads imported successfully`);
      setIsImportModalOpen(false);
      setCsvData([]);
      setCsvHeaders([]);
      refetch();
    } catch (error) {
      toast.error(error.response?.data?.message || "Error importing leads");
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportCancel = () => {
    setIsImportModalOpen(false);
    setImportStep(1);
    setCsvData([]);
    setCsvHeaders([]);
    setUploadedFile(null);
    setIsDragOver(false);
    setIsProcessingFile(false);
  };

  const handleImportBack = () => {
    setImportStep(1);
    setCsvData([]);
    setCsvHeaders([]);
    setUploadedFile(null);
    setIsDragOver(false);
    setIsProcessingFile(false);
  };

  const handleUpdateOutcome = async (leadId, newOutcome) => {
    try {
      setIsUpdatingOutcome(true);
      await api.patch(
        `/lead/update-lead/${leadId}`,
        { finalOutcome: newOutcome }
      );
      toast.success("Final outcome updated");
      refetch();
    } catch (error) {
      console.log("Error updating outcome:", error);
      toast.error(error.response?.data?.message || "Error updating final outcome");
    } finally {
      setIsUpdatingOutcome(false);
    }
  };

  // Default fallback outcomes (used only if category-specific outcomes are not available)
  const defaultOutcomeOptions = [
    "Meeting Booked",
    "Whatsapp details", // Match backend case
    "Not Interested",
    "Qualified",
    "Rejected",
    "Already Purchased",
    "Junk Lead",
    "DND",
    "Credits Exhausted",
    "Tried Reaching",
    "Category Mismatch",
    "Partial Qualification",
    "Wrong Person",
    "Language Mismatch",
    "Other",
  ];

  // Returns inline style using admin-configured outcome color from schema.
  // Falls back to a neutral muted style if outcome not found in schema.
  const getOutcomeColorStyle = (outcomeName) => {
    if (!outcomeName) return null;
    return getOutcomeStyle(outcomeName, outcomes) || null;
  };

  // Builds the tinted-bg / tinted-border / solid-text pill style for a state token.
  const tokenPillStyle = (token) => ({
    backgroundColor: `hsl(var(--${token}) / 0.10)`,
    borderColor:     `hsl(var(--${token}) / 0.45)`,
    color:           `hsl(var(--${token}))`,
  });

  // Lead stage is functional state — mapped onto the state tokens. The pill
  // always renders its stage label, so state is never conveyed by color alone.
  const LEAD_STAGE_TOKENS = {
    new:        "info",
    assigned:   "muted-foreground",
    completed:  "success",
    failed:     "destructive",
    processing: "warning",
  };

  const getLeadStagePillStyle = (stage) => {
    if (!stage) return null;
    return tokenPillStyle(LEAD_STAGE_TOKENS[stage.toLowerCase()] || "muted-foreground");
  };

  const getSubStageColor = (subStage) => {
    if (!subStage || subStage === "" || subStage === null) return "";
    if (subStage.toLowerCase().includes("credits exhausted")) {
      return "bg-destructive/10 text-destructive";
    }
    // Sub-status is a label, not a state — neutral surface. The text is always shown.
    return "bg-muted text-muted-foreground";
  };

  // Handle filter changes
  const handleFilterChange = (key, value) => {
    setFilterInputs((prev) => ({ ...prev, [key]: value }));
  };

  /*
   * Quick search writes the same `search` param the filter dialog uses, so the
   * two stay in sync and the query key is unchanged. Other params are preserved
   * and the page resets, since results on page 4 rarely survive a new search.
   */
  const handleSearchSubmit = (e) => {
    e?.preventDefault();
    const next = new URLSearchParams(searchParams);
    const term = (filterInputs.search || "").trim();
    if (term) next.set("search", term);
    else next.delete("search");
    next.delete("page");
    router.replace(`/dashboard/leads?${next.toString()}`);
  };

  /*
   * Quick-filter chips. Each writes the `leadStage` (or `finalOutcome`) URL
   * param the list query already reads, so they reuse the whole existing filter
   * pipeline — no separate state to keep in sync. Passing null clears it.
   */
  const activeStageFilter = activeFilters.leadStage || "";
  const activeOutcomeFilter = activeFilters.finalOutcome || "";
  const setQuickFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    // Stage and outcome are mutually exclusive as quick filters — setting one
    // clears the other so the chips can't fight each other.
    next.delete("leadStage");
    next.delete("finalOutcome");
    if (value) next.set(key, value);
    next.delete("page");
    setFilterInputs((p) => ({ ...p, leadStage: "", finalOutcome: "", [key]: value || "" }));
    router.replace(`/dashboard/leads?${next.toString()}`);
  };

  // Handle apply filters - update URL params (source of truth)
  const handleApplyFilters = () => {
    const newSearchParams = new URLSearchParams();
    
    // Add filter params
    Object.entries(filterInputs).forEach(([key, value]) => {
      if (value && value.trim() !== "") {
        newSearchParams.set(key, value);
      }
    });
    
    // Add sort params
    if (sortConfig.key) {
      newSearchParams.set("sortBy", sortConfig.key);
      newSearchParams.set("sortDirection", sortConfig.direction);
    }
    
    // Add pagination params
    if (currentPage !== 1) {
      newSearchParams.set("page", currentPage.toString());
    }
    if (itemsPerPage !== 10) {
      newSearchParams.set("limit", itemsPerPage.toString());
    }
    
    // Add category if selected
    if (selectedCategoryId) {
      newSearchParams.set("category", selectedCategoryId);
    }
    
    router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
    // Close the dialog
    setIsAdvancedFilterDialogOpen(false);
    // React Query will automatically refetch when query key changes (which includes activeFilters from URL)
  };

  // Handle reset filters - clear URL params
  // If a view is selected, restore the view's filters instead of clearing everything
  const handleResetFilters = () => {
    if (selectedListId && viewFilters) {
      // Restore view filters
      const newSearchParams = new URLSearchParams();
      
      // Add category if selected
      if (selectedCategoryId) {
        newSearchParams.set("category", selectedCategoryId);
      }
      
      // Restore view filters
      Object.entries(viewFilters).forEach(([key, value]) => {
        if (value && value.trim() !== "") {
          newSearchParams.set(key, value);
        }
      });
      
      setFilterInputs(viewFilters);
      router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
    } else {
      // Reset filter inputs
      const emptyFilters = getFiltersFromURL();
      Object.keys(emptyFilters).forEach(key => {
        emptyFilters[key] = "";
      });
    setFilterInputs(emptyFilters);
    setSortConfig({ key: null, direction: "desc" });
    
      // Clear URL params (keep category if selected)
    const newSearchParams = new URLSearchParams();
      if (selectedCategoryId) {
        newSearchParams.set("category", selectedCategoryId);
      }
    router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
    }
    // React Query will automatically refetch
  };

  // Handle category change
  const handleCategoryChange = (categoryId) => {
    setSelectedCategoryId(categoryId);
    setSelectedListId(null); // Reset selected list when category changes
    setViewFilters(null); // Clear view filters when category changes
    // Create a scoped localStorage key based on user context
    const storageKey = `selectedCategoryId_${activeAgencyId || 'default'}_${activeUserId || 'default'}`;
    // Save to localStorage for persistence across page refreshes
    localStorage.setItem(storageKey, categoryId);
    // Update URL
    const newSearchParams = new URLSearchParams(searchParams);
    newSearchParams.set("category", categoryId);
    router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
    // Reset to first page when category changes
    setCurrentPage(1);
  };

  const selectedCategory = categories.find(c => c._id === selectedCategoryId);
  const savedLists = listsData?.lists || [];
  // fieldSchema is already defined earlier in the component
  const outcomes = outcomesData?.outcomes || [];
  const queryClient = useQueryClient();

  // Outcome options for filters and inline editing:
  // - Prefer category-specific outcomes returned by /api/outcomes/category/:id
  // - Fall back to the static defaults if none are configured
  const outcomeOptions = React.useMemo(() => {
    if (outcomes && outcomes.length > 0) {
      const names = outcomes
        .map((o) => o.displayName || o.internalName)
        .filter(Boolean);
      // Deduplicate while preserving order
      return Array.from(new Set(names));
    }
    return defaultOutcomeOptions;
  }, [outcomes]);

  // ===== Table column visibility based on field schema =====
  // Helper: get config for a given system field
  const getFieldConfig = (fieldName) =>
    fieldSchema?.find((f) => f.fieldName === fieldName);

  // Core contact fields default to visible unless explicitly hidden
  const showFirstName =
    getFieldConfig("firstName")?.isVisible !== false;
  const showLastName =
    getFieldConfig("lastName")?.isVisible !== false;
  const showEmail =
    getFieldConfig("email")?.isVisible !== false;
  const showPhone =
    getFieldConfig("phone")?.isVisible !== false;

  // Optional/system fields are visible only if present in schema (and not explicitly hidden)
  const leadStageConfig = getFieldConfig("leadStage");
  const currentStatusConfig = getFieldConfig("currentStatus");
  const finalOutcomeConfig = getFieldConfig("finalOutcome");
  const attemptsConfig = getFieldConfig("attempt");
  const leadSourceConfig = getFieldConfig("leadSource");
  const housingTypeConfig = getFieldConfig("HousingType");

  const showLeadStage = !!leadStageConfig && leadStageConfig.isVisible !== false;
  const showCurrentStatus = !!currentStatusConfig && currentStatusConfig.isVisible !== false;
  const showFinalOutcome = !!finalOutcomeConfig && finalOutcomeConfig.isVisible !== false;
  const showAttempts = !!attemptsConfig && attemptsConfig.isVisible !== false;
  const showLeadSource = !!leadSourceConfig && leadSourceConfig.isVisible !== false;
  const showHousingType = !!housingTypeConfig && housingTypeConfig.isVisible !== false;

  // ─── Column editor ────────────────────────────────────────────────────────
  // All possible columns in default order. alwaysOn = cannot be hidden.
  const ALL_COL_DEFS = React.useMemo(() => {
    const system = [
      { key: "category",      label: "Voice Agent",    alwaysOn: true },
      { key: "firstName",     label: "First Name" },
      { key: "lastName",      label: "Last Name" },
      { key: "email",         label: "Email" },
      { key: "phone",         label: "Mobile" },
      { key: "createdAt",     label: "Created At" },
      { key: "updatedAt",     label: "Updated At" },
      { key: "leadSource",    label: "Lead Source" },
      { key: "HousingType",   label: "Housing Type" },
      { key: "assignedTo",    label: "Assigned To" },
      { key: "leadStage",     label: "Lead Stage" },
      { key: "currentStatus", label: "Current Status" },
      { key: "finalOutcome",  label: "Final Outcome" },
      { key: "attempt",       label: "Attempts" },
    ];
    const systemKeys = new Set(system.map((c) => c.key));
    const custom = (fieldSchema || []).filter((f) => !systemKeys.has(f.fieldName))
      .map((f) => ({ key: f.fieldName, label: f.displayName || f.fieldName }));
    return [...system, ...custom];
  }, [fieldSchema]);

  // Load / save preferences from localStorage keyed by categoryId
  const colPrefsKey = selectedCategoryId ? `colPrefs_${selectedCategoryId}` : null;

  React.useEffect(() => {
    if (!colPrefsKey) return;
    try {
      const saved = localStorage.getItem(colPrefsKey);
      setColumnPrefs(saved ? JSON.parse(saved) : null);
    } catch { setColumnPrefs(null); }
  }, [colPrefsKey]);

  const handleSaveColumnPrefs = (prefs) => {
    setColumnPrefs(prefs);
    if (colPrefsKey) {
      try { localStorage.setItem(colPrefsKey, JSON.stringify(prefs)); } catch {}
    }
  };

  // Effective ordered+filtered column list for rendering the table
  const effectiveColumns = React.useMemo(() => {
    if (columnPrefs && columnPrefs.length > 0) {
      const defMap = new Map(ALL_COL_DEFS.map((c) => [c.key, c]));
      // Start from saved order
      const ordered = columnPrefs
        .filter((p) => defMap.has(p.key))
        .map((p) => ({ ...defMap.get(p.key), visible: p.visible }));
      // Append any new columns not yet in prefs
      const savedKeys = new Set(columnPrefs.map((p) => p.key));
      ALL_COL_DEFS.forEach((col) => {
        if (!savedKeys.has(col.key)) ordered.push({ ...col, visible: true });
      });
      return ordered.filter((c) => c.visible);
    }
    // Default: all visible
    return ALL_COL_DEFS.map((c) => ({ ...c, visible: true }));
  }, [columnPrefs, ALL_COL_DEFS]);

  // Get filterable fields from schema (non-system fields that are filterable)
  const getFilterableFields = () => {
    const baseFields = [];
    
    // Always include firstName, lastName if they're visible in schema
    if (showFirstName) {
      baseFields.push({ fieldName: 'firstName', displayName: 'First Name', fieldType: 'text' });
    }
    if (showLastName) {
      baseFields.push({ fieldName: 'lastName', displayName: 'Last Name', fieldType: 'text' });
    }
    if (showEmail) {
      baseFields.push({ fieldName: 'email', displayName: 'Email', fieldType: 'email' });
    }
    if (showPhone) {
      baseFields.push({ fieldName: 'mobile', displayName: 'Mobile', fieldType: 'phone' });
    }
    if (showCurrentStatus) {
      // Use distinct subStage values from the database (dynamic, not hardcoded)
      baseFields.push({ 
        fieldName: 'currentStatus', 
        displayName: 'Current Status', 
        fieldType: distinctSubStages.length > 0 ? 'select' : 'text',
        options: distinctSubStages
      });
    }
    if (showLeadSource) {
      baseFields.push({ fieldName: 'leadSource', displayName: 'Lead Source', fieldType: 'text' });
    }
    if (showHousingType) {
      const housingTypeConfig = getFieldConfig('HousingType');
      baseFields.push({ 
        fieldName: 'HousingType', 
        displayName: 'Housing Type', 
        fieldType: housingTypeConfig?.fieldType === 'select' ? 'select' : 'text',
        options: housingTypeConfig?.options || []
      });
    }
    
    // Add other custom fields from schema (exclude system fields)
    if (fieldSchema && fieldSchema.length > 0) {
      const customFields = fieldSchema.filter(f => 
        !['leadStage', 'finalOutcome', 'attempt', 'firstName', 'lastName', 'email', 'phone', 
          'currentStatus', 'leadSource', 'HousingType'].includes(f.fieldName) &&
        f.isVisible !== false // Only include visible fields
      );
      baseFields.push(...customFields);
    }
    
    return baseFields;
  };

  const filterableFields = React.useMemo(() => getFilterableFields(), [fieldSchema, showFirstName, showLastName, showEmail, showPhone, showCurrentStatus, showLeadSource, showHousingType, distinctSubStages]);

  // Create list mutation
  const createListMutation = useMutation({
    mutationFn: async (listData) => {
      const response = await api.post("/api/lists", {
        name: listData.name,
        categoryId: selectedCategoryId,
        type: "dynamic",
        filters: listData.filters,
        isDefault: false,
      });
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(["lists", selectedCategoryId]);
      setIsAdvancedFilterOpen(false);
      setEditingView(null);
      toast.success("View created successfully");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to create view");
    },
  });

  // Update list mutation
  const updateListMutation = useMutation({
    mutationFn: async ({ listId, listData }) => {
      const response = await api.put(`/api/lists/${listId}`, {
        name: listData.name,
        filters: listData.filters,
      });
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(["lists", selectedCategoryId]);
      setIsAdvancedFilterOpen(false);
      setEditingView(null);
      toast.success("View updated successfully");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to update view");
    },
  });

  // Delete list mutation
  const deleteListMutation = useMutation({
    mutationFn: async (listId) => {
      const response = await api.delete(`/api/lists/${listId}`);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(["lists", selectedCategoryId]);
      setIsDeleteViewDialogOpen(false);
      const deletedViewId = viewToDelete?._id;
      setViewToDelete(null);
      // If the deleted view was selected, switch to "All Leads"
      if (selectedListId === deletedViewId) {
        setSelectedListId(null);
        setViewFilters(null);
        handleResetFilters();
      }
      toast.success("View deleted successfully");
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to delete view");
    },
  });

  // Handle save view (create or update)
  const handleSaveView = (viewData) => {
    if (!selectedCategoryId) {
      toast.error("Please select a voice agent first");
      return;
    }
    if (editingView) {
      // Update existing view
      updateListMutation.mutate({
        listId: editingView._id,
        listData: viewData,
      });
    } else {
      // Create new view
      createListMutation.mutate(viewData);
    }
  };

  // Handle edit view
  const handleEditView = (list) => {
    setEditingView(list);
    setIsAdvancedFilterOpen(true);
  };

  // Handle delete view
  const handleDeleteView = (list) => {
    setViewToDelete(list);
    setIsDeleteViewDialogOpen(true);
  };

  // Confirm delete
  const confirmDeleteView = () => {
    if (viewToDelete) {
      deleteListMutation.mutate(viewToDelete._id);
    }
  };

  // Apply list filters when a saved view is selected
  const applyListFilters = async (list) => {
    if (!list || !list.filters) return;
    
    // Convert list filters to URL params format
    const newFilters = {};
    
    // Process filter conditions
    const processConditions = (conditions) => {
      if (!conditions || !Array.isArray(conditions)) return;
      
      conditions.forEach((condition) => {
        if (condition.field && condition.operator && condition.value !== undefined && condition.value !== null && condition.value !== "") {
          // Map filter conditions to URL params
          // Handle different operators
          if (condition.operator === "equals" || condition.operator === "contains") {
            newFilters[condition.field] = condition.value;
          } else if (condition.operator === "is_empty") {
            newFilters[condition.field] = "";
          } else if (condition.operator === "greater_than" || condition.operator === "less_than") {
            // For date/number comparisons, we'll use the value as-is
            newFilters[condition.field] = condition.value;
          }
        }
      });
    };
    
    // Process main conditions
    if (list.filters.conditions) {
      processConditions(list.filters.conditions);
    }
    
    // Process nested groups if any
    if (list.filters.groups && Array.isArray(list.filters.groups)) {
      list.filters.groups.forEach(group => {
        if (group.conditions) {
          processConditions(group.conditions);
        }
      });
    }
    
    // Store view filters for restoration when clearing filters
    setViewFilters(newFilters);
    setFilterInputs(newFilters);
    setCurrentPage(1);
    
    // Update view count immediately from list data if available
    if (list.leadCount !== undefined) {
      setViewCounts(prev => ({ ...prev, [list._id]: list.leadCount }));
    }
    
    // Update URL params - ONLY include view filters, clear any other filters
    const newSearchParams = new URLSearchParams();
    
    // Add category if selected
    if (selectedCategoryId) {
      newSearchParams.set("category", selectedCategoryId);
    }
    
    // Add ONLY view filter params (no other filters from "All Leads")
    Object.entries(newFilters).forEach(([key, value]) => {
      if (value && value.trim() !== "") {
        newSearchParams.set(key, value);
      }
    });
    
    router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
    
    // Force refetch lists to get updated counts (this will update viewCounts via useEffect)
    // Use refetch instead of invalidate to ensure we get fresh data immediately
    queryClient.refetchQueries(["lists", selectedCategoryId], { exact: true });
  };

  // Helper function to check if there are additional filters beyond the saved view's filters
  const hasAdditionalFilters = React.useMemo(() => {
    if (!selectedListId || !viewFilters) {
      // For "All Leads", show if any filters are active
      return Object.values(activeFilters).some((value) => value && value.trim() !== "");
    }
    
    // For saved views, check if there are filters beyond the view's filters
    const viewFilterKeys = Object.keys(viewFilters).filter(key => viewFilters[key] && viewFilters[key].trim() !== "");
    const activeFilterKeys = Object.keys(activeFilters).filter(key => activeFilters[key] && activeFilters[key].trim() !== "");
    
    // Check if there are any active filters that are NOT in the view filters
    const hasAdditional = activeFilterKeys.some(key => {
      // Skip category and pagination params
      if (['category', 'page', 'limit', 'sortBy', 'sortDirection'].includes(key)) {
        return false;
      }
      // Check if this filter is different from or not present in view filters
      return !viewFilters.hasOwnProperty(key) || viewFilters[key] !== activeFilters[key];
    });
    
    return hasAdditional;
  }, [selectedListId, viewFilters, activeFilters]);

  /*
   * Selection is tracked against the rows actually on screen. Comparing raw
   * lengths reported "all selected" whenever the counts happened to match, even
   * if the selection came from a previous page.
   */
  const selectedOnPage = Leads.filter((l) => selectedLeads.includes(l._id)).length;
  const allOnPageSelected = Leads.length > 0 && selectedOnPage === Leads.length;
  const someOnPageSelected = selectedOnPage > 0 && !allOnPageSelected;

  // Drives the empty state: "nothing matched" vs "nothing here yet".
  const hasAnyFilter = Object.entries(activeFilters).some(
    ([, v]) => typeof v === "string" && v.trim() !== ""
  );

  // ─── Column renderers ─────────────────────────────────────────────────────
  /*
   * Column widths are declared per column rather than left to the browser, so
   * a long email can't squeeze the stage pill onto two lines. bg-muted is
   * repeated on each cell because a sticky <thead> shows the rows through any
   * head that has no background of its own.
   */
  const COL_WIDTH = {
    category:      "w-[150px]",
    firstName:     "w-[130px]",
    lastName:      "w-[130px]",
    email:         "w-[200px]",
    phone:         "w-[150px]",
    createdAt:     "w-[150px]",
    updatedAt:     "w-[150px]",
    leadSource:    "w-[130px]",
    leadStage:     "w-[120px]",
    currentStatus: "w-[160px]",
    finalOutcome:  "w-[170px]",
    attempt:       "w-[90px]",
  };
  const headBase = "bg-muted whitespace-nowrap";

  const sortable = (key, label) => {
    const isActive = effectiveSortConfig.key === key;
    return (
      <TableHead
        key={key}
        className={cn(headBase, COL_WIDTH[key] || "min-w-[120px]", "p-0")}
        aria-sort={isActive ? (effectiveSortConfig.direction === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          onClick={() => handleSort(key)}
          className="group flex w-full items-center gap-1.5 px-3 h-11 text-left transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="truncate">{label}</span>
          <ArrowUpDown
            className={cn(
              "h-3 w-3 shrink-0 transition-opacity",
              isActive ? "opacity-0" : "opacity-30 group-hover:opacity-70"
            )}
          />
          {isActive && (
            <span aria-hidden="true" className="text-foreground shrink-0">
              {effectiveSortConfig.direction === "asc" ? "↑" : "↓"}
            </span>
          )}
        </button>
      </TableHead>
    );
  };

  const staticHead = (key, label) => (
    <TableHead key={key} className={cn(headBase, COL_WIDTH[key] || "min-w-[120px]")}>
      {label}
    </TableHead>
  );

  const renderColumnHeader = (key) => {
    switch (key) {
      case "category":      return sortable("category", "Voice Agent");
      case "firstName":     return sortable("firstName", "First Name");
      case "lastName":      return sortable("lastName", "Last Name");
      case "email":         return sortable("email", "Email");
      case "phone":         return sortable("phone", "Mobile");
      case "createdAt":     return sortable("createdAt", "Created At");
      case "updatedAt":     return sortable("updatedAt", "Updated At");
      case "leadSource":    return sortable("leadSource", "Lead Source");
      case "HousingType":   return staticHead("HousingType", "Housing Type");
      case "assignedTo":    return staticHead("assignedTo", "Assigned To");
      case "leadStage":     return sortable("leadStage", "Lead Stage");
      case "currentStatus": return staticHead("currentStatus", "Current Status");
      case "finalOutcome":  return sortable("finalOutcome", "Final Outcome");
      case "attempt":
        // Right-aligned to match the numeric cells beneath it.
        return (
          <TableHead key="attempt" className={cn(headBase, COL_WIDTH.attempt, "text-right pr-6")}>
            Attempts
          </TableHead>
        );
      default: {
        // Custom schema field
        const def = ALL_COL_DEFS.find((c) => c.key === key);
        return staticHead(key, def?.label || key);
      }
    }
  };

  const renderCell = (lead, key) => {
    const dash = <span className="text-xs text-muted-foreground">—</span>;
    switch (key) {
      case "category":
        return (
          <TableCell key="category">
            <div className="truncate text-foreground">
              {categories.find((cat) => cat._id === lead.category)?.category || lead.category || dash}
            </div>
          </TableCell>
        );
      case "firstName":
        return (
          <TableCell key="firstName">
            <div className="truncate font-medium text-foreground capitalize">
              {lead.firstName || dash}
            </div>
          </TableCell>
        );
      case "lastName":
        return (
          <TableCell key="lastName">
            <div className="truncate font-medium text-foreground capitalize">
              {lead.lastName || dash}
            </div>
          </TableCell>
        );
      case "email":
        return (
          <TableCell key="email" className="max-w-0">
            <div className="truncate text-muted-foreground" title={lead.email || undefined}>
              {lead.email || dash}
            </div>
          </TableCell>
        );
      case "phone":
        return (
          // Monospace + tabular figures so numbers line up digit for digit and
          // a wrong one is spottable by shape.
          <TableCell key="phone" className="font-mono text-[13px] tabular-nums whitespace-nowrap">
            {lead.phone || dash}
          </TableCell>
        );
      case "createdAt":
        return (
          <TableCell key="createdAt" className="text-muted-foreground tabular-nums whitespace-nowrap">
            <DateTimeDisplay date={lead.creationTime || lead.createdAt} />
          </TableCell>
        );
      case "updatedAt":
        return (
          <TableCell key="updatedAt" className="text-muted-foreground tabular-nums whitespace-nowrap">
            <DateTimeDisplay date={lead.updatedAt || lead.creationTime || lead.createdAt} />
          </TableCell>
        );
      case "leadSource":
        return (
          <TableCell key="leadSource" className="max-w-0">
            <div className="truncate capitalize">{lead.leadSource || dash}</div>
          </TableCell>
        );
      case "HousingType":
        return (
          <TableCell key="HousingType" className="max-w-0">
            <div className="truncate capitalize">{lead.HousingType || dash}</div>
          </TableCell>
        );
      case "assignedTo": {
        // Populated server-side; an id here means the user record is gone.
        const a = lead.assignedTo;
        const name = a && typeof a === "object"
          ? [a.firstName, a.lastName].filter(Boolean).join(" ") || a.email
          : null;
        return (
          <TableCell key="assignedTo">
            {name
              ? <div className="truncate text-foreground">{name}</div>
              : <span className="text-xs text-muted-foreground">Unassigned</span>}
          </TableCell>
        );
      }
      case "leadStage":
        return (
          <TableCell key="leadStage">
            {lead.leadStage ? (
              <span
                className="capitalize text-xs font-medium rounded-full px-2.5 py-0.5 border whitespace-nowrap"
                style={getLeadStagePillStyle(lead.leadStage)}
              >
                {lead.leadStage}
              </span>
            ) : dash}
          </TableCell>
        );
      case "currentStatus":
        return (
          <TableCell key="currentStatus">
            {lead.subStage ? (
              <span
                className={`capitalize text-xs font-medium whitespace-nowrap rounded-full px-2 py-1 ${getSubStageColor(lead.subStage)}`}
                title={lead.subStage}
              >
                {lead.subStage}
              </span>
            ) : dash}
          </TableCell>
        );
      case "finalOutcome":
        return (
          <TableCell key="finalOutcome">
            <div className="font-medium">
              {lead.leadStage === "Completed" ? (
                <Select
                  value={lead.finalOutcome || ""}
                  onValueChange={(value) => handleUpdateOutcome(lead._id, value)}
                  disabled={isUpdatingOutcome}
                >
                  <SelectTrigger
                    className="w-auto h-auto px-2.5 py-0.5 rounded-full text-xs font-medium border hover:opacity-80 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:opacity-60 [&>span]:text-inherit gap-1"
                    style={getOutcomeColorStyle(lead.finalOutcome) || { backgroundColor: "hsl(var(--muted))", color: "hsl(var(--muted-foreground))", borderColor: "hsl(var(--border))" }}
                  >
                    <SelectValue placeholder="Set outcome" />
                  </SelectTrigger>
                  <SelectContent className="bg-background/95 border-primary/20 backdrop-blur-sm cursor-pointer">
                    {outcomeOptions.map((option) => (
                      <SelectItem key={option} value={option} className="text-xs cursor-pointer">{option}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium border border-border bg-muted text-muted-foreground whitespace-nowrap">—</span>
              )}
            </div>
          </TableCell>
        );
      case "attempt":
        return (
          <TableCell key="attempt" className="text-right tabular-nums pr-6">
            {lead.totalAttempts ?? dash}
          </TableCell>
        );
      default:
        // Custom schema field
        return (
          <TableCell key={key} className="max-w-0">
            <div className="truncate">
              {lead[key] !== undefined && lead[key] !== null && lead[key] !== ""
                ? String(lead[key])
                : dash}
            </div>
          </TableCell>
        );
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 bg-muted">
            <Users className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Leads</h1>
            <p className="text-sm text-muted-foreground">
              {total > 0 ? `${total} lead${total !== 1 ? 's' : ''}` : 'Manage and track your leads'}
            </p>
          </div>
        </div>
        {/*
          One primary action. Import/Export are secondary, and Refresh is a
          quiet ghost — it competed with "Add Lead" for attention before.
        */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground"
            onClick={() => refetch()} disabled={isLoading} aria-label="Refresh leads">
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5"
            onClick={() => setIsImportModalOpen(true)}>
            <Upload className="h-3.5 w-3.5" />
            Import
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5"
            onClick={() => setIsExportModalOpen(true)}>
            <Download className="h-3.5 w-3.5" />
            Export
          </Button>
          <Button size="sm" onClick={() => setIsAddDialogOpen(true)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            Add Lead
          </Button>
        </div>
      </div>

      {categories.length === 0 && !isCategoriesLoading && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 animate-fadeInUp" style={{ animationDelay: "50ms" }}>
          <p className="text-sm text-warning">
            No voice agents yet. Create a voice agent before importing or calling leads.
          </p>
        </div>
      )}

      {/*
        Compact performance strip + one-click segments.
        Replaces the four big cards, which (a) ate the vertical space the table
        should own and (b) read New/In-progress/Completed from a field the list
        endpoint never sent, so they were always zero. Numbers now come from the
        scoped /lead/stats aggregation, and each segment is also a filter.
      */}
      {leadStats && leadStats.total > 0 && (
        <LeadPerformanceBar
          stats={leadStats}
          agentName={selectedCategory ? selectedCategory.category : "All voice agents"}
          activeStage={activeStageFilter}
          activeOutcome={activeOutcomeFilter}
          onStage={(v) => setQuickFilter("leadStage", v)}
          onOutcome={(v) => setQuickFilter("finalOutcome", v)}
        />
      )}
      
      {/*
        Saved views — a slim inline strip, and only when the user has actually
        created some. The old design gave this its own bordered card with a
        permanent "All Leads" tab even when no views existed; that tab was
        redundant with the segment chips in the performance bar, so it no longer
        takes a band of its own. The Voice Agent selector and Configure moved
        into the table toolbar below.
      */}
      {selectedCategoryId && savedLists.length > 0 && (
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar animate-fadeInUp" style={{ animationDelay: "50ms" }}>
          <button
            onClick={() => {
              setSelectedListId(null);
              setViewFilters(null);
              const newSearchParams = new URLSearchParams();
              if (selectedCategoryId) newSearchParams.set("category", selectedCategoryId);
              router.replace(`/dashboard/leads?${newSearchParams.toString()}`);
            }}
            className={cn(
              "px-3 h-8 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0",
              !selectedListId ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
            )}
          >
            All Leads
            <span className="tabular-nums text-[11px] opacity-70">{total}</span>
          </button>
          {savedLists.map((list) => {
            const isLoadingCount = isLoadingViewCounts[list._id];
            const displayCount = viewCounts[list._id] !== undefined ? viewCounts[list._id] : (list.leadCount || 0);
            const isActive = selectedListId === list._id;
            return (
              <div key={list._id} className="relative group flex items-center shrink-0">
                <button
                  onClick={() => { setSelectedListId(list._id); applyListFilters(list); }}
                  className={cn(
                    "px-3 h-8 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5",
                    isActive ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  {list.name}
                  <span className="tabular-nums text-[11px] opacity-70">{isLoadingCount ? "…" : displayCount}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      onClick={(e) => { e.stopPropagation(); e.preventDefault(); }}
                      onMouseDown={(e) => e.stopPropagation()}
                      className={cn("ml-0.5 p-1 rounded hover:bg-muted/50 transition-all", isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100")}
                    >
                      <MoreVertical className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleEditView(list); }} className="cursor-pointer text-sm">
                      <Pencil className="h-3.5 w-3.5 mr-2" /> Edit View
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleDeleteView(list); }} className="cursor-pointer text-sm text-destructive focus:text-destructive">
                      <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete View
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Filters banner */}
      {hasAdditionalFilters && (
        <div className="rounded-xl border border-border bg-card px-4 py-3 animate-fadeInUp" style={{ animationDelay: "75ms" }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Filters:</span>
            {(() => {
              const shouldShow = (key, value) => {
                if (!value || value.trim() === "") return false;
                if (selectedListId && viewFilters) return !viewFilters.hasOwnProperty(key) || viewFilters[key] !== value;
                return true;
              };
              const badges = [];
              const addBadge = (key, label) => {
                if (shouldShow(key, activeFilters[key]))
                  badges.push(<span key={key} className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs border border-border bg-muted text-muted-foreground">{label}: {activeFilters[key]}</span>);
              };
              addBadge('search', 'Search'); addBadge('city', 'City'); addBadge('mobile', 'Mobile');
              addBadge('email', 'Email'); addBadge('leadStage', 'Stage'); addBadge('finalOutcome', 'Outcome');
              addBadge('firstName', 'First Name'); addBadge('lastName', 'Last Name'); addBadge('currentStatus', 'Status');
              if (shouldShow('dateFrom', activeFilters.dateFrom)) badges.push(<span key="dateFrom" className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs border border-border bg-muted text-muted-foreground">From: {format(new Date(activeFilters.dateFrom), "PP")}</span>);
              if (shouldShow('dateTo', activeFilters.dateTo)) badges.push(<span key="dateTo" className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs border border-border bg-muted text-muted-foreground">To: {format(new Date(activeFilters.dateTo), "PP")}</span>);
              Object.keys(activeFilters).forEach(key => {
                if (!['search','city','mobile','email','dateFrom','dateTo','leadStage','finalOutcome','firstName','lastName','currentStatus','category','page','limit','sortBy','sortDirection'].includes(key) && shouldShow(key, activeFilters[key])) {
                  const cfg = getFieldConfig(key);
                  badges.push(<span key={key} className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs border border-border bg-muted text-muted-foreground">{cfg?.displayName || key}: {activeFilters[key]}</span>);
                }
              });
              return badges;
            })()}
            <div className="ml-auto">
              <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground h-7" onClick={handleResetFilters}>
                <X className="h-3.5 w-3.5" /> Clear All
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Table card */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "100ms" }}>
        {/* Toolbar — search and filters on one row */}
        <div className="px-5 py-3 border-b border-hairline flex flex-wrap items-center gap-2">
          {/* Voice agent selector — the primary scope, now inline in the toolbar
              rather than in a band of its own. Its label already carries the
              (inbound/outbound) type, so the separate type chip is gone. */}
          <Select
            value={selectedCategoryId || ""}
            onValueChange={handleCategoryChange}
            disabled={isCategoriesLoading || categories.length === 0}
          >
            <SelectTrigger aria-label="Voice agent" className="h-8 text-sm w-[200px] font-medium">
              <SelectValue placeholder={isCategoriesLoading ? "Loading…" : "Select voice agent"} />
            </SelectTrigger>
            <SelectContent>
              {categories.map((category) => (
                <SelectItem key={category._id} value={category._id}>
                  {category.category} ({category.type})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="h-5 w-px bg-border/60 mx-0.5 hidden sm:block" />

          <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              type="search"
              value={filterInputs.search || ""}
              onChange={(e) => handleFilterChange("search", e.target.value)}
              placeholder="Search name, email or phone"
              aria-label="Search leads"
              className="h-8 pl-9 text-sm"
            />
          </form>

          <Button variant="outline" size="sm" className="gap-1.5"
            onClick={() => setIsAdvancedFilterDialogOpen(true)}>
            <Filter className="h-3.5 w-3.5" />
            Filters
            {hasAdditionalFilters && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-primary text-primary-foreground tabular-nums">
                {!selectedListId || !viewFilters
                  ? Object.values(activeFilters).filter(v => v && v.trim() !== "").length
                  : Object.keys(activeFilters).filter(k => {
                      const v = activeFilters[k];
                      if (!v || v.trim() === "") return false;
                      if (['category','page','limit','sortBy','sortDirection'].includes(k)) return false;
                      return !viewFilters.hasOwnProperty(k) || viewFilters[k] !== v;
                    }).length}
              </span>
            )}
          </Button>

          {selectedCategoryId && (
            <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground"
              onClick={() => { setEditingView(null); setIsAdvancedFilterOpen(true); }}>
              Save as view
            </Button>
          )}

          <div className="ml-auto flex items-center gap-2">
            {selectedCategoryId && (
              <Button variant="outline" size="sm" className="gap-1.5"
                onClick={() => setIsColumnEditorOpen(true)}>
                <Columns className="h-3.5 w-3.5" />
                Columns
              </Button>
            )}
            {/* Configure moved here from the removed Voice Agent band — an icon
                button, since it is an occasional admin action, not a primary one. */}
            {selectedCategory && (user?.role === 'agency_owner' || user?.isSuperAdmin) && (
              <Button variant="outline" size="icon" className="h-8 w-8"
                aria-label="Configure voice agent"
                onClick={() => setIsCategoryConfigOpen(true)}>
                <Settings className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/*
          Selection bar — present only when there is a selection, so the resting
          table carries no controls that do nothing.
        */}
        {selectedLeads.length > 0 && (
          <BulkActionsBar
            selectedLeads={selectedLeads}
            onClear={() => setSelectedLeads([])}
            onRequestDelete={() => setIsDeleteDialogOpen(true)}
            fieldSchema={fieldSchema}
          />
        )}

        {/*
          Height-capped scrollport so the column header can stay put while the
          rows scroll under it. See .leads-table-scroll in leads.css.
        */}
        <div className="leads-table-scroll overflow-auto max-h-[calc(100vh-22rem)] min-h-[12rem]">
        {isLoading ? (
          <TableSkeleton columns={Math.min(effectiveColumns.length || 6, 7)} />
        ) : error ? (
          <div className="text-center py-14 px-5">
            <FileX className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
            <p className="text-sm font-medium text-foreground">Couldn't load leads</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              {error.message || "The server did not respond."} Your filters are still applied.
            </p>
            <Button size="sm" variant="outline" className="mt-4 gap-1.5" onClick={() => refetch()}>
              <RefreshCw className="h-3.5 w-3.5" /> Try again
            </Button>
          </div>
        ) : Leads.length === 0 ? (
          /*
            Two genuinely different empty states: a filter that matched nothing
            is a dead end the user can back out of, an account with no leads at
            all needs an import or a first lead.
          */
          hasAnyFilter ? (
            <div className="text-center py-14 px-5">
              <Search className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
              <p className="text-sm font-medium text-foreground">No leads match these filters</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                Nothing in {selectedCategory ? `“${selectedCategory.category}”` : "this account"} matches
                what you searched for. Widen the filters or clear them to see every lead again.
              </p>
              <Button size="sm" variant="outline" className="mt-4 gap-1.5" onClick={handleResetFilters}>
                <X className="h-3.5 w-3.5" /> Clear filters
              </Button>
            </div>
          ) : (
            <div className="text-center py-14 px-5">
              <Users className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
              <p className="text-sm font-medium text-foreground">No leads yet</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                Leads are the people your voice agents call. Import a CSV to bring
                across an existing list, or add one by hand to try a call.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setIsImportModalOpen(true)}>
                  <Upload className="h-3.5 w-3.5" /> Import CSV
                </Button>
                <Button size="sm" className="gap-1.5" onClick={() => setIsAddDialogOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Add Lead
                </Button>
              </div>
            </div>
          )
        ) : (
          <Table>
            <TableHeader className="sticky top-0 z-20">
              <TableRow className="hover:bg-transparent bg-muted">
                <TableHead className="w-11 bg-muted">
                  <Checkbox
                    checked={
                      allOnPageSelected
                        ? true
                        : someOnPageSelected
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={handleSelectAll}
                    aria-label="Select all leads on this page"
                  />
                </TableHead>
                {effectiveColumns.map((col) => renderColumnHeader(col.key))}
                {/* The actions column had no header, so every column after the
                    checkbox was rendering one cell out of step with its head. */}
                <TableHead className="w-14 bg-muted">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
          {Leads.map((lead) => (
              /*
                `capitalize` used to sit on the whole row, which title-cased
                email addresses and every custom field value. It now applies
                only to the name-like cells that actually want it.
              */
              <TableRow
                key={lead._id}
                data-state={selectedLeads.includes(lead._id) ? "selected" : undefined}
                className="cursor-pointer border-b border-hairline transition-colors hover:bg-accent/60"
                onClick={() => router.push(`/dashboard/leads/${lead._id}`)}
              >
                    <TableCell className="w-11" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedLeads.includes(lead._id)}
                        onCheckedChange={() => handleSelectLead(lead._id)}
                        aria-label={`Select ${[lead.firstName, lead.lastName].filter(Boolean).join(" ") || "lead"}`}
                      />
                    </TableCell>
                    {effectiveColumns.map((col) => renderCell(lead, col.key))}
                    <TableCell
                      className="w-14 text-right"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            className="h-8 w-8 p-0"
                            aria-label="Lead actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <MoreVertical className="h-4 w-4 text-muted-foreground" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem
                            onSelect={() => {
                              setSelectedLeadForEdit(lead);
                              setIsEditDialogOpen(true);
                            }}
                            className="cursor-pointer"
                          >
                            <Pencil className="mr-2 h-4 w-4 text-muted-foreground" />
                            Edit lead
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => handleRetryCall(lead)}
                            disabled={lead.leadStage !== "Completed"}
                            className="cursor-pointer"
                          >
                            <Phone className="mr-2 h-4 w-4 text-muted-foreground" />
                            Call again
                          </DropdownMenuItem>
                          {/*
                            Field is `isDnd` on the lead — the old `isDND`
                            spelling was always undefined, so every lead looked
                            callable and "Remove from Do Not Call" was
                            unreachable.
                          */}
                          {!lead.isDnd ? (
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setSelectedLeadForDND(lead);
                                setIsDNDDialogOpen(true);
                              }}
                              className="cursor-pointer"
                            >
                              <Ban className="mr-2 h-4 w-4 text-destructive" />
                              Add to Do Not Call
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setSelectedLeadForRemoveDND(lead);
                                setIsRemoveDNDDialogOpen(true);
                              }}
                              className="cursor-pointer"
                            >
                              <Check className="mr-2 h-4 w-4 text-success" />
                              Remove from Do Not Call
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setSelectedLeads([lead._id]);
                              setIsLeadDeleteDialogOpen(true);
                            }}
                            className="text-destructive hover:bg-destructive/10 focus:text-destructive cursor-pointer"
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete Lead
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Pagination Controls */}
        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 border-t border-hairline">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <label htmlFor="rows-per-page" className="text-xs text-muted-foreground">
                  Rows per page
                </label>
                <select
                  id="rows-per-page"
                  value={itemsPerPageFromURL}
                  onChange={(e) =>
                    handleItemsPerPageChange(Number(e.target.value))
                  }
                  className="rounded-lg border border-border bg-background px-2 py-1 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
              <span className="text-xs text-muted-foreground">
                <span className="tabular-nums text-foreground font-medium">{startIndex}–{endIndex}</span>
                {" of "}
                <span className="tabular-nums text-foreground font-medium">{total.toLocaleString()}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePageChange(page - 1)}
                disabled={page === 1}
                className="gap-1"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </Button>

              <div className="flex items-center gap-1">
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  let pageNumber;
                  if (totalPages <= 5) {
                    pageNumber = i + 1;
                  } else if (page <= 3) {
                    pageNumber = i + 1;
                  } else if (page >= totalPages - 2) {
                    pageNumber = totalPages - 4 + i;
                  } else {
                    pageNumber = page - 2 + i;
                  }

                  return (
                    <Button
                      key={pageNumber}
                      variant={page === pageNumber ? "default" : "ghost"}
                      size="sm"
                      onClick={() => handlePageChange(pageNumber)}
                      aria-current={page === pageNumber ? "page" : undefined}
                      className="h-8 w-8 p-0 tabular-nums"
                    >
                      {pageNumber}
                    </Button>
                  );
                })}

                {totalPages > 5 && page < totalPages - 2 && (
                  <>
                    <span className="px-1 text-muted-foreground">…</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handlePageChange(totalPages)}
                      className="h-8 w-8 p-0 tabular-nums"
                    >
                      {totalPages}
                    </Button>
                  </>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePageChange(page + 1)}
                disabled={page === totalPages}
                className="gap-1"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <AddLeadForm
        isOpen={isAddDialogOpen}
        onClose={() => setIsAddDialogOpen(false)}
        onSubmit={handleAddLead}
        selectedCategoryId={selectedCategoryId}
        fieldSchema={fieldSchema}
      />

      <EditLeadForm
        isOpen={isEditDialogOpen}
        onClose={() => {
          setIsEditDialogOpen(false);
          setSelectedLeadForEdit(null);
        }}
        onSubmit={handleEditLead}
        leadData={selectedLeadForEdit}
      />

      <ExportLeadsDialog
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        api={api}
        
        fieldSchema={fieldSchema}
        categoryId={selectedCategoryId}
      />

      {/*
        These four confirmations live at page level, bound to the single piece of
        state that drives them. They used to be rendered inside every row's
        DropdownMenuContent, which mounted one copy per row and tore them down
        the instant the menu closed — the source of the setTimeout workarounds
        around the row actions.
      */}
      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={(open) => {
          if (!open) handleDialogClose();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {selectedLeads.length} {selectedLeads.length === 1 ? "lead" : "leads"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {selectedLeads.length === 1 ? "This lead" : "These leads"} and all
              associated call history will be permanently removed. This cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete {selectedLeads.length === 1 ? "lead" : `${selectedLeads.length} leads`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={isLeadDeleteDialogOpen}
        onOpenChange={(open) => { if (!open) handleDialogClose(); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this lead?</AlertDialogTitle>
            <AlertDialogDescription>
              The lead and all associated call history will be permanently
              removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete lead
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={isDNDDialogOpen}
        onOpenChange={(open) => { if (!open) handleDialogClose(); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Add to Do Not Call?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-mono text-foreground">{selectedLeadForDND?.phone}</span>{" "}
              will never be called again by campaigns or workflows.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDND}>Add to Do Not Call</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={isRemoveDNDDialogOpen}
        onOpenChange={(open) => { if (!open) handleDialogClose(); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Allow calls to this number?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-mono text-foreground">{selectedLeadForRemoveDND?.phone}</span>{" "}
              will be removed from the Do Not Call list and can be called again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemoveFromDND}>Allow calls</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Modal
        isOpen={isImportModalOpen}
        onRequestClose={handleImportCancel}
        contentLabel="Import Leads"
        className="modal bg-card text-foreground border border-border rounded-lg shadow-2xl"
        overlayClassName="overlay bg-black/60 backdrop-blur-sm"
        style={{
          content: {
            maxWidth: '1200px',
           
            height: '100vh',
            margin: '0',
            padding: '0',
            borderRadius: '0',
            display: 'flex',
            flexDirection: 'column',
            top: '0',
            right: '0',
            transform: 'translateX(-50%)',
            overflow: 'hidden',
          },
          overlay: {
            zIndex: 50,
          },
        }}
      >
        <div className="flex flex-col h-full max-h-full">
          {/* Fixed Header */}
          <div className="flex justify-between items-center px-8 py-6 border-b border-border bg-card flex-shrink-0">
            <div>
              <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
                <Upload className="h-6 w-6 text-primary" />
                Import Leads
              </h2>
              <p className="text-sm text-muted-foreground mt-1.5">
                {selectedCategoryId 
                  ? `Import leads for "${selectedCategory?.category || 'selected voice agent'}"`
                  : 'Select a voice agent first to import leads'}
              </p>
            </div>
            <button
              onClick={handleImportCancel}
              className="text-muted-foreground hover:text-foreground transition-colors p-2 hover:bg-muted rounded-lg"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Step Indicator */}
          <div className="px-8 pt-5 pb-5 border-b border-border bg-card flex-shrink-0">
            <div className="flex items-center justify-center">
              <div className="flex items-center space-x-4">
                <div className={`flex items-center ${importStep >= 1 ? 'text-primary' : 'text-muted-foreground'}`}>
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all ${
                    importStep >= 1 
                      ? 'border-primary bg-primary text-primary-foreground shadow-lg' 
                      : 'border-border bg-card'
                  }`}>
                    {importStep > 1 ? <Check className="w-5 h-5" /> : <span className="text-sm font-bold">1</span>}
                  </div>
                  <span className="ml-3 text-sm font-semibold">Upload CSV</span>
                </div>
                <div className={`w-20 h-1 rounded-full transition-all ${importStep >= 2 ? 'bg-primary' : 'bg-muted'}`}></div>
                <div className={`flex items-center ${importStep >= 2 ? 'text-primary' : 'text-muted-foreground'}`}>
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all ${
                    importStep >= 2 
                      ? 'border-primary bg-primary text-primary-foreground shadow-lg' 
                      : 'border-border bg-card'
                  }`}>
                    <span className="text-sm font-bold">2</span>
                  </div>
                  <span className="ml-3 text-sm font-semibold">Review & Import</span>
                </div>
              </div>
            </div>
          </div>

          {/* Step 1: Upload CSV */}
          {importStep === 1 && (
            <div className="flex-1 overflow-y-auto min-h-0 bg-card">
              <div className="max-w-3xl mx-auto w-full px-8 py-8 space-y-6">
                {/* Header Section */}
                <div className="text-center space-y-4 pt-4">
                  <div className="inline-flex items-center justify-center w-24 h-24 rounded-2xl bg-primary/10 border-2 border-primary/20">
                    <Upload className="w-12 h-12 text-primary" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-2xl font-bold text-foreground">
                      Import Leads from CSV
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Upload a CSV file or download our template to get started
                    </p>
                  </div>
                </div>

                {/* Warning if no voice agent selected */}
                {!selectedCategoryId && (
                  <div className="bg-warning/10 border-l-4 border-warning rounded-r-lg p-5 shadow-sm">
                    <div className="flex items-start gap-3">
                      <div className="flex-shrink-0 w-7 h-7 rounded-full bg-warning/15 flex items-center justify-center">
                        <span className="text-warning text-base font-bold">⚠</span>
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-warning">
                          Voice Agent Required
                        </p>
                        <p className="text-xs text-warning mt-1.5 leading-relaxed">
                          Please select a voice agent first to download the correct CSV template and import leads.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Download Template Button */}
                <Button
                  onClick={downloadSampleCSV}
                  disabled={!selectedCategoryId}
                  className="w-full h-14 text-base font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl transition-all rounded-xl"
                >
                  <Download className="w-5 h-5 mr-2" />
                  Download Sample CSV Template
                </Button>

                {/* Upload Area */}
                <div 
                  className={`relative border-2 border-dashed rounded-2xl p-16 text-center transition-all bg-card ${
                    isDragOver 
                      ? 'border-primary bg-primary/5 scale-[1.01] shadow-2xl' 
                      : 'border-border hover:border-primary/60 hover:bg-muted/50'
                  }`}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                    const file = e.dataTransfer.files[0];
                    if (file) {
                      const event = { target: { files: [file] } };
                      handleFileUpload(event);
                    }
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                  }}
                >
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleFileUpload}
                    className="hidden"
                    id="csvFileInput"
                    disabled={isProcessingFile}
                  />
                  <label
                    htmlFor="csvFileInput"
                    className={`cursor-pointer flex flex-col items-center space-y-5 ${isProcessingFile ? 'cursor-wait opacity-50' : ''}`}
                  >
                    <div className={`w-20 h-20 rounded-2xl flex items-center justify-center transition-all border-2 ${
                      isDragOver ? 'bg-primary/20 border-primary scale-110' : 'bg-primary/10 border-primary/20'
                    }`}>
                      <Upload className={`w-10 h-10 transition-colors ${isDragOver ? 'text-primary' : 'text-muted-foreground'}`} />
                    </div>
                    <div className="space-y-2">
                      <span className="text-xl font-bold text-foreground block">
                        Choose a CSV file to upload
                      </span>
                      <span className="text-sm text-muted-foreground block">
                        or drag and drop it here
                      </span>
                    </div>
                  </label>
                </div>

                {/* File Selected Indicator */}
                {uploadedFile && (
                  <div className="flex items-center justify-between p-5 bg-primary/5 border-2 border-primary/20 rounded-xl shadow-sm">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-primary/20 flex items-center justify-center border-2 border-primary/30">
                        <FileX className="w-7 h-7 text-primary" />
                      </div>
                      <div>
                        <p className="text-base font-bold text-foreground">
                          {uploadedFile.name}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {(uploadedFile.size / 1024).toFixed(2)} KB
                        </p>
                      </div>
                    </div>
                    {isProcessingFile && (
                      <div className="flex items-center gap-2 px-4 py-2 bg-card rounded-lg border border-primary/20">
                        <div className="animate-spin rounded-full h-5 w-5 border-2 border-primary border-t-transparent"></div>
                        <span className="text-sm text-primary font-semibold">Processing...</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Requirements Section */}
                <div className="bg-card rounded-2xl p-6 border-2 border-border shadow-lg">
                  <div className="space-y-6">
                    <div>
                      <h4 className="font-bold text-foreground mb-5 flex items-center gap-3 text-lg">
                        <div className="w-1.5 h-6 bg-primary rounded-full"></div>
                        CSV Requirements
                      </h4>
                      <ul className="text-sm text-muted-foreground space-y-3">
                        <li className="flex items-start gap-3">
                          <span className="text-primary mt-1.5 font-bold text-base">•</span>
                          <span className="leading-relaxed">Include headers based on your voice agent's field schema</span>
                        </li>
                        <li className="flex items-start gap-3">
                          <span className="text-primary mt-1.5 font-bold text-base">•</span>
                          <span className="leading-relaxed">Mobile Number should be in the E.164 format (e.g. +91xxxxxxxxxx)</span>
                        </li>
                        <li className="flex items-start gap-3">
                          <span className="text-primary mt-1.5 font-bold text-base">•</span>
                          <span className="leading-relaxed">Maximum file size: 10MB</span>
                        </li>
                        <li className="flex items-start gap-3">
                          <span className="text-primary mt-1.5 font-bold text-base">•</span>
                          <span className="leading-relaxed">Use comma-separated values format</span>
                        </li>
                        <li className="flex items-start gap-3">
                          <span className="text-primary mt-1.5 font-bold text-base">•</span>
                          <span className="font-semibold text-primary leading-relaxed">Voice Agent will be automatically set to "{selectedCategory?.category || 'selected voice agent'}"</span>
                        </li>
                      </ul>
                    </div>
                    
                    {selectedCategoryId && fieldSchema && fieldSchema.length > 0 && (
                      <div className="pt-6 border-t border-border">
                        <h5 className="font-bold text-foreground mb-4 flex items-center gap-3 text-base">
                          <div className="w-1.5 h-5 bg-destructive rounded-full"></div>
                          Required Fields
                        </h5>
                        <div className="grid grid-cols-2 gap-3">
                          {fieldSchema
                            .filter(f => f.isRequired)
                            .map((field) => {
                              const displayName = field.displayName || field.fieldName;
                              return (
                                <div key={field.fieldName} className="flex items-center gap-2.5 p-3 rounded-lg bg-muted/50 border border-border">
                                  <div className="w-2.5 h-2.5 bg-destructive rounded-full shrink-0"></div>
                                  <span className="text-sm font-medium text-muted-foreground">{displayName}</span>
                                </div>
                              );
                            })}
                          {fieldSchema.filter(f => f.isRequired).length === 0 && (
                            <p className="text-sm text-muted-foreground col-span-2 italic text-center py-2">
                              No required fields for this category
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                    
                    {!selectedCategoryId && (
                      <div className="pt-6 border-t border-border">
                        <p className="text-sm text-warning flex items-center gap-2 font-medium">
                          <span className="text-lg">⚠</span>
                          <span>Please select a voice agent first to see required fields</span>
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Review & Import */}
          {importStep === 2 && (
            <>
              {/* Scrollable Content Area */}
              <div className="flex-1 overflow-y-auto min-h-0 bg-card">
                <div className="max-w-full mx-auto px-8 py-8 space-y-6">
                  {/* Header Section */}
                  <div className="space-y-2">
                    <h3 className="text-2xl font-bold text-foreground">
                      Review your data before importing
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {csvData.length} leads found in <span className="font-semibold">{uploadedFile?.name}</span>
                    </p>
                  </div>
                  
                  {/* Data Summary Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-primary/10 border-2 border-primary/30 rounded-xl p-6 text-center shadow-md">
                      <div className="text-4xl font-bold text-primary mb-2">{csvData.length}</div>
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Total Leads</div>
                    </div>
                    <div className="bg-muted border-2 border-border rounded-xl p-6 text-center shadow-md">
                      <div className="text-4xl font-bold text-foreground mb-2">{csvHeaders.length}</div>
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Columns</div>
                    </div>
                    <div className="bg-muted border-2 border-border rounded-xl p-6 text-center shadow-md">
                      <div className="text-4xl font-bold text-foreground mb-2">
                        {csvData.filter(row => row.some(cell => cell && cell.toString().trim())).length}
                      </div>
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Valid Rows</div>
                    </div>
                    <div className="bg-muted border-2 border-border rounded-xl p-6 text-center shadow-md">
                      <div className="text-4xl font-bold text-foreground mb-2">
                        {Math.round((uploadedFile?.size || 0) / 1024)} KB
                      </div>
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">File Size</div>
                    </div>
                  </div>

                  {/* Data Table */}
                  <div className="bg-card rounded-xl border-2 border-border shadow-lg overflow-hidden">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader className="sticky top-0 bg-muted z-10">
                          <TableRow>
                            {csvHeaders.map((header, index) => (
                              <TableHead
                                key={index}
                                className="text-foreground font-bold bg-muted"
                              >
                                {header}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {csvData.slice(0, 10).map((row, rowIndex) => (
                            <TableRow
                              className="hover:bg-muted/50 transition-colors border-b border-border"
                              key={rowIndex}
                            >
                              {row.map((cell, cellIndex) => (
                                <TableCell key={cellIndex} className="text-muted-foreground">
                                  {cell || <span className="text-muted-foreground italic">—</span>}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    {csvData.length > 10 && (
                      <div className="px-6 py-4 bg-muted/50 border-t-2 border-border">
                        <p className="text-sm font-medium text-muted-foreground text-center">
                          Showing first 10 rows of {csvData.length} total rows
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Fixed Footer with Action Buttons */}
              <div className="flex justify-between items-center px-8 py-6 border-t-2 border-border bg-card flex-shrink-0">
                <Button
                  variant="outline"
                  onClick={handleImportBack}
                  className="border-2 border-border hover:bg-muted/50 px-6 py-2.5"
                >
                  <ChevronLeft className="w-4 h-4 mr-2" />
                  Back
                </Button>
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    onClick={handleImportCancel}
                    className="border-2 border-border hover:bg-muted/50 px-6 py-2.5"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleImportConfirm}
                    disabled={isImporting}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 min-w-[140px] shadow-lg px-6 py-2.5"
                  >
                    {isImporting ? (
                      <div className="flex items-center justify-center">
                        <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary-foreground border-t-transparent mr-2"></div>
                        Importing...
                      </div>
                    ) : (
                      "Confirm Import"
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Advanced Filter Dialog */}
      <AdvancedFilterDialog
        isOpen={isAdvancedFilterDialogOpen}
        onClose={() => setIsAdvancedFilterDialogOpen(false)}
        filterInputs={filterInputs}
        onFilterChange={handleFilterChange}
        onApply={handleApplyFilters}
        onReset={handleResetFilters}
        fieldSchema={fieldSchema}
        outcomeOptions={outcomeOptions}
        distinctSubStages={distinctSubStages}
      />

      {/* Advanced Filter Sidebar (for saved views) */}
      <AdvancedFilterSidebar
        isOpen={isAdvancedFilterOpen}
        onClose={() => {
          setIsAdvancedFilterOpen(false);
          setEditingView(null);
        }}
        fieldSchema={fieldSchema}
        outcomes={outcomes}
        onSave={handleSaveView}
        initialFilters={editingView?.filters}
        listName={editingView?.name || ""}
      />

      {/* Delete View Confirmation Dialog */}
      <AlertDialog open={isDeleteViewDialogOpen} onOpenChange={setIsDeleteViewDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete View</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the view "{viewToDelete?.name}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setIsDeleteViewDialogOpen(false);
              setViewToDelete(null);
            }}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteView}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Column Editor Dialog */}
      <ColumnEditorDialog
        open={isColumnEditorOpen}
        onClose={() => setIsColumnEditorOpen(false)}
        columns={ALL_COL_DEFS}
        prefs={columnPrefs}
        onSave={handleSaveColumnPrefs}
      />

      {/* Voice Agent Configuration Dialog */}
      {selectedCategory && (
        <CategoryConfigDialog
          isOpen={isCategoryConfigOpen}
          onClose={() => setIsCategoryConfigOpen(false)}
          category={selectedCategory}
        />
      )}
    </div>
  );
};

export default LeadsPage;
