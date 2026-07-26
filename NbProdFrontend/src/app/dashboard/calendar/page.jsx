"use client";

import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/app/allutils/hooks/useApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { SummaryStrip, SummaryFact } from "@/components/ui/settings-section";
import {
  Calendar as CalendarIcon,
  ExternalLink,
  RefreshCw,
  CalendarDays,
  Mail,
  Phone,
  Clock,
  Search,
  ChevronRight,
  CalendarX,
  Link2Off,
} from "lucide-react";
import { format, parseISO, isToday, isTomorrow, isPast, isThisWeek } from "date-fns";
import EventDetailModal from "@/components/calendar/EventDetailModal";
import { useLocalization } from "@/hooks/useLocalization";
import { cn } from "@/lib/utils";

const VIEW_MODES = [
  { value: 'MONTH', label: 'Month' },
  { value: 'WEEK', label: 'Week' },
  { value: 'DAY', label: 'Day' },
  { value: 'AGENDA', label: 'Agenda' }
];

const COMMON_TIMEZONES = [
  { value: 'UTC', label: 'UTC' },
  { value: 'America/New_York', label: 'Eastern Time (ET)' },
  { value: 'America/Chicago', label: 'Central Time (CT)' },
  { value: 'America/Denver', label: 'Mountain Time (MT)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT)' },
  { value: 'Europe/London', label: 'London (GMT)' },
  { value: 'Europe/Paris', label: 'Paris (CET)' },
  { value: 'Asia/Dubai', label: 'Dubai (GST)' },
  { value: 'Asia/Kolkata', label: 'India (IST)' },
  { value: 'Asia/Tokyo', label: 'Tokyo (JST)' },
  { value: 'Australia/Sydney', label: 'Sydney (AEDT)' }
];

const DATE_RANGE_OPTIONS = [
  { value: 'today', label: 'Today' },
  { value: 'todayAndFuture', label: 'Today & upcoming' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'thisWeek', label: 'This week' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'nextMonth', label: 'Next month' }
];

/*
 * Booking states map onto the functional state tokens, never onto invented
 * hues. The accent rail on the left of each row is what makes the list read as
 * a schedule rather than a stack of identical cards.
 */
const STATUS_STYLES = {
  today:    { label: "Today",    rail: "bg-success",             pill: "border-success/40 text-success",       dot: "bg-success" },
  tomorrow: { label: "Tomorrow", rail: "bg-foreground/40",       pill: "border-border text-foreground",        dot: "bg-foreground/60" },
  upcoming: { label: "Upcoming", rail: "bg-border",              pill: "border-border text-muted-foreground",  dot: "bg-muted-foreground/50" },
  past:     { label: "Past",     rail: "bg-border",              pill: "border-border text-muted-foreground",  dot: "bg-muted-foreground/40" },
  unknown:  { label: "No date",  rail: "bg-border",              pill: "border-border text-muted-foreground",  dot: "bg-muted-foreground/40" },
};

function BookingSkeleton() {
  return (
    <div className="space-y-2">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="rounded-lg border border-border bg-card p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-52" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full shrink-0" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BookingsPage() {
  const api = useApi();
  const { settings: localizationSettings, isLoading: isLoadingLocalization } = useLocalization();

  // State for calendar settings
  const [viewMode, setViewMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('calendar-view-mode') || 'AGENDA';
    }
    return 'AGENDA';
  });

  // Initialize timezone - check localStorage first, then the user's saved timezone
  const [timezone, setTimezone] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedTimezone = localStorage.getItem('calendar-timezone');
      if (savedTimezone) return savedTimezone;
    }
    // Default to UTC temporarily (updated once localization loads)
    return 'UTC';
  });

  // Adopt the account timezone unless the user has explicitly chosen one here.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!isLoadingLocalization && localizationSettings?.timezone) {
      const savedTimezone = localStorage.getItem('calendar-timezone');
      if (!savedTimezone) {
        setTimezone(localizationSettings.timezone);
        localStorage.setItem('calendar-timezone', localizationSettings.timezone);
      }
    }
  }, [localizationSettings?.timezone, isLoadingLocalization]);

  const [selectedCalendars, setSelectedCalendars] = useState([]);
  // Embed viewport height. Fixed by design — kept as a value the embed request
  // carries, not as a control, since nothing on this page changes it.
  const height = 800;

  // State for bookings
  const [dateRange, setDateRange] = useState('todayAndFuture');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('calendar-selected-category') || 'all';
    }
    return 'all';
  });

  // Persist voice-agent selection
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('calendar-selected-category', selectedCategory);
    }
  }, [selectedCategory]);

  const [selectedBooking, setSelectedBooking] = useState(null);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [expandedBookings, setExpandedBookings] = useState(new Set());

  // Calculate date range based on selection (using UTC to match backend)
  const { startDate, endDate } = useMemo(() => {
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));

    switch (dateRange) {
      case 'today': {
        const endOfToday = new Date(today);
        endOfToday.setUTCHours(23, 59, 59, 999);
        return { startDate: today, endDate: endOfToday };
      }
      case 'todayAndFuture': {
        const futureEnd = new Date(today);
        futureEnd.setUTCDate(futureEnd.getUTCDate() + 90);
        futureEnd.setUTCHours(23, 59, 59, 999);
        return { startDate: today, endDate: futureEnd };
      }
      case 'tomorrow': {
        /*
         * "Tomorrow" is one day. The end was previously advanced a further day
         * past the start, so this option quietly returned two days of bookings.
         */
        const tomorrow = new Date(today);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
        const tomorrowEnd = new Date(tomorrow);
        tomorrowEnd.setUTCHours(23, 59, 59, 999);
        return { startDate: tomorrow, endDate: tomorrowEnd };
      }
      case 'thisWeek': {
        // Sunday through Saturday — seven days, not eight.
        const weekStart = new Date(today);
        weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
        const weekEnd = new Date(weekStart);
        weekEnd.setUTCDate(weekStart.getUTCDate() + 6);
        weekEnd.setUTCHours(23, 59, 59, 999);
        return { startDate: weekStart, endDate: weekEnd };
      }
      case 'thisMonth': {
        const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1, 0, 0, 0, 0));
        const monthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        return { startDate: monthStart, endDate: monthEnd };
      }
      case 'nextMonth': {
        const nextMonthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1, 0, 0, 0, 0));
        const nextMonthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 2, 0, 23, 59, 59, 999));
        return { startDate: nextMonthStart, endDate: nextMonthEnd };
      }
      default: {
        const defaultEnd = new Date(today);
        defaultEnd.setUTCDate(defaultEnd.getUTCDate() + 30);
        defaultEnd.setUTCHours(23, 59, 59, 999);
        return { startDate: today, endDate: defaultEnd };
      }
    }
  }, [dateRange]);

  // Fetch bookings for date range
  const { data: bookingsData, isLoading: bookingsLoading, isFetching: bookingsFetching, refetch: refetchBookings } = useQuery({
    queryKey: ["bookings-for-range", startDate, endDate],
    queryFn: async () => {
      const start = startDate.toISOString().split('T')[0];
      const end = endDate.toISOString().split('T')[0];
      const res = await api.get(`/lead/booked-for-range?start=${start}&end=${end}`);
      return res.data;
    },
    retry: 1,
  });

  const bookings = bookingsData?.data || [];
  const categoryMap = bookingsData?.categoryMap || {};

  const getLeadName = (booking) => {
    if (booking.firstName || booking.lastName) {
      return `${booking.firstName || ''} ${booking.lastName || ''}`.trim() || booking.name || 'Unnamed lead';
    }
    return booking.name || 'Unnamed lead';
  };

  const toggleBookingExpanded = (bookingId) => {
    setExpandedBookings(prev => {
      const newSet = new Set(prev);
      if (newSet.has(bookingId)) {
        newSet.delete(bookingId);
      } else {
        newSet.add(bookingId);
      }
      return newSet;
    });
  };

  // Filter bookings
  const filteredBookings = useMemo(() => {
    let filtered = bookings;

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(booking => {
        const name = getLeadName(booking).toLowerCase();
        const email = (booking.email || '').toLowerCase();
        const phone = (booking.phone || '').toLowerCase();
        return name.includes(query) || email.includes(query) || phone.includes(query);
      });
    }

    if (selectedCategory !== 'all') {
      filtered = filtered.filter(booking => {
        if (!booking.category) return false;
        const bookingCatId = booking.category._id ? booking.category._id.toString() : booking.category.toString();
        return bookingCatId === selectedCategory;
      });
    }

    return [...filtered].sort((a, b) => {
      const dateA = a.lastBookingDetails?.eventDateTime ? new Date(a.lastBookingDetails.eventDateTime) : new Date(0);
      const dateB = b.lastBookingDetails?.eventDateTime ? new Date(b.lastBookingDetails.eventDateTime) : new Date(0);
      return dateA - dateB;
    });
  }, [bookings, searchQuery, selectedCategory]);

  // Unique voice agents present in the result set
  const categories = useMemo(() => {
    const cats = new Set();
    bookings.forEach(booking => {
      if (booking.category) {
        const catId = booking.category._id ? booking.category._id.toString() : booking.category.toString();
        cats.add(catId);
      }
    });
    return Array.from(cats);
  }, [bookings]);

  // Build the agent-name map from the bookings (in case the backend omits it)
  const categoryMapFromBookings = useMemo(() => {
    const map = {};
    bookings.forEach(booking => {
      if (booking.category) {
        const catId = booking.category._id ? booking.category._id.toString() : booking.category.toString();
        const catName = booking.category.category || booking.category.name || categoryMap[catId];
        if (catName) {
          map[catId] = catName;
        }
      }
    });
    return { ...categoryMap, ...map };
  }, [bookings, categoryMap]);

  /*
   * NOTE: the previous build force-selected the first voice agent whenever the
   * selection was "all". Because "all" is also what gets persisted, choosing
   * "All voice agents" was immediately overwritten on the next render and the
   * option could never actually be applied. "All" is a legitimate choice and is
   * now the default, so no auto-selection effect is needed.
   */

  // Counts for the summary strip — computed before any filtering so the strip
  // describes the range, not the current search.
  const counts = useMemo(() => {
    let today = 0, week = 0;
    bookings.forEach(b => {
      const dt = b.lastBookingDetails?.eventDateTime;
      if (!dt) return;
      try {
        const d = parseISO(dt);
        if (isToday(d)) today += 1;
        if (isThisWeek(d, { weekStartsOn: 1 })) week += 1;
      } catch { /* unparseable date — not counted */ }
    });
    return { today, week };
  }, [bookings]);

  // Fetch calendar list
  const { data: calendarsData, isLoading: calendarsLoading } = useQuery({
    queryKey: ["calendar-list"],
    queryFn: async () => {
      const res = await api.get("/api/integrations/calendar/google/calendars");
      return res.data;
    },
    retry: 1,
    enabled: true,
  });

  const calendars = calendarsData?.calendars || [];

  // Initialize selected calendars with the primary calendar
  useEffect(() => {
    if (calendars.length > 0 && selectedCalendars.length === 0) {
      const primary = calendars.find((cal) => cal.primary) || calendars[0];
      setSelectedCalendars([primary.id]);
    }
  }, [calendars, selectedCalendars.length]);

  const buildEmbedParams = () => {
    const params = {
      mode: viewMode,
      ctz: timezone,
      height: height.toString(),
      wkst: '1',
      showTitle: '1',
      showNav: '1',
      showDate: '1',
      showPrint: '0',
      showTabs: '1',
      showCalendars: '1',
      showTz: '0'
    };

    if (selectedCalendars.length > 0) {
      params.calendarIds = selectedCalendars.join(',');
    }

    return params;
  };

  // Fetch Google Calendar embed URL with current settings
  const { data: embedData, isLoading, refetch } = useQuery({
    queryKey: ["calendar-embed-url", viewMode, timezone, selectedCalendars, height],
    queryFn: async () => {
      const params = buildEmbedParams();
      const queryString = new URLSearchParams(params).toString();
      const res = await api.get(`/api/integrations/calendar/google/embed-url?${queryString}`);
      return res.data;
    },
    retry: 1,
    enabled: calendars.length > 0 || selectedCalendars.length > 0,
  });

  const embedUrl = embedData?.embedUrl;
  const calendarEmail = embedData?.calendarEmail;

  // Save preferences (but don't persist UTC before localization has loaded)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('calendar-view-mode', viewMode);
      if (timezone !== 'UTC' || localStorage.getItem('calendar-timezone')) {
        localStorage.setItem('calendar-timezone', timezone);
      }
    }
  }, [viewMode, timezone]);

  const handleRefresh = () => {
    refetch();
    refetchBookings();
  };

  const handleOpenInGoogleCalendar = () => {
    if (embedUrl) {
      window.open(embedUrl.replace("/embed", ""), "_blank");
    }
  };

  const formatBookingDateTime = (dateTime) => {
    if (!dateTime) return 'No date set';
    try {
      return format(parseISO(dateTime), 'EEE d MMM · h:mm a');
    } catch {
      return dateTime;
    }
  };

  const getBookingStatus = (dateTime) => {
    if (!dateTime) return STATUS_STYLES.unknown;
    try {
      const date = parseISO(dateTime);
      if (isToday(date)) return STATUS_STYLES.today;
      if (isTomorrow(date)) return STATUS_STYLES.tomorrow;
      if (isPast(date)) return STATUS_STYLES.past;
      return STATUS_STYLES.upcoming;
    } catch {
      return STATUS_STYLES.unknown;
    }
  };

  const formatStructuredDataKey = (key) => {
    return key
      .replace(/_/g, ' ')
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (str) => str.toUpperCase())
      .trim();
  };

  const hasFilters = !!searchQuery || selectedCategory !== 'all';
  const rangeLabel = DATE_RANGE_OPTIONS.find(o => o.value === dateRange)?.label ?? 'this range';
  const calendarConnected = calendars.length > 0;

  return (
    <div className="p-4 sm:p-6 max-w-[1800px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Bookings</h1>
            <p className="text-sm text-muted-foreground">
              Meetings your voice agents booked, alongside your calendar.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleRefresh}
            disabled={isLoading || bookingsFetching}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", (isLoading || bookingsFetching) && "animate-spin")} />
            Refresh
          </Button>
          {embedUrl && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={handleOpenInGoogleCalendar}>
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Google
            </Button>
          )}
        </div>
      </div>

      {/* Lead with the answer: what's booked, and whether the calendar is live */}
      <SummaryStrip className="animate-fadeInUp">
        <SummaryFact
          label="Today"
          value={`${counts.today} ${counts.today === 1 ? "booking" : "bookings"}`}
          hint={counts.today > 0 ? "scheduled for today" : "nothing booked today"}
        />
        <SummaryFact
          label="This week"
          value={`${counts.week} ${counts.week === 1 ? "booking" : "bookings"}`}
          hint="Monday to Sunday"
        />
        <SummaryFact
          label={rangeLabel}
          value={`${bookings.length} total`}
          hint={hasFilters ? `${filteredBookings.length} shown after filters` : "in the selected range"}
        />
        <SummaryFact
          label="Calendar"
          value={calendarsLoading ? "Checking…" : calendarConnected ? "Connected" : "Not connected"}
          hint={calendarConnected ? (calendarEmail || "Google Calendar") : "connect to sync events"}
        />
      </SummaryStrip>

      {/* Split view: the bookings your agents made | the calendar they land in */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(360px,38%)_1fr] gap-5 items-start">

        {/* ── Bookings list ─────────────────────────────────────────────── */}
        <div className="rounded-xl border border-border bg-card ring-card overflow-hidden flex flex-col animate-fadeInUp" style={{ animationDelay: "50ms" }}>
          <div className="px-4 py-3 border-b border-border">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[15px] font-semibold tracking-tight text-foreground">Booked meetings</h2>
              <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                {filteredBookings.length} of {bookings.length}
              </span>
            </div>
          </div>

          {/* Filters */}
          <div className="px-4 py-3 border-b border-hairline space-y-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Search name, email or phone"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-9 text-sm"
                aria-label="Search bookings"
              />
            </div>
            <div className="flex gap-2">
              <Select value={dateRange} onValueChange={setDateRange}>
                <SelectTrigger className="h-9 text-sm flex-1" aria-label="Date range">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATE_RANGE_OPTIONS.map(option => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {categories.length > 0 && (
                <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                  <SelectTrigger className="h-9 text-sm flex-1" aria-label="Voice agent">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All voice agents</SelectItem>
                    {categories.map(catId => {
                      const catName = categoryMapFromBookings[catId];
                      return catName ? (
                        <SelectItem key={catId} value={catId}>{catName}</SelectItem>
                      ) : null;
                    })}
                  </SelectContent>
                </Select>
              )}
            </div>
            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setSearchQuery(''); setSelectedCategory('all'); }}
                className="h-7 text-xs text-muted-foreground -ml-2"
              >
                Clear filters
              </Button>
            )}
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto p-3 max-h-[720px]">
            {bookingsLoading ? (
              <BookingSkeleton />
            ) : filteredBookings.length === 0 ? (
              <div className="text-center px-4 py-16">
                <div className="h-11 w-11 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-3">
                  <CalendarX className="h-5 w-5 text-muted-foreground/60" />
                </div>
                <p className="text-sm font-medium text-foreground">
                  {hasFilters ? "No bookings match these filters" : `Nothing booked for ${rangeLabel.toLowerCase()}`}
                </p>
                <p className="text-xs text-muted-foreground mt-1.5 max-w-xs mx-auto leading-relaxed">
                  {hasFilters
                    ? "Clear the search or pick another voice agent to see the rest of the range."
                    : "When a voice agent books a meeting on a call, it appears here and on the calendar. Widen the range to look further ahead."}
                </p>
                {hasFilters ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => { setSearchQuery(''); setSelectedCategory('all'); }}
                  >
                    Clear filters
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => setDateRange('thisMonth')}
                  >
                    Look at this month
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredBookings.map((booking) => {
                  const bookingDate = booking.lastBookingDetails?.eventDateTime;
                  const status = getBookingStatus(bookingDate);
                  const structuredData = booking.lastBookingDetails?.structuredData || {};
                  const isExpanded = expandedBookings.has(booking._id);
                  const leadName = getLeadName(booking);
                  const eventId = booking.lastBookingDetails?.eventId;
                  const catId = booking.category
                    ? (booking.category._id ? booking.category._id.toString() : booking.category.toString())
                    : null;
                  const catName = catId
                    ? (categoryMapFromBookings[catId] || booking.category.category || booking.category.name)
                    : null;

                  return (
                    <div
                      key={booking._id}
                      className={cn(
                        "relative overflow-hidden rounded-lg border border-border bg-card transition-colors",
                        isExpanded ? "bg-accent/30" : "hover:bg-accent/40"
                      )}
                    >
                      {/* Status rail — the schedule cue, on a state token */}
                      <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 w-[3px]", status.rail)} />

                      <button
                        type="button"
                        onClick={() => toggleBookingExpanded(booking._id)}
                        aria-expanded={isExpanded}
                        className="w-full text-left flex items-center justify-between gap-3 pl-4 pr-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="font-medium text-sm text-foreground truncate">{leadName}</h3>
                            {catName && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground shrink-0 truncate max-w-[110px]">
                                {catName}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span className="tabular-nums truncate">{formatBookingDateTime(bookingDate)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
                            status.pill
                          )}>
                            <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", status.dot)} />
                            {status.label}
                          </span>
                          <ChevronRight
                            className={cn("h-4 w-4 text-muted-foreground transition-transform", isExpanded && "rotate-90")}
                          />
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="pl-4 pr-3 pb-3 pt-1 space-y-3 border-t border-hairline mt-1">
                          {(booking.email || booking.phone) && (
                            <div className="space-y-1 pt-2">
                              {booking.email && (
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <Mail className="h-3 w-3 shrink-0" />
                                  <a href={`mailto:${booking.email}`} className="hover:text-foreground hover:underline truncate">
                                    {booking.email}
                                  </a>
                                </div>
                              )}
                              {booking.phone && (
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <Phone className="h-3 w-3 shrink-0" />
                                  <a href={`tel:${booking.phone}`} className="font-mono hover:text-foreground hover:underline">
                                    {booking.phone}
                                  </a>
                                </div>
                              )}
                            </div>
                          )}

                          {Object.keys(structuredData).length > 0 && (
                            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 space-y-1">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Captured on the call
                              </p>
                              {Object.entries(structuredData)
                                .filter(([, value]) => value !== null && value !== undefined && value !== '')
                                .map(([key, value]) => (
                                  <div key={key} className="flex items-start gap-2 text-xs">
                                    <span className="text-muted-foreground min-w-[110px] shrink-0">
                                      {formatStructuredDataKey(key)}
                                    </span>
                                    <span className="text-foreground break-words flex-1">{String(value)}</span>
                                  </div>
                                ))}
                            </div>
                          )}

                          <div className="flex gap-2">
                            {eventId ? (
                              <Button
                                size="sm"
                                className="flex-1 text-xs h-8 gap-1.5"
                                onClick={() => {
                                  setSelectedEvent({ eventId });
                                  setSelectedBooking(booking);
                                  setEventModalOpen(true);
                                }}
                              >
                                <CalendarIcon className="h-3 w-3" />
                                Manage event
                              </Button>
                            ) : (
                              /*
                               * No linked event is a state, not a button. It used to
                               * render a disabled control labelled "No Event" whose
                               * click handler could never fire.
                               */
                              <span className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground">
                                <Link2Off className="h-3 w-3" />
                                No calendar event linked
                              </span>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 text-xs h-8"
                              onClick={() => { window.location.href = `/dashboard/leads/${booking._id}`; }}
                            >
                              Open lead
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Calendar ──────────────────────────────────────────────────── */}
        <div className="rounded-xl border border-border bg-card ring-card overflow-hidden flex flex-col animate-fadeInUp" style={{ animationDelay: "100ms" }}>
          {/* Product chrome around the embed, so it reads as part of the app */}
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-foreground">Calendar</h2>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                {calendarConnected
                  ? (selectedCalendars.length === 1
                      ? (calendars.find((c) => c.id === selectedCalendars[0])?.summary || calendarEmail || 'Google Calendar')
                      : `${selectedCalendars.length} calendars`)
                  : 'Not connected'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Select value={viewMode} onValueChange={setViewMode}>
                <SelectTrigger className="w-[110px] h-9 text-sm" aria-label="Calendar view">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VIEW_MODES.map(mode => (
                    <SelectItem key={mode.value} value={mode.value}>{mode.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={timezone} onValueChange={setTimezone}>
                <SelectTrigger className="w-[180px] h-9 text-sm" aria-label="Timezone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMMON_TIMEZONES.map(tz => (
                    <SelectItem key={tz.value} value={tz.value}>{tz.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {isLoading || calendarsLoading ? (
            <div className="p-4">
              <Skeleton className="w-full rounded-lg" style={{ height: `${height}px` }} />
            </div>
          ) : embedUrl ? (
            <div className="relative w-full flex-1 bg-background" style={{ minHeight: `${height}px` }}>
              <iframe
                src={embedUrl}
                style={{ border: 0, width: "100%", height: "100%" }}
                title="Google Calendar"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="px-6 py-20 text-center">
              <div className="h-12 w-12 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
                <CalendarIcon className="h-5 w-5 text-muted-foreground/60" />
              </div>
              <p className="text-sm font-semibold text-foreground">Google Calendar isn't connected</p>
              <p className="text-xs text-muted-foreground mt-1.5 max-w-sm mx-auto leading-relaxed">
                Connect a calendar and your voice agents can place meetings directly on it,
                check availability before booking, and reschedule from this page.
              </p>
              <Button
                size="sm"
                className="mt-5"
                onClick={() => { window.location.href = "/dashboard/integrations"; }}
              >
                Connect calendar
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Event Detail Modal */}
      <EventDetailModal
        event={selectedEvent}
        booking={selectedBooking}
        open={eventModalOpen}
        onOpenChange={(open) => {
          setEventModalOpen(open);
          if (!open) {
            setSelectedEvent(null);
            setSelectedBooking(null);
          }
        }}
        onEventUpdated={() => {
          refetchBookings();
          refetch();
        }}
        onEventDeleted={() => {
          refetchBookings();
          refetch();
          setEventModalOpen(false);
          setSelectedEvent(null);
          setSelectedBooking(null);
        }}
      />
    </div>
  );
}
