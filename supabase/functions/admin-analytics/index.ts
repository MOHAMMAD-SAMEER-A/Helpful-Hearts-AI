import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { handleCorsPreflight, jsonResponse, errorResponse } from "../_shared/cors.ts";
import { createServiceClient, getAuthenticatedUser, isAdminOrModerator } from "../_shared/auth.ts";

interface AnalyticsResponse {
  overview: {
    totalHelpRequests: number;
    openRequests: number;
    pendingRequests: number; // kept for backwards compatibility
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
  requestsByLocation: { location: string; count: number }[];
  volunteersByLocation: { location: string; count: number }[];
  recentActivity: {
    recentRequests: Record<string, unknown>[];
    recentVolunteers: Record<string, unknown>[];
  };
  safetyReports: Record<string, unknown>[];
  matchingStats: {
    requestsWithMatches: number;
    requestsWithoutMatches: number;
    averageVolunteersPerRequest: number;
  };
}

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const supabase = createServiceClient();

    // Strict JWT verification + admin/moderator role check
    const { user, error: authError } = await getAuthenticatedUser(req, supabase);
    if (authError || !user) {
      return errorResponse(req, authError ?? "Unauthorized", 401, "UNAUTHORIZED");
    }

    const authorized = await isAdminOrModerator(supabase, user.id);
    if (!authorized) {
      return errorResponse(req, "Insufficient permissions: admin or moderator role required", 403, "FORBIDDEN");
    }

    const [
      { data: helpRequests, error: reqErr },
      { data: volunteers, error: volErr },
      { data: profiles, error: profErr },
      { data: reports, error: repErr },
    ] = await Promise.all([
      supabase.from("help_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("volunteer_applications").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("id, is_available, completed_helps_count, average_rating"),
      supabase.from("safety_reports").select("*").order("created_at", { ascending: false }).limit(25),
    ]);

    if (reqErr) throw reqErr;
    if (volErr) throw volErr;
    if (profErr) throw profErr;
    if (repErr) throw repErr;

    const allRequests = helpRequests ?? [];
    const allVolunteers = volunteers ?? [];
    const allReports = reports ?? [];
    const allProfiles = profiles ?? [];

    const openRequests = allRequests.filter((r) => r.status === "open" || r.status === "pending");
    const matchedRequests = allRequests.filter((r) => r.status === "matched");
    const inProgressRequests = allRequests.filter((r) => r.status === "in_progress");
    const completedRequests = allRequests.filter((r) => r.status === "completed");
    const cancelledRequests = allRequests.filter((r) => r.status === "cancelled");

    const approvedVolunteers = allVolunteers.filter((v) => v.status === "approved");
    const pendingVolunteers = allVolunteers.filter((v) => v.status === "pending");
    const activeHelpers = allProfiles.filter((p) => p.is_available).length;
    const openSafetyReports = allReports.filter((r) => r.status === "open").length;

    // Resolution rate (completed / non-cancelled)
    const activeTotal = allRequests.length - cancelledRequests.length;
    const resolutionRate = activeTotal > 0
      ? Math.round((completedRequests.length / activeTotal) * 1000) / 10
      : 0;

    // Average time to match (hours)
    const matchedDurationsHours = allRequests
      .filter((r) => r.matched_at && r.created_at)
      .map((r) => {
        const diffMs = new Date(r.matched_at).getTime() - new Date(r.created_at).getTime();
        return diffMs > 0 ? diffMs / (1000 * 60 * 60) : 0;
      });
    const avgTimeToMatchHours = matchedDurationsHours.length > 0
      ? Math.round((matchedDurationsHours.reduce((a, b) => a + b, 0) / matchedDurationsHours.length) * 10) / 10
      : null;

    // Breakdown by category
    const categoryMap = new Map<string, number>();
    allRequests.forEach((r) => {
      categoryMap.set(r.category, (categoryMap.get(r.category) || 0) + 1);
    });
    const requestsByCategory = Array.from(categoryMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    // Breakdown by urgency
    const urgencyOrder = ["critical", "high", "medium", "low"];
    const urgencyMap = new Map<string, number>();
    urgencyOrder.forEach((u) => urgencyMap.set(u, 0));
    allRequests.forEach((r) => {
      const u = r.urgency || "medium";
      urgencyMap.set(u, (urgencyMap.get(u) || 0) + 1);
    });
    const requestsByUrgency = urgencyOrder.map((urgency) => ({
      urgency,
      count: urgencyMap.get(urgency) || 0,
    }));

    // Top locations
    const reqLocMap = new Map<string, number>();
    allRequests.forEach((r) => {
      reqLocMap.set(r.location, (reqLocMap.get(r.location) || 0) + 1);
    });
    const requestsByLocation = Array.from(reqLocMap.entries())
      .map(([location, count]) => ({ location, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const volLocMap = new Map<string, number>();
    approvedVolunteers.forEach((v) => {
      volLocMap.set(v.location, (volLocMap.get(v.location) || 0) + 1);
    });
    const volunteersByLocation = Array.from(volLocMap.entries())
      .map(([location, count]) => ({ location, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Matching stats for open requests
    let requestsWithMatches = 0;
    let totalMatches = 0;
    openRequests.forEach((request) => {
      const matches = approvedVolunteers.filter((v) => {
        const categoryMatch = Array.isArray(v.categories) && v.categories.includes(request.category);
        const locationMatch = request.pincode && v.pincode
          ? v.pincode === request.pincode || v.pincode.slice(0, 3) === request.pincode.slice(0, 3)
          : v.location.toLowerCase().includes(request.location.toLowerCase()) ||
            request.location.toLowerCase().includes(v.location.toLowerCase());
        return categoryMatch && locationMatch;
      });
      if (matches.length > 0) {
        requestsWithMatches++;
        totalMatches += matches.length;
      }
    });

    const analytics: AnalyticsResponse = {
      overview: {
        totalHelpRequests: allRequests.length,
        openRequests: openRequests.length,
        pendingRequests: openRequests.length,
        matchedRequests: matchedRequests.length,
        inProgressRequests: inProgressRequests.length,
        completedRequests: completedRequests.length,
        cancelledRequests: cancelledRequests.length,
        resolutionRate,
        avgTimeToMatchHours,
        totalVolunteers: allVolunteers.length,
        approvedVolunteers: approvedVolunteers.length,
        pendingVolunteers: pendingVolunteers.length,
        activeHelpers,
        openSafetyReports,
      },
      requestsByCategory,
      requestsByUrgency,
      requestsByLocation,
      volunteersByLocation,
      recentActivity: {
        recentRequests: allRequests.slice(0, 8),
        recentVolunteers: allVolunteers.slice(0, 8),
      },
      safetyReports: allReports,
      matchingStats: {
        requestsWithMatches,
        requestsWithoutMatches: openRequests.length - requestsWithMatches,
        averageVolunteersPerRequest: openRequests.length > 0
          ? Math.round((totalMatches / openRequests.length) * 10) / 10
          : 0,
      },
    };

    return jsonResponse(req, analytics, 200);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unexpected server error";
    console.error("Error in admin-analytics function:", message);
    return errorResponse(req, message, 500, "INTERNAL_ERROR");
  }
});
