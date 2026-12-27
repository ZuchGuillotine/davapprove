begin;
insert into auth.users (id, email_confirmed_at, raw_app_meta_data) values
    ('7035a302-3dfe-485d-9074-0b4b6ff17001', now(), '{"davapprove_beta":true}'),
    ('7035a302-3dfe-485d-9074-0b4b6ff17002', now(), '{"davapprove_beta":true}'),
    ('7035a302-3dfe-485d-9074-0b4b6ff17003', now(), '{}');

do $$
declare
    tester uuid := '7035a302-3dfe-485d-9074-0b4b6ff17001';
    outsider uuid := '7035a302-3dfe-485d-9074-0b4b6ff17002';
    uninvited uuid := '7035a302-3dfe-485d-9074-0b4b6ff17003';
    first_ref uuid := gen_random_uuid();
    second_ref uuid := gen_random_uuid();
    expired_ref uuid := gen_random_uuid();
    draft jsonb := '{"version":1,"parcel":{},"screening":{"screened_at":"2026-11-23T08:00:00Z"},"project":{"type":"adu"}}';
    receipt jsonb;
begin
    if has_function_privilege('authenticated', 'public.issue_beta_report(uuid, uuid, text, boolean)', 'execute')
        or has_function_privilege('anon', 'public.stage_beta_estimate(uuid, uuid, jsonb)', 'execute')
        or has_table_privilege('authenticated', 'private.beta_estimate_snapshots', 'select')
        or not has_function_privilege('service_role', 'public.issue_beta_report(uuid, uuid, text, boolean)', 'execute')
    then raise exception 'Report privileges are incorrect'; end if;

    if not public.stage_beta_estimate(tester, first_ref, draft) then raise exception 'First stage failed'; end if;
    if public.issue_beta_report(outsider, first_ref, '', true)->>'status' <> 'missing'
    then raise exception 'Cross-account reference worked'; end if;
    if public.issue_beta_report(uninvited, first_ref, '', true)->>'status' <> 'missing'
    then raise exception 'Uninvited account received access'; end if;

    perform public.stage_beta_estimate(uninvited, second_ref, draft);
    receipt := public.issue_beta_report(uninvited, second_ref, '', true);
    if receipt->>'status' is distinct from 'issued'
        or public.issue_beta_report(uninvited, second_ref, '', true) is distinct from receipt
        or public.check_report_access(uninvited,first_ref::text)
    then raise exception 'First report allowance failed'; end if;
    delete from public.bids where owner_id=uninvited and id=(receipt->>'id')::uuid;
    if public.issue_beta_report(uninvited, first_ref, '', true)->>'status' is distinct from 'forbidden'
       or not public.check_report_access(uninvited,second_ref::text)
    then raise exception 'Deleting a bid changed the free scope'; end if;

    receipt := public.issue_beta_report(tester, first_ref, ' Studio ', false);
    if receipt->>'status' is distinct from 'issued'
        or not exists (
            select 1 from public.bids where owner_id = tester and id::text = receipt->>'id'
              and data->>'agency_name' = 'Studio' and data->'screening' = draft->'screening'
        ) then raise exception 'First issuance did not save the snapshot'; end if;
    if public.issue_beta_report(tester, first_ref, 'Changed', true) is distinct from receipt
        or public.stage_beta_estimate(tester, first_ref, draft)
        or (select count(*) from public.bids where owner_id = tester) <> 1
    then raise exception 'Issuance was not idempotent'; end if;

    if not public.stage_beta_estimate(tester, second_ref, draft) then raise exception 'Second stage failed'; end if;
    if public.issue_beta_report(tester, second_ref, '', false)->>'status' <> 'issued'
    then raise exception 'Existing invitation access lost'; end if;
    if (select count(*) from public.bids where owner_id = tester) <> 2 then raise exception 'Wrong saved bid count'; end if;

    if not public.stage_beta_estimate(tester, expired_ref, draft) then raise exception 'Expiry fixture failed'; end if;
    update private.beta_estimate_snapshots set expires_at = now() - interval '1 second' where reference = expired_ref;
    if public.issue_beta_report(tester, expired_ref, '', true)->>'status' <> 'missing'
    then raise exception 'Expired reference was accepted'; end if;
    perform public.purge_beta_estimates();
    if exists (select 1 from private.beta_estimate_snapshots where reference in (first_ref, second_ref, expired_ref))
        or public.issue_beta_report(tester, first_ref, '', false) is distinct from receipt
    then raise exception 'Purge removed an issued receipt or kept a snapshot'; end if;
end;
$$;
rollback;
