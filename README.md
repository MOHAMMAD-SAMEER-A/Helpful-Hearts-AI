# Helpful-Hearts

A production-ready community help hub (**Helpful-Hearts — Smart Community Help Hub**) that connects neighbors in need with local volunteers — powered by React, Vite, standalone **Supabase** (PostgreSQL, Auth, Realtime, Edge Functions), **Google Gemini AI**, and **Netlify**.

## Features

- **Community Hub (`/dashboard`)** — Searchable, filterable feed of live help requests with category, urgency, and status filters, pagination, skeleton loaders, and empty states.
- **Explainable Smart Matching** — Weighted matching engine (`find-matches` Edge Function) combining category overlap, skill tags, location/pincode proximity, helper reliability/ratings, and urgency readiness with human-readable match reasons.
- **End-to-End Request Lifecycle** — Enforced state machine (`open` → `matched` → `in_progress` → `completed`, plus `cancelled`) backed by database triggers and `SECURITY DEFINER` RPCs (`claim_help_request`, `update_request_status`).
- **Realtime Coordination Thread** — Safe in-app messaging (`coordination_messages`) over Supabase Realtime so neighbors coordinate handoffs without exposing personal phone numbers.
- **Shared In-App Notification Center** — Bell icon with unread count and mark-as-read synced across desktop and mobile headers through a single `NotificationsProvider` (using unique per-mount Realtime channel topics and lifecycle cleanup guards).
- **Gemini AI Care Assistant** — Floating assistant backed by the `ai-assistant` Edge Function with two modes: live Community Q&A (grounded in sanitized open requests) and **Smart Request Composer** with one-click **Use This Draft** form handoff.
- **Trust, Safety & Reputation** — Editable helper profiles (skills, service area, pincode, bio, availability toggle), post-completion 1–5 star ratings, and a Report/Flag moderation workflow.
- **Admin & Impact Console (`/admin`)** — Role-guarded, lazy-loaded analytics dashboard powered by `admin-analytics` with live KPIs, category/urgency charts, volunteer approval controls, and a flagged-content moderation queue.
- **Brand Identity & UX Polish** — Custom Helpful-Hearts SVG/ICO/Apple Touch icon set (`public/favicon.svg`, `public/favicon.ico`, `public/apple-touch-icon.png`), cache-busted tab icons, global React Error Boundary, mobile slide-out navigation, and accessible semantic markup.

## Architecture

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn-ui (Radix UI), React Router v6, TanStack Query, React Hook Form + Zod, Recharts
- **Backend:** Standalone Supabase (`cabimmfapxgkmsbovjtk`) — PostgreSQL + RLS, safe non-PII public views (`public_profiles`, `public_help_requests`), Auth, Realtime, Deno Edge Functions
- **AI:** Google Gemini API (`GEMINI_API_KEY` stored strictly as a Supabase secret — never exposed to the browser)
- **Email:** Resend (optional; skips gracefully when `RESEND_API_KEY` is unset)
- **Hosting:** Netlify SPA ([`netlify.toml`](./netlify.toml)) with security headers, asset caching, and SPA route fallback

## Recent Updates

- Migrated completely to standalone Supabase (`cabimmfapxgkmsbovjtk`) with all legacy boilerplate and placeholder assets removed.
- Upgraded `AIChatbot` from a static demo to a live server-side Gemini assistant with structured request drafting.
- Added explainable weighted matching, lifecycle state enforcement, Realtime coordination threads, ratings, and admin moderation.
- Fixed duplicate Supabase Realtime channel subscriptions by lifting notifications into a single `NotificationsProvider` and using unique per-mount channel names with `isActive` guards and `removeChannel` cleanup.
- Replaced the default favicon with custom Helpful-Hearts SVG, multi-size ICO (`16×16` / `32×32`), and `180×180` Apple Touch icons with cache-busting query strings and `#F26B5B` theme color.

## Local Development

1. Install dependencies:
   ```sh
   npm install
   ```
2. Copy `.env.example` to `.env` and set your Supabase publishable key:
   ```sh
   cp .env.example .env
   ```
3. Start the dev server:
   ```sh
   npm run dev
   ```
   Opens at `http://localhost:8080`.

## Deployment

- See [MIGRATION_RUNBOOK.md](./MIGRATION_RUNBOOK.md) for exact Supabase CLI commands (`cabimmfapxgkmsbovjtk`), Edge Function secrets (`GEMINI_API_KEY`, `RESEND_API_KEY`, `SITE_URL`), first-admin promotion SQL, and Netlify environment setup.
- See [BACKEND_DOCUMENTATION.md](./BACKEND_DOCUMENTATION.md) for database schema, public views, RLS policies, and API endpoint documentation.

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run build` | Build production bundle into `dist/` |
| `npm run lint` | Run ESLint |
| `npm run preview` | Preview production build locally |
| `npx tsc --noEmit` | Run strict TypeScript type check |
