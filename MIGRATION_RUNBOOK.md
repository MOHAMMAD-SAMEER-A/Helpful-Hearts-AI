# Migration & Deployment Runbook

**Target Supabase Project ID:** `cabimmfapxgkmsbovjtk`  
**Target Supabase URL:** `https://cabimmfapxgkmsbovjtk.supabase.co`  
**Target Frontend Host:** Netlify (Vite React SPA)

---

## 1. Standalone Supabase CLI Setup

Install or verify the Supabase CLI, then authenticate and link this repo:

```sh
# 1. Authenticate with your Supabase account
supabase login

# 2. Link this local repository to your standalone project
supabase link --project-ref cabimmfapxgkmsbovjtk

# 3. Push all SQL migrations (includes standalone upgrade, RLS, RPCs, views, Realtime)
supabase db push
```

> **Optional (Staging / Local Testing):** To populate idempotent sample users, requests, matches, and ratings locally or in staging, run `supabase/seed.sql` in the Supabase SQL Editor (or via `supabase db reset` locally).

---

## 2. Configure Supabase Edge Function Secrets

Never commit secrets to `.env` or Git. Set them directly in Supabase:

```sh
supabase secrets set \
  GEMINI_API_KEY="YOUR_GOOGLE_GEMINI_API_KEY" \
  AI_MODEL="gemini-2.5-flash" \
  SITE_URL="https://YOUR-SITE.netlify.app"

# Optional email notifications via Resend (app skips email gracefully if omitted)
supabase secrets set \
  RESEND_API_KEY="YOUR_RESEND_API_KEY" \
  RESEND_FROM_EMAIL="Helpful-Hearts <notifications@yourdomain.com>"
```

> `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase when Edge Functions run.

---

## 3. Deploy Edge Functions

Deploy all four Edge Functions to `cabimmfapxgkmsbovjtk`:

```sh
supabase functions deploy find-matches
supabase functions deploy send-match-notification
supabase functions deploy admin-analytics
supabase functions deploy ai-assistant
```

---

## 4. Promote Your First Admin User

After signing up with your own email in the live app, run this SQL in **Supabase Dashboard → SQL Editor** to grant yourself the `admin` role:

```sql
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin'::public.app_role
FROM auth.users
WHERE email = 'you@example.com'
ON CONFLICT (user_id, role) DO NOTHING;
```

You will then see the **Admin** link in the header and gain access to `/admin`.

---

## 5. Netlify Deployment Setup

1. Push this repository to GitHub (`MOHAMMAD-SAMEER-A/Helpful-Hearts-AI`).
2. Log in to [Netlify](https://app.netlify.com) and choose **Add new site → Import an existing project**.
3. Select your GitHub repository. Netlify will automatically detect [`netlify.toml`](./netlify.toml):
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Node version:** `20`
4. Open **Site configuration → Environment variables** and add:
   - `VITE_SUPABASE_PROJECT_ID` = `cabimmfapxgkmsbovjtk`
   - `VITE_SUPABASE_URL` = `https://cabimmfapxgkmsbovjtk.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = `sb_publishable_...` (from Supabase **Settings → API Keys**)
5. Trigger a deploy and note your live URL (`https://<your-site>.netlify.app`).

---

## 6. Supabase Auth URL Configuration (Required!)

Go to **Supabase Dashboard → Authentication → URL Configuration** and add:

- **Site URL:** `https://<your-site>.netlify.app`
- **Redirect URLs:**
  - `https://<your-site>.netlify.app/**`
  - `http://localhost:8080/**`

Then update your Supabase Edge Function CORS secret if needed:

```sh
supabase secrets set SITE_URL="https://<your-site>.netlify.app"
```
