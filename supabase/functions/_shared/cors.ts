// Shared CORS helper for Supabase Edge Functions.
// Supports local dev origins and the configured Netlify SITE_URL.

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function getAllowedOrigins(): string[] {
  const siteUrl = Deno.env.get("SITE_URL")?.trim().replace(/\/+$/, "");
  const extra = Deno.env.get("ALLOWED_ORIGINS")
    ?.split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean) ?? [];

  return [
    ...DEFAULT_ALLOWED_ORIGINS,
    ...(siteUrl ? [siteUrl] : []),
    ...extra,
  ];
}

export function buildCorsHeaders(req: Request): Record<string, string> {
  const requestOrigin = req.headers.get("origin")?.trim().replace(/\/+$/, "");
  const allowed = getAllowedOrigins();

  // Allow exact match from configured origins, Netlify deploy previews, or fallback to first configured site URL / '*'
  let allowOrigin = allowed.find((o) => o === requestOrigin);
  if (!allowOrigin && requestOrigin && /^https:\/\/[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/i.test(requestOrigin)) {
    allowOrigin = requestOrigin;
  }

  return {
    "Access-Control-Allow-Origin": allowOrigin ?? Deno.env.get("SITE_URL")?.trim() ?? "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: buildCorsHeaders(req) });
  }
  return null;
}

export function jsonResponse(
  req: Request,
  body: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json",
    },
  });
}

export function errorResponse(
  req: Request,
  message: string,
  status = 400,
  code?: string
): Response {
  return jsonResponse(req, { error: message, ...(code ? { code } : {}) }, status);
}
