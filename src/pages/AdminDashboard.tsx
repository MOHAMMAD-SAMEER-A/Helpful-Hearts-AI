import { useEffect, useState, useCallback } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";
import {
  ShieldCheck,
  Users,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  Check,
  X,
  Loader2,
} from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { getCategoryLabel, getStatusMeta } from "@/lib/community";

interface AdminAnalytics {
  overview: {
    totalHelpRequests: number;
    openRequests: number;
    matchedRequests: number;
    inProgressRequests: number;
    completedRequests: number;
    cancelledRequests: number;
    resolutionRate: number;
    avgTimeToMatchHours: number | null;
    totalVolunteers: number;
    approvedVolunteers: number;
    pendingVolunteers: number;
    activeHelpers: number;
    openSafetyReports: number;
  };
  requestsByCategory: { category: string; count: number }[];
  requestsByUrgency: { urgency: string; count: number }[];
  recentActivity: {
    recentRequests: Array<{
      id: string;
      title?: string;
      category: string;
      urgency: string;
      location: string;
      status: string;
      created_at: string;
    }>;
    recentVolunteers: Array<{
      id: string;
      name: string;
      email: string;
      location: string;
      categories: string[];
      status: string;
      created_at: string;
    }>;
  };
  safetyReports: Array<{
    id: string;
    target_type: string;
    target_id: string;
    reason: string;
    details: string | null;
    status: string;
    created_at: string;
  }>;
}

const URGENCY_COLORS: Record<string, string> = {
  critical: "#ef4444",
  high: "#f59e0b",
  medium: "#8b5cf6",
  low: "#64748b",
};

const AdminDashboard = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const { data: res, error } = await supabase.functions.invoke("admin-analytics", {
        method: "GET",
      });
      if (error) throw error;
      setData(res as AdminAnalytics);
    } catch (err: unknown) {
      toast({
        title: "Failed to Load Analytics",
        description: err instanceof Error ? err.message : "Could not fetch admin analytics.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const updateVolunteerStatus = async (id: string, status: "approved" | "rejected") => {
    setActionId(id);
    try {
      const { error } = await supabase.from("volunteer_applications").update({ status }).eq("id", id);
      if (error) throw error;
      toast({
        title: `Volunteer ${status === "approved" ? "Approved" : "Rejected"}`,
        description: `Application status updated to ${status}.`,
      });
      loadAnalytics();
    } catch (err: unknown) {
      toast({
        title: "Action Failed",
        description: err instanceof Error ? err.message : "Could not update volunteer.",
        variant: "destructive",
      });
    } finally {
      setActionId(null);
    }
  };

  const resolveReport = async (id: string, status: "dismissed" | "actioned") => {
    if (!user) return;
    setActionId(id);
    try {
      const { error } = await supabase
        .from("safety_reports")
        .update({
          status,
          reviewed_by: user.id,
          resolution_note: status === "actioned" ? "Reviewed and actioned by moderator." : "Reviewed and dismissed.",
        })
        .eq("id", id);
      if (error) throw error;
      toast({
        title: "Report Updated",
        description: `Safety report marked as ${status}.`,
      });
      loadAnalytics();
    } catch (err: unknown) {
      toast({
        title: "Action Failed",
        description: err instanceof Error ? err.message : "Could not update safety report.",
        variant: "destructive",
      });
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 container py-10 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs text-primary font-semibold uppercase tracking-wide mb-1">
              <ShieldCheck className="h-4 w-4" />
              Admin &amp; Impact Console
            </div>
            <h1 className="text-3xl font-bold">Community Analytics &amp; Moderation</h1>
          </div>
          <Button variant="outline" size="sm" onClick={loadAnalytics} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {loading && !data ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="p-5 space-y-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-8 w-20" />
              </Card>
            ))}
          </div>
        ) : data ? (
          <>
            {/* KPI Cards */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-5 space-y-1">
                <p className="text-xs text-muted-foreground">Total Requests</p>
                <p className="text-3xl font-bold">{data.overview.totalHelpRequests}</p>
                <p className="text-xs text-muted-foreground">
                  {data.overview.openRequests} open • {data.overview.inProgressRequests} active
                </p>
              </Card>
              <Card className="p-5 space-y-1">
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Resolution Rate
                </p>
                <p className="text-3xl font-bold">{data.overview.resolutionRate}%</p>
                <p className="text-xs text-muted-foreground">{data.overview.completedRequests} completed helps</p>
              </Card>
              <Card className="p-5 space-y-1">
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  Avg Time to Match
                </p>
                <p className="text-3xl font-bold">
                  {data.overview.avgTimeToMatchHours !== null ? `${data.overview.avgTimeToMatchHours}h` : "—"}
                </p>
                <p className="text-xs text-muted-foreground">{data.overview.matchedRequests} currently matched</p>
              </Card>
              <Card className="p-5 space-y-1">
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 text-accent" />
                  Active Volunteers
                </p>
                <p className="text-3xl font-bold">{data.overview.activeHelpers}</p>
                <p className="text-xs text-muted-foreground">
                  {data.overview.approvedVolunteers} approved • {data.overview.pendingVolunteers} pending
                </p>
              </Card>
            </div>

            {/* Charts */}
            <div className="grid lg:grid-cols-2 gap-6">
              <Card className="p-6 space-y-4">
                <h2 className="text-lg font-semibold">Requests by Category</h2>
                {data.requestsByCategory.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-10 text-center">No requests yet.</p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.requestsByCategory.map((c) => ({
                          name: getCategoryLabel(c.category),
                          count: c.count,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={50} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card className="p-6 space-y-4">
                <h2 className="text-lg font-semibold">Requests by Urgency</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.requestsByUrgency}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="urgency" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                        {data.requestsByUrgency.map((entry) => (
                          <Cell key={entry.urgency} fill={URGENCY_COLORS[entry.urgency] ?? "#8b5cf6"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            {/* Volunteer Applications Queue */}
            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-semibold">Recent Volunteer Applications</h2>
              {data.recentActivity.recentVolunteers.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">No volunteer applications yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Area</TableHead>
                        <TableHead>Categories</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.recentActivity.recentVolunteers.map((v) => (
                        <TableRow key={v.id}>
                          <TableCell className="font-medium">{v.name}</TableCell>
                          <TableCell>{v.location}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {v.categories.map((c) => (
                                <Badge key={c} variant="outline" className="text-[10px]">
                                  {getCategoryLabel(c)}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={v.status === "approved" ? "default" : "secondary"}>{v.status}</Badge>
                          </TableCell>
                          <TableCell className="text-right space-x-1 whitespace-nowrap">
                            {v.status === "pending" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs gap-1"
                                  disabled={actionId === v.id}
                                  onClick={() => updateVolunteerStatus(v.id, "approved")}
                                >
                                  {actionId === v.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Check className="h-3 w-3 text-emerald-600" />
                                  )}
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs gap-1 text-destructive"
                                  disabled={actionId === v.id}
                                  onClick={() => updateVolunteerStatus(v.id, "rejected")}
                                >
                                  <X className="h-3 w-3" />
                                  Reject
                                </Button>
                              </>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Card>

            {/* Safety Moderation Queue */}
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-amber-500" />
                  Safety Moderation Queue
                </h2>
                <Badge variant={data.overview.openSafetyReports > 0 ? "destructive" : "secondary"}>
                  {data.overview.openSafetyReports} open
                </Badge>
              </div>
              {data.safetyReports.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  No flagged items. The community is looking healthy!
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Target</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead>Details</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.safetyReports.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="capitalize">{r.target_type.replace("_", " ")}</TableCell>
                          <TableCell className="font-medium">{r.reason}</TableCell>
                          <TableCell className="max-w-xs truncate text-muted-foreground">
                            {r.details || "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant={r.status === "open" ? "destructive" : "secondary"}>{r.status}</Badge>
                          </TableCell>
                          <TableCell className="text-right space-x-1 whitespace-nowrap">
                            {r.status === "open" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  disabled={actionId === r.id}
                                  onClick={() => resolveReport(r.id, "dismissed")}
                                >
                                  Dismiss
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  className="h-7 text-xs"
                                  disabled={actionId === r.id}
                                  onClick={() => resolveReport(r.id, "actioned")}
                                >
                                  Mark Actioned
                                </Button>
                              </>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Card>

            {/* Recent Requests snapshot */}
            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-semibold">Recent Help Requests</h2>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Title</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.recentActivity.recentRequests.map((req) => (
                      <TableRow key={req.id}>
                        <TableCell className="font-medium">{req.title || req.category}</TableCell>
                        <TableCell>{getCategoryLabel(req.category)}</TableCell>
                        <TableCell>{req.location}</TableCell>
                        <TableCell>
                          <Badge className={getStatusMeta(req.status).badgeClass}>
                            {getStatusMeta(req.status).label}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </>
        ) : (
          <Card className="p-10 text-center text-muted-foreground">
            Could not load analytics data. Verify your Supabase connection and admin role.
          </Card>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default AdminDashboard;
