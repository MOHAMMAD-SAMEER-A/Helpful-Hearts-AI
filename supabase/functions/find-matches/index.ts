import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { handleCorsPreflight, jsonResponse, errorResponse } from "../_shared/cors.ts";
import { createServiceClient, getAuthenticatedUser, isAdminOrModerator } from "../_shared/auth.ts";

interface MatchRequestBody {
  helpRequestId?: string;
  volunteerUserId?: string;
  persist?: boolean;
  limit?: number;
}

interface HelpRequestRow {
  id: string;
  user_id: string;
  title?: string | null;
  category: string;
  urgency?: string | null;
  location: string;
  pincode?: string | null;
  skills_needed?: string[] | null;
  details: string;
  status: string;
  created_at: string;
}

interface ProfileRow {
  id: string;
  display_name: string | null;
  skills: string[] | null;
  service_area: string | null;
  pincode: string | null;
  is_available: boolean | null;
  completed_helps_count: number | null;
  average_rating: number | null;
  ratings_count: number | null;
}

interface VolunteerRow {
  id: string;
  user_id: string;
  name: string;
  location: string;
  pincode: string | null;
  categories: string[];
  skills: string;
  availability: string;
  status: string;
}

function normalizeTokens(items: string[] | string | null | undefined): string[] {
  if (!items) return [];
  const raw = Array.isArray(items) ? items : items.split(/[,\n;/]+/);
  return raw
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 2);
}

function scoreMatch(
  request: HelpRequestRow,
  volunteer: VolunteerRow,
  profile: ProfileRow | undefined
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  // 1. Category overlap (40 pts)
  const categories = (volunteer.categories ?? []).map((c) => c.toLowerCase());
  if (categories.includes((request.category ?? "").toLowerCase())) {
    score += 40;
    reasons.push("Category Match");
  }

  // 2. Skill overlap (25 pts)
  const neededSkills = normalizeTokens(request.skills_needed);
  const helperSkills = new Set([
    ...normalizeTokens(volunteer.skills),
    ...normalizeTokens(profile?.skills),
  ]);

  if (neededSkills.length > 0 && helperSkills.size > 0) {
    const matchedSkills = neededSkills.filter((skill) =>
      Array.from(helperSkills).some((hs) => hs.includes(skill) || skill.includes(hs))
    );
    if (matchedSkills.length > 0) {
      const ratio = Math.min(1, matchedSkills.length / neededSkills.length);
      score += Math.round(ratio * 25);
      reasons.push(`Verified Skill: ${matchedSkills[0]}`);
    }
  } else if (helperSkills.size > 0 && categories.includes((request.category ?? "").toLowerCase())) {
    score += 12;
  }

  // 3. Location / proximity (20 pts)
  const reqPin = (request.pincode ?? "").trim();
  const volPin = (volunteer.pincode || profile?.pincode || "").trim();
  const reqLoc = (request.location ?? "").trim().toLowerCase();
  const volLoc = (volunteer.location || profile?.service_area || "").trim().toLowerCase();

  if (reqPin && volPin && reqPin === volPin) {
    score += 20;
    reasons.push("Same Pincode");
  } else if (reqPin && volPin && reqPin.length >= 3 && volPin.length >= 3 && reqPin.slice(0, 3) === volPin.slice(0, 3)) {
    score += 14;
    reasons.push("Nearby Area");
  } else if (reqLoc && volLoc && (volLoc.includes(reqLoc) || reqLoc.includes(volLoc))) {
    score += 15;
    reasons.push("Same Area");
  }

  // 4. Helper reliability & rating (10 pts)
  const avgRating = Number(profile?.average_rating ?? 0);
  const completed = Number(profile?.completed_helps_count ?? 0);
  const ratingsCount = Number(profile?.ratings_count ?? 0);

  if (avgRating >= 4.0 && ratingsCount > 0) {
    score += 6;
    reasons.push(`${avgRating.toFixed(1)}★ Helper`);
  } else if (completed > 0) {
    score += 4;
    reasons.push(`${completed} Completed Helps`);
  } else {
    score += 2;
  }

  if (completed >= 5) {
    score += 4;
  } else if (completed >= 1) {
    score += 2;
  }

  // 5. Urgency readiness (5 pts)
  const urgency = (request.urgency ?? "medium").toLowerCase();
  const isAvailable = profile?.is_available !== false;
  if (isAvailable) {
    score += urgency === "critical" || urgency === "high" ? 5 : 3;
    if (urgency === "critical" || urgency === "high") {
      reasons.push("Available for Urgent Help");
    }
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    reasons: reasons.slice(0, 3),
  };
}

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== "POST") {
    return errorResponse(req, "Method not allowed", 405, "METHOD_NOT_ALLOWED");
  }

  try {
    const supabase = createServiceClient();
    const { user, error: authError } = await getAuthenticatedUser(req, supabase);
    if (authError || !user) {
      return errorResponse(req, authError ?? "Unauthorized", 401, "UNAUTHORIZED");
    }

    const isAdmin = await isAdminOrModerator(supabase, user.id);
    const body = (await req.json().catch(() => ({}))) as MatchRequestBody;
    const maxResults = Math.min(Math.max(body.limit ?? 5, 1), 20);

    // Fetch profiles for trust & skills enrichment
    const { data: profilesData, error: profErr } = await supabase
      .from("profiles")
      .select("id, display_name, skills, service_area, pincode, is_available, completed_helps_count, average_rating, ratings_count");
    if (profErr) throw profErr;

    const profileMap = new Map<string, ProfileRow>();
    (profilesData as ProfileRow[] ?? []).forEach((p) => profileMap.set(p.id, p));

    // Fetch approved volunteers
    const { data: volunteersData, error: volErr } = await supabase
      .from("volunteer_applications")
      .select("id, user_id, name, location, pincode, categories, skills, availability, status")
      .eq("status", "approved");
    if (volErr) throw volErr;

    const approvedVolunteers = (volunteersData as VolunteerRow[]) ?? [];

    if (body.helpRequestId) {
      const { data: reqData, error: reqErr } = await supabase
        .from("help_requests")
        .select("id, user_id, title, category, urgency, location, pincode, skills_needed, details, status, created_at")
        .eq("id", body.helpRequestId)
        .single();

      if (reqErr || !reqData) {
        return errorResponse(req, "Help request not found", 404, "NOT_FOUND");
      }

      const helpRequest = reqData as HelpRequestRow;

      // Score eligible helpers (exclude requester themselves)
      const rankedHelpers = approvedVolunteers
        .filter((v) => v.user_id !== helpRequest.user_id)
        .map((v) => {
          const profile = profileMap.get(v.user_id);
          const { score, reasons } = scoreMatch(helpRequest, v, profile);
          return {
            volunteerId: v.id,
            userId: v.user_id,
            displayName: profile?.display_name || v.name,
            location: v.location,
            pincode: v.pincode,
            categories: v.categories,
            availability: v.availability,
            skills: profile?.skills?.length ? profile.skills : normalizeTokens(v.skills),
            isAvailable: profile?.is_available !== false,
            completedHelpsCount: profile?.completed_helps_count ?? 0,
            averageRating: Number(profile?.average_rating ?? 0),
            ratingsCount: profile?.ratings_count ?? 0,
            matchScore: score,
            matchReasons: reasons,
          };
        })
        .filter((h) => h.matchScore >= 30)
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, maxResults);

      // Persist matches when requested by owner or admin
      if (body.persist && (helpRequest.user_id === user.id || isAdmin) && rankedHelpers.length > 0) {
        const upserts = rankedHelpers.map((h) => ({
          request_id: helpRequest.id,
          volunteer_user_id: h.userId,
          match_score: h.matchScore,
          match_reasons: h.matchReasons,
          status: "suggested",
        }));

        await supabase
          .from("request_matches")
          .upsert(upserts, { onConflict: "request_id,volunteer_user_id", ignoreDuplicates: true });
      }

      return jsonResponse(req, {
        helpRequest: {
          id: helpRequest.id,
          title: helpRequest.title,
          category: helpRequest.category,
          urgency: helpRequest.urgency,
          location: helpRequest.location,
          status: helpRequest.status,
        },
        matches: rankedHelpers,
        total: rankedHelpers.length,
      });
    }

    // Default: rank open help requests for the signed-in helper (or specified volunteerUserId if admin)
    const targetUserId = isAdmin && body.volunteerUserId ? body.volunteerUserId : user.id;
    const helperProfile = profileMap.get(targetUserId);
    const helperApp = approvedVolunteers.find((v) => v.user_id === targetUserId) ?? {
      id: targetUserId,
      user_id: targetUserId,
      name: helperProfile?.display_name || "Helper",
      location: helperProfile?.service_area || "",
      pincode: helperProfile?.pincode || null,
      categories: [],
      skills: (helperProfile?.skills ?? []).join(", "),
      availability: "",
      status: "approved",
    };

    const { data: openReqs, error: openErr } = await supabase
      .from("help_requests")
      .select("id, user_id, title, category, urgency, location, pincode, skills_needed, details, status, created_at")
      .in("status", ["open", "pending"])
      .neq("user_id", targetUserId)
      .order("created_at", { ascending: false })
      .limit(50);

    if (openErr) throw openErr;

    const rankedRequests = ((openReqs as HelpRequestRow[]) ?? [])
      .map((r) => {
        const { score, reasons } = scoreMatch(r, helperApp, helperProfile);
        return {
          requestId: r.id,
          title: r.title || `${r.category} Assistance`,
          category: r.category,
          urgency: r.urgency || "medium",
          location: r.location,
          pincode: r.pincode,
          skillsNeeded: r.skills_needed ?? [],
          details: r.details,
          createdAt: r.created_at,
          matchScore: score,
          matchReasons: reasons,
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, maxResults);

    return jsonResponse(req, {
      matches: rankedRequests,
      total: rankedRequests.length,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to compute matches";
    console.error("Error in find-matches function:", message);
    return errorResponse(req, message, 500, "INTERNAL_ERROR");
  }
});
