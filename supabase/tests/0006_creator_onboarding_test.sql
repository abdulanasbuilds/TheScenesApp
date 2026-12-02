-- MVP 0020/0021 — creator publishing and persisted onboarding command tests.
-- Contract: supabase/migrations/20261120120000_mvp_0020_creator_publishing.sql and
--           supabase/migrations/20261120120500_mvp_0021_onboarding.sql.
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
    'f3000000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'creator.owner@test.invalid',
    '{"provider":"seed","providers":["seed"]}'::jsonb,
    '{"handle":"creatorowner","display_name":"Creator Owner"}'::jsonb
  ),
  (
    'f3000000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'creator.other@test.invalid',
    '{"provider":"seed","providers":["seed"]}'::jsonb,
    '{"handle":"creatorother","display_name":"Creator Other"}'::jsonb
  );

set local role authenticated;
set local request.jwt.claims = '{"sub":"f3000000-0000-4000-8000-000000000001","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Request id is mandatory before any creator mutation
-- ---------------------------------------------------------------------------

select throws_ok(
  $sql$ select public.creator_ensure_workspace('Command Studio', null) $sql$,
  '22023',
  'request_id_required',
  'creator_ensure_workspace rejects a null request id'
);

select throws_ok(
  $sql$ select public.creator_create_community(
    '00000000-0000-4000-8000-000000000000', 'Room', 'Tagline', 'Description',
    'public', 'open', 246, array['en'], null, null
  ) $sql$,
  '22023',
  'request_id_required',
  'creator_create_community rejects a null request id'
);

select throws_ok(
  $sql$ select public.save_my_onboarding('learner', array[]::text[], 246, null, 1, true, null) $sql$,
  '22023',
  'request_id_required',
  'save_my_onboarding rejects a null request id'
);

-- ---------------------------------------------------------------------------
-- Workspace → community → course → module → lesson pipeline
-- ---------------------------------------------------------------------------

select set_config(
  'test.workspace_id',
  (public.creator_ensure_workspace('Command Studio', 'c0de0000-0000-4000-8000-000000000101')
    ->'workspace'->>'id'),
  false
);
select isnt(current_setting('test.workspace_id'), null, 'creator_ensure_workspace returns a workspace');

select is(
  public.creator_ensure_workspace('Command Studio', 'c0de0000-0000-4000-8000-000000000102')->>'changed',
  'false',
  'creator_ensure_workspace is idempotent for the owning creator'
);

select is(
  public.creator_create_community(
    current_setting('test.workspace_id')::uuid,
    'Command Room', 'Learn practical AI together.',
    'A focused room for people building with language models.',
    'public', 'open', 246, array['en'], null,
    'c0de0000-0000-4000-8000-000000000103'
  )->>'ok',
  'true',
  'creator_create_community succeeds for the workspace owner'
);

select set_config(
  'test.community_id',
  (select id::text from public.communities where workspace_id = current_setting('test.workspace_id')::uuid limit 1),
  false
);

select is(
  public.creator_create_community(
    current_setting('test.workspace_id')::uuid,
    'Private Mix', 'A private room.', 'A private room description that is long enough.',
    'private', 'open', 246, array['en'], null,
    'c0de0000-0000-4000-8000-000000000104'
  )->>'code',
  'invalid',
  'a private community must be invite-only'
);

select is(
  public.creator_set_community_status(
    current_setting('test.community_id')::uuid,
    'published',
    'c0de0000-0000-4000-8000-000000000105'
  )->>'ok',
  'true',
  'creator_set_community_status publishes an owned community'
);

select is(
  public.creator_create_course(
    current_setting('test.community_id')::uuid,
    'Practical Evals', 'Measure what matters.', 'A short course on practical evaluation.',
    'beginner', 'c0de0000-0000-4000-8000-000000000106'
  )->>'ok',
  'true',
  'creator_create_course succeeds for the community owner'
);

select set_config(
  'test.course_id',
  (select id::text from public.courses where community_id = current_setting('test.community_id')::uuid limit 1),
  false
);

select is(
  public.creator_set_course_status(
    current_setting('test.course_id')::uuid,
    'published',
    'c0de0000-0000-4000-8000-000000000107'
  )->>'code',
  'empty',
  'a course cannot be published before it has a lesson'
);

select set_config(
  'test.module_id',
  (public.creator_create_module(
    current_setting('test.course_id')::uuid,
    'Getting started',
    'c0de0000-0000-4000-8000-000000000108'
  )->'module'->>'id'),
  false
);
select isnt(current_setting('test.module_id'), null, 'creator_create_module returns a module');

select set_config(
  'test.lesson_id',
  (public.creator_create_lesson(
    current_setting('test.module_id')::uuid,
    'Why evals matter', 'A ten minute opener.', 'reading', 10, false,
    '[{"type":"paragraph","text":"Start here."}]'::jsonb,
    'c0de0000-0000-4000-8000-000000000109'
  )->'lesson'->>'id'),
  false
);
select isnt(current_setting('test.lesson_id'), null, 'creator_create_lesson returns a lesson');

select is(
  public.creator_set_course_status(
    current_setting('test.course_id')::uuid,
    'published',
    'c0de0000-0000-4000-8000-000000000110'
  )->>'ok',
  'true',
  'a course with a lesson can be published'
);

select is(
  public.creator_set_course_outcomes(
    current_setting('test.course_id')::uuid,
    array['Explain an eval', 'Choose a metric'],
    'c0de0000-0000-4000-8000-000000000111'
  )->>'count',
  '2',
  'creator_set_course_outcomes stores the submitted outcomes'
);

select is(
  public.creator_add_lesson_resource(
    current_setting('test.lesson_id')::uuid,
    'Worksheet', 'pdf', 'https://example.com/worksheet.pdf',
    'c0de0000-0000-4000-8000-000000000112'
  )->>'ok',
  'true',
  'creator_add_lesson_resource adds a resource to an owned lesson'
);

-- ---------------------------------------------------------------------------
-- Cross-workspace authorization
-- ---------------------------------------------------------------------------

set local request.jwt.claims = '{"sub":"f3000000-0000-4000-8000-000000000002","role":"authenticated"}';

select is(
  public.creator_update_community(
    current_setting('test.community_id')::uuid,
    'Hijacked tagline', 'A hijacked description that is definitely long enough.',
    'public', 'open', 246, array['en'], null,
    'c0de0000-0000-4000-8000-000000000113'
  )->>'code',
  'forbidden',
  'a non-member cannot update another workspace community'
);

select is(
  public.creator_set_course_status(
    current_setting('test.course_id')::uuid,
    'draft',
    'c0de0000-0000-4000-8000-000000000114'
  )->>'code',
  'forbidden',
  'a non-member cannot change another workspace course status'
);

select is(
  public.creator_create_course(
    current_setting('test.community_id')::uuid,
    'Injected', 'Subtitle.', 'An injected course description that is long enough.',
    'beginner', 'c0de0000-0000-4000-8000-000000000115'
  )->>'code',
  'forbidden',
  'a non-member cannot create a course in another workspace community'
);

reset role;

select is(
  (select status from public.communities where id = current_setting('test.community_id')::uuid),
  'published',
  'the cross-workspace attempts left the community untouched'
);

-- ---------------------------------------------------------------------------
-- Persisted onboarding is owner-scoped and validated
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub":"f3000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  public.get_my_onboarding()->>'ok',
  'true',
  'get_my_onboarding returns ok before any progress exists'
);

select is(
  public.get_my_onboarding()->'onboarding',
  'null'::jsonb,
  'get_my_onboarding returns null before any progress exists'
);

select is(
  public.save_my_onboarding(
    'creator', array['ai-automation'], 200, null, 3, true,
    'c0de0000-0000-4000-8000-000000000116'
  )->'onboarding'->>'role',
  'creator',
  'save_my_onboarding stores the caller role'
);

select isnt(
  public.get_my_onboarding()->'onboarding'->>'completedAt',
  null,
  'a completed onboarding save records completedAt'
);

select is(
  public.save_my_onboarding(
    'admin', array[]::text[], 246, null, 1, false,
    'c0de0000-0000-4000-8000-000000000117'
  )->>'code',
  'invalid',
  'save_my_onboarding rejects an unknown role'
);

select is(
  public.save_my_onboarding(
    'learner', array[]::text[], 400, null, 1, false,
    'c0de0000-0000-4000-8000-000000000118'
  )->>'code',
  'invalid',
  'save_my_onboarding rejects an out-of-range avatar hue'
);

reset role;

select is(
  (select count(*) from public.user_onboarding where user_id = 'f3000000-0000-4000-8000-000000000001'),
  1::bigint,
  'each account keeps exactly one onboarding row'
);

select is(
  (select count(*) from public.user_onboarding where user_id = 'f3000000-0000-4000-8000-000000000002'),
  0::bigint,
  'onboarding never writes a row for another account'
);

select ok(
  (select count(*) from private.audit_events
   where action in ('workspace.created', 'community.created', 'community.published',
                    'course.created', 'course.published', 'module.created', 'lesson.created',
                    'course.outcomes_updated', 'lesson.resource_added', 'onboarding.saved')) >= 10,
  'creator and onboarding transitions are audited'
);

select ok(
  (select count(*) from private.audit_events where action in (
     'community.updated', 'course.updated', 'module.updated', 'module.deleted',
     'lesson.updated', 'lesson.deleted', 'lesson.resource_removed'
   )) = 0,
  'rejected cross-workspace calls create no audit event'
);

select * from finish();

rollback;
