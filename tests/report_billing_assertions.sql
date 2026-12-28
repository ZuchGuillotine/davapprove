begin;
insert into auth.users(id,email_confirmed_at) values ('eeeeeeee-aaaa-4000-a000-111111111111',now());
do $$
declare uid uuid := 'eeeeeeee-aaaa-4000-a000-111111111111'; t bigint:=floor(extract(epoch from now())); ref text:='paid scope';
begin
 if not public.check_report_access(uid,ref) then raise exception 'Missing free access'; end if;
 perform public.record_report_subscription(uid,'sub_test',t-2592000,t+86400,null,0);
 if not public.check_report_access(uid,ref) then raise exception '31-day active cycle cut short'; end if;
 perform public.record_report_subscription(uid,'sub_test',0,0,true,t);
 if public.check_report_access(uid,ref) then raise exception 'Cancelled access at cutoff'; end if;
 perform public.record_report_subscription(uid,'sub_test',0,0,false,t-1);
 if public.check_report_access(uid,ref) then raise exception 'Stale cancellation reversal'; end if;
 perform public.record_report_subscription(uid,'sub_test',t-2591999,t+86400,null,0);
 if not public.check_report_access(uid,ref) then raise exception 'Access lost before cutoff'; end if;
 insert into public.report_purchases values(uid,ref);
 update public.report_subscriptions set paid_at=t-2592001;
 if not public.check_report_access(uid,ref) or public.check_report_access(uid,'other') then raise exception 'Report purchase scope'; end if;
end $$;
insert into public.bids(id,owner_id,data) values
 ('aaaaaaaa-aaaa-4000-a000-111111111111','eeeeeeee-aaaa-4000-a000-111111111111','{"id":"aaaaaaaa-aaaa-4000-a000-111111111111","title":"Test report"}');
set local role authenticated;
select set_config('request.jwt.claim.sub','eeeeeeee-aaaa-4000-a000-111111111111',true);
do $$ begin
 if exists(select 1 from public.bids) then raise exception 'Cancelled account read full bid'; end if;
 if (select count(*) from public.own_report_titles())<>1 then raise exception 'Missing owner management'; end if;
 perform public.delete_own_bid('aaaaaaaa-aaaa-4000-a000-111111111111');
end $$;
reset role;
delete from auth.users where id='eeeeeeee-aaaa-4000-a000-111111111111';
do $$ begin if exists(select 1 from public.report_subscriptions) or exists(select 1 from public.report_purchases) then raise exception 'Account deletion left grants'; end if; end $$;
rollback;
