-- Local-only regression test for private assistant data. Uses synthetic rows only and rolls back.
begin;

do $$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  org uuid := gen_random_uuid();
  ws uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid();
  m2 uuid := gen_random_uuid();
  t3 uuid := gen_random_uuid();
  mid uuid := gen_random_uuid();
  res jsonb;
  n int;
begin
  insert into auth.users (id) values (u1), (u2);
  insert into public.organizations (id, name, slug)
    values (org, 'QA Org ' || left(org::text, 8), 'qa-' || replace(org::text, '-', ''));
  insert into public.organization_members (org_id, user_id, role)
    values (org, u1, 'member'), (org, u2, 'member');
  insert into public.workspaces (id, organization_id, name, slug)
    values (ws, org, 'QA Workspace ' || left(ws::text, 8), 'qa-proj-' || replace(ws::text, '-', ''));
  insert into public.members (workspace_id, user_id, role)
    values (ws, u1, 'owner');

  -- Profile revision conflicts: create, update, stale update, stale rename.
  res := public.assistant_request(u1, org, null,
    '{"op":"profile","name":"Agent One","avatar":1,"bio":"hello","revision":0}'::jsonb);
  if res is null or (res->>'revision')::int is distinct from 1
     or res->>'name' is distinct from 'Agent One' then
    raise exception 'profile create failed: %', res;
  end if;

  res := public.assistant_request(u1, org, null,
    '{"op":"profile","name":"Agent Two","avatar":2,"bio":"hello","revision":1}'::jsonb);
  if res is null or (res->>'revision')::int is distinct from 2 then
    raise exception 'profile update failed: %', res;
  end if;

  res := public.assistant_request(u1, org, null,
    '{"op":"profile","name":"Stale","avatar":0,"bio":"x","revision":1}'::jsonb);
  if res is distinct from '{"conflict":true}'::jsonb then
    raise exception 'stale profile revision was not rejected: %', res;
  end if;

  -- On creation the first turn id equals the new thread id.
  res := public.assistant_request(u1, org, null,
    jsonb_build_object('op','commit','thread',t1,'id',t1,
      'prompt','First private thread alpha','answer','answer one'));
  if res is distinct from '{}'::jsonb then
    raise exception 'thread create failed: %', res;
  end if;

  res := public.assistant_request(u1, org, null,
    jsonb_build_object('op','commit','thread',t1,'id',m2,
      'prompt','second','answer','answer two','rename','Nope','revision',1));
  if res is distinct from '{"conflict":true}'::jsonb then
    raise exception 'stale rename revision was not rejected: %', res;
  end if;

  res := public.assistant_request(u1, org, null,
    jsonb_build_object('op','open','thread',t1));
  if jsonb_typeof(res) is distinct from 'array' or jsonb_array_length(res) <> 1 then
    raise exception 'conflicting rename changed thread: %', res;
  end if;

  -- Same-org user cannot list, search, open or edit another user's thread.
  res := public.assistant_request(u2, org, null, '{"op":"list","limit":50}'::jsonb);
  if (res->>'total')::int is distinct from 0
     or res->'threads' is distinct from '[]'::jsonb then
    raise exception 'other user listed private threads: %', res;
  end if;

  res := public.assistant_request(u2, org, null,
    '{"op":"list","q":"private thread","limit":50}'::jsonb);
  if (res->>'total')::int is distinct from 0 then
    raise exception 'other user search matched private thread: %', res;
  end if;

  res := public.assistant_request(u2, org, null,
    jsonb_build_object('op','open','thread',t1));
  if res is not null then
    raise exception 'other user opened private thread: %', res;
  end if;

  res := public.assistant_request(u2, org, null,
    jsonb_build_object('op','edit','thread',t1,'title','hijacked'));
  if res is not null then
    raise exception 'other user edited private thread: %', res;
  end if;

  -- Project thread is visible while project membership exists.
  res := public.assistant_request(u1, org, ws,
    jsonb_build_object('op','commit','thread',t3,'id',t3,
      'prompt','Project secret roadmap','answer','project answer'));
  if res is distinct from '{}'::jsonb then
    raise exception 'project thread create failed: %', res;
  end if;

  res := public.assistant_request(u1, org, ws,
    '{"op":"list","q":"secret roadmap","limit":50}'::jsonb);
  if (res->>'total')::int is distinct from 1
     or not ((res->'threads') @> jsonb_build_array(jsonb_build_object('id', t3))) then
    raise exception 'project thread missing before membership removal: %', res;
  end if;

  delete from public.members where workspace_id = ws and user_id = u1;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'expected one synthetic membership delete, got %', n;
  end if;

  -- After removing only the synthetic project membership, its title no longer matches search.
  res := public.assistant_request(u1, org, null,
    '{"op":"list","q":"secret roadmap","limit":50}'::jsonb);
  if (res->>'total')::int is distinct from 0
     or res->'threads' is distinct from '[]'::jsonb then
    raise exception 'removed project thread still matched list: %', res;
  end if;

  res := public.assistant_request(u1, org, ws,
    '{"op":"list","q":"secret roadmap","limit":50}'::jsonb);
  if res is not null then
    raise exception 'list allowed without project membership: %', res;
  end if;

  res := public.assistant_request(u1, org, ws, jsonb_build_object('op','open','thread',t3));
  if res is not null then raise exception 'open allowed without project membership: %', res; end if;

  res := public.assistant_request(u1, org, ws,
    jsonb_build_object('op','edit','thread',t3,'title','hijacked'));
  if res is not null then raise exception 'edit allowed without project membership: %', res; end if;

  res := public.assistant_request(u1, org, ws,
    jsonb_build_object('op','commit','thread',t3,'id',mid,'prompt','x','answer','y'));
  if res is not null then raise exception 'commit allowed without project membership: %', res; end if;

  res := public.assistant_request(u1, org, null, jsonb_build_object('op','open','thread',t3));
  if res is not null then raise exception 'projectless open allowed: %', res; end if;

  res := public.assistant_request(u1, org, null,
    jsonb_build_object('op','edit','thread',t3,'title','hijacked'));
  if res is not null then raise exception 'projectless edit allowed: %', res; end if;

  res := public.assistant_request(u1, org, null,
    jsonb_build_object('op','commit','thread',t3,'id',mid,'prompt','x','answer','y'));
  if res is not null then raise exception 'projectless commit allowed: %', res; end if;

  -- Client roles cannot execute the service RPC directly.
  execute 'set local role authenticated';
  begin
    perform public.assistant_request(u1, org, null, '{"op":"list","limit":1}'::jsonb);
    raise exception 'authenticated executed service RPC';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  execute 'set local role anon';
  begin
    perform public.assistant_request(u1, org, null, '{"op":"list","limit":1}'::jsonb);
    raise exception 'anon executed service RPC';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
end $$;

rollback;
