# Backend Architecture Documentation

## Overview

Helpful-Hearts runs on a standalone **Supabase** backend (PostgreSQL, Auth, Realtime, and Deno Edge Functions) paired with a React + Vite frontend hosted on **Netlify**.

- **Supabase Project ID:** `cabimmfapxgkmsbovjtk`
- **Supabase URL:** `https://cabimmfapxgkmsbovjtk.supabase.co`
- **Edge Functions Base URL:** `https://cabimmfapxgkmsbovjtk.supabase.co/functions/v1/`

---

## Architecture Components

### 1. Database (PostgreSQL)

#### Core Tables

- **`profiles`** — User profiles extending `auth.users` (`id`, `display_name`, `email`, `phone`, `skills`, `service_area`, `pincode`, `bio`, `is_available`, `completed_helps_count`, `average_rating`, `ratings_count`).
- **`user_roles`** — Separate role-based access control table (`admin`, `moderator`, `volunteer`, `help_seeker`).
- **`help_requests`** — Community help requests with lifecycle tracking (`open` → `matched` → `in_progress` → `completed`, plus `cancelled`), `title`, `category`, `urgency`, `details`, `location`, `pincode`, `skills_needed`, `matched_volunteer_id`, and lifecycle timestamps.
- **`volunteer_applications`** — Volunteer registrations (`name`, `email`, `phone`, `location`, `pincode`, `categories`, `availability`, `skills`, `status`).
- **`request_matches`** — Weighted smart-match records between help requests and volunteers (`match_score`, `match_reasons`, `status`).
- **`coordination_messages`** — Realtime direct coordination thread between the requester and matched helper (no personal phone exposure required).
- **`ratings`** — Post-completion 1–5 star ratings and feedback notes; automatically updates profile trust metrics.
- **`notifications`** — In-app notification feed with unread badges and realtime updates.
- **`safety_reports`** — Flagged requests, messages, or users routed to the Admin moderation queue.

#### Safe Public Views (No PII Leakage)

- **`public_profiles`** — Exposes non-PII helper fields (`id`, `display_name`, `skills`, `service_area`, `pincode`, `bio`, `is_available`, `completed_helps_count`, `average_rating`, `ratings_count`).
- **`public_help_requests`** — Exposes community feed fields without `email` or `phone`.

#### Security (Row Level Security)

- RLS is enabled on **all** tables.
- Users can only view/edit their own private records.
- Admins and moderators have elevated moderation and analytics access checked via `public.has_role(...)` / `public.is_admin_or_mod(...)`.
- Lifecycle transitions are enforced server-side via trigger (`validate_help_request_transition`) and SECURITY DEFINER RPCs (`claim_help_request`, `update_request_status`).
- Service role credentials are used exclusively inside server-side Edge Functions.

---

### 2. Authentication System

- **JWT-based auth** via Supabase Auth (email/password).
- Frontend managed by `AuthProvider` (`src/hooks/useAuth.tsx`) with automatic session persistence and token refresh.
- Protected and role-guarded routes via `src/components/ProtectedRoute.tsx`.
- Configure `https://<your-site>.netlify.app` under **Authentication → URL Configuration** in the Supabase Dashboard.

---

### 3. Edge Functions

All functions share `_shared/cors.ts` (allowing localhost dev and `SITE_URL`) and `_shared/auth.ts` (JWT validation, role checks, structured JSON errors).

| Endpoint | JWT | Purpose |
| --- | --- | --- |
| `POST /find-matches` | Required | Computes explainable weighted matches (category/skill overlap, urgency, location/pincode, helper reliability/rating) and stores top matches. |
| `POST /send-match-notification` | Required | Sends match emails via Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`). Gracefully returns `{ skipped: true }` when `RESEND_API_KEY` is unset. |
| `GET /admin-analytics` | Required (Admin/Mod) | Returns live metrics: totals, resolution rate, average time-to-match, category/urgency breakdowns, active volunteers, and open moderation queue counts. |
| `POST /ai-assistant` | Optional (Guest rate-limited) | Server-side Google Gemini assistant (`GEMINI_API_KEY`, `AI_MODEL`). Supports Community Q&A (grounded in sanitized open requests) and Smart Request Composer (structured JSON draft). |

---

### 4. Secrets & Environment Variables

#### Frontend (Netlify / `.env`)
- `VITE_SUPABASE_PROJECT_ID` — `cabimmfapxgkmsbovjtk`
- `VITE_SUPABASE_URL` — `https://cabimmfapxgkmsbovjtk.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Your Supabase publishable key (`sb_publishable_...`)

#### Edge Function Secrets (`supabase secrets set`)
- `GEMINI_API_KEY` — Google Gemini API key (never exposed to browser)
- `AI_MODEL` — Optional model override (default: `gemini-2.5-flash`)
- `RESEND_API_KEY` — Optional Resend API key for email notifications
- `RESEND_FROM_EMAIL` — Optional verified sender (e.g. `Helpful-Hearts <notifications@yourdomain.com>`)
- `SITE_URL` — Production Netlify origin for CORS (e.g. `https://helpful-hearts.netlify.app`)

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase for deployed Edge Functions.

---

## Deployment

See [MIGRATION_RUNBOOK.md](./MIGRATION_RUNBOOK.md) for step-by-step Supabase CLI migration commands and Netlify deployment setup.

## Resources

- Supabase Docs: https://supabase.com/docs
- Netlify Docs: https://docs.netlify.com
- Google Gemini API Docs: https://ai.google.dev/gemini-api/docs
