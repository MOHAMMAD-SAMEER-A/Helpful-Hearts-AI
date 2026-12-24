-- =============================================================================
-- Helpful-Hearts Standalone Upgrade Migration
-- Target Project: cabimmfapxgkmsbovjtk
-- Purpose:
--   1. Fix has_role EXECUTE grant for authenticated RLS evaluation
--   2. Add helper role-check function is_admin_or_mod
--   3. Upgrade profiles with skills, service_area, bio, availability, trust stats
--   4. Upgrade help_requests with title, urgency, skills_needed, lifecycle timestamps
--      and status state machine ('open' -> 'matched' -> 'in_progress' -> 'completed', 'cancelled')
--   5. Create request_matches, coordination_messages, ratings, notifications, safety_reports
--   6. Add safe non-PII public views (public_profiles, public_help_requests)
--   7. Add performance indexes, strict RLS policies, RPCs, triggers, and Realtime config
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Role Check Helpers
-- -----------------------------------------------------------------------------
-- PostgreSQL requires the calling role to have EXECUTE privilege on functions
-- used inside RLS policy expressions (even for SECURITY DEFINER functions).
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_admin_or_mod(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'admin'::public.app_role)
      OR public.has_role(_user_id, 'moderator'::public.app_role)
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin_or_mod(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin_or_mod(uuid) TO authenticated;

-- Allow admins/moderators to view and manage user_roles
DROP POLICY IF EXISTS "Admins can view all roles" ON public.user_roles;
CREATE POLICY "Admins can view all roles"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (public.is_admin_or_mod(auth.uid()));

DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
CREATE POLICY "Admins can manage roles"
  ON public.user_roles FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- -----------------------------------------------------------------------------
-- 2. Upgrade profiles (Trust, Skills & Availability)
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS skills text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS service_area text,
  ADD COLUMN IF NOT EXISTS pincode text,
  ADD COLUMN IF NOT EXISTS bio text,
  ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS completed_helps_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS average_rating numeric(3,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ratings_count integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_pincode_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_pincode_check
      CHECK (pincode IS NULL OR pincode = '' OR pincode ~ '^\d{6}$');
  END IF;
END $$;

-- Allow admins/moderators to view profiles for moderation
DROP POLICY IF EXISTS "Admins and moderators can view all profiles" ON public.profiles;
CREATE POLICY "Admins and moderators can view all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.is_admin_or_mod(auth.uid()));

-- Normalize empty pincode checks on existing tables (allow empty string from forms)
ALTER TABLE public.help_requests DROP CONSTRAINT IF EXISTS help_requests_pincode_check;
ALTER TABLE public.help_requests
  ADD CONSTRAINT help_requests_pincode_check
  CHECK (pincode IS NULL OR pincode = '' OR pincode ~ '^\d{6}$');

ALTER TABLE public.volunteer_applications DROP CONSTRAINT IF EXISTS volunteer_applications_pincode_check;
ALTER TABLE public.volunteer_applications
  ADD CONSTRAINT volunteer_applications_pincode_check
  CHECK (pincode IS NULL OR pincode = '' OR pincode ~ '^\d{6}$');

-- Allow users to update their own volunteer applications and admins to approve/reject
DROP POLICY IF EXISTS "Users can update their own applications" ON public.volunteer_applications;
CREATE POLICY "Users can update their own applications"
  ON public.volunteer_applications FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins and moderators can update applications" ON public.volunteer_applications;
CREATE POLICY "Admins and moderators can update applications"
  ON public.volunteer_applications FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_mod(auth.uid()))
  WITH CHECK (public.is_admin_or_mod(auth.uid()));

DROP POLICY IF EXISTS "Admins and moderators can delete applications" ON public.volunteer_applications;
CREATE POLICY "Admins and moderators can delete applications"
  ON public.volunteer_applications FOR DELETE
  TO authenticated
  USING (public.is_admin_or_mod(auth.uid()));

-- -----------------------------------------------------------------------------
-- 3. Upgrade help_requests (Title, Urgency, Skills, Lifecycle State Machine)
-- -----------------------------------------------------------------------------
ALTER TABLE public.help_requests
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS urgency text NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS skills_needed text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS matched_volunteer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS matched_at timestamptz,
  ADD COLUMN IF NOT EXISTS in_progress_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;

-- Backfill title and migrate legacy 'pending' status to 'open'
UPDATE public.help_requests
SET title = COALESCE(NULLIF(trim(title), ''), initcap(category) || ' Assistance Request')
WHERE title IS NULL OR trim(title) = '';

UPDATE public.help_requests
SET status = 'open'
WHERE status = 'pending';

ALTER TABLE public.help_requests
  ALTER COLUMN status SET DEFAULT 'open';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'help_requests_status_check'
  ) THEN
    ALTER TABLE public.help_requests
      ADD CONSTRAINT help_requests_status_check
      CHECK (status IN ('open', 'matched', 'in_progress', 'completed', 'cancelled'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'help_requests_urgency_check'
  ) THEN
    ALTER TABLE public.help_requests
      ADD CONSTRAINT help_requests_urgency_check
      CHECK (urgency IN ('low', 'medium', 'high', 'critical'));
  END IF;
END $$;

-- Enforce valid lifecycle transitions and auto-stamp timestamps
CREATE OR REPLACE FUNCTION public.validate_help_request_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.title IS NULL OR trim(NEW.title) = '' THEN
    NEW.title := initcap(COALESCE(NEW.category, 'community')) || ' Assistance Request';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'open' AND NEW.status NOT IN ('matched', 'cancelled') THEN
      RAISE EXCEPTION 'Invalid status transition from % to %', OLD.status, NEW.status;
    ELSIF OLD.status = 'matched' AND NEW.status NOT IN ('in_progress', 'open', 'cancelled') THEN
      RAISE EXCEPTION 'Invalid status transition from % to %', OLD.status, NEW.status;
    ELSIF OLD.status = 'in_progress' AND NEW.status NOT IN ('completed', 'cancelled') THEN
      RAISE EXCEPTION 'Invalid status transition from % to %', OLD.status, NEW.status;
    ELSIF OLD.status = 'completed' THEN
      RAISE EXCEPTION 'Completed requests cannot change status';
    ELSIF OLD.status = 'cancelled' AND NEW.status <> 'open' THEN
      RAISE EXCEPTION 'Cancelled requests can only be reopened to open';
    END IF;

    IF NEW.status = 'matched' THEN
      NEW.matched_at := COALESCE(NEW.matched_at, now());
    ELSIF NEW.status = 'in_progress' THEN
      NEW.in_progress_at := COALESCE(NEW.in_progress_at, now());
    ELSIF NEW.status = 'completed' THEN
      NEW.completed_at := COALESCE(NEW.completed_at, now());
    ELSIF NEW.status = 'cancelled' THEN
      NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
    ELSIF NEW.status = 'open' THEN
      NEW.matched_volunteer_id := NULL;
      NEW.matched_at := NULL;
      NEW.in_progress_at := NULL;
      NEW.cancelled_at := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_help_request_transition ON public.help_requests;
CREATE TRIGGER trg_validate_help_request_transition
  BEFORE INSERT OR UPDATE ON public.help_requests
  FOR EACH ROW EXECUTE FUNCTION public.validate_help_request_transition();

-- Update help_requests RLS policies
DROP POLICY IF EXISTS "Users can update their own help requests" ON public.help_requests;
CREATE POLICY "Users can update their own help requests"
  ON public.help_requests FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own open help requests" ON public.help_requests;
CREATE POLICY "Users can delete their own open help requests"
  ON public.help_requests FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND status IN ('open', 'cancelled'));

DROP POLICY IF EXISTS "Matched helpers can view assigned requests" ON public.help_requests;
CREATE POLICY "Matched helpers can view assigned requests"
  ON public.help_requests FOR SELECT
  TO authenticated
  USING (auth.uid() = matched_volunteer_id);

DROP POLICY IF EXISTS "Admins and moderators can update all help requests" ON public.help_requests;
CREATE POLICY "Admins and moderators can update all help requests"
  ON public.help_requests FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_mod(auth.uid()))
  WITH CHECK (public.is_admin_or_mod(auth.uid()));

DROP POLICY IF EXISTS "Admins and moderators can delete help requests" ON public.help_requests;
CREATE POLICY "Admins and moderators can delete help requests"
  ON public.help_requests FOR DELETE
  TO authenticated
  USING (public.is_admin_or_mod(auth.uid()));

-- -----------------------------------------------------------------------------
-- 4. Request Matches Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.request_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.help_requests(id) ON DELETE CASCADE,
  volunteer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  match_score integer NOT NULL DEFAULT 0 CHECK (match_score >= 0 AND match_score <= 100),
  match_reasons text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, volunteer_user_id)
);

ALTER TABLE public.request_matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Requesters and helpers can view their matches" ON public.request_matches;
CREATE POLICY "Requesters and helpers can view their matches"
  ON public.request_matches FOR SELECT
  TO authenticated
  USING (
    auth.uid() = volunteer_user_id
    OR EXISTS (
      SELECT 1 FROM public.help_requests hr
      WHERE hr.id = request_id AND hr.user_id = auth.uid()
    )
    OR public.is_admin_or_mod(auth.uid())
  );

DROP POLICY IF EXISTS "Authenticated users can insert match offers" ON public.request_matches;
CREATE POLICY "Authenticated users can insert match offers"
  ON public.request_matches FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = volunteer_user_id
    OR public.is_admin_or_mod(auth.uid())
  );

DROP POLICY IF EXISTS "Participants and admins can update matches" ON public.request_matches;
CREATE POLICY "Participants and admins can update matches"
  ON public.request_matches FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = volunteer_user_id
    OR EXISTS (
      SELECT 1 FROM public.help_requests hr
      WHERE hr.id = request_id AND hr.user_id = auth.uid()
    )
    OR public.is_admin_or_mod(auth.uid())
  );

DROP TRIGGER IF EXISTS update_request_matches_updated_at ON public.request_matches;
CREATE TRIGGER update_request_matches_updated_at
  BEFORE UPDATE ON public.request_matches
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- -----------------------------------------------------------------------------
-- 5. Coordination Messages Table (Realtime Thread)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coordination_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.help_requests(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) >= 1 AND char_length(body) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.coordination_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants and admins can view coordination messages" ON public.coordination_messages;
CREATE POLICY "Participants and admins can view coordination messages"
  ON public.coordination_messages FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.help_requests hr
      WHERE hr.id = request_id
        AND (hr.user_id = auth.uid() OR hr.matched_volunteer_id = auth.uid())
    )
    OR public.is_admin_or_mod(auth.uid())
  );

DROP POLICY IF EXISTS "Participants can send coordination messages" ON public.coordination_messages;
CREATE POLICY "Participants can send coordination messages"
  ON public.coordination_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1 FROM public.help_requests hr
      WHERE hr.id = request_id
        AND (hr.user_id = auth.uid() OR hr.matched_volunteer_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Admins can delete moderation messages" ON public.coordination_messages;
CREATE POLICY "Admins can delete moderation messages"
  ON public.coordination_messages FOR DELETE
  TO authenticated
  USING (public.is_admin_or_mod(auth.uid()));

-- -----------------------------------------------------------------------------
-- 6. Ratings Table (Trust & Reputation)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.help_requests(id) ON DELETE CASCADE,
  rater_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ratee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  score integer NOT NULL CHECK (score >= 1 AND score <= 5),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (rater_id <> ratee_id),
  UNIQUE (request_id, rater_id)
);

ALTER TABLE public.ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view ratings" ON public.ratings;
CREATE POLICY "Authenticated users can view ratings"
  ON public.ratings FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Participants can rate completed requests" ON public.ratings;
CREATE POLICY "Participants can rate completed requests"
  ON public.ratings FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = rater_id
    AND EXISTS (
      SELECT 1 FROM public.help_requests hr
      WHERE hr.id = request_id
        AND hr.status = 'completed'
        AND (
          (hr.user_id = auth.uid() AND hr.matched_volunteer_id = ratee_id)
          OR (hr.matched_volunteer_id = auth.uid() AND hr.user_id = ratee_id)
        )
    )
  );

-- Update ratee trust stats on new rating
CREATE OR REPLACE FUNCTION public.recalculate_profile_rating()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_avg numeric(3,2);
  v_count integer;
BEGIN
  SELECT COALESCE(ROUND(AVG(score)::numeric, 2), 0), COUNT(*)::integer
  INTO v_avg, v_count
  FROM public.ratings
  WHERE ratee_id = NEW.ratee_id;

  UPDATE public.profiles
  SET average_rating = v_avg,
      ratings_count = v_count,
      updated_at = now()
  WHERE id = NEW.ratee_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_recalculate_profile_rating ON public.ratings;
CREATE TRIGGER trg_recalculate_profile_rating
  AFTER INSERT ON public.ratings
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_profile_rating();

-- Increment helper completed_helps_count when request completes
CREATE OR REPLACE FUNCTION public.increment_completed_helps()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.status = 'completed'
     AND OLD.status IS DISTINCT FROM 'completed'
     AND NEW.matched_volunteer_id IS NOT NULL THEN
    UPDATE public.profiles
    SET completed_helps_count = completed_helps_count + 1,
        updated_at = now()
    WHERE id = NEW.matched_volunteer_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_increment_completed_helps ON public.help_requests;
CREATE TRIGGER trg_increment_completed_helps
  AFTER UPDATE ON public.help_requests
  FOR EACH ROW EXECUTE FUNCTION public.increment_completed_helps();

-- -----------------------------------------------------------------------------
-- 7. Notifications Table (In-App Bell & Realtime Updates)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('match', 'message', 'status', 'rating', 'system')),
  title text NOT NULL,
  body text NOT NULL,
  link text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own notifications" ON public.notifications;
CREATE POLICY "Users can view their own notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own notifications" ON public.notifications;
CREATE POLICY "Users can update their own notifications"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own notifications" ON public.notifications;
CREATE POLICY "Users can delete their own notifications"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Notify on new coordination message
CREATE OR REPLACE FUNCTION public.notify_on_coordination_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req record;
  v_recipient uuid;
  v_sender_name text;
BEGIN
  SELECT id, title, user_id, matched_volunteer_id INTO v_req
  FROM public.help_requests
  WHERE id = NEW.request_id;

  IF v_req.id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.sender_id = v_req.user_id THEN
    v_recipient := v_req.matched_volunteer_id;
  ELSE
    v_recipient := v_req.user_id;
  END IF;

  IF v_recipient IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(display_name, 'Community Member') INTO v_sender_name
  FROM public.profiles WHERE id = NEW.sender_id;

  INSERT INTO public.notifications (user_id, type, title, body, link, metadata)
  VALUES (
    v_recipient,
    'message',
    'New message from ' || COALESCE(v_sender_name, 'Community Member'),
    left(NEW.body, 140),
    '/dashboard?request=' || v_req.id::text,
    jsonb_build_object('request_id', v_req.id, 'message_id', NEW.id)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_coordination_message ON public.coordination_messages;
CREATE TRIGGER trg_notify_on_coordination_message
  AFTER INSERT ON public.coordination_messages
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_coordination_message();

-- Notify on help_request status change
CREATE OR REPLACE FUNCTION public.notify_on_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    -- Notify requester
    INSERT INTO public.notifications (user_id, type, title, body, link, metadata)
    VALUES (
      NEW.user_id,
      'status',
      'Request status updated: ' || initcap(replace(NEW.status, '_', ' ')),
      'Your request "' || COALESCE(NEW.title, NEW.category) || '" is now ' || replace(NEW.status, '_', ' ') || '.',
      '/dashboard?request=' || NEW.id::text,
      jsonb_build_object('request_id', NEW.id, 'status', NEW.status)
    );

    -- Notify matched helper if different from requester
    IF NEW.matched_volunteer_id IS NOT NULL AND NEW.matched_volunteer_id <> NEW.user_id THEN
      INSERT INTO public.notifications (user_id, type, title, body, link, metadata)
      VALUES (
        NEW.matched_volunteer_id,
        'status',
        'Request updated: ' || initcap(replace(NEW.status, '_', ' ')),
        'The request "' || COALESCE(NEW.title, NEW.category) || '" is now ' || replace(NEW.status, '_', ' ') || '.',
        '/dashboard?request=' || NEW.id::text,
        jsonb_build_object('request_id', NEW.id, 'status', NEW.status)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_status_change ON public.help_requests;
CREATE TRIGGER trg_notify_on_status_change
  AFTER UPDATE ON public.help_requests
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_status_change();

-- Notify on new match suggestion
CREATE OR REPLACE FUNCTION public.notify_on_new_match()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req record;
BEGIN
  SELECT id, title, user_id INTO v_req
  FROM public.help_requests
  WHERE id = NEW.request_id;

  IF v_req.id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, link, metadata)
    VALUES (
      v_req.user_id,
      'match',
      'New ' || NEW.match_score || '% volunteer match found',
      'A helper matched your request "' || COALESCE(v_req.title, 'Community Request') || '".',
      '/dashboard?request=' || v_req.id::text,
      jsonb_build_object('request_id', v_req.id, 'match_id', NEW.id, 'score', NEW.match_score)
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_new_match ON public.request_matches;
CREATE TRIGGER trg_notify_on_new_match
  AFTER INSERT ON public.request_matches
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_new_match();

-- -----------------------------------------------------------------------------
-- 8. Safety Reports Table (Moderation Queue)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.safety_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('help_request', 'message', 'user')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) >= 2 AND char_length(reason) <= 120),
  details text CHECK (details IS NULL OR char_length(details) <= 1500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed', 'actioned')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.safety_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can create safety reports" ON public.safety_reports;
CREATE POLICY "Users can create safety reports"
  ON public.safety_reports FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = reporter_id);

DROP POLICY IF EXISTS "Reporters can view their own reports" ON public.safety_reports;
CREATE POLICY "Reporters can view their own reports"
  ON public.safety_reports FOR SELECT
  TO authenticated
  USING (auth.uid() = reporter_id OR public.is_admin_or_mod(auth.uid()));

DROP POLICY IF EXISTS "Admins and moderators can update reports" ON public.safety_reports;
CREATE POLICY "Admins and moderators can update reports"
  ON public.safety_reports FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_mod(auth.uid()))
  WITH CHECK (public.is_admin_or_mod(auth.uid()));

DROP TRIGGER IF EXISTS update_safety_reports_updated_at ON public.safety_reports;
CREATE TRIGGER update_safety_reports_updated_at
  BEFORE UPDATE ON public.safety_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- -----------------------------------------------------------------------------
-- 9. Safe Public Views (Zero PII Leakage for Community Feed & Helper Profiles)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  id,
  COALESCE(NULLIF(trim(display_name), ''), 'Community Member') AS display_name,
  skills,
  service_area,
  pincode,
  bio,
  is_available,
  completed_helps_count,
  average_rating,
  ratings_count,
  created_at
FROM public.profiles;

GRANT SELECT ON public.public_profiles TO anon, authenticated;

CREATE OR REPLACE VIEW public.public_help_requests AS
SELECT
  hr.id,
  hr.user_id,
  COALESCE(NULLIF(trim(hr.title), ''), initcap(hr.category) || ' Assistance Request') AS title,
  hr.category,
  hr.urgency,
  hr.details,
  hr.location,
  hr.pincode,
  hr.skills_needed,
  hr.status,
  hr.matched_volunteer_id,
  hr.matched_at,
  hr.in_progress_at,
  hr.completed_at,
  hr.created_at,
  hr.updated_at,
  COALESCE(NULLIF(trim(p.display_name), ''), 'Neighbor') AS requester_display_name,
  COALESCE(p.average_rating, 0) AS requester_rating
FROM public.help_requests hr
LEFT JOIN public.profiles p ON p.id = hr.user_id;

GRANT SELECT ON public.public_help_requests TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 10. Safe Lifecycle RPCs (Prevent unauthorized direct row mutation)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_help_request(_request_id uuid)
RETURNS public.help_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_req public.help_requests;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_req FROM public.help_requests WHERE id = _request_id FOR UPDATE;
  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Help request not found';
  END IF;

  IF v_req.user_id = v_user_id THEN
    RAISE EXCEPTION 'You cannot claim your own help request';
  END IF;

  IF v_req.status <> 'open' THEN
    RAISE EXCEPTION 'This request is no longer open for claiming';
  END IF;

  UPDATE public.help_requests
  SET matched_volunteer_id = v_user_id,
      status = 'matched',
      matched_at = now()
  WHERE id = _request_id
  RETURNING * INTO v_req;

  INSERT INTO public.request_matches (request_id, volunteer_user_id, match_score, match_reasons, status)
  VALUES (_request_id, v_user_id, 85, ARRAY['Helper stepped forward'], 'accepted')
  ON CONFLICT (request_id, volunteer_user_id)
  DO UPDATE SET status = 'accepted', updated_at = now();

  RETURN v_req;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_help_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_help_request(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_request_status(_request_id uuid, _new_status text)
RETURNS public.help_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_req public.help_requests;
  v_is_admin boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_req FROM public.help_requests WHERE id = _request_id FOR UPDATE;
  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Help request not found';
  END IF;

  v_is_admin := public.is_admin_or_mod(v_user_id);

  IF NOT (v_is_admin OR v_req.user_id = v_user_id OR v_req.matched_volunteer_id = v_user_id) THEN
    RAISE EXCEPTION 'Not authorized to update this help request';
  END IF;

  -- Only requester or admin may cancel/reopen; matched helper or requester or admin may advance to in_progress/completed
  IF _new_status IN ('cancelled', 'open') AND NOT (v_is_admin OR v_req.user_id = v_user_id OR (v_req.matched_volunteer_id = v_user_id AND _new_status = 'open')) THEN
    RAISE EXCEPTION 'Not authorized for this status transition';
  END IF;

  UPDATE public.help_requests
  SET status = _new_status
  WHERE id = _request_id
  RETURNING * INTO v_req;

  RETURN v_req;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_request_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_request_status(uuid, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 11. Performance Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_help_requests_status ON public.help_requests (status);
CREATE INDEX IF NOT EXISTS idx_help_requests_category ON public.help_requests (category);
CREATE INDEX IF NOT EXISTS idx_help_requests_urgency ON public.help_requests (urgency);
CREATE INDEX IF NOT EXISTS idx_help_requests_location ON public.help_requests (lower(location));
CREATE INDEX IF NOT EXISTS idx_help_requests_pincode ON public.help_requests (pincode);
CREATE INDEX IF NOT EXISTS idx_help_requests_user_id ON public.help_requests (user_id);
CREATE INDEX IF NOT EXISTS idx_help_requests_matched_volunteer ON public.help_requests (matched_volunteer_id);
CREATE INDEX IF NOT EXISTS idx_help_requests_created_at ON public.help_requests (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_volunteer_applications_status ON public.volunteer_applications (status);
CREATE INDEX IF NOT EXISTS idx_volunteer_applications_location ON public.volunteer_applications (lower(location));
CREATE INDEX IF NOT EXISTS idx_volunteer_applications_user_id ON public.volunteer_applications (user_id);
CREATE INDEX IF NOT EXISTS idx_volunteer_applications_categories ON public.volunteer_applications USING gin (categories);

CREATE INDEX IF NOT EXISTS idx_request_matches_request_id ON public.request_matches (request_id);
CREATE INDEX IF NOT EXISTS idx_request_matches_volunteer_id ON public.request_matches (volunteer_user_id);

CREATE INDEX IF NOT EXISTS idx_coordination_messages_request_created ON public.coordination_messages (request_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ratings_ratee_id ON public.ratings (ratee_id);
CREATE INDEX IF NOT EXISTS idx_safety_reports_status_created ON public.safety_reports (status, created_at DESC);

-- -----------------------------------------------------------------------------
-- 12. Security Hardening (revoke unnecessary anon access on base tables)
-- -----------------------------------------------------------------------------
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.request_matches FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.coordination_messages FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.ratings FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.notifications FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.safety_reports FROM anon;

-- Enable Supabase Realtime for coordination threads & notifications
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'coordination_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.coordination_messages;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
  END IF;
END $$;
