-- Record the free scope independently of saved bids so deletion cannot reset it.
create table private.first_reports (
 user_id uuid primary key references auth.users on delete cascade,
 report_key text not null
);
revoke all on private.first_reports from public,anon,authenticated;
create function private.free_report_available(uid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select 1 from private.first_reports where user_id=uid)
 and not exists(select 1 from public.report_purchases where user_id=uid)
 and not exists(select 1 from public.report_subscriptions where user_id=uid and paid_at>0)
 and exists(select 1 from auth.users where id=uid and email_confirmed_at is not null)
$$;
revoke all on function private.free_report_available(uuid) from public,anon,authenticated;
create or replace function private.report_access(uid uuid, fingerprint text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.first_reports where user_id=uid and report_key=fingerprint)
 or exists(select 1 from public.report_purchases where user_id=uid and report_key=fingerprint)
 or exists(select 1 from public.report_subscriptions where user_id=uid and paid_at>0 and
 extract(epoch from now()) < case when cancelling then paid_at+2592000 else period_end end)
 or exists(select 1 from auth.users where id=uid and raw_app_meta_data->>'davapprove_beta'='true')
$$;
create or replace function public.check_report_access(uid uuid, fingerprint text) returns boolean language sql stable security definer
 set search_path='' as $$ select private.report_access(uid,fingerprint) or private.free_report_available(uid) $$;
create or replace function public.issue_beta_report(account uuid, estimate_ref uuid, publisher text, confirmed boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    saved_id uuid;
    staged private.beta_estimate_snapshots;
begin
    -- Serialize the entitlement decision and insert for this account.
    perform pg_advisory_xact_lock(hashtextextended(account::text, 417023));
    if not exists (
        select 1 from auth.users
        where id = account and email_confirmed_at is not null
          and (private.report_access(account,estimate_ref::text) or private.free_report_available(account))
    ) then
        return jsonb_build_object('status', 'forbidden');
    end if;

    select id into saved_id from public.bids where owner_id = account and issued_reference = estimate_ref;
    if found then return jsonb_build_object('status', 'issued', 'id', saved_id); end if;

    select * into staged from private.beta_estimate_snapshots
    where reference = estimate_ref and owner_id = account and expires_at > clock_timestamp()
    for update;
    if not found then return jsonb_build_object('status', 'missing'); end if;

    if not private.report_access(account,estimate_ref::text) then
        insert into private.first_reports(user_id,report_key) values(account,estimate_ref::text);
    end if;

    saved_id := gen_random_uuid();
    insert into public.bids (id, owner_id, issued_reference, data)
    values (saved_id, account, estimate_ref, staged.draft || jsonb_build_object(
        'id', saved_id, 'saved_at', now(), 'agency_name', left(btrim(coalesce(publisher, '')), 160)
    ));
    delete from private.beta_estimate_snapshots where reference = estimate_ref;
    return jsonb_build_object('status', 'issued', 'id', saved_id);
end;
$$;
