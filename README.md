# Helpful-Hearts

A production-ready community help hub (**Smart Community Help Hub**) built with React, Vite, standalone **Supabase** (PostgreSQL, Auth, Realtime, Edge Functions), **Google Gemini AI**, and **Netlify**.

## Features

- **Community Hub (`/dashboard`)** — Searchable, filterable feed of live help requests with category/urgency/status filters, pagination, skeletons, and empty states.
- **Explainable Smart Matching** — Weighted matching engine (`find-matches` Edge Function) combining category overlap, skill overlap, location/pincode proximity, helper reliability/ratings, and urgency readiness.
- **End-to-End Request Lifecycle** — Enforced state machine (`open` → `matched` → `in_progress` → `completed`, plus `cancelled`) via database triggers and SECURITY DEFINER RPCs.
- **Realtime Coordination Thread** — In-app chat (`coordination_messages`) powered by Supabase Realtime so neighbors coordinate safely without exposing personal phone numbers.
- **In-App Notification Center** — Live bell icon with unread count and mark-as-read powered by Postgres triggers + Realtime.
- **Gemini AI Care Assistant** — Floating chat widget backed by the `ai-assistant` Edge Function with two modes: live Community Q&A (grounded in sanitized open requests) and Smart Request Composer with one-click **Use This Draft** handoff.
- **Trust, Safety & Reputation** — Editable helper profiles (skills, service area, availability toggle, bio), post-completion 1–5 star ratings, and Report/Flag moderation queue.
- **Admin & Impact Console (`/admin`)** — Role-guarded analytics dashboard (lazy-loaded) with live KPIs, category/urgency charts, volunteer approval controls, and flagged-content moderation.

## Architecture

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn-ui (Radix UI), React Router v6, TanStack Query, React Hook Form + Zod, Recharts
- **Backend:** Standalone Supabase (`cabimmfapxgkmsbovjtk`) — PostgreSQL + RLS, Auth, Realtime, Deno Edge Functions
- **AI:** Google Gemini API (`GEMINI_API_KEY` stored strictly as a Supabase secret)
- **Email:** Resend (optional; gracefully skipped when `RESEND_API_KEY` is unset)
- **Hosting:** Netlify SPA (`netlify.toml`)

## Local Development

1. Install dependencies:
   ```sh
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your Supabase publishable key:
   ```sh
   cp .env.example .env
   ```
3. Start the dev server:
   ```sh
   npm run dev
   ```
   Opens at `http://localhost:8080`.

## Deployment

See [MIGRATION_RUNBOOK.md](./MIGRATION_RUNBOOK.md) for exact Supabase CLI commands (`cabimmfapxgkmsbovjtk`), Edge Function secrets, admin role promotion, and Netlify setup.

See [BACKEND_DOCUMENTATION.md](./BACKEND_DOCUMENTATION.md) for database schema, public views, RLS policies, and API endpoint documentation.

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run build` | Build production bundle into `dist/` |
| `npm run lint` | Run ESLint |
| `npm run preview` | Preview production build locally |
| `npx tsc --noEmit` | Run strict TypeScript type check |
