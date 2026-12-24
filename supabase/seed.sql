-- =============================================================================
-- Helpful-Hearts Idempotent Seed Data (for local/staging testing)
-- Safe to run multiple times without creating duplicate records.
-- NOTE: In Supabase Studio SQL Editor or `supabase db reset`, auth.users rows
-- are created with deterministic UUIDs so foreign keys link cleanly.
-- =============================================================================

DO $$
DECLARE
  v_admin_id uuid := '00000000-0000-4000-8000-000000000001';
  v_helper_id uuid := '00000000-0000-4000-8000-000000000002';
  v_seeker_id uuid := '00000000-0000-4000-8000-000000000003';
  v_req_open_1 uuid := '10000000-0000-4000-8000-000000000001';
  v_req_open_2 uuid := '10000000-0000-4000-8000-000000000002';
  v_req_matched uuid := '10000000-0000-4000-8000-000000000003';
  v_req_completed uuid := '10000000-0000-4000-8000-000000000004';
BEGIN
  -- Seed sample auth users (only if missing)
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (
      v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'admin@helpfulhearts.local', crypt('ChangeMeAdmin123!', gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Priya Sharma (Admin)"}'::jsonb, now(), now()
    ),
    (
      v_helper_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'helper@helpfulhearts.local', crypt('ChangeMeHelper123!', gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Arjun Mehta"}'::jsonb, now(), now()
    ),
    (
      v_seeker_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'neighbor@helpfulhearts.local', crypt('ChangeMeUser123!', gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Ananya Nair"}'::jsonb, now(), now()
    )
  ON CONFLICT (id) DO NOTHING;

  -- Upsert rich profiles
  INSERT INTO public.profiles (id, display_name, email, service_area, pincode, bio, skills, is_available, completed_helps_count, average_rating, ratings_count)
  VALUES
    (v_admin_id, 'Priya Sharma (Admin)', 'admin@helpfulhearts.local', 'Bengaluru', '560001', 'Community coordinator keeping Helpful-Hearts safe and responsive.', ARRAY['coordination', 'first-aid'], true, 12, 4.90, 10),
    (v_helper_id, 'Arjun Mehta', 'helper@helpfulhearts.local', 'Bengaluru', '560001', 'Weekend driver and grocery runner happy to assist seniors and families.', ARRAY['driving', 'groceries', 'first-aid', 'delivery'], true, 8, 4.80, 5),
    (v_seeker_id, 'Ananya Nair', 'neighbor@helpfulhearts.local', 'Bengaluru', '560001', 'New parent appreciating our neighborhood support network.', ARRAY['tutoring'], true, 1, 5.00, 1)
  ON CONFLICT (id) DO UPDATE SET
    skills = EXCLUDED.skills,
    service_area = EXCLUDED.service_area,
    pincode = EXCLUDED.pincode,
    bio = EXCLUDED.bio,
    is_available = EXCLUDED.is_available;

  -- Roles
  INSERT INTO public.user_roles (user_id, role)
  VALUES
    (v_admin_id, 'admin'),
    (v_helper_id, 'volunteer'),
    (v_seeker_id, 'help_seeker')
  ON CONFLICT (user_id, role) DO NOTHING;

  -- Approved volunteer application
  INSERT INTO public.volunteer_applications (
    id, user_id, name, email, phone, location, pincode, categories, availability, skills, status
  )
  VALUES (
    '20000000-0000-4000-8000-000000000001',
    v_helper_id,
    'Arjun Mehta',
    'helper@helpfulhearts.local',
    '9876543210',
    'Bengaluru',
    '560001',
    ARRAY['food', 'transportation', 'healthcare'],
    'Weekdays after 6 PM & Weekends',
    'Own car, grocery delivery, basic first-aid',
    'approved'
  )
  ON CONFLICT (id) DO NOTHING;

  -- Help requests across lifecycle states
  INSERT INTO public.help_requests (
    id, user_id, title, name, email, phone, location, pincode, category, urgency, skills_needed, details, status, matched_volunteer_id, matched_at, completed_at
  )
  VALUES
    (
      v_req_open_1, v_seeker_id, 'Weekly Grocery Pickup for Recovering Senior',
      'Ananya Nair', 'neighbor@helpfulhearts.local', '9876501234', 'Bengaluru', '560001',
      'food', 'high', ARRAY['groceries', 'delivery'],
      'Looking for a kind neighbor to pick up pre-paid groceries from Indiranagar market and drop them at the front gate.',
      'open', NULL, NULL, NULL
    ),
    (
      v_req_open_2, v_seeker_id, 'Ride to Morning Physical Therapy Appointment',
      'Ananya Nair', 'neighbor@helpfulhearts.local', '9876501234', 'Bengaluru', '560001',
      'transportation', 'critical', ARRAY['driving'],
      'Need a ride to St. Martha clinic at 9:00 AM tomorrow after knee surgery follow-up.',
      'open', NULL, NULL, NULL
    ),
    (
      v_req_matched, v_seeker_id, 'Medicine Pickup from Local Pharmacy',
      'Ananya Nair', 'neighbor@helpfulhearts.local', '9876501234', 'Bengaluru', '560001',
      'healthcare', 'high', ARRAY['delivery', 'first-aid'],
      'Prescription order is already paid at Apollo Pharmacy MG Road. Just needs pickup and safe handoff.',
      'matched', v_helper_id, now() - interval '2 hours', NULL
    ),
    (
      v_req_completed, v_seeker_id, 'Emergency Drinking Water Cans Delivery',
      'Ananya Nair', 'neighbor@helpfulhearts.local', '9876501234', 'Bengaluru', '560001',
      'food', 'medium', ARRAY['delivery'],
      'Needed two 20L water cans carried up to the second floor while recovering from flu.',
      'completed', v_helper_id, now() - interval '3 days', now() - interval '2 days'
    )
  ON CONFLICT (id) DO NOTHING;

  -- Sample coordination message on matched request
  INSERT INTO public.coordination_messages (id, request_id, sender_id, body)
  VALUES
    ('30000000-0000-4000-8000-000000000001', v_req_matched, v_helper_id, 'Hi! I am near MG Road and can pick up the prescription around 5 PM. Please confirm the pharmacy order name.'),
    ('30000000-0000-4000-8000-000000000002', v_req_matched, v_seeker_id, 'Thank you so much Arjun! The order is under Ananya. Safe to leave with building security if needed.')
  ON CONFLICT (id) DO NOTHING;

  -- Sample rating on completed request
  INSERT INTO public.ratings (id, request_id, rater_id, ratee_id, score, comment)
  VALUES
    ('40000000-0000-4000-8000-000000000001', v_req_completed, v_seeker_id, v_helper_id, 5, 'Super punctual and thoughtful. Thank you for helping our family!')
  ON CONFLICT (request_id, rater_id) DO NOTHING;
END $$;
