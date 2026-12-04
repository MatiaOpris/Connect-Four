BEGIN;
SELECT plan(10);

SELECT has_table('public', 'profiles', 'profiles table exists');
SELECT has_table('public', 'games', 'games table exists');
SELECT has_view('public', 'user_stats', 'user_stats view exists');

-- Create two isolated test users in auth.users
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'alice@example.com', '{"username":"alice_one"}'::jsonb),
  ('22222222-2222-4222-8222-222222222222', 'bob@example.com', '{"username":"bob_two"}'::jsonb);

-- Seed one game per user via service_role RPC
SET LOCAL ROLE service_role;
SELECT public.rpc_create_game('11111111-1111-4111-8111-111111111111', 'hard');
SELECT public.rpc_create_game('22222222-2222-4222-8222-222222222222', 'easy');

-- Authenticate as Alice
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);

SELECT is(
  (SELECT count(*)::int FROM public.profiles),
  1,
  'Alice can only read her own profile row'
);

SELECT is(
  (SELECT count(*)::int FROM public.games),
  1,
  'Alice can only read her own games'
);

SELECT throws_ok(
  $$INSERT INTO public.games (user_id, difficulty) VALUES ('11111111-1111-4111-8111-111111111111', 'easy')$$,
  '42501',
  NULL,
  'Direct client INSERT into games is forbidden'
);

SELECT throws_ok(
  $$SELECT public.rpc_create_game('11111111-1111-4111-8111-111111111111', 'easy')$$,
  '42501',
  NULL,
  'Authenticated users cannot execute service_role RPCs directly'
);

SELECT throws_ok(
  $$UPDATE public.profiles SET avatar_url = 'https://evil.example/x.png' WHERE id = '11111111-1111-4111-8111-111111111111'$$,
  '42501',
  NULL,
  'Column-level grant blocks direct avatar_url updates'
);

SELECT lives_ok(
  $$UPDATE public.profiles SET username = 'alice_renamed' WHERE id = '11111111-1111-4111-8111-111111111111'$$,
  'Alice can update her own username'
);

SELECT is(
  (SELECT count(*)::int FROM public.user_stats),
  1,
  'user_stats security_invoker view exposes only caller row'
);

SELECT * FROM finish();
ROLLBACK;
