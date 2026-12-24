import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { handleCorsPreflight, jsonResponse, errorResponse } from "../_shared/cors.ts";
import { createServiceClient, getAuthenticatedUser } from "../_shared/auth.ts";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface AssistantRequestBody {
  mode?: "chat" | "draft";
  message: string;
  history?: ChatMessage[];
}

// Lightweight in-memory rate limiting for guest callers (per isolate)
const guestHits = new Map<string, { count: number; resetAt: number }>();
const GUEST_WINDOW_MS = 10 * 60 * 1000;
const GUEST_MAX_REQUESTS = 10;

function checkGuestRateLimit(req: Request): boolean {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    "guest";
  const now = Date.now();
  const entry = guestHits.get(ip);

  if (!entry || now > entry.resetAt) {
    guestHits.set(ip, { count: 1, resetAt: now + GUEST_WINDOW_MS });
    return true;
  }

  if (entry.count >= GUEST_MAX_REQUESTS) {
    return false;
  }

  entry.count += 1;
  return true;
}

function sanitizeDraft(raw: Record<string, unknown>) {
  const validCategories = [
    "food",
    "transportation",
    "housing",
    "healthcare",
    "childcare",
    "emotional",
    "other",
  ];
  const validUrgencies = ["low", "medium", "high", "critical"];

  const category = String(raw.category ?? "other").toLowerCase();
  const urgency = String(raw.urgency ?? "medium").toLowerCase();
  const skills = Array.isArray(raw.skills_needed)
    ? raw.skills_needed.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
    : [];

  return {
    title: String(raw.title ?? "Community Help Request").trim().slice(0, 120),
    description: String(raw.description ?? "").trim().slice(0, 1800),
    category: validCategories.includes(category) ? category : "other",
    urgency: validUrgencies.includes(urgency) ? urgency : "medium",
    location: String(raw.location ?? "").trim().slice(0, 150),
    skills_needed: skills,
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
    const { user } = await getAuthenticatedUser(req, supabase);

    // Apply rate limiting for unauthenticated guests
    if (!user && !checkGuestRateLimit(req)) {
      return errorResponse(
        req,
        "Guest rate limit reached. Please sign in to keep chatting with the AI assistant.",
        429,
        "RATE_LIMITED"
      );
    }

    const body = (await req.json().catch(() => null)) as AssistantRequestBody | null;
    const message = body?.message?.trim() ?? "";
    const mode = body?.mode === "draft" ? "draft" : "chat";

    if (!message || message.length > 1500) {
      return errorResponse(req, "Message must be between 1 and 1500 characters.", 400, "INVALID_MESSAGE");
    }

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY")?.trim();
    const model = Deno.env.get("AI_MODEL")?.trim() || "gemini-2.5-flash";

    // Fetch live, sanitized open help requests (NO private PII)
    const { data: openRequests } = await supabase
      .from("public_help_requests")
      .select("title, category, urgency, location, skills_needed, status")
      .in("status", ["open", "pending"])
      .order("created_at", { ascending: false })
      .limit(10);

    const openContext = (openRequests ?? []).length > 0
      ? (openRequests ?? [])
          .map(
            (r, i) =>
              `${i + 1}. [${(r.urgency || "medium").toUpperCase()}] ${r.title} (${r.category}) — ${r.location}${
                r.skills_needed?.length ? ` | Skills: ${r.skills_needed.join(", ")}` : ""
              }`
          )
          .join("\n")
      : "No open help requests right now.";

    if (!geminiApiKey) {
      if (mode === "draft") {
        return jsonResponse(req, {
          mode: "draft",
          configured: false,
          reply: "I drafted a starting request from your message. (Configure GEMINI_API_KEY in Supabase secrets for smarter AI drafting.)",
          draft: sanitizeDraft({
            title: message.slice(0, 70),
            description: message,
            category: /food|grocer|meal|water/i.test(message)
              ? "food"
              : /ride|drive|car|transport/i.test(message)
              ? "transportation"
              : /med|doctor|clinic|health|pharmacy/i.test(message)
              ? "healthcare"
              : /rent|home|house|shelter/i.test(message)
              ? "housing"
              : /kid|child|school|babysit/i.test(message)
              ? "childcare"
              : /talk|lonely|stress|support/i.test(message)
              ? "emotional"
              : "other",
            urgency: /urgent|emergency|today|immediately|asap/i.test(message) ? "high" : "medium",
            location: "",
            skills_needed: [],
          }),
        });
      }

      return jsonResponse(req, {
        mode: "chat",
        configured: false,
        reply:
          "The Gemini AI assistant is almost ready! An admin needs to set `GEMINI_API_KEY` in Supabase Edge Function secrets. Meanwhile, here are the latest open community needs:\n\n" +
          openContext,
      });
    }

    const history = (body?.history ?? [])
      .slice(-8)
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content.slice(0, 1200) }],
      }));

    const systemPrompt =
      mode === "draft"
        ? `You are the Helpful-Hearts Smart Request Composer.
Convert the user's plain-language need into a clear, actionable JSON help request draft.
Output ONLY a JSON object with exact keys:
{
  "title": string (concise, max 100 chars),
  "description": string (clear, polite summary of what's needed and when),
  "category": one of ["food","transportation","housing","healthcare","childcare","emotional","other"],
  "urgency": one of ["low","medium","high","critical"],
  "location": string (city/district if mentioned, else ""),
  "skills_needed": string[] (0-5 short lowercase tags like ["driving","groceries"])
}`
        : `You are the Helpful-Hearts AI Care Assistant — warm, concise, practical, and safety-minded.
Help users understand how to request help, become a volunteer, stay safe (always recommend using the in-app coordination thread before sharing phone numbers), and discover active needs.
Never invent fake requests or share personal phone numbers/emails.

Live sanitized open community requests:
${openContext}

If someone asks to post a request, invite them to switch to "Smart Request Composer" mode so you can draft it for one-click submission. Keep replies under 180 words and well-formatted.`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const geminiPayload: Record<string, unknown> = {
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        ...history,
        { role: "user", parts: [{ text: message }] },
      ],
      generationConfig: {
        temperature: mode === "draft" ? 0.2 : 0.6,
        maxOutputTokens: mode === "draft" ? 500 : 450,
        ...(mode === "draft" ? { responseMimeType: "application/json" } : {}),
      },
    };

    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiApiKey,
      },
      body: JSON.stringify(geminiPayload),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error("Gemini API error:", geminiRes.status, errText);
      return errorResponse(req, "AI assistant is temporarily unavailable. Please try again.", 502, "UPSTREAM_ERROR");
    }

    const geminiJson = await geminiRes.json();
    const rawText =
      geminiJson?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? "")
        .join("")
        .trim() ?? "";

    if (!rawText) {
      return errorResponse(req, "AI returned an empty response. Please try rephrasing.", 502, "EMPTY_RESPONSE");
    }

    if (mode === "draft") {
      try {
        const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsed = JSON.parse(cleaned) as Record<string, unknown>;
        const draft = sanitizeDraft(parsed);
        return jsonResponse(req, {
          mode: "draft",
          configured: true,
          reply: `Here's a structured draft for "${draft.title}". Click "Use This Draft" to populate the Help Request form!`,
          draft,
        });
      } catch (parseErr) {
        console.error("Failed to parse Gemini JSON draft:", parseErr, rawText);
        return jsonResponse(req, {
          mode: "draft",
          configured: true,
          reply: "I couldn't parse a full structured draft. Here's a basic draft you can refine:",
          draft: sanitizeDraft({ title: message.slice(0, 70), description: message }),
        });
      }
    }

    return jsonResponse(req, {
      mode: "chat",
      configured: true,
      reply: rawText,
      model,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unexpected error in AI assistant";
    console.error("Error in ai-assistant function:", message);
    return errorResponse(req, message, 500, "INTERNAL_ERROR");
  }
});
