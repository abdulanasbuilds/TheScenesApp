-- MVP 0020/0021 — correction tests for creator publishing and onboarding edge cases.
-- Contract: supabase/migrations/20261120120000_mvp_0020_creator_publishing.sql and
--           supabase/migrations/20261120120500_mvp_0021_onboarding.sql.
--
-- Covers the corrections that a raw authenticated RPC could previously exploit or silently ignore:
-- malformed lesson bodies, clearing a lesson body, clearing a community category, refusing to delete
-- content a learner has completed, and null/blank onboarding focus areas.
--
-- Run with: supabase test db --local

begin;

create extension if not exists pgtap with schema extensions;

set search_path = public, extensions;

select no_plan();

-- Test-only identities, rolled back with the transaction. The auth trigger creates one profile each.
insert into auth.users (
  id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data
)
values
  (
    'f4000000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'correction.owner@test.invalid',
    '{"provider":"seed","providers":["seed"]}'::jsonb,
    '{"handle":"correctionowner","display_name":"Correction Owner"}'::jsonb
  ),
  (
    'f4000000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'correction.learner@test.invalid',
    '{"provider":"seed","providers":["seed"]}'::jsonb,
    '{"handle":"correctionlearner","display_name":"Correction Learner"}'::jsonb
  );

set local role authenticated;
set local request.jwt.claims = '{"sub":"f4000000-0000-4000-8000-000000000001","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Setup: workspace → public community → course → module → lesson with a body
-- ---------------------------------------------------------------------------

select set_config(
  'test.workspace_id',
  (public.creator_ensure_workspace('Correction Studio', 'e1000000-0000-4000-8000-000000000001')
    ->'workspace'->>'id'),
  false
);

select is(
  public.creator_create_community(
    current_setting('test.workspace_id')::uuid,
    'Correction Room', 'Learn by correcting mistakes.',
    'A public room used to prove the corrected creator edge cases.',
    'public', 'open', 246, array['en'], null,
    'e1000000-0000-4000-8000-000000000002'
  )->>'ok',
  'true',
  'setup: the community is created'
);

select set_config(
  'test.community_id',
  (select id::text from public.communities
    where workspace_id = current_setting('test.workspace_id')::uuid limit 1),
  false
);

select is(
  public.creator_set_community_status(
    current_setting('test.community_id')::uuid, 'published',
    'e1000000-0000-4000-8000-000000000003'
  )->>'ok',
  'true',
  'setup: the community is published'
);

select is(
  public.creator_create_course(
    current_setting('test.community_id')::uuid,
    'Correction Course', 'Small fixes.', 'A course used to prove corrected edge cases.',
    'beginner', 'e1000000-0000-4000-8000-000000000004'
  )->>'ok',
  'true',
  'setup: the course is created'
);

select set_config(
  'test.course_id',
  (select id::text from public.courses
    where community_id = current_setting('test.community_id')::uuid limit 1),
  false
);

select set_config(
  'test.module_id',
  (public.creator_create_module(
    current_setting('test.course_id')::uuid, 'Fixes',
    'e1000000-0000-4000-8000-000000000005'
  )->'module'->>'id'),
  false
);

select set_config(
  'test.lesson_id',
  (public.creator_create_lesson(
    current_setting('test.module_id')::uuid,
    'Body handling', 'A short reading.', 'reading', 10, false,
    '[{"type":"paragraph","text":"Original body."}]'::jsonb,
    'e1000000-0000-4000-8000-000000000006'
  )->'lesson'->>'id'),
  false
);
select isnt(current_setting('test.lesson_id'), null, 'setup: the lesson is created');

-- ---------------------------------------------------------------------------
-- A malformed lesson body is rejected before any write
-- ---------------------------------------------------------------------------

select is(
  public.creator_update_lesson(
    current_setting('test.lesson_id')::uuid,
    'Body handling', 'A short reading.', 'reading', 10, false,
    '"a scalar is not a body"'::jsonb,
    'e1000000-0000-4000-8000-000000000007'
  )->>'code',
  'invalid',
  'a scalar lesson body is rejected instead of raising a raw error'
);

select is(
  public.creator_update_lesson(
    current_setting('test.lesson_id')::uuid,
    'Body handling', 'A short reading.', 'reading', 10, false,
    '{"type":"paragraph","text":"object"}'::jsonb,
    'e1000000-0000-4000-8000-000000000008'
  )->>'code',
  'invalid',
  'an object lesson body is rejected'
);

select is(
  public.creator_update_lesson(
    current_setting('test.lesson_id')::uuid,
    'Body handling', 'A short reading.', 'reading', 10, false,
    (
      select jsonb_agg(jsonb_build_object('type', 'paragraph', 'text', g::text))
      from generate_series(1, 101) as g
    ),
    'e1000000-0000-4000-8000-000000000009'
  )->>'code',
  'invalid',
  'a lesson body over one hundred blocks is rejected'
);

select is(
  (select body from public.lesson_contents where lesson_id = current_setting('test.lesson_id')::uuid),
  '[{"type":"paragraph","text":"Original body."}]'::jsonb,
  'a rejected lesson body leaves the stored content untouched'
);

-- ---------------------------------------------------------------------------
-- A valid body updates, and an empty array clears stored content
-- ---------------------------------------------------------------------------

select is(
  public.creator_update_lesson(
    current_setting('test.lesson_id')::uuid,
    'Body handling', 'A short reading.', 'reading', 10, false,
    '[{"type":"paragraph","text":"Updated body."}]'::jsonb,
    'e1000000-0000-4000-8000-000000000010'
  )->>'ok',
  'true',
  'a valid lesson body update succeeds'
);

select is(
  (select body from public.lesson_contents where lesson_id = current_setting('test.lesson_id')::uuid),
  '[{"type":"paragraph","text":"Updated body."}]'::jsonb,
  'a valid lesson body is stored'
);

select is(
  public.creator_update_lesson(
    current_setting('test.lesson_id')::uuid,
    'Body handling', 'A short reading.', 'reading', 10, false,
    '[]'::jsonb,
    'e1000000-0000-4000-8000-000000000011'
  )->>'ok',
  'true',
  'an empty lesson body is accepted'
);

select is(
  (select count(*) from public.lesson_contents where lesson_id = current_setting('test.lesson_id')::uuid),
  0::bigint,
  'clearing every paragraph removes the stored content'
);

-- ---------------------------------------------------------------------------
-- A community category can be set and then cleared
-- ---------------------------------------------------------------------------

select set_config(
  'test.category_id',
  (select id::text from public.categories order by sort_order limit 1),
  false
);

select is(
  public.creator_update_community(
    current_setting('test.community_id')::uuid,
    'Learn by correcting mistakes.', 'A public room used to prove the corrected creator edge cases.',
    'public', 'open', 246, array['en'], current_setting('test.category_id')::uuid,
    'e1000000-0000-4000-8000-000000000012'
  )->>'ok',
  'true',
  'a primary category can be set'
);

select is(
  (select count(*) from public.community_categories
    where community_id = current_setting('test.community_id')::uuid and is_primary),
  1::bigint,
  'the primary category link is stored'
);

select is(
  public.creator_update_community(
    current_setting('test.community_id')::uuid,
    'Learn by correcting mistakes.', 'A public room used to prove the corrected creator edge cases.',
    'public', 'open', 246, array['en'], null,
    'e1000000-0000-4000-8000-000000000013'
  )->>'ok',
  'true',
  'a null category is accepted'
);

select is(
  (select count(*) from public.community_categories
    where community_id = current_setting('test.community_id')::uuid),
  0::bigint,
  'a null category clears the existing link instead of being ignored'
);

-- ---------------------------------------------------------------------------
-- Deleting content a learner has completed is refused, not raised
-- ---------------------------------------------------------------------------

reset role;

insert into public.course_enrollments (course_id, user_id, status, source)
values (
  current_setting('test.course_id')::uuid,
  'f4000000-0000-4000-8000-000000000002',
  'active', 'self'
);

insert into public.lesson_completions (enrollment_id, lesson_id, course_id)
select e.id, current_setting('test.lesson_id')::uuid, e.course_id
from public.course_enrollments e
where e.course_id = current_setting('test.course_id')::uuid
  and e.user_id = 'f4000000-0000-4000-8000-000000000002';

set local role authenticated;
set local request.jwt.claims = '{"sub":"f4000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  public.creator_delete_lesson(
    current_setting('test.lesson_id')::uuid,
    'e1000000-0000-4000-8000-000000000014'
  )->>'code',
  'in_use',
  'a lesson a learner has completed cannot be deleted'
);

select is(
  public.creator_delete_module(
    current_setting('test.module_id')::uuid,
    'e1000000-0000-4000-8000-000000000015'
  )->>'code',
  'in_use',
  'a module holding a completed lesson cannot be deleted'
);

reset role;

select is(
  (select count(*) from public.lessons where id = current_setting('test.lesson_id')::uuid),
  1::bigint,
  'the refused deletion leaves the completed lesson in place'
);

delete from public.lesson_completions where lesson_id = current_setting('test.lesson_id')::uuid;

set local role authenticated;
set local request.jwt.claims = '{"sub":"f4000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  public.creator_delete_lesson(
    current_setting('test.lesson_id')::uuid,
    'e1000000-0000-4000-8000-000000000016'
  )->>'ok',
  'true',
  'a lesson without completions can still be deleted'
);

-- ---------------------------------------------------------------------------
-- Onboarding focus areas reject null and blank elements
-- ---------------------------------------------------------------------------

select is(
  public.save_my_onboarding(
    'learner', array['ai-automation', null]::text[], 246, null, 1, false,
    'e1000000-0000-4000-8000-000000000017'
  )->>'code',
  'invalid',
  'a null onboarding focus area is rejected'
);

select is(
  public.save_my_onboarding(
    'learner', array['   ']::text[], 246, null, 1, false,
    'e1000000-0000-4000-8000-000000000018'
  )->>'code',
  'invalid',
  'a blank onboarding focus area is rejected'
);

select is(
  public.save_my_onboarding(
    'learner', array['ai-automation']::text[], 246, null, 1, false,
    'e1000000-0000-4000-8000-000000000019'
  )->>'ok',
  'true',
  'a valid onboarding focus area is accepted'
);

select * from finish();

rollback;
