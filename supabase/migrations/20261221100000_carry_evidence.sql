-- Keep board sources, discoveries and public attachments attached to the
-- copy for THIS evening. Identical handouts can be withdrawn independently.
alter table circle.cards add column carried_from uuid references circle.cards on delete set null;
create unique index card_lineage on circle.cards(session_id,carried_from) where carried_from is not null;

-- Repair previously resumed evenings in chronological order. The old copier
-- inserted group cards before new sends, ordered by sent_at. Match that position
-- AND content. Hide a linked note if its source cannot be established safely.
-- Recompute generated drafts only, leaving edits and approved versions intact.
do $$
declare pair record; generated boolean;
begin
  for pair in
    select id,lag(id) over(partition by game_id order by created_at,id) prior from circle.sessions
    order by game_id,created_at,id
  loop
    if pair.prior is null then continue; end if;
    select version=1 and group_text=circle.public_timeline(pair.id) into generated
      from circle.recap_drafts where session_id=pair.id;
    with old_cards as (
      select c.*,row_number() over(order by sent_at,id) pos,count(*) over(partition by sent_at) tied
      from circle.cards c where c.session_id=pair.prior and c.recipient is null and not c.removed
    ), carried as (
      select c.*,row_number() over(order by sent_at,id) pos,count(*) over(partition by sent_at) tied
      from circle.cards c where c.session_id=pair.id and c.recipient is null
    )
    update circle.cards n set carried_from=o.id from old_cards o join carried c on o.pos=c.pos
      where n.id=c.id and o.tied=1 and c.tied=1
        and (o.category,o.title,o.body,o.template) is not distinct from (c.category,c.title,c.body,c.template);

    update circle.board n set source=c.id,hidden=n.hidden or b.hidden or c.id is null or c.removed,
      previous=case when b.hidden or c.id is null or c.removed then null else n.previous end
    from circle.board b left join circle.cards c on c.session_id=pair.id and c.carried_from=b.source
    where n.session_id=pair.id and b.session_id=pair.prior and n.id=b.id
      and (b.source is not null or b.hidden) and n.source is null;
    update circle.discoveries n set card=c.id from circle.discoveries d
      join circle.cards c on c.session_id=pair.id and c.carried_from=d.card
      where d.session_id=pair.prior and n.session_id=pair.id and n.clue=d.clue and n.card is null and d.found;
    if generated then
      update circle.recap_drafts set group_text=circle.public_timeline(pair.id) where session_id=pair.id;
    end if;
  end loop;
end $$;

create function circle.board_visible(b circle.board) returns boolean language sql stable set search_path = '' as $$
  select not b.hidden and (b.source is null or exists (select from circle.cards c
    where c.id=b.source and c.session_id=b.session_id and c.recipient is null and not c.removed));
$$;
revoke all on function circle.board_visible(circle.board) from public,anon,authenticated;

create or replace function circle.projection(s circle.sessions,viewer uuid,keeper boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'revision',t.revision,'scene',t.scene,'until',t.until_second,'rooms',t.rooms,
    'pointer',case when t.pointer_until>now() then t.pointer end,
    'music',t.music,'musicAt',t.music_at,'speaker',t.speaker,
    'cue',case when t.cue_at>now()-interval '5 seconds' then t.cue end,
    'cueAt',case when t.cue_at>now()-interval '5 seconds' then t.cue_at end,
    'board',coalesce((select jsonb_agg(jsonb_build_object(
        'id',b.id,'kind',b.kind,'title',b.title,'note',b.note,'x',b.x,'y',b.y,'version',b.version,
        'linked',(select p.id from circle.board p where p.id=b.linked and p.session_id=s.id and circle.board_visible(p)),
        'mine',keeper or coalesce(viewer=b.author,false),
        'undo',(keeper or coalesce(viewer=b.author,false)) and b.previous is not null)
        order by b.id)
      from circle.board b where b.session_id=s.id and circle.board_visible(b)),'[]'::jsonb)
  ) from circle.stages t where t.session_id=s.id;
$$;

create or replace function circle.public_timeline(sid uuid) returns text language sql stable set search_path = '' as $$
  select left(coalesce(string_agg(entry,E'\n\n' order by stamp,id),''),20000) from (
    select c.id,c.sent_at stamp,c.title||E'\n'||c.body entry from circle.cards c
      where c.session_id=sid and c.recipient is null and not c.removed and c.category in ('fact','evidence','map')
    union all
    select r.id,r.created_at,r.label||' · '||(r.answer->>'result') from circle.checks r where r.session_id=sid
      and r.status='resolved' and r.audience='table' and not exists(select from circle.checks next where next.previous=r.id)
    union all
    select b.id,'infinity'::timestamptz,concat_ws(E'\n',b.title,nullif(b.note,'')) from circle.board b
      where b.session_id=sid and circle.board_visible(b) and b.kind<>'hypothesis' and b.author is null
  ) entries;
$$;

create or replace function circle.start_stage() returns trigger language plpgsql set search_path = '' as $$
declare last_id uuid;
begin
  select id into last_id from circle.sessions where game_id=new.game_id and id<>new.id and ended_at is not null
    order by created_at desc limit 1;
  insert into circle.stages(session_id,scene,rooms)
    select new.id,coalesce(prior.scene,''),coalesce(prior.rooms,'[]'::jsonb)
    from (select 1) base left join circle.stages prior on prior.session_id=last_id;
  if last_id is not null then
    -- Make a new grant for each visible group card. The old ID is a mapping
    -- key only. Never copy receipts, devices, private messages or display links.
    insert into circle.cards(session_id,title,body,category,template,carried_from)
      select new.id,c.title,c.body,c.category,c.template,c.id
      from circle.cards c where c.session_id=last_id and not c.removed and c.recipient is null
      order by c.sent_at,c.id;
    insert into circle.attachments(card_id,path,description)
      select c.id,a.path,a.description from circle.cards c join circle.attachments a on a.card_id=c.carried_from
      where c.session_id=new.id;
    insert into circle.board(session_id,id,kind,title,note,x,y,linked,source)
      select new.id,b.id,b.kind,b.title,b.note,b.x,b.y,
        (select id from circle.board p where p.session_id=last_id and p.id=b.linked and circle.board_visible(p)),c.id
      from circle.board b left join circle.cards c on c.session_id=new.id and c.carried_from=b.source
      where b.session_id=last_id and not b.hidden and (b.source is null or c.id is not null);
    insert into circle.discoveries(session_id,clue,found,card)
      select new.id,d.clue,true,c.id from circle.discoveries d
      left join circle.cards c on c.session_id=new.id and c.carried_from=d.card
      where d.session_id=last_id and d.found;
  end if;
  return new;
end $$;

-- start_stage now copies all group material together in the same transaction.
create or replace function public.keeper_session(p_game uuid,p_action text default 'view',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s circle.sessions;
  old_s circle.sessions;
  g public.games;
  a circle.seats;
  cid uuid;
  who uuid;
begin
  select * into g from public.games where owner_id=auth.uid() and id=p_game;
  if not found then raise exception 'missing_game'; end if;
  if p_action='open' then
    select * into g from public.games where id=p_game and owner_id=auth.uid() for update;
    select * into old_s from circle.sessions where game_id=p_game order by created_at desc limit 1;
    if old_s.id is not null and (old_s.ended_at is null or exists(select from circle.operations
        where session_id=old_s.id and actor=g.owner_id and op=(p_data->>'op')::uuid)) then
      return circle.snapshot(old_s,null,true);
    end if;
    if g.finished_at is not null or (old_s.id is not null and old_s.id is distinct from (p_data->>'resume')::uuid)
      then raise exception 'session_changed'; end if;
    insert into circle.sessions(game_id,owner_id,budget,agreement)
      values(g.id,g.owner_id,coalesce((p_data->>'budget')::int,old_s.budget,180),coalesce(p_data->>'agreement',old_s.agreement,''))
      returning * into s;
    perform circle.once(s.id,g.owner_id,p_data);
    if old_s.id is not null then
      -- Paper assignments persist, people confirm their devices again.
      insert into circle.seats(session_id,character_id,nickname,status,ready,initial)
        select s.id,character_id,nickname,'paper',true,circle.stats(g.id,character_id) from circle.seats
          where session_id=old_s.id and status='paper' and character_id in (select public.companion_party(g.id));
      update circle.sessions set checkpoint=jsonb_build_object('last',old_s.checkpoint->'memo','scene',old_s.checkpoint->'scene',
        'returning',(select coalesce(jsonb_agg(x->'character'),'[]'::jsonb) from jsonb_array_elements(old_s.checkpoint->'seats') x
          where x->>'status'='active'))
        where id=s.id returning * into s;
    end if;
  else
    select * into s from circle.sessions where game_id=p_game order by created_at desc limit 1;
    if p_action='view' then
      if s.id is null then return 'null'::jsonb; end if;
      return circle.snapshot(s,null,true);
    end if;
    if s.id is null or s.id is distinct from (p_data->>'session')::uuid then raise exception 'session_changed'; end if;
    select * into s from circle.sessions where id=s.id for update;
    if not circle.once(s.id,g.owner_id,p_data) then return circle.snapshot(s,null,true); end if;
    if s.ended_at is not null then raise exception 'session_closed'; end if;
    if p_action in ('start','pause','resume','end','finish','settings','rotate','beat','requests') and
       (p_data->>'revision')::int is distinct from s.revision then raise exception 'session_changed'; end if;
    case
      when p_action='beat' then
        if s.phase not in ('live','paused') or coalesce((p_data->>'minutes')::int,-1) not between 0 and 600
          or length(p_data->>'label')>120 then raise exception 'invalid_beat'; end if;
        update circle.sessions set checkpoint=(coalesce(checkpoint,'{}'::jsonb)-'beat')||
          case when (p_data->>'minutes')::int=0 then '{}'::jsonb else
            jsonb_build_object('beat',jsonb_build_object('at',circle.seconds(s)+(p_data->>'minutes')::int*60,
              'label',btrim(coalesce(p_data->>'label','')))) end,revision=revision+1 where id=s.id;
      when p_action='requests' then
        if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'invalid_settings'; end if;
        update circle.sessions set requests_enabled=(p_data->>'enabled')::boolean,revision=revision+1 where id=s.id;
        if not (p_data->>'enabled')::boolean then
          update circle.checks set status=case when expires_at<=now() then 'expired' else 'cancelled' end
            where session_id=s.id and status='pending';
        end if;
      when p_action='settings' then
        update circle.sessions set budget=(p_data->>'budget')::int,agreement=p_data->>'agreement',revision=revision+1 where id=s.id;
      when p_action='rotate' then
        update circle.sessions set code=gen_random_uuid(),revision=revision+1 where id=s.id;
        update circle.seats set status='revoked' where session_id=s.id and status='waiting';
      when p_action='paper' then
        cid:=(p_data->>'character')::uuid;
        if not exists(select from public.companion_party(p_game) as c where c=cid) then raise exception 'invalid_seat'; end if;
        insert into circle.seats(session_id,character_id,nickname,status,ready,initial)
          values(s.id,cid,'—','paper',true,circle.stats(g.id,cid));
        update circle.seats set status='revoked' where session_id=s.id and character_id=cid and status='waiting';
      when p_action in ('approve','revoke') then
        select * into a from circle.seats where id=(p_data->>'seat')::uuid and session_id=s.id and status<>'revoked';
        if not found or (p_action='approve' and (a.status<>'waiting' or a.character_id not in (select public.companion_party(p_game)))) then
          raise exception 'invalid_seat';
        end if;
        if p_action='approve' then
          update circle.seats set status='active',initial=circle.stats(g.id,a.character_id) where id=a.id;
          update circle.seats set status='revoked' where session_id=s.id and character_id=a.character_id and status='waiting';
        else
          update circle.seats set status='revoked' where id=a.id;
          update circle.checks set status='cancelled' where session_id=s.id and status='pending'
            and (seat_id=a.id or batch in (select batch from circle.checks where seat_id=a.id and kind='opposed' and status='pending'));
        end if;
      when p_action='pause' and s.phase='live' then perform circle.pause(s);
      when (p_action='start' and s.phase='lobby') or (p_action='resume' and s.phase='paused') then
        update circle.sessions set phase='live',running_since=now(),revision=revision+1 where id=s.id;
      when p_action in ('end','finish') and s.phase in ('live','paused') then
        perform circle.close_session(s,p_action='finish',p_data);
      when p_action='send' then
        who:=(p_data->>'recipient')::uuid;
        if (who is null and (p_data->>'confirmGroup')::boolean is distinct from true)
          or (who is not null and not exists(select from circle.seats where id=who and session_id=s.id and status='active')) then
          raise exception 'invalid_audience';
        end if;
        insert into circle.cards(session_id,recipient,category,title,body,template)
          values(s.id,who,p_data->>'kind',p_data->>'title',p_data->>'body',p_data->>'template');
      when p_action='withdraw' then
        update circle.cards set removed=true where session_id=s.id and id=(p_data->>'card')::uuid;
      when p_action='request' then perform circle.request_check(s,p_data);
      when p_action in ('cancel','roll','correct','push','luck') then perform circle.answer(s,null,p_action,p_data);
      else raise exception 'invalid_action';
    end case;
  end if;
  select * into s from circle.sessions where id=s.id;
  return circle.snapshot(s,null,true);
end $$;
