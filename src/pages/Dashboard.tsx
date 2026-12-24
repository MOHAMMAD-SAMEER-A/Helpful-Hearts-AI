import { useEffect, useState, useCallback, useMemo } from "react";
import { useSearchParams, Link } from "react-router-dom";
import {
  Search,
  Sparkles,
  MessageSquare,
  Flag,
  MapPin,
  Loader2,
  HandHeart,
  RefreshCw,
  User,
  Inbox,
  Star,
} from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AIChatbot from "@/components/AIChatbot";
import CoordinationDrawer from "@/components/CoordinationDrawer";
import ReportDialog from "@/components/ReportDialog";
import ProfileSettingsCard from "@/components/ProfileSettingsCard";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import {
  HELP_CATEGORIES,
  URGENCY_LEVELS,
  REQUEST_STATUSES,
  getCategoryLabel,
  getUrgencyMeta,
  getStatusMeta,
} from "@/lib/community";
import type { Database } from "@/integrations/supabase/types";

type PublicRequest = Database["public"]["Views"]["public_help_requests"]["Row"];

interface SmartMatchItem {
  requestId: string;
  title: string;
  category: string;
  urgency: string;
  location: string;
  pincode?: string | null;
  skillsNeeded?: string[];
  details: string;
  createdAt: string;
  matchScore: number;
  matchReasons: string[];
}

const PAGE_SIZE = 9;

const Dashboard = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [requests, setRequests] = useState<PublicRequest[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  // Filters & pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [urgencyFilter, setUrgencyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Smart matches
  const [matches, setMatches] = useState<SmartMatchItem[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);

  // Drawer & report
  const [activeRequest, setActiveRequest] = useState<PublicRequest | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ id: string; label: string } | null>(null);

  const loadRequests = useCallback(async () => {
    setLoadingFeed(true);
    try {
      const { data, error } = await supabase
        .from("public_help_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      setRequests(data ?? []);
    } catch (err: unknown) {
      toast({
        title: "Could Not Load Feed",
        description: err instanceof Error ? err.message : "Please refresh and try again.",
        variant: "destructive",
      });
    } finally {
      setLoadingFeed(false);
    }
  }, [toast]);

  const loadSmartMatches = useCallback(async () => {
    if (!user) return;
    setLoadingMatches(true);
    try {
      const { data, error } = await supabase.functions.invoke("find-matches", {
        body: { limit: 12 },
      });
      if (error) throw error;
      setMatches((data?.matches ?? []) as SmartMatchItem[]);
    } catch (err: unknown) {
      toast({
        title: "Smart Match Unavailable",
        description: err instanceof Error ? err.message : "Could not load smart matches right now.",
        variant: "destructive",
      });
    } finally {
      setLoadingMatches(false);
    }
  }, [user, toast]);

  useEffect(() => {
    loadRequests();
    loadSmartMatches();
  }, [loadRequests, loadSmartMatches]);

  // Deep-link ?request=<id> from notifications
  useEffect(() => {
    const reqId = searchParams.get("request");
    if (!reqId || requests.length === 0) return;
    const found = requests.find((r) => r.id === reqId);
    if (found) {
      setActiveRequest(found);
      setDrawerOpen(true);
      searchParams.delete("request");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, requests, setSearchParams]);

  // Keep active drawer request in sync after refresh
  useEffect(() => {
    if (!activeRequest) return;
    const refreshed = requests.find((r) => r.id === activeRequest.id);
    if (refreshed) setActiveRequest(refreshed);
  }, [requests, activeRequest]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      const normalizedStatus = r.status === "pending" ? "open" : r.status;
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (urgencyFilter !== "all" && r.urgency !== urgencyFilter) return false;
      if (statusFilter !== "all" && normalizedStatus !== statusFilter) return false;
      if (q) {
        const hay = `${r.title} ${r.details} ${r.location} ${r.category} ${(r.skills_needed ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, searchQuery, categoryFilter, urgencyFilter, statusFilter]);

  const myRequests = useMemo(
    () => requests.filter((r) => user && r.user_id === user.id),
    [requests, user]
  );

  const helpingRequests = useMemo(
    () => requests.filter((r) => user && r.matched_volunteer_id === user.id),
    [requests, user]
  );

  const handleClaim = async (requestId: string) => {
    if (!user || claimingId) return;
    setClaimingId(requestId);
    try {
      const { error } = await supabase.rpc("claim_help_request", {
        _request_id: requestId,
      });
      if (error) throw error;

      toast({
        title: "You're Matched!",
        description: "Open the coordination thread to confirm a safe handoff.",
      });

      // Refresh feed and matches
      await Promise.all([loadRequests(), loadSmartMatches()]);
    } catch (err: unknown) {
      toast({
        title: "Could Not Claim Request",
        description: err instanceof Error ? err.message : "Someone may have already claimed this request.",
        variant: "destructive",
      });
    } finally {
      setClaimingId(null);
    }
  };

  const openThread = (req: PublicRequest) => {
    setActiveRequest(req);
    setDrawerOpen(true);
  };

  const renderRequestCard = (req: PublicRequest) => {
    const statusMeta = getStatusMeta(req.status);
    const urgencyMeta = getUrgencyMeta(req.urgency);
    const isOwner = Boolean(user && req.user_id === user.id);
    const isHelper = Boolean(user && req.matched_volunteer_id === user.id);
    const normalizedStatus = req.status === "pending" ? "open" : req.status;

    return (
      <Card key={req.id} className="p-5 flex flex-col gap-3 hover:shadow-[var(--shadow-soft)] transition-shadow">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <Badge className={`text-[11px] ${statusMeta.badgeClass}`}>{statusMeta.label}</Badge>
            <Badge className={`text-[11px] ${urgencyMeta.badgeClass}`}>{urgencyMeta.label}</Badge>
            <Badge variant="outline" className="text-[11px]">
              {getCategoryLabel(req.category)}
            </Badge>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
            aria-label={`Report ${req.title}`}
            onClick={() => setReportTarget({ id: req.id, label: req.title })}
          >
            <Flag className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="space-y-1 flex-1">
          <h3 className="font-semibold text-base leading-snug">{req.title}</h3>
          <p className="text-sm text-muted-foreground line-clamp-3">{req.details}</p>
        </div>

        {req.skills_needed && req.skills_needed.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {req.skills_needed.map((skill) => (
              <Badge key={skill} variant="secondary" className="text-[10px]">
                {skill}
              </Badge>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
            {req.location}
            {req.pincode ? ` (${req.pincode})` : ""}
          </span>
          <span className="inline-flex items-center gap-1 shrink-0">
            {req.requester_display_name}
            {req.requester_rating > 0 && (
              <span className="inline-flex items-center gap-0.5 text-amber-600">
                <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                {Number(req.requester_rating).toFixed(1)}
              </span>
            )}
          </span>
        </div>

        <div className="flex gap-2 pt-1">
          {!isOwner && !isHelper && normalizedStatus === "open" && (
            <Button
              size="sm"
              variant="hero"
              className="flex-1 gap-1.5"
              disabled={claimingId === req.id}
              onClick={() => handleClaim(req.id)}
            >
              {claimingId === req.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HandHeart className="h-3.5 w-3.5" />
              )}
              Step Up &amp; Help
            </Button>
          )}
          {(isOwner || isHelper) && (
            <Button size="sm" variant="default" className="flex-1 gap-1.5" onClick={() => openThread(req)}>
              <MessageSquare className="h-3.5 w-3.5" />
              {normalizedStatus === "completed" ? "View & Rate" : "Coordinate Thread"}
            </Button>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 container py-10 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold">Community Hub</h1>
            <p className="text-muted-foreground">
              Browse live requests, inspect explainable smart matches, and coordinate safely in real time.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { loadRequests(); loadSmartMatches(); }}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button variant="hero" size="sm" asChild>
              <Link to="/#get-help">New Request</Link>
            </Button>
          </div>
        </div>

        <Tabs defaultValue="feed" className="space-y-6">
          <TabsList className="flex flex-wrap h-auto gap-1 justify-start">
            <TabsTrigger value="feed" className="gap-1.5">
              Community Feed ({filteredRequests.length})
            </TabsTrigger>
            <TabsTrigger value="matches" className="gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Smart Matches ({matches.length})
            </TabsTrigger>
            <TabsTrigger value="mine">My Requests ({myRequests.length})</TabsTrigger>
            <TabsTrigger value="helping">Helping ({helpingRequests.length})</TabsTrigger>
            <TabsTrigger value="profile" className="gap-1.5">
              <User className="h-3.5 w-3.5" />
              Profile
            </TabsTrigger>
          </TabsList>

          {/* Community Feed */}
          <TabsContent value="feed" className="space-y-6">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative sm:col-span-2 lg:col-span-1">
                <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                <Input
                  placeholder="Search requests, skills, area..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className="pl-9"
                  aria-label="Search community requests"
                />
              </div>
              <Select value={categoryFilter} onValueChange={(v) => { setCategoryFilter(v); setVisibleCount(PAGE_SIZE); }}>
                <SelectTrigger aria-label="Filter by category">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {HELP_CATEGORIES.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={urgencyFilter} onValueChange={(v) => { setUrgencyFilter(v); setVisibleCount(PAGE_SIZE); }}>
                <SelectTrigger aria-label="Filter by urgency">
                  <SelectValue placeholder="All Urgencies" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Urgencies</SelectItem>
                  {URGENCY_LEVELS.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setVisibleCount(PAGE_SIZE); }}>
                <SelectTrigger aria-label="Filter by status">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {REQUEST_STATUSES.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {loadingFeed ? (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Card key={idx} className="p-5 space-y-3">
                    <Skeleton className="h-5 w-32" />
                    <Skeleton className="h-6 w-3/4" />
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-9 w-full" />
                  </Card>
                ))}
              </div>
            ) : filteredRequests.length === 0 ? (
              <Card className="p-12 text-center space-y-3">
                <Inbox className="h-10 w-10 mx-auto text-muted-foreground/40" />
                <h3 className="text-lg font-semibold">No matching requests</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Try clearing filters or post a new community help request to get started.
                </p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearchQuery("");
                    setCategoryFilter("all");
                    setUrgencyFilter("all");
                    setStatusFilter("all");
                  }}
                >
                  Clear Filters
                </Button>
              </Card>
            ) : (
              <>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredRequests.slice(0, visibleCount).map(renderRequestCard)}
                </div>
                {visibleCount < filteredRequests.length && (
                  <div className="text-center pt-2">
                    <Button variant="outline" onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}>
                      Load More ({filteredRequests.length - visibleCount} remaining)
                    </Button>
                  </div>
                )}
              </>
            )}
          </TabsContent>

          {/* Explainable Smart Matches */}
          <TabsContent value="matches" className="space-y-4">
            {loadingMatches ? (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Card key={idx} className="p-5 space-y-3">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-6 w-3/4" />
                    <Skeleton className="h-14 w-full" />
                  </Card>
                ))}
              </div>
            ) : matches.length === 0 ? (
              <Card className="p-12 text-center space-y-3">
                <Sparkles className="h-10 w-10 mx-auto text-primary/40" />
                <h3 className="text-lg font-semibold">No open smart matches yet</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Add your skills, service area, and availability in the Profile tab to unlock higher-quality explainable matches.
                </p>
              </Card>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                {matches.map((item) => (
                  <Card key={item.requestId} className="p-5 flex flex-col gap-3 border-primary/25 bg-primary/5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="default" className="gap-1">
                        <Sparkles className="h-3 w-3" />
                        {item.matchScore}% Match
                      </Badge>
                      <Badge className={getUrgencyMeta(item.urgency).badgeClass}>
                        {getUrgencyMeta(item.urgency).label}
                      </Badge>
                    </div>
                    <p className="text-xs font-medium text-primary">
                      {item.matchScore}% Match
                      {item.matchReasons?.length ? ` • ${item.matchReasons.join(" • ")}` : ""}
                    </p>
                    <div className="space-y-1 flex-1">
                      <h3 className="font-semibold text-base">{item.title}</h3>
                      <p className="text-sm text-muted-foreground line-clamp-3">{item.details}</p>
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-primary" />
                      {item.location}
                      {item.pincode ? ` (${item.pincode})` : ""}
                    </div>
                    <Button
                      size="sm"
                      variant="hero"
                      disabled={claimingId === item.requestId}
                      onClick={() => handleClaim(item.requestId)}
                      className="gap-1.5"
                    >
                      {claimingId === item.requestId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <HandHeart className="h-3.5 w-3.5" />
                      )}
                      Accept &amp; Help
                    </Button>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* My Requests */}
          <TabsContent value="mine">
            {myRequests.length === 0 ? (
              <Card className="p-12 text-center space-y-3">
                <h3 className="text-lg font-semibold">You haven&apos;t posted any requests yet</h3>
                <p className="text-sm text-muted-foreground">
                  Need a hand with groceries, a ride, or local errands? Let our community know.
                </p>
                <Button variant="hero" asChild>
                  <Link to="/#get-help">Post a Request</Link>
                </Button>
              </Card>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                {myRequests.map(renderRequestCard)}
              </div>
            )}
          </TabsContent>

          {/* Helping */}
          <TabsContent value="helping">
            {helpingRequests.length === 0 ? (
              <Card className="p-12 text-center space-y-3">
                <h3 className="text-lg font-semibold">No active helps yet</h3>
                <p className="text-sm text-muted-foreground">
                  Browse the Community Feed or Smart Matches tab to lend a hand to a neighbor.
                </p>
              </Card>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                {helpingRequests.map(renderRequestCard)}
              </div>
            )}
          </TabsContent>

          {/* Profile */}
          <TabsContent value="profile">
            <ProfileSettingsCard />
          </TabsContent>
        </Tabs>
      </main>
      <Footer />
      <AIChatbot />

      <CoordinationDrawer
        request={activeRequest}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onUpdated={() => {
          loadRequests();
          loadSmartMatches();
        }}
      />

      {reportTarget && (
        <ReportDialog
          open={Boolean(reportTarget)}
          onOpenChange={(openState) => {
            if (!openState) setReportTarget(null);
          }}
          targetType="help_request"
          targetId={reportTarget.id}
          targetLabel={reportTarget.label}
        />
      )}
    </div>
  );
};

export default Dashboard;
