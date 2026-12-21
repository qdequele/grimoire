-- Shared facts only. Board and projection data have their own clock. Private
-- messages, grants, checks and unrevealed clues never advance that clock.
create table circle.stages (
  session_id uuid primary key references circle.sessions on delete cascade,
  revision int not null default 1,
  topic uuid not null default gen_random_uuid(),
  display uuid unique,
  scene text not null default '' check (char_length(scene)<=140),
  until_second int,
  rooms jsonb not null default '[]',
  pointer jsonb,
  pointer_until timestamptz,
  music text[] not null default '{}',
  music_at timestamptz,
  cue text,
  cue_at timestamptz,
  speaker boolean not null default false
);
create table circle.board (
  session_id uuid not null references circle.sessions on delete cascade,
  id uuid not null default gen_random_uuid(),
  version int not null default 1,
  author uuid,
  kind text not null check (kind in ('hypothesis','fact','place','person','evidence')),
  title text not null check (char_length(btrim(title)) between 1 and 90),
  note text not null check (char_length(note)<=1000),
  linked uuid,
  source uuid references circle.cards on delete cascade,
  x int not null check (x between 0 and 100),
  y int not null check (y between 0 and 100),
  hidden boolean not null default false,
  previous jsonb,
  primary key(session_id,id),
  foreign key(session_id,linked) references circle.board(session_id,id) deferrable initially deferred,
  foreign key(session_id,author) references circle.seats(session_id,id) on delete set null (author),
  check (author is null or kind='hypothesis')
);
create table circle.discoveries (
  session_id uuid not null references circle.sessions on delete cascade,
  clue text not null check (char_length(clue) between 1 and 180),
  found boolean not null,
  card uuid references circle.cards on delete set null,
  primary key(session_id,clue)
);
create table circle.journals (
  session_id uuid not null references circle.sessions on delete cascade,
  seat_id uuid not null,
  version int not null default 1,
  body text not null check (char_length(body)<=16000),
  primary key(session_id,seat_id),
  foreign key(session_id,seat_id) references circle.seats(session_id,id) on delete cascade
);
alter table circle.stages enable row level security;
alter table circle.board enable row level security;
alter table circle.discoveries enable row level security;
alter table circle.journals enable row level security;
alter table circle.cards add constraint personal_role check(category<>'role' or recipient is not null);
insert into circle.stages(session_id) select id from circle.sessions;

create function circle.start_stage() returns trigger language plpgsql set search_path = '' as $$
declare last_id uuid;
begin
  select id into last_id from circle.sessions where game_id=new.game_id and id<>new.id and ended_at is not null
    order by created_at desc limit 1;
  insert into circle.stages(session_id,scene,rooms)
    select new.id,coalesce(prior.scene,''),coalesce(prior.rooms,'[]'::jsonb)
    from (select 1) base left join circle.stages prior on prior.session_id=last_id;
  if last_id is not null then
    -- Copy visible facts without an old display link, device, timer, audio or private correspondence.
    insert into circle.board(session_id,id,kind,title,note,x,y,linked)
      select new.id,b.id,b.kind,b.title,b.note,b.x,b.y,
        (select id from circle.board where session_id=last_id and id=b.linked and not hidden)
      from circle.board b where b.session_id=last_id and not b.hidden;
    insert into circle.discoveries(session_id,clue,found)
      select new.id,clue,true from circle.discoveries d where session_id=last_id and d.found;
  end if;
  return new;
end $$;
create trigger start_stage after insert on circle.sessions for each row execute function circle.start_stage();

create function circle.signal_stage() returns trigger language plpgsql set search_path = '' as $$
begin
  -- Same transport as the remote table. No operation, count or data on the wire.
  perform public.companion_broadcast(new.topic,'sync','{}'::jsonb);
  return new;
end $$;
create trigger stage_changed after update on circle.stages for each row execute function circle.signal_stage();

create function circle.refresh_stage() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name='sessions' then
    -- A personal journal has no audience after the session closes.
    if new.ended_at is not null then
      delete from circle.journals where session_id=new.id;
    end if;
    update circle.stages set revision=revision+1 where session_id=new.id;
  elsif tg_table_name='seats' then
    delete from circle.journals where session_id=new.session_id and seat_id=new.id;
    update circle.stages set topic=gen_random_uuid() where session_id=new.session_id;
  elsif tg_table_name='cards' then
    if new.removed then
      update circle.board set hidden=true,previous=null,version=version+1 where source=new.id;
    end if;
    update circle.stages set revision=revision+1 where session_id=new.session_id;
  end if;
  return new;
end $$;
create trigger sync_phase after update of phase on circle.sessions for each row
  when (old.phase is distinct from new.phase) execute function circle.refresh_stage();
create trigger sync_revocation after update of status on circle.seats for each row
  when (new.status='revoked' and old.status='active') execute function circle.refresh_stage();
create trigger sync_group_card after insert or update of removed on circle.cards for each row
  when (new.recipient is null) execute function circle.refresh_stage();

-- A display is a read-only capability, deliberately separate from a seat.
create function circle.projection(s circle.sessions,viewer uuid,keeper boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'revision',t.revision,'scene',t.scene,'until',t.until_second,'rooms',t.rooms,
    'pointer',case when t.pointer_until>now() then t.pointer end,
    'music',t.music,'musicAt',t.music_at,'speaker',t.speaker,
    'cue',case when t.cue_at>now()-interval '5 seconds' then t.cue end,
    'cueAt',case when t.cue_at>now()-interval '5 seconds' then t.cue_at end,
    'board',coalesce((select jsonb_agg(jsonb_build_object(
        'id',b.id,'kind',b.kind,'title',b.title,'note',b.note,'x',b.x,'y',b.y,'version',b.version,
        'linked',(select id from circle.board where id=b.linked and session_id=s.id and not hidden),
        'mine',keeper or coalesce(viewer=b.author,false),
        'undo',(keeper or coalesce(viewer=b.author,false)) and b.previous is not null)
        order by b.id)
      from circle.board b where b.session_id=s.id and not b.hidden),'[]'::jsonb)
  ) from circle.stages t where t.session_id=s.id;
$$;

create function public.watch_table(p_display uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stage',circle.projection(s,null,false),'topic',t.topic,
    'phase',s.phase,'elapsed',circle.seconds(s),'serverNow',now())
  from circle.stages t join circle.sessions s on s.id=t.session_id
    where t.display=p_display and s.ended_at is null;
$$;
revoke all on function public.watch_table(uuid) from public;
grant execute on function public.watch_table(uuid) to anon,authenticated;

create or replace function circle.extras(s circle.sessions,viewer uuid,keeper boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'topic',t.topic,'stage',circle.projection(s,viewer,keeper),
    'pictures',coalesce((select jsonb_object_agg(c.id::text,a.description)
      from circle.attachments a join circle.cards c on c.id=a.card_id where c.session_id=s.id and not c.removed
        and (keeper or c.recipient is null or c.recipient=viewer)),'{}'::jsonb),
    'documents',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'text',body) order by created_at desc)
      from public.game_documents where game_id=s.game_id and owner_id=s.owner_id and body is not null),'[]'::jsonb),
    'tableRolls',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',c.name,'result',r.result,
      'label',r.subject,'kind',r.kind) order by r.created_at desc)
      from (select * from public.game_rolls where game_id=s.game_id and owner_id=s.owner_id order by created_at desc limit 30) r
        join public.characters c on c.id=r.character_id),'[]'::jsonb)
  ) || case when keeper then jsonb_build_object(
    'display',t.display,'discoveries',coalesce((select jsonb_object_agg(d.clue,
       case when not d.found then 'hidden' when c.id is not null then 'shared' else 'found' end)
       from circle.discoveries d left join circle.cards c on d.card=c.id and not c.removed
       where d.session_id=s.id),'{}'::jsonb))
    else jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.card->>'name',
        'description',i.card->>'text','uses',i.uses,'condition',i.condition) order by i.position,i.created_at)
        from public.character_items i join circle.seats a on a.character_id=i.character_id
        where a.id=viewer and a.session_id=s.id and i.owner_id=s.owner_id),'[]'::jsonb),
      'journal',coalesce((select jsonb_build_object('version',j.version,'body',j.body)
      from circle.journals j where j.session_id=s.id and j.seat_id=viewer),jsonb_build_object('version',0,'body','')))
    end
  from circle.stages t where t.session_id=s.id;
$$;

create function circle.edit_board(s circle.sessions,viewer uuid,d jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  b circle.board;
  prev jsonb;
  dest uuid:=(d->>'linked')::uuid;
  ref circle.cards;
  action text:=d->>'action';
begin
  if s.phase<>'live' then raise exception 'inactive_session'; end if;
  if action='add' then
    if (select count(*) from circle.board where session_id=s.id and not hidden)>=64 then raise exception 'board_full'; end if;
    if viewer is not null and d->>'kind' is distinct from 'hypothesis' then raise exception 'keeper_only'; end if;
    if d->>'source' is not null then
      select * into ref from circle.cards where id=(d->>'source')::uuid and session_id=s.id and not removed and recipient is null;
      if not found or viewer is not null then raise exception 'unavailable_card'; end if;
    end if;
    -- The supplied coordinates never represent hidden map geometry.
    insert into circle.board(session_id,author,kind,title,note,x,y,source)
      values(s.id,viewer,d->>'kind',d->>'title',coalesce(d->>'note',''),(d->>'x')::int,(d->>'y')::int,ref.id)
      returning * into b;
  else
    select * into b from circle.board where session_id=s.id and id=(d->>'id')::uuid and not hidden for update;
    if not found or (viewer is not null and viewer is distinct from b.author
      and (b.kind<>'hypothesis' or action<>'edit')) then raise exception 'unavailable_note'; end if;
    if b.version is distinct from (d->>'version')::int then raise exception 'note_changed'; end if;
    prev:=jsonb_build_object('title',b.title,'note',b.note,'x',b.x,'y',b.y,'linked',b.linked);
    if action='undo' and b.previous is not null then
      dest:=(b.previous->>'linked')::uuid;
      update circle.board set title=b.previous->>'title',note=b.previous->>'note',x=(b.previous->>'x')::int,
        y=(b.previous->>'y')::int,previous=null,version=version+1 where session_id=s.id and id=b.id;
      if not exists(select from circle.board where session_id=s.id and id=dest and not hidden) then dest:=null; end if;
    elsif action='edit' then
      update circle.board set title=d->>'title',note=d->>'note',x=(d->>'x')::int,y=(d->>'y')::int,
        previous=prev,version=version+1 where session_id=s.id and id=b.id;
    elsif action='hide' then
      update circle.board set hidden=true,previous=null,version=version+1 where session_id=s.id and id=b.id;
      dest:=null;
    else raise exception 'invalid_action'; end if;
  end if;
  if dest is not null and (dest=b.id or not exists(select from circle.board where session_id=s.id and id=dest and not hidden))
    then raise exception 'unavailable_note'; end if;
  update circle.board set linked=dest where session_id=s.id and id=b.id;
  update circle.stages set revision=revision+1 where session_id=s.id;
end $$;

-- The boundary for scoped map reveals. Keep only the selected cells. A
-- secret wall looks like a wall, secret cells are blank. No items, labels,
-- author notes, source coordinates or original file ever enter a projection.
create function circle.map_slice(d jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  x int:=(d->>'x')::int;
  y int:=(d->>'y')::int;
  w int:=(d->>'w')::int;
  h int:=(d->>'h')::int;
  line text;
  tile text;
  tiles text[]:='{}';
begin
  if x is null or y is null or w is null or h is null or x<0 or y<0 or w<1 or h<1 or x+w>48 or y+h>36
    or jsonb_typeof(d->'ground') is distinct from 'array' or jsonb_array_length(d->'ground')<y+h
    then raise exception 'invalid_map'; end if;
  for row_num in y..y+h-1 loop
    line:='';
    if length(d->'ground'->>row_num)<x+w then raise exception 'invalid_map'; end if;
    for col_num in x+1..x+w loop
      tile:=substr(d->'ground'->>row_num,col_num,1);
      line:=line || case
        when substr(d->'secret'->>row_num,col_num,1)='x' then ' '
        when tile='s' then '#'
        when tile in ('#','.','d','w','~','"','=',':','+') then tile
        else ' ' end;
    end loop;
    tiles:=array_append(tiles,line);
  end loop;
  return to_jsonb(tiles);
end $$;

create function circle.direct(s circle.sessions,d jsonb) returns void language plpgsql set search_path = '' as $$
declare
  t circle.stages;
  action text:=d->>'action';
  list text[];
  duration int;
  target uuid;
  part jsonb;
  x int;
  y int;
begin
  select * into t from circle.stages where session_id=s.id for update;
  if action not in ('silence','disconnect') and (d->>'stageVersion')::int is distinct from t.revision
    then raise exception 'stage_changed'; end if;
  if s.phase<>'live' and action not in ('silence','display','disconnect','reset') then raise exception 'inactive_session'; end if;
  case action
    when 'display' then t.display:=gen_random_uuid(); t.topic:=gen_random_uuid();
    when 'disconnect' then t.display:=null; t.topic:=gen_random_uuid();
    when 'scene' then
      if (d->>'confirm')::boolean is distinct from true then raise exception 'confirmation_required'; end if;
      t.scene:=btrim(d->>'label');
      duration:=coalesce((d->>'duration')::int,0);
      if duration not between 0 and 36000 then raise exception 'invalid_duration'; end if;
      t.until_second:=case when duration>0 then circle.seconds(s)+duration end;
      t.pointer:=null;
    when 'reveal' then
      if (d->>'confirm')::boolean is distinct from true or jsonb_array_length(t.rooms)>=24
        or coalesce(char_length(btrim(d->>'title')),0) not between 1 and 90
        or coalesce(char_length(btrim(d->>'note')),0) not between 1 and 800 then raise exception 'invalid_map'; end if;
      t.rooms:=t.rooms||jsonb_build_object('id',gen_random_uuid(),'title',d->>'title','note',d->>'note',
        'tiles',circle.map_slice(d->'map'));
    when 'annotate' then
      if coalesce(char_length(btrim(d->>'note')),0) not between 1 and 800 then raise exception 'invalid_map'; end if;
      select jsonb_agg(case when r->>'id'=d->>'room' then r||jsonb_build_object('note',d->>'note') else r end)
        into t.rooms from jsonb_array_elements(t.rooms) r;
    when 'point' then
      target:=(d->>'room')::uuid;
      select value into part from jsonb_array_elements(t.rooms) where value->>'id'=target::text;
      x:=(d->>'x')::int; y:=(d->>'y')::int;
      if part is null or x is null or y is null or x<0 or y<0 or y>=jsonb_array_length(part->'tiles')
        or x>=length(part->'tiles'->>y) then raise exception 'invalid_pointer'; end if;
      -- A fleeting pointer carries no identity or annotation. Leave the
      -- version alone so a player's gesture never invalidates a reviewed
      -- scene change or a reveal the Keeper is about to confirm.
      update circle.stages set pointer=jsonb_build_object('room',target,'x',x,'y',y,
        'player',coalesce((d->>'player')::boolean,false)), pointer_until=now()+interval '6 seconds'
        where session_id=s.id;
      return;
    when 'reset' then t.rooms:='[]'; t.pointer:=null;
    when 'music' then
      list:=array(select jsonb_array_elements_text(d->'music'));
      if cardinality(list)>3 or exists(select from unnest(list) k where k is null or k not in
        ('rain','rain-heavy','rain-window','storm','fireplace','clock','wind','wind-howling','crows',
          'nature-day','night-crickets','village-night','village-day','street','crowd-indoor')) then raise exception 'invalid_track'; end if;
      t.music:=list; t.music_at:=now(); t.speaker:=coalesce((d->>'speaker')::boolean,false);
    when 'cue' then
      t.cue:=d->>'cue';
      if t.cue is null or t.cue not in ('door-creak','door-open','door-slam','latch','footsteps','knocking',
        'thunder','wolf-howl','owl','dog-bark') then raise exception 'invalid_track'; end if;
      t.cue_at:=now();
    when 'silence' then t.music:='{}';t.music_at:=null;t.cue:=null;t.cue_at:=null;
    else raise exception 'invalid_action';
  end case;
  update circle.stages set revision=revision+1,topic=t.topic,display=t.display,scene=t.scene,
    until_second=t.until_second,rooms=t.rooms,pointer=t.pointer,pointer_until=t.pointer_until,music=t.music,
    music_at=t.music_at,cue=t.cue,cue_at=t.cue_at,speaker=t.speaker where session_id=s.id;
end $$;

-- IDs supplied by an anonymous player only matter in combination with the
-- active grant. A Keeper playing on a phone is still a player on that device.
create function circle.authorize(s circle.sessions,actor uuid,code uuid,device uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare viewer uuid;
begin
  if code is null and device is null and actor=s.owner_id then return null; end if;
  if code is distinct from s.code or device is null then raise exception 'invalid_invite'; end if;
  select a.id into viewer from circle.seats a where a.session_id=s.id and a.status='active'
    and a.character_id in (select public.companion_party(s.game_id))
    and a.device_hash=extensions.digest(s.id::text||':'||device::text,'sha256');
  if viewer is null then raise exception 'seat_revoked'; end if;
  return viewer;
end $$;

create function circle.share(s circle.sessions,d jsonb) returns uuid language plpgsql set search_path = '' as $$
declare
  recipient uuid:=(d->>'recipient')::uuid;
  ref uuid;
  edition circle.game_editions;
  image_file text;
  root text;
begin
  if (recipient is null and (d->>'confirmGroup')::boolean is distinct from true)
    or (recipient is not null and not exists(select from circle.seats a where a.id=recipient and a.session_id=s.id
          and a.status='active' and a.character_id in (select public.companion_party(s.game_id))))
    then raise exception 'invalid_audience'; end if;
  insert into circle.cards(session_id,recipient,category,title,body,template)
    values(s.id,recipient,'evidence',d->>'title',d->>'body',d->>'template') returning id into ref;
  if d->>'document' is not null then
    select * into edition from circle.game_editions where game_id=s.game_id and (owner_id=s.owner_id or owner_id is null);
    select value->>'image' into image_file from jsonb_array_elements(edition.content->'handouts')
      where value->>'id'=d->>'document';
    if image_file is null or image_file !~* '^images/[a-z0-9._/-]+\.(jpg|jpeg|webp|png)$'
      or image_file ~ '(^|/)\.\.(/|$)' or not image_file=any(edition.pack_files) then raise exception 'missing_asset'; end if;
    root:=concat_ws('/',coalesce(edition.owner_id::text,'marketplace'),edition.story_id::text,edition.pack_revision::text);
    if not exists(select from storage.objects where bucket_id='story-packs' and name=root||'/'||image_file)
      then raise exception 'missing_asset'; end if;
    insert into circle.attachments(card_id,path,description) values(ref,root||'/'||image_file,d->>'alt');
  end if;
  return ref;
end $$;

-- Only the image proxy can get the storage path. It checks access on each
-- fetch. No public object URL, path, filename, or long-lived link in snapshots.
create function public.session_image(p_card uuid,p_actor uuid default null,p_code uuid default null,p_device uuid default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare s circle.sessions; viewer uuid;
begin
  select t.* into s from circle.sessions t join circle.cards c on c.session_id=t.id where c.id=p_card
    and not c.removed and t.ended_at is null;
  if not found then return null; end if;
  viewer:=circle.authorize(s,p_actor,p_code,p_device);
  return (select a.path from circle.attachments a join circle.cards c on c.id=a.card_id where c.id=p_card
    and (viewer is null or c.recipient is null or c.recipient=viewer));
end $$;
revoke all on function public.session_image(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.session_image(uuid,uuid,uuid,uuid) to service_role;

create function public.play_together(p_session uuid,p_action text,p_data jsonb,p_code uuid default null,p_device uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s circle.sessions;
  viewer uuid;
  ref uuid;
  key text:=p_data->>'clue';
  report jsonb;
  changed boolean;
begin
  select * into s from circle.sessions where id=p_session for update;
  if not found or s.ended_at is not null then raise exception 'session_closed'; end if;
  viewer:=circle.authorize(s,auth.uid(),p_code,p_device);
  if not circle.once(s.id,coalesce(viewer,s.owner_id),p_data) then return circle.snapshot(s,viewer,viewer is null); end if;
  if p_action='board' then
    perform circle.edit_board(s,viewer,p_data);
  elsif p_action='journal' and viewer is not null then
    if (p_data->>'version')::int is distinct from coalesce((select version from circle.journals
      where session_id=s.id and seat_id=viewer),0) then raise exception 'note_changed'; end if;
    insert into circle.journals(session_id,seat_id,body) values(s.id,viewer,p_data->>'body')
      on conflict(session_id,seat_id) do update set body=excluded.body,version=circle.journals.version+1;
  elsif p_action='stage' and (viewer is null or p_data->>'action'='point') then
    perform circle.direct(s,p_data||jsonb_build_object('player',viewer is not null));
  elsif viewer is not null then raise exception 'keeper_only';
  elsif p_action='picture' then
    if p_data->>'document' is null then raise exception 'missing_asset'; end if;
    perform circle.share(s,p_data);
  elsif p_action='discovery' then
    select content->'investigation' into report from circle.game_editions where game_id=s.game_id;
    if not exists(select from jsonb_array_elements(report->'clues') row where row->>'id'=key)
      then raise exception 'invalid_clue'; end if;
    if p_data->>'action'='share' then
      ref:=circle.share(s,p_data);
    elsif p_data->>'action' not in ('found','hidden') then raise exception 'invalid_action'; end if;
    changed:=p_data->>'action'<>'hidden';
    insert into circle.discoveries(session_id,clue,found,card) values(s.id,key,changed,ref)
      on conflict(session_id,clue) do update set found=excluded.found,card=coalesce(ref,circle.discoveries.card);
  else raise exception 'invalid_action'; end if;
  return circle.snapshot(s,viewer,viewer is null);
end $$;
revoke all on function public.play_together(uuid,text,jsonb,uuid,uuid) from public;
grant execute on function public.play_together(uuid,text,jsonb,uuid,uuid) to authenticated,anon;
revoke all on all functions in schema circle from public,anon,authenticated;
