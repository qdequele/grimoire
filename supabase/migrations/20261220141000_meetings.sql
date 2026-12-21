-- Store absolute instants and the proposing time zone. Public responses show
-- aggregate availability and the current device's own choice only.
create table circle.meetings(
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references circle.campaigns on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  version int not null default 1,
  label text not null check(length(btrim(label)) between 1 and 120),
  zone text not null,
  options timestamptz[] not null,
  minutes int not null check(minutes between 15 and 1440),
  chosen timestamptz,
  cancelled boolean not null default false,
  reminders boolean not null default false,
  created_at timestamptz not null default now(),
  check(chosen is null or chosen=any(options)),
  check(cardinality(options) between 1 and 12)
);
create index calendar_by_campaign on circle.meetings(campaign_id,created_at desc);
create table circle.votes (
  meeting_id uuid not null references circle.meetings on delete cascade,
  device bytea not null,
  name text not null check(length(btrim(name)) between 1 and 60),
  choices timestamptz[] not null check(cardinality(choices)<=12),
  primary key(meeting_id,device)
);
alter table circle.meetings enable row level security;
alter table circle.votes enable row level security;

create function circle.meeting_view(m circle.meetings,device_key bytea,keeper boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id',m.id,'label',m.label,'version',m.version,'minutes',m.minutes,'zone',m.zone,
    'created',m.created_at,'chosen',m.chosen,'cancelled',m.cancelled,'options',m.options,
    'counts',(select jsonb_agg((select count(*) from circle.votes v where v.meeting_id=m.id and t=any(v.choices))
      order by pos) from unnest(m.options) with ordinality as x(t,pos)))
    || case when keeper then jsonb_build_object('token',m.token,'reminders',m.reminders,
       'votes',coalesce((select jsonb_agg(jsonb_build_object('name',name,'choices',choices) order by name)
         from circle.votes where meeting_id=m.id),'[]'::jsonb))
    else jsonb_build_object('mine',(select jsonb_build_object('name',name,'choices',choices)
         from circle.votes where meeting_id=m.id and device=device_key)) end;
$$;

create function public.calendar_poll(p_token uuid,p_device uuid,p_action text default 'view',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m circle.meetings; device_key bytea; selected timestamptz[];
begin
  if p_device is null or p_device=p_token then raise exception 'missing_device'; end if;
  select * into m from circle.meetings where token=p_token for update;
  if not found then return null; end if;
  device_key:=extensions.digest(m.id::text||':'||p_device::text,'sha256');
  if p_action='withdraw' then
    delete from circle.votes where meeting_id=m.id and device=device_key;
  elsif p_action='vote' then
    if m.cancelled or m.chosen is not null or (p_data->>'version')::int is distinct from m.version
      then raise exception 'meeting_changed'; end if;
    selected:=array(select distinct value::timestamptz from jsonb_array_elements_text(p_data->'choices'));
    if not (selected<@m.options) or ((select count(*) from circle.votes where meeting_id=m.id)>=48
       and not exists(select from circle.votes where meeting_id=m.id and device=device_key))
      then raise exception 'invalid_vote'; end if;
    insert into circle.votes(meeting_id,device,name,choices) values(m.id,device_key,p_data->>'name',selected)
      on conflict(meeting_id,device) do update set choices=excluded.choices,name=excluded.name;
  elsif p_action<>'view' then raise exception 'invalid_action'; end if;
  return circle.meeting_view(m,device_key,false);
end $$;
revoke all on function public.calendar_poll(uuid,uuid,text,jsonb) from public;
grant execute on function public.calendar_poll(uuid,uuid,text,jsonb) to authenticated,anon;

create function public.schedule_evening(p_campaign uuid,p_action text default 'list',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m circle.meetings;
  actor uuid:=auth.uid();
  options_in timestamptz[];
  tz text;
begin
  if not exists(select from circle.campaigns where id=p_campaign and owner_id=actor) then raise exception 'missing_campaign'; end if;
  if p_action<>'list' then
    insert into circle.campaign_ops(owner_id,op) values(actor,(p_data->>'op')::uuid) on conflict do nothing;
    if found then
      if p_action<>'new' then
        select * into m from circle.meetings where campaign_id=p_campaign and id=(p_data->>'id')::uuid for update;
        if not found or m.version is distinct from (p_data->>'version')::int then raise exception 'meeting_changed'; end if;
      end if;
      if p_action in ('new','change') then
        tz:=p_data->>'zone';
        if not exists(select from pg_catalog.pg_timezone_names where name=tz) then raise exception 'invalid_zone'; end if;
        options_in:=array(select distinct value::timestamptz from jsonb_array_elements_text(p_data->'options') order by 1);
        if exists(select from unnest(options_in) t where t is null or not isfinite(t)) then raise exception 'invalid_date'; end if;
        if p_action='new' then
          insert into circle.meetings(campaign_id,label,zone,options,minutes)
            values(p_campaign,p_data->>'label',tz,options_in,(p_data->>'minutes')::int);
        else
          update circle.meetings set version=version+1,chosen=null,cancelled=false,reminders=false,label=p_data->>'label',
            zone=tz,options=options_in,minutes=(p_data->>'minutes')::int where id=m.id;
          delete from circle.votes where meeting_id=m.id;
        end if;
      elsif p_action='cancel' then
        update circle.meetings set cancelled=true,reminders=false,version=version+1 where id=m.id;
      elsif p_action='choose' and not m.cancelled and (p_data->>'chosen')::timestamptz=any(m.options) then
        update circle.meetings set chosen=(p_data->>'chosen')::timestamptz,version=version+1,reminders=false where id=m.id;
      elsif p_action='rotate' then
        update circle.meetings set token=gen_random_uuid(),reminders=false,version=version+1 where id=m.id;
      elsif p_action='reminders' and not m.cancelled and m.chosen is not null then
        update circle.meetings set reminders=(p_data->>'enabled')::boolean,version=version+1 where id=m.id;
      else raise exception 'invalid_action'; end if;
    end if;
  end if;
  return coalesce((select jsonb_agg(circle.meeting_view(x,null,true) order by x.created_at desc)
    from circle.meetings x where x.campaign_id=p_campaign),'[]'::jsonb);
end $$;
revoke all on function public.schedule_evening(uuid,text,jsonb) from public,anon;
grant execute on function public.schedule_evening(uuid,text,jsonb) to authenticated;
revoke all on all functions in schema circle from public,anon,authenticated;
