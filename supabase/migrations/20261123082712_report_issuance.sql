-- A screening snapshot is private working data. Issuance moves it into an account bid.
create table private.beta_estimate_snapshots (
    reference uuid primary key,
    owner_id uuid not null references auth.users(id) on delete cascade,
    draft jsonb not null check (jsonb_typeof(draft) = 'object' and octet_length(draft::text) <= 5242752),
    expires_at timestamptz not null default now() + interval '30 minutes'
);
create index beta_estimate_expiry on private.beta_estimate_snapshots (expires_at);
alter table private.beta_estimate_snapshots enable row level security;
revoke all on private.beta_estimate_snapshots from public, anon, authenticated, service_role;

alter table public.bids add column issued_reference uuid;
create unique index bid_issued_reference on public.bids (owner_id, issued_reference)
    where issued_reference is not null;

create function public.stage_beta_estimate(account uuid, estimate_ref uuid, snapshot jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
    perform pg_advisory_xact_lock(hashtextextended(account::text, 417023));
    if exists (select 1 from public.bids where owner_id = account and issued_reference = estimate_ref) then
        return false;
    end if;
    insert into private.beta_estimate_snapshots (reference, owner_id, draft)
    values (estimate_ref, account, snapshot)
    on conflict (reference) do nothing;
    return found;
end;
$$;

create function public.issue_beta_report(account uuid, estimate_ref uuid, publisher text, confirmed boolean)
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
          and raw_app_meta_data @> '{"davapprove_beta":true}'
    ) then
        return jsonb_build_object('status', 'forbidden');
    end if;

    select id into saved_id from public.bids where owner_id = account and issued_reference = estimate_ref;
    if found then return jsonb_build_object('status', 'issued', 'id', saved_id); end if;

    select * into staged from private.beta_estimate_snapshots
    where reference = estimate_ref and owner_id = account and expires_at > clock_timestamp()
    for update;
    if not found then return jsonb_build_object('status', 'missing'); end if;

    -- Invited testers have unlimited free issuance. Keep the existing pricing-feedback prompt
    -- after the first owned bid, including bids saved before server-side issuance.
    if confirmed is not true and exists (select 1 from public.bids where owner_id = account) then
        return jsonb_build_object('status', 'confirm');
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

create function public.purge_beta_estimates()
returns void language sql security definer set search_path = '' as $$
    delete from private.beta_estimate_snapshots where expires_at <= statement_timestamp();
$$;

revoke all on function public.stage_beta_estimate(uuid, uuid, jsonb),
    public.issue_beta_report(uuid, uuid, text, boolean), public.purge_beta_estimates()
    from public, anon, authenticated;
grant execute on function public.stage_beta_estimate(uuid, uuid, jsonb),
    public.issue_beta_report(uuid, uuid, text, boolean), public.purge_beta_estimates() to service_role;
