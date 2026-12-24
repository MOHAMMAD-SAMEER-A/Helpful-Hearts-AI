// Shared auth & service-role client helpers for Supabase Edge Functions.
import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2.80.0";

export function createServiceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  if (!url || !serviceRoleKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function getAuthenticatedUser(
  req: Request,
  supabase: SupabaseClient
): Promise<{ user: User | null; error: string | null }> {
  const authHeader = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { user: null, error: "Missing or invalid authorization header" };
  }

  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return { user: null, error: "Empty bearer token" };
  }

  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) {
    return { user: null, error: "Unauthorized: invalid or expired session" };
  }

  return { user, error: null };
}

export async function isAdminOrModerator(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const { data: roles, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);

  if (error || !roles) return false;
  return roles.some((r) => r.role === "admin" || r.role === "moderator");
}
