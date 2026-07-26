"use client"
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { useAuthStore } from "@/app/allutils/store/authStore";
import Modal from 'react-modal';
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CalendarIcon, ChevronLeft, ChevronRight, X, PhoneCall, Search,
  PhoneOff, ListFilter, Loader2, AlertTriangle,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import './page.css';

/*
 * react-modal needs the app root for aria-hidden bookkeeping. Setting it at
 * module scope touched `document` during the server render of this page.
 */
if (typeof document !== "undefined") {
  Modal.setAppElement(document.body);
}

const PAGE_SIZES = [10, 25, 50, 100];

/** Vendor end reasons arrive as slugs ("customer-ended-call"); nobody reads those. */
const humanizeReason = (reason) => {
  if (!reason) return "—";
  return reason
    .replace(/[-_]+/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
};

/** mm:ss, guarding against a missing or non-numeric duration. */
const formatDuration = (seconds) => {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total < 0) return "—";
  const mins = Math.floor(total / 60);
  const secs = Math.floor(total) % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

/**
 * Call status. The dot carries the state token and the label carries the
 * meaning — colour alone never distinguishes two states.
 */
function CallStatusBadge({ picked }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        picked
          ? "border-success/40 text-success"
          : "border-border text-muted-foreground"
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", picked ? "bg-success" : "bg-muted-foreground/60")} />
      {picked ? "Answered" : "No answer"}
    </span>
  );
}

function TableSkeletonRows({ rows = 8 }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <TableRow key={i} className="border-b border-hairline">
          <TableCell><Skeleton className="h-4 w-32" /></TableCell>
          <TableCell><Skeleton className="h-4 w-28" /></TableCell>
          <TableCell><Skeleton className="h-5 w-24 rounded-full" /></TableCell>
          <TableCell><Skeleton className="h-4 w-36" /></TableCell>
          <TableCell><Skeleton className="h-4 w-32" /></TableCell>
          <TableCell className="text-right"><Skeleton className="h-4 w-10 ml-auto" /></TableCell>
        </TableRow>
      ))}
    </>
  );
}

const CallLogsPage = () => {
  const api = useApi();
  const { user, activeUserId, activeAgencyId } = useAuthStore();

  const [callDetail, setCallDetail] = useState({});
  const [isOpen, setIsOpen] = useState(false);
  const [selectedSection, setSelectedSection] = useState("summary");
  const [recordingUrls, setRecordingUrls] = useState({}); // Store fetched recording URLs by callId
  const [loadingRecordings, setLoadingRecordings] = useState({}); // Track loading state by callId
  const [filters, setFilters] = useState({
    status: "all",
    dateFrom: "",
    dateTo: "",
    assistantId: "all",
    searchPhone: ""
  });
  // Uncommitted search text. `filters.searchPhone` is only updated once typing
  // pauses, so a phone number no longer fires a request per keystroke — the
  // previous debounce effect had an empty body and did nothing.
  const [searchInput, setSearchInput] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [totalLogs, setTotalLogs] = useState(0);

  const fetchAssistants = async () => {
    if (!user?.email) {
      return {}; // Return empty object if no user
    }
    try {
      const response = await api.post("/vola-ai/get-assistants", {});

      if (response.status !== 200) {
        throw new Error("Failed to fetch assistants");
      }
      const assistantsMap = response.data.response.reduce((map, assistant) => {
        map[assistant.id] = assistant.name;
        return map;
      }, {});
      return assistantsMap;
    } catch (error) {
      console.error("Error fetching assistants:", error);
      return {}; // Return empty object on error instead of throwing
    }
  };

  const { data: assistantsData } = useQuery({
    queryKey: ["assistants", activeUserId, activeAgencyId], // Include activeUserId/activeAgencyId to refetch when switching users
    queryFn: fetchAssistants,
    staleTime: 5 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    enabled: !!user?.email,
  });

  const fetchCallLogs = useCallback(async () => {
    if (!user?.email) {
      return { callLogs: [], totalCount: 0 }; // Return empty if no user
    }
    try {
      // Build query parameters for pagination and filtering
      const requestBody = {
        page: currentPage,
        limit: itemsPerPage
      };

      // Add filters to request body
      if (filters.status !== "all") {
        requestBody.status = filters.status;
      }
      if (filters.dateFrom) {
        requestBody.dateFrom = filters.dateFrom;
      }
      if (filters.dateTo) {
        requestBody.dateTo = filters.dateTo;
      }
      if (filters.assistantId !== "all") {
        requestBody.assistantId = filters.assistantId;
      }
      if (filters.searchPhone.trim()) {
        requestBody.searchPhone = filters.searchPhone.trim();
      }

      const response = await api.post("/calls/get-call-logs", requestBody);

      if (response.status !== 200) {
        throw new Error("Failed to fetch call logs");
      }

      const callLogs = response.data.callLogs || [];
      const totalCount = response.data.totalCount || 0;

      setTotalLogs(totalCount);

      return { callLogs, totalCount };
    } catch (error) {
      console.log("Error fetching call logs:", error);
      return { callLogs: [], totalCount: 0 };
    }
  }, [user?.email, activeUserId, activeAgencyId, currentPage, itemsPerPage, filters]);

  const {
    data: callLogsData,
    error,
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: ["call-logs", activeUserId, activeAgencyId, currentPage, itemsPerPage, filters],
    queryFn: fetchCallLogs,
    staleTime: 5 * 1000,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
    enabled: !!user?.email,
  });

  const callLogs = callLogsData?.callLogs || [];

  const queryClient = useQueryClient();

  const getCallAnalytics = useCallback(async (callId) => {
    try {
      const response = await api.post("/calls/get-call-analytics", {
        callId: callId
      });
      if (response.status !== 200) {
        throw new Error("Failed to fetch call analytics");
      }
      return response.data || {};
    } catch (error) {
      console.log("Error fetching call analytics:", error);
      return {};
    }
  }, [api]);

  // Fetch call recording URL when needed
  const fetchCallRecording = async (callId) => {
    if (recordingUrls[callId]) {
      return recordingUrls[callId];
    }
    if (loadingRecordings[callId]) {
      return null;
    }

    try {
      setLoadingRecordings(prev => ({ ...prev, [callId]: true }));

      const response = await api.get(`/calls/${callId}/recording`);

      const recordingUrl = response.data.recording_url || response.data.recordingUrl;

      if (recordingUrl) {
        setRecordingUrls(prev => ({ ...prev, [callId]: recordingUrl }));
        return recordingUrl;
      } else {
        throw new Error("Recording URL not found in response");
      }
    } catch (error) {
      console.error("Error fetching recording:", error);
      toast.error("Could not load the recording for this call");
      setRecordingUrls(prev => ({ ...prev, [callId]: null })); // Mark as failed
      return null;
    } finally {
      setLoadingRecordings(prev => ({ ...prev, [callId]: false }));
    }
  };

  const handleClick = async (callId) => {
    if (!user?.email) return;
    const details = await queryClient.fetchQuery({
      queryKey: ["call-analytics", callId, activeUserId, activeAgencyId],
      queryFn: () => getCallAnalytics(callId)
    });
    setCallDetail({ ...details, callId: callId, id: callId });
    setIsOpen(true);
  };

  const closeModal = () => {
    setIsOpen(false);
    setCallDetail({});
    setSelectedSection("summary"); // Reset to summary when closing
  }

  const handleSectionClick = async (section) => {
    setSelectedSection(section);
    // Auto-fetch recording when the recording tab is selected
    if (section === "callRecording") {
      const callId = callDetail.callId || callDetail.id;
      if (callId && !recordingUrls[callId] && !loadingRecordings[callId]) {
        await fetchCallRecording(callId);
      }
    }
  };

  // Backend pagination calculations
  const totalPages = Math.max(1, Math.ceil(totalLogs / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalLogs);

  const handlePageChange = (page) => {
    setCurrentPage(Math.min(Math.max(1, page), totalPages));
  };

  const handleItemsPerPageChange = (value) => {
    setItemsPerPage(Number(value));
    setCurrentPage(1);
  };

  const handleFilterChange = (filterKey, value) => {
    setFilters(prev => ({ ...prev, [filterKey]: value }));
    setCurrentPage(1); // Reset to first page when filters change
  };

  // Commit the search box once typing pauses.
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setFilters(prev => (prev.searchPhone === searchInput ? prev : { ...prev, searchPhone: searchInput }));
      setCurrentPage(1);
    }, 400);
    return () => clearTimeout(timeoutId);
  }, [searchInput]);

  /*
   * A three-slot window that always contains the current page and never runs
   * past the ends. The previous version offset by `totalPages - 4` while only
   * rendering three buttons, so on the last pages the current page fell outside
   * the window it was supposed to highlight.
   */
  const pageWindow = useMemo(() => {
    const size = Math.min(3, totalPages);
    let start = Math.min(Math.max(1, currentPage - 1), Math.max(1, totalPages - size + 1));
    return Array.from({ length: size }, (_, i) => start + i);
  }, [currentPage, totalPages]);

  const hasFilters =
    filters.status !== "all" ||
    filters.assistantId !== "all" ||
    !!filters.dateFrom ||
    !!filters.dateTo ||
    !!filters.searchPhone;

  const clearFilters = () => {
    setSearchInput("");
    setFilters({ status: "all", dateFrom: "", dateTo: "", assistantId: "all", searchPhone: "" });
    setCurrentPage(1);
  };

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-5">
      {/* Header — leads with the count, not with the filter form */}
      <div className="flex items-center gap-3 animate-fadeInUp">
        <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <PhoneCall className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Call Logs</h1>
          <p className="text-sm text-muted-foreground">
            {isLoading
              ? "Loading call history…"
              : totalLogs > 0
                ? `${totalLogs.toLocaleString()} ${totalLogs === 1 ? "call" : "calls"}${hasFilters ? " match these filters" : " on record"}`
                : "Every call placed or received by your voice agents"}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-border bg-card ring-card px-4 py-3 animate-fadeInUp" style={{ animationDelay: "50ms" }}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Search phone number"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-[220px] h-9 pl-8 text-sm font-mono placeholder:font-sans"
              aria-label="Search by phone number"
            />
          </div>

          <Select
            value={filters.status}
            onValueChange={(value) => handleFilterChange('status', value)}
          >
            <SelectTrigger className="w-[150px] h-9 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All calls</SelectItem>
              <SelectItem value="picked">Answered</SelectItem>
              <SelectItem value="not-picked">No answer</SelectItem>
            </SelectContent>
          </Select>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 w-[142px] justify-start gap-1.5 font-normal text-sm">
                <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                {filters.dateFrom ? format(new Date(filters.dateFrom), "MMM d, yyyy") : "From"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={filters.dateFrom ? new Date(filters.dateFrom) : undefined}
                onSelect={(date) => handleFilterChange('dateFrom', date ? format(date, "yyyy-MM-dd") : "")}
                disabled={(d) => d > new Date() || (filters.dateTo && d > new Date(filters.dateTo))}
                initialFocus
              />
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 w-[142px] justify-start gap-1.5 font-normal text-sm">
                <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                {filters.dateTo ? format(new Date(filters.dateTo), "MMM d, yyyy") : "To"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={filters.dateTo ? new Date(filters.dateTo) : undefined}
                onSelect={(date) => handleFilterChange('dateTo', date ? format(date, "yyyy-MM-dd") : "")}
                disabled={(d) => d > new Date() || (filters.dateFrom && d < new Date(filters.dateFrom))}
                initialFocus
              />
            </PopoverContent>
          </Popover>

          <Select
            value={filters.assistantId}
            onValueChange={(value) => handleFilterChange('assistantId', value)}
          >
            <SelectTrigger className="w-[190px] h-9 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All voice agents</SelectItem>
              {assistantsData && Object.entries(assistantsData).map(([id, name]) => (
                <SelectItem key={id} value={id}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 gap-1.5 text-xs text-muted-foreground">
              <X className="h-3.5 w-3.5" /> Clear filters
            </Button>
          )}

          {isFetching && !isLoading && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground ml-auto" aria-label="Refreshing" />
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-card ring-card overflow-hidden animate-fadeInUp" style={{ animationDelay: "100ms" }}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b border-border">
                <TableHead className="w-[22%] text-[11px]">Voice agent</TableHead>
                <TableHead className="w-[16%] text-[11px]">Phone number</TableHead>
                <TableHead className="w-[13%] text-[11px]">Status</TableHead>
                <TableHead className="w-[20%] text-[11px]">Outcome</TableHead>
                <TableHead className="w-[19%] text-[11px]">Started</TableHead>
                <TableHead className="w-[10%] text-right text-[11px]">Duration</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableSkeletonRows rows={Math.min(itemsPerPage, 8)} />
              ) : error ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-16 text-center">
                    <AlertTriangle className="h-7 w-7 mx-auto mb-3 text-destructive/60" />
                    <p className="text-sm font-medium text-foreground">Call logs could not be loaded</p>
                    <p className="text-xs text-muted-foreground mt-1">{error.message}</p>
                  </TableCell>
                </TableRow>
              ) : callLogs.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-16 text-center">
                    <div className="h-11 w-11 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-3">
                      {hasFilters
                        ? <ListFilter className="h-5 w-5 text-muted-foreground/60" />
                        : <PhoneOff className="h-5 w-5 text-muted-foreground/60" />}
                    </div>
                    <p className="text-sm font-medium text-foreground">
                      {hasFilters ? "No calls match these filters" : "No calls yet"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">
                      {hasFilters
                        ? "Try widening the date range, choosing a different voice agent, or clearing the phone search."
                        : "Every call your voice agents place or receive is recorded here, with its outcome, duration and recording. Start a campaign to see your first calls."}
                    </p>
                    {hasFilters && (
                      <Button variant="outline" size="sm" onClick={clearFilters} className="mt-4">
                        Clear filters
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                callLogs.map((log) => (
                  <TableRow
                    key={log.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open details for the call to ${log.customerNumber || "web caller"}`}
                    className="cursor-pointer border-b border-hairline hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none transition-colors"
                    onClick={() => user?.email ? handleClick(log.id) : null}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (user?.email) handleClick(log.id);
                      }
                    }}
                  >
                    <TableCell className="font-medium text-foreground truncate">
                      {assistantsData?.[log.assistantId] || log.assistantId || "—"}
                    </TableCell>
                    <TableCell className="font-mono text-sm text-muted-foreground whitespace-nowrap">
                      {log.customerNumber || <span className="font-sans italic">Web call</span>}
                    </TableCell>
                    <TableCell>
                      <CallStatusBadge picked={log.picked} />
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground truncate" title={humanizeReason(log.endedReason)}>
                      {humanizeReason(log.endedReason)}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                      {log.createdAt ? format(new Date(log.createdAt), "MMM d, yyyy HH:mm") : "—"}
                    </TableCell>
                    <TableCell className="text-right font-medium text-foreground tabular-nums whitespace-nowrap">
                      {formatDuration(log.duration)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        {totalLogs > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 border-t border-border">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <label htmlFor="rows-per-page" className="text-xs text-muted-foreground">Rows per page</label>
                <select
                  id="rows-per-page"
                  value={itemsPerPage}
                  onChange={(e) => handleItemsPerPageChange(e.target.value)}
                  className="border border-border rounded-lg bg-background px-2 py-1 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
                </select>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {startIndex + 1}–{endIndex} of {totalLogs.toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage <= 1}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </Button>

              <div className="flex items-center gap-1">
                {pageWindow[0] > 1 && (
                  <>
                    <Button variant="outline" size="sm" className="h-8 w-8 p-0 tabular-nums" onClick={() => handlePageChange(1)}>1</Button>
                    {pageWindow[0] > 2 && <span className="px-1 text-xs text-muted-foreground">…</span>}
                  </>
                )}

                {pageWindow.map((pageNumber) => (
                  <Button
                    key={pageNumber}
                    variant={currentPage === pageNumber ? "default" : "outline"}
                    size="sm"
                    aria-current={currentPage === pageNumber ? "page" : undefined}
                    onClick={() => handlePageChange(pageNumber)}
                    className="h-8 w-8 p-0 tabular-nums"
                  >
                    {pageNumber}
                  </Button>
                ))}

                {pageWindow[pageWindow.length - 1] < totalPages && (
                  <>
                    {pageWindow[pageWindow.length - 1] < totalPages - 1 && (
                      <span className="px-1 text-xs text-muted-foreground">…</span>
                    )}
                    <Button variant="outline" size="sm" className="h-8 w-8 p-0 tabular-nums" onClick={() => handlePageChange(totalPages)}>
                      {totalPages}
                    </Button>
                  </>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage >= totalPages}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {user?.email && (
        <Modal
          id="call-detail-modal"
          isOpen={isOpen}
          onRequestClose={closeModal}
          contentLabel="Call detail"
          className="modal bg-card text-card-foreground border border-border rounded-xl shadow-float"
          overlayClassName="overlay backdrop-blur-sm"
        >
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-border shrink-0">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-foreground">Call detail</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                What the agent recorded on this call.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={closeModal} className="h-8 w-8 p-0 shrink-0" aria-label="Close call detail">
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="px-5 pt-4 shrink-0">
            <div className="flex text-sm gap-1 bg-muted p-1 rounded-lg">
              {[
                { key: "summary", label: "Summary" },
                { key: "callRecording", label: "Recording" },
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleSectionClick(tab.key)}
                  className={cn(
                    "flex-1 px-4 py-1.5 rounded-md text-xs font-medium transition-colors",
                    selectedSection === tab.key
                      ? "bg-card shadow-xs text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {selectedSection === "summary" && (
              <div className="text-foreground leading-relaxed">
                {callDetail.summary ? (
                  (() => {
                    // Try to extract summary, call output, and JSON from the summary string
                    const summaryText = callDetail.summary;
                    const jsonMatch = summaryText.match(/({[\s\S]*})/);
                    let summaryPart = summaryText;
                    let callOutput = '';
                    let structuredData = {};
                    if (jsonMatch) {
                      summaryPart = summaryText.substring(0, jsonMatch.index).trim();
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
                      <div className="space-y-5">
                        {summaryPart && (
                          <div>
                            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Summary</h4>
                            <p className="text-sm text-foreground whitespace-pre-line leading-relaxed">{summaryPart}</p>
                          </div>
                        )}
                        {callOutput && (
                          <div>
                            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Call outcome</h4>
                            <p className="text-sm text-foreground">{callOutput.replace('Call Output: ', '')}</p>
                          </div>
                        )}
                        {/*
                          `Object.keys(x) > 0` compares an array with a number and is
                          always false, so this block never rendered — the structured
                          data the agent captured was silently dropped.
                        */}
                        {structuredData && Object.keys(structuredData).length > 0 && (
                          <div>
                            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Captured details</h4>
                            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground space-y-1">
                              <div><strong className="font-medium">Meeting booked:</strong> {structuredData.meeting_booked ? 'Yes' : 'No'}</div>
                              {structuredData.meeting_booked && (
                                <>
                                  <div><strong className="font-medium">Preferred date:</strong> {structuredData.meeting_demo_preferred_date || '—'}</div>
                                  <div><strong className="font-medium">Preferred time:</strong> {structuredData.meeting_demo_preferred_time || '—'}</div>
                                </>
                              )}
                              <div><strong className="font-medium">Company name:</strong> {structuredData.company_name || '—'}</div>
                              <div><strong className="font-medium">Company size:</strong> {structuredData.company_size || '—'}</div>
                              {structuredData.call_later_date && (
                                <div><strong className="font-medium">Callback date:</strong> {structuredData.call_later_date}</div>
                              )}
                              {structuredData.call_late_Time && (
                                <div><strong className="font-medium">Callback time:</strong> {structuredData.call_late_Time}</div>
                              )}
                              {structuredData.Bant_score && (
                                <div className="pt-1">
                                  <strong className="font-medium">BANT score</strong>
                                  <ul className="ml-4 list-disc text-muted-foreground">
                                    <li>Budget: {structuredData.Bant_score.budget}</li>
                                    <li>Authority: {structuredData.Bant_score.authority}</li>
                                    <li>Need: {structuredData.Bant_score.need}</li>
                                    <li>Timing: {structuredData.Bant_score.timing}</li>
                                    <li>Total: {structuredData.Bant_score.total_Bant_score}</li>
                                  </ul>
                                </div>
                              )}
                              <div className="pt-1"><strong className="font-medium">Voice agent mismatch:</strong> {structuredData.category_mismatch ? 'Yes' : 'No'}</div>
                              <div><strong className="font-medium">Already purchased:</strong> {structuredData.already_purchased ? 'Yes' : 'No'}</div>
                              <div><strong className="font-medium">Not interested:</strong> {structuredData.not_interested ? 'Yes' : 'No'}</div>
                              {structuredData.products_recommended && Object.values(structuredData.products_recommended).some(Boolean) && (
                                <div className="pt-1">
                                  <strong className="font-medium">Products recommended</strong>
                                  <ul className="ml-4 list-disc text-muted-foreground">
                                    {Object.entries(structuredData.products_recommended).map(([key, value]) => (
                                      value && <li key={key}>{key.replace(/_/g, ' ')}: {value}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                        {/* Parsing failed — fall back to rendering the raw summary */}
                        {!structuredData && (
                          <div className="prose prose-sm dark:prose-invert max-w-none">
                            {summaryText.split('\n').map((section, index) => {
                              if (section.startsWith('# ')) {
                                return <h1 key={index} className="text-lg font-bold text-foreground mb-3">{section.replace('# ', '')}</h1>;
                              }
                              if (section.startsWith('## ')) {
                                return <h2 key={index} className="text-base font-semibold text-foreground mb-2">{section.replace('## ', '')}</h2>;
                              }
                              if (section.startsWith('### ')) {
                                return <h3 key={index} className="text-sm font-medium text-foreground mb-2">{section.replace('### ', '')}</h3>;
                              }
                              if (section.startsWith('- ')) {
                                return <li key={index} className="ml-4 list-disc">{section.replace('- ', '')}</li>;
                              }
                              if (/^\d+\.\s/.test(section)) {
                                return <li key={index} className="ml-4 list-decimal">{section.replace(/^\d+\.\s/, '')}</li>;
                              }
                              if (section.startsWith('**') && section.endsWith('**')) {
                                return <p key={index} className="font-bold">{section.replace(/\*\*/g, '')}</p>;
                              }
                              if (section.trim()) {
                                return <p key={index} className="mb-3">{section}</p>;
                              }
                              return null;
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <div className="text-center py-12">
                    <p className="text-sm font-medium text-foreground">No summary for this call</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto leading-relaxed">
                      Summaries are written after a call connects and completes. Calls that
                      went unanswered never produce one.
                    </p>
                  </div>
                )}
              </div>
            )}

            {selectedSection === "callRecording" && (() => {
              const callId = callDetail.callId || callDetail.id;
              const recordingUrl = recordingUrls[callId];
              const isLoadingRecording = loadingRecordings[callId];

              return (
                <div className="space-y-3">
                  {recordingUrl ? (
                    <audio controls className="w-full" preload="none">
                      <source src={recordingUrl} type="audio/wav" />
                      <source src={recordingUrl} type="audio/mpeg" />
                      <source src={recordingUrl} type="audio/mp3" />
                      Your browser does not support audio playback.
                    </audio>
                  ) : isLoadingRecording ? (
                    <div className="flex items-center justify-center gap-2 py-12">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">Fetching recording…</span>
                    </div>
                  ) : (
                    <div className="text-center py-12">
                      <p className="text-sm font-medium text-foreground">Recording not loaded</p>
                      <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto leading-relaxed">
                        Recordings are fetched on demand so the list stays fast.
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-4 gap-1.5"
                        onClick={async () => { if (callId) await fetchCallRecording(callId); }}
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        Load recording
                      </Button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default CallLogsPage;
