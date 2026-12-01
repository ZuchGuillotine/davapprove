-- Only the API's service role can write payment evidence.
create table public.billing_accounts (
 user_id uuid primary key references auth.users on delete cascade,
 customer text unique, deleting boolean not null default false
);
create table public.report_purchases (
 user_id uuid references auth.users on delete cascade, report_key text not null,
 primary key(user_id, report_key)
);
create table public.report_subscriptions (
 subscription text primary key, user_id uuid not null references auth.users on delete cascade,
 paid_at bigint not null default 0, period_end bigint not null default 0,
 cancelling boolean not null default false, changed_at bigint not null default 0
);
create index report_subscriptions_user on public.report_subscriptions(user_id);
alter table public.billing_accounts enable row level security;
alter table public.report_purchases enable row level security;
alter table public.report_subscriptions enable row level security;
revoke all on public.billing_accounts, public.report_purchases, public.report_subscriptions from public,anon,authenticated;
grant all on public.billing_accounts, public.report_purchases, public.report_subscriptions to service_role;

create function public.record_report_subscription(uid uuid, sub text, paid bigint, ends bigint, cancelled boolean, changed bigint)
returns void language sql set search_path='' as $$
 insert into public.report_subscriptions as s(subscription,user_id,paid_at,period_end,cancelling,changed_at)
 values(sub,uid,paid,ends,coalesce(cancelled,false),changed)
 on conflict(subscription) do update set paid_at=greatest(s.paid_at,paid), period_end=greatest(s.period_end,ends),
 cancelling=case when cancelled is not null and changed>=s.changed_at then cancelled else s.cancelling end,
 changed_at=greatest(s.changed_at,changed) where s.user_id=uid
$$;
create function private.report_access(uid uuid, fingerprint text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.report_purchases where user_id=uid and report_key=fingerprint)
 or exists(select 1 from public.report_subscriptions where user_id=uid and paid_at>0 and
 extract(epoch from now()) < case when cancelling then paid_at+2592000 else period_end end)
 or exists(select 1 from auth.users where id=uid and raw_app_meta_data->>'davapprove_beta'='true')
$$;
create function public.check_report_access(uid uuid, fingerprint text) returns boolean language sql stable
 set search_path='' as $$ select private.report_access(uid,fingerprint) $$;
-- Legacy saved bids retain their sharing rules. A cancelled subscriber also needs
-- an independent purchase or beta grant to read snapshots after the cutoff.
create function private.can_read_saved_report(fingerprint text) returns boolean language sql stable
 security definer set search_path='' as $$
 select not exists(select 1 from public.report_subscriptions where user_id=auth.uid() and cancelling)
 or private.report_access(auth.uid(),fingerprint)
$$;
create policy bid_subscription_cutoff on public.bids as restrictive for select to authenticated
 using(private.can_read_saved_report(issued_reference::text));

create function public.delete_own_bid(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.bids where id=target and owner_id=auth.uid();
 if not found then raise exception 'Only the report owner can delete it'; end if;
end $$;

-- The Storage API removes bytes before Auth removes the user and cascades rows.
create function public.account_storage_paths(uid uuid) returns table(name text)
 language sql stable set search_path='' as $$
 select o.name from storage.objects o where o.bucket_id='project-documents' and
 (o.owner_id=uid::text or exists(select 1 from public.projects p where p.owner_id=uid and p.id::text=split_part(o.name,'/',1))) limit 100
$$;
alter table public.bids drop constraint bids_owner_id_fkey, add foreign key(owner_id) references auth.users on delete cascade;
alter table public.projects drop constraint projects_owner_id_fkey, add foreign key(owner_id) references auth.users on delete cascade;
alter table public.project_memberships drop constraint project_memberships_user_id_fkey, add foreign key(user_id) references auth.users on delete cascade;
alter table public.bid_memberships drop constraint bid_memberships_user_id_fkey, add foreign key(user_id) references auth.users on delete cascade;

revoke all on function public.record_report_subscription(uuid,text,bigint,bigint,boolean,bigint), public.check_report_access(uuid,text), private.report_access(uuid,text), public.account_storage_paths(uuid) from public,anon,authenticated;
grant execute on function public.record_report_subscription(uuid,text,bigint,bigint,boolean,bigint), public.check_report_access(uuid,text), private.report_access(uuid,text), public.account_storage_paths(uuid) to service_role;
revoke all on function public.delete_own_bid(uuid),private.can_read_saved_report(text) from public,anon;
grant execute on function public.delete_own_bid(uuid),private.can_read_saved_report(text) to authenticated;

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
          and private.report_access(account,estimate_ref::text)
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


-- Owners can delete their reports even after subscription access has expired.
create function public.own_report_titles() returns table(id uuid,title text)
language sql stable security definer set search_path='' as $$
 select b.id, coalesce(nullif(b.data->>'title',''),'Parcel report')
 from public.bids b where b.owner_id=auth.uid() order by b.updated_at desc
$$;
revoke all on function public.own_report_titles() from public,anon;
grant execute on function public.own_report_titles() to authenticated;
