-- Evening review. Generate each audience's starting text independently. The
-- public capability below reads one approved version and nothing from a draft.
create table circle.recap_drafts (
  session_id uuid primary key references circle.sessions on delete cascade,
  version int not null default 1,
  private_text text not null check(length(private_text)<=60000),
  group_text text not null check(length(group_text)<=20000)
);
create table circle.recaps (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references circle.recap_drafts on delete cascade,
  version int not null,
  body text not null,
  created_at timestamptz not null default now(),
  unique(session_id,version)
);
create table circle.recap_links (
  token uuid primary key default gen_random_uuid(),
  recap_id uuid not null references circle.recaps on delete cascade,
  expires_at timestamptz not null,
  revoked boolean not null default false
);
create index recap_destinations on circle.recap_links(recap_id);
alter table circle.recap_drafts enable row level security;
alter table circle.recaps enable row level security;
alter table circle.recap_links enable row level security;

create function circle.public_timeline(sid uuid) returns text language sql stable set search_path = '' as $$
  select left(coalesce(string_agg(entry,E'\n\n' order by stamp,id),''),20000) from (
    select c.id,c.sent_at stamp,c.title||E'\n'||c.body entry from circle.cards c
      where c.session_id=sid and c.recipient is null and not c.removed and c.category in ('fact','evidence','map')
    union all
    select r.id,r.created_at,r.label||' · '||(r.answer->>'result') from circle.checks r where r.session_id=sid
      and r.status='resolved' and r.audience='table' and not exists(select from circle.checks next where next.previous=r.id)
    union all
    select b.id,'infinity'::timestamptz,concat_ws(E'\n',b.title,nullif(b.note,'')) from circle.board b
      where b.session_id=sid and not b.hidden and b.kind<>'hypothesis' and b.author is null
  ) entries;
$$;

create function circle.safe_list(value jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(value)='array' then value else '[]'::jsonb end;
$$;

create function circle.begin_review() returns trigger language plpgsql set search_path = '' as $$
declare
  private_notes text;
  pending jsonb;
  scenes jsonb;
  waiting jsonb;
  story jsonb;
begin
  select e.content into story from circle.game_editions e where e.game_id=new.game_id;
  select coalesce(jsonb_agg(z->>'title'),'[]'::jsonb) into scenes
    from public.games g cross join lateral jsonb_array_elements(circle.safe_list(story->'acts')) a
    cross join lateral jsonb_array_elements(circle.safe_list(a->'scenes')) z where g.id=new.game_id
      and not (coalesce(g.state->'done','[]'::jsonb) ? (z->>'id'));
  select coalesce(jsonb_agg(c->>'text'),'[]'::jsonb) into waiting
    from jsonb_array_elements(circle.safe_list(story#>'{investigation,clues}')) c
    where not exists(select from circle.discoveries d where d.session_id=new.id and d.clue=c->>'id' and d.found);
  select coalesce(jsonb_agg(label),'[]'::jsonb) into pending from circle.checks
    where session_id=new.id and (new.checkpoint->'pending') ? id::text;
  new.checkpoint:=new.checkpoint||jsonb_build_object('unfinished',scenes,'leads',waiting,'requests',pending);
  private_notes:=concat_ws(E'\n\n',nullif(new.checkpoint->>'memo',''),
    (select draft#>>'{notes,general}' from public.keeper_preparations where game_id=new.game_id),
    (select string_agg(n.body,E'\n' order by position) from circle.field_notes n where n.game_id=new.game_id and n.recorded>=new.created_at),
    (select string_agg(value,E'\n') from jsonb_array_elements_text(waiting)),
    (select string_agg(c.title||E'\n'||c.body,E'\n\n' order by c.sent_at) from circle.cards c where c.session_id=new.id and not c.removed));
  insert into circle.recap_drafts(session_id,private_text,group_text)
    values(new.id,left(private_notes,60000),circle.public_timeline(new.id)) on conflict do nothing;
  return new;
end $$;
create trigger draft_recaps before update of ended_at on circle.sessions for each row
  when (old.ended_at is null and new.ended_at is not null) execute function circle.begin_review();
insert into circle.recap_drafts(session_id,private_text,group_text)
  select id,coalesce(checkpoint->>'memo',''),circle.public_timeline(id) from circle.sessions where ended_at is not null;

create function public.recap_review(p_session uuid,p_action text default 'get',p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s circle.sessions;
  draft circle.recap_drafts;
  ed circle.recaps;
  target circle.sessions;
  lifetime int;
begin
  select * into s from circle.sessions where owner_id=auth.uid() and id=p_session and ended_at is not null;
  if not found then raise exception 'missing_session'; end if;
  select * into draft from circle.recap_drafts where session_id=s.id for update;
  if p_action<>'get' and circle.once(s.id,s.owner_id,p_data) then
    if p_action in ('save','approve') and draft.version is distinct from (p_data->>'version')::int then
      raise exception 'draft_changed'; end if;
    if p_action='save' then
      update circle.recap_drafts set private_text=p_data->>'private',group_text=p_data->>'group',version=version+1
        where session_id=s.id returning * into draft;
    elsif p_action='approve' then
      if (p_data->>'confirm')::boolean is distinct from true or nullif(btrim(draft.group_text),'') is null
        or draft.group_text is distinct from p_data->>'preview' then raise exception 'confirmation_required'; end if;
      insert into circle.recaps(session_id,body,version) values(s.id,draft.group_text,draft.version)
        on conflict(session_id,version) do nothing;
    elsif p_action in ('link','revoke','table') then
      select * into ed from circle.recaps where id=(p_data->>'edition')::uuid and session_id=s.id;
      if not found then raise exception 'missing_recap'; end if;
      if p_action='link' then
        lifetime:=(p_data->>'days')::int;
        if lifetime is null or lifetime not between 1 and 30 then raise exception 'invalid_expiry'; end if;
        insert into circle.recap_links(recap_id,expires_at) values(ed.id,now()+make_interval(days=>lifetime));
      elsif p_action='revoke' then
        update circle.recap_links set revoked=true where token=(p_data->>'token')::uuid and recap_id=ed.id;
      else
        select * into target from circle.sessions where game_id=s.game_id and owner_id=s.owner_id and ended_at is null
          and id=(p_data->>'target')::uuid for update;
        if not found or p_data->>'preview' is distinct from ed.body then raise exception 'invalid_audience'; end if;
        insert into circle.cards(session_id,category,title,body) values(target.id,'recap',p_data->>'title',ed.body);
      end if;
    else raise exception 'invalid_action'; end if;
  end if;
  return jsonb_build_object('id',s.id,'game',s.game_id,'phase',s.phase,'date',s.ended_at,
    'title',coalesce(s.checkpoint->>'title',circle.story_title(s.game_id)),
    'checkpoint',s.checkpoint,'private',draft.private_text,'group',draft.group_text,'version',draft.version,
    'target',(select id from circle.sessions where game_id=s.game_id and ended_at is null),
    'editions',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'version',r.version,'body',r.body,'created',r.created_at,
      'links',coalesce((select jsonb_agg(jsonb_build_object('token',l.token,'expires',l.expires_at) order by l.expires_at desc)
        from circle.recap_links l where l.recap_id=r.id and not l.revoked and l.expires_at>now()),'[]'::jsonb))
      order by r.created_at desc) from circle.recaps r where r.session_id=s.id),'[]'::jsonb));
end $$;
create function public.read_recap(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('body',r.body,'date',r.created_at,'expires',l.expires_at)
    from circle.recap_links l join circle.recaps r on r.id=l.recap_id
    where l.token=p_token and not l.revoked and l.expires_at>now();
$$;
revoke all on function public.read_recap(uuid) from public;
grant execute on function public.read_recap(uuid) to anon,authenticated;
revoke all on function public.recap_review(uuid,text,jsonb) from public,anon;
grant execute on function public.recap_review(uuid,text,jsonb) to authenticated;

-- A Keeper can reuse the same group in several campaigns. Characters join by
-- exact identity and with consent, never by spelling a name the same way.
create table circle.groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 90),
  unique(owner_id,id)
);
create table circle.campaigns (
  id uuid primary key,
  owner_id uuid not null,
  group_id uuid not null,
  title text not null check(length(btrim(title)) between 1 and 140),
  created_at timestamptz not null default now(),
  version int not null default 1,
  foreign key(owner_id,group_id) references circle.groups(owner_id,id) on delete cascade
);
create index campaigns_by_owner on circle.campaigns(owner_id,created_at);
create table circle.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references circle.groups on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 80),
  character_id uuid references public.characters on delete set null,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  archived jsonb,
  replaced uuid references circle.members on delete set null
);
create unique index active_group_member on circle.members(group_id,character_id) where left_at is null;
create table circle.chapters (
  game_id uuid primary key references public.games on delete cascade,
  campaign_id uuid not null references circle.campaigns on delete cascade,
  position bigint generated always as identity
);
create index chapters_by_campaign on circle.chapters(campaign_id,position);
create table circle.threads (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references circle.campaigns on delete cascade,
  kind text not null check(kind in ('person','place','lead','consequence','clock')),
  visibility text not null check(visibility in ('private','group')),
  title text not null check(length(btrim(title)) between 1 and 120),
  body text not null check(length(body)<=3000),
  progress integer not null default 0 check(progress between 0 and 12),
  closed boolean not null default false,
  updated_at timestamptz not null default now()
);
create index campaign_world on circle.threads(campaign_id,updated_at desc);
create table circle.carry (
  prep_id uuid primary key references public.keeper_preparations on delete cascade,
  campaign_id uuid not null references circle.campaigns on delete cascade,
  recap uuid references circle.recaps on delete set null
);
create table circle.campaign_ops (
  owner_id uuid not null references public.profiles on delete cascade,
  op uuid not null,
  target uuid,
  primary key(owner_id,op)
);
create table circle.development (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references circle.sessions on delete cascade,
  character_id uuid not null,
  kind text not null check(kind in ('skill','san','wound','recovery','bond','possession','correction')),
  label text not null check(length(btrim(label)) between 1 and 240),
  before_sheet jsonb not null,
  after_sheet jsonb not null,
  reverses uuid unique references circle.development on delete cascade,
  recorded timestamptz not null default clock_timestamp()
);
create index development_by_character on circle.development(character_id,recorded desc);
alter table circle.groups enable row level security;
alter table circle.campaigns enable row level security;
alter table circle.members enable row level security;
alter table circle.chapters enable row level security;
alter table circle.threads enable row level security;
alter table circle.carry enable row level security;
alter table circle.campaign_ops enable row level security;
alter table circle.development enable row level security;

-- A hand-picked continuation stays outside the story. It only acquires a game
-- reference on successful launch. Sending a recap is a further explicit act.
create function circle.attach_next() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into circle.chapters(game_id,campaign_id)
    select new.game_id,c.id from circle.carry a join circle.campaigns c on c.id=a.campaign_id
    where a.prep_id=new.id and c.owner_id=new.owner_id;
  return new;
end $$;
create trigger attach_next after update of game_id on public.keeper_preparations for each row
  when (old.game_id is null and new.game_id is not null) execute function circle.attach_next();

create function circle.game_history(owner uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',coalesce(e.content#>>'{meta,title}',st.title),
    'story',g.story_id,'updated',g.updated_at,'end',g.finished_at,'campaign',h.campaign_id,'position',h.position,
    'party',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name))
      from public.characters c where c.id in (select public.companion_party(g.id)) and c.owner_id=g.owner_id),'[]'::jsonb),
    'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'date',s.created_at,'end',s.ended_at,
        'phase',s.phase,'elapsed',circle.seconds(s),
        'recap',(select jsonb_build_object('id',r.id,'body',r.body,'version',r.version) from circle.recaps r
          where r.session_id=s.id order by r.created_at desc limit 1))
        order by s.created_at desc) from circle.sessions s where s.game_id=g.id),'[]'::jsonb))
    order by g.updated_at desc),'[]'::jsonb)
  from public.games g join public.stories st on st.id=g.story_id
    left join circle.game_editions e on e.game_id=g.id left join circle.chapters h on h.game_id=g.id where g.owner_id=owner;
$$;

create function circle.change_member(c circle.campaigns,action text,d jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  past circle.members;
  sheet public.characters;
begin
  if action in ('leave','replace') then
    select * into past from circle.members where id=(d->>'member')::uuid and group_id=c.group_id and left_at is null for update;
    if not found then raise exception 'missing_member'; end if;
    update circle.members set left_at=now(),archived=(select data-'creation' from public.characters
      where owner_id=c.owner_id and id=past.character_id) where id=past.id;
  end if;
  if action in ('join','replace') then
    select * into sheet from public.characters where owner_id=c.owner_id and id=(d->>'character')::uuid for share;
    if not found or sheet.id=past.character_id then raise exception 'missing_character'; end if;
    insert into circle.members(group_id,name,character_id,replaced) values(c.group_id,d->>'name',sheet.id,past.id);
  end if;
  update circle.campaigns set version=version+1 where group_id=c.group_id and id<>c.id;
end $$;

create function circle.develop(actor uuid,d jsonb) returns void language plpgsql set search_path = '' as $$
declare
  s circle.sessions;
  sheet public.characters;
  next_sheet jsonb;
  progress jsonb;
  lasting jsonb;
  wound jsonb;
  change_id uuid:=gen_random_uuid();
  before_change circle.development;
  action text:=d->>'kind';
  n integer;
  label text:=btrim(d->>'label');
  stamp bigint:=floor(extract(epoch from now())*1000);
begin
  select * into s from circle.sessions where owner_id=actor and id=(d->>'session')::uuid and ended_at is not null;
  if not found or not exists(select from jsonb_array_elements(s.checkpoint->'seats') a
    where a->>'character'=d->>'character') then raise exception 'missing_history'; end if;
  select * into sheet from public.characters where id=(d->>'character')::uuid and owner_id=actor for update;
  if not found or (d->>'updated')::timestamptz is distinct from sheet.updated_at then raise exception 'sheet_changed'; end if;
  progress:=case when jsonb_typeof(sheet.data->'progress')='object' then sheet.data->'progress' else '{}'::jsonb end;
  lasting:=case when jsonb_typeof(sheet.data->'continuity')='array' then sheet.data->'continuity' else '[]'::jsonb end;
  if action='correction' then
    select * into before_change from circle.development where session_id=s.id and id=(d->>'reverses')::uuid
      and character_id=sheet.id and kind<>'correction' for update;
    if not found or sheet.data is distinct from before_change.after_sheet then raise exception 'sheet_changed'; end if;
    next_sheet:=before_change.before_sheet;
  else
    if action in ('san','skill') then
      n:=(d->>'value')::int;
      if n is null or n not between 0 and 99 then raise exception 'invalid_value'; end if;
      if action='san' then progress:=progress||jsonb_build_object('san',n);
      else
        if label is null or length(label) not between 1 and 90 or label ~ '[<>&"[:cntrl:]]'
            or label in ('constructor','prototype','__proto__') then raise exception 'invalid_skill'; end if;
        progress:=progress||jsonb_build_object('skills',coalesce(progress->'skills','{}'::jsonb)||jsonb_build_object(label,n),
          'checks',case when jsonb_typeof(progress->'checks')='array' then (progress->'checks')-label else '[]'::jsonb end);
      end if;
    end if;
    if action in ('wound','possession','bond') then
      lasting:=lasting||jsonb_build_array(jsonb_build_object('kind',action,'id',change_id,'label',label));
    elsif action='recovery' then
      select x into wound from jsonb_array_elements(lasting) x where x->>'kind'='wound' and x->>'id'=d->>'wound';
      if not found then raise exception 'missing_wound'; end if;
      select coalesce(jsonb_agg(x),'[]'::jsonb) into lasting from jsonb_array_elements(lasting) x
        where x->>'id' is distinct from d->>'wound';
      label:=wound->>'label';
    end if;
    progress:=progress||jsonb_build_object('hist',jsonb_build_array(jsonb_build_object('at',stamp,
      'txt',concat_ws(' · ',case action when 'recovery' then '✓' when 'wound' then '+' end,label,n::text))) || coalesce(progress->'hist','[]'::jsonb));
    next_sheet:=jsonb_set(sheet.data,'{progress}',progress);
    if action in ('wound','possession','bond','recovery') then
      next_sheet:=jsonb_set(next_sheet,'{continuity}',lasting);
    end if;
  end if;
  insert into circle.development(id,session_id,character_id,kind,label,before_sheet,after_sheet,reverses)
    values(change_id,s.id,sheet.id,action,label,sheet.data,next_sheet,before_change.id);
  update public.characters set data=next_sheet where id=sheet.id;
end $$;

create table circle.writing_notes(
  manuscript_id uuid not null references circle.manuscripts on delete cascade,
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references circle.campaigns on delete cascade,
  notes text not null,
  created_at timestamptz not null default now()
);
alter table circle.writing_notes enable row level security;
create function public.writing_reminders(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('title',c.title,'notes',n.notes) order by n.created_at desc),'[]'::jsonb)
    from circle.writing_notes n join circle.campaigns c on c.id=n.campaign_id join circle.manuscripts m on m.id=n.manuscript_id
    where n.manuscript_id=p_id and c.owner_id=auth.uid() and m.owner_id=auth.uid();
$$;
revoke all on function public.writing_reminders(uuid) from public,anon;
grant execute on function public.writing_reminders(uuid) to authenticated;

create function circle.prepare_next(c circle.campaigns,d jsonb,writing boolean) returns uuid
language plpgsql set search_path = '' as $$
declare
  selected text;
  picked uuid[];
  ref uuid;
  st public.stories;
  ed circle.recaps;
  draft jsonb:=d->'draft';
begin
  picked:=array(select jsonb_array_elements_text(d->'threads')::uuid);
  select string_agg(concat_ws(E'\n',title,nullif(body,''),case when kind='clock' then progress::text||'/12' end),E'\n\n' order by updated_at)
    into selected from circle.threads where id=any(picked) and campaign_id=c.id;
  if writing then
    select id into ref from circle.manuscripts where id=(d->>'manuscript')::uuid and owner_id=c.owner_id;
    if not found or selected is null then raise exception 'missing_draft'; end if;
    insert into circle.writing_notes(manuscript_id,campaign_id,notes) values(ref,c.id,selected);
    return ref;
  end if;
  select * into st from public.stories where id=(d->>'story')::uuid and (owner_id=c.owner_id or visibility='marketplace') for share;
  if not found or st.updated_at is distinct from (draft->>'storyUpdatedAt')::timestamptz then raise exception 'story_changed'; end if;
  if jsonb_typeof(draft->'party') is distinct from 'array' or jsonb_array_length(draft->'party') not between 1 and 12
     or exists(select from jsonb_array_elements_text(draft->'party') member
      where not exists(select from circle.members m where m.group_id=c.group_id and m.left_at is null
        and m.character_id::text=member)) then raise exception 'invalid_party'; end if;
  if d->>'recap' is not null then
    select r.* into ed from circle.recaps r join circle.sessions s on s.id=r.session_id
      join circle.chapters h on h.game_id=s.game_id where r.id=(d->>'recap')::uuid and h.campaign_id=c.id;
    if not found or ed.body is distinct from d->>'preview' or length(ed.body)>20000
      or (d->>'confirm')::boolean is distinct from true then raise exception 'confirmation_required'; end if;
  end if;
  draft:=draft||jsonb_build_object('notes',jsonb_build_object('general',concat_ws(E'\n\n',ed.body,selected)));
  insert into public.keeper_preparations(owner_id,story_id,draft) values(c.owner_id,st.id,draft) returning id into ref;
  insert into circle.carry(prep_id,campaign_id,recap) values(ref,c.id,ed.id);
  return ref;
end $$;

create function circle.carry_recap() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists(select from circle.sessions where game_id=new.game_id and id<>new.id) then
    insert into circle.cards(session_id,category,title,body)
      select new.id,'recap',case when st.content#>>'{meta,lang}'='fr' then 'Séance précédente' else 'Previous session' end,r.body
      from public.keeper_preparations p join public.stories st on st.id=p.story_id join circle.carry a on a.prep_id=p.id
        join circle.recaps r on r.id=a.recap where p.game_id=new.game_id and p.owner_id=new.owner_id;
  end if;
  return new;
end $$;
create trigger welcome_back after insert on circle.sessions for each row execute function circle.carry_recap();

create function public.chronicle(p_action text default 'list',p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid();
  ref uuid:=(p_data->>'id')::uuid;
  group_ref uuid;
  op_id uuid;
  c circle.campaigns;
  created_id uuid;
  thread uuid;
  writing boolean:=p_action='write';
  perform_change boolean:=false;
begin
  if actor is null then raise exception 'sign_in'; end if;
  if p_action not in ('list','get') then
    op_id:=(p_data->>'op')::uuid;
    if op_id is null or octet_length(p_data::text)>150000 then raise exception 'invalid_action'; end if;
    insert into circle.campaign_ops(owner_id,op) values(actor,op_id) on conflict do nothing;
    perform_change:=found;
    if not perform_change then select a.target into created_id from circle.campaign_ops a where a.owner_id=actor and a.op=op_id; end if;
  end if;
  if perform_change and p_action='create' then
    group_ref:=(p_data->>'group')::uuid;
    if group_ref is null then
      insert into circle.groups(owner_id,name) values(actor,p_data->>'name') returning id into group_ref;
    end if;
    insert into circle.campaigns(id,owner_id,group_id,title) values(ref,actor,group_ref,p_data->>'title');
  elsif perform_change and p_action='develop' then
    perform circle.develop(actor,p_data);
  elsif perform_change and p_action='copy' then
    insert into public.characters(owner_id,data)
      select actor,jsonb_set(data,'{name}',to_jsonb(p_data->>'name')) from public.characters
      where id=(p_data->>'character')::uuid and owner_id=actor and length(btrim(p_data->>'name')) between 1 and 80 returning id into created_id;
    if not found then raise exception 'missing_character'; end if;
  elsif perform_change then
    select * into c from circle.campaigns where id=ref and owner_id=actor for update;
    if not found or c.version is distinct from (p_data->>'version')::int then raise exception 'campaign_changed'; end if;
    case
      when p_action='attach' then
        if (p_data->>'confirm')::boolean is distinct from true then raise exception 'confirmation_required'; end if;
        insert into circle.chapters(campaign_id,game_id)
          select c.id,g.id from public.games g where g.id=(p_data->>'game')::uuid and g.owner_id=actor;
        if not found then raise exception 'missing_game'; end if;
      when p_action in ('join','leave','replace') then perform circle.change_member(c,p_action,p_data);
      when p_action in ('prepare','write') then created_id:=circle.prepare_next(c,p_data,writing);
      when p_action='thread' then
        thread:=(p_data->>'thread')::uuid;
        if thread is null then
          insert into circle.threads(campaign_id,kind,visibility,title,body,progress)
            values(c.id,p_data->>'kind',p_data->>'visibility',p_data->>'title',p_data->>'body',coalesce((p_data->>'progress')::int,0));
        else
          update circle.threads set title=p_data->>'title',body=p_data->>'body',visibility=p_data->>'visibility',
            closed=(p_data->>'closed')::boolean,progress=(p_data->>'progress')::int,updated_at=now()
            where id=thread and campaign_id=c.id;
          if not found then raise exception 'missing_thread'; end if;
        end if;
      else raise exception 'invalid_action';
    end case;
    update circle.campaigns set version=version+1 where id=c.id;
  end if;
  if perform_change and created_id is not null then
    update circle.campaign_ops a set target=created_id where a.owner_id=actor and a.op=op_id;
  end if;
  select * into c from circle.campaigns where owner_id=actor and id=ref;
  if ref is not null and c.id is null then raise exception 'missing_campaign'; end if;
  return jsonb_build_object(
    'target',created_id,'games',circle.game_history(actor),
    'campaigns',coalesce((select jsonb_agg(jsonb_build_object('id',k.id,'title',k.title,'version',k.version,
      'group',k.group_id,'name',b.name) order by k.created_at desc) from circle.campaigns k
      join circle.groups b on b.id=k.group_id where k.owner_id=actor),'[]'::jsonb),
    'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'character',m.character_id,
      'investigator',coalesce(m.archived->>'name',ch.name),'archived',m.archived,'left',m.left_at,'replaced',m.replaced)
      order by m.joined_at) from circle.members m left join public.characters ch on ch.id=m.character_id
      where m.group_id=c.group_id),'[]'::jsonb),
    'threads',coalesce((select jsonb_agg(to_jsonb(w) order by w.updated_at desc) from circle.threads w
      where w.campaign_id=c.id),'[]'::jsonb),
    'preparations',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',st.title)) from circle.carry a
      join public.keeper_preparations p on p.id=a.prep_id join public.stories st on st.id=p.story_id
      where a.campaign_id=c.id and p.game_id is null),'[]'::jsonb));
end $$;
revoke all on function public.chronicle(text,jsonb) from public,anon;
grant execute on function public.chronicle(text,jsonb) to authenticated;

create function public.session_development(p_session uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'character',d.character_id,
    'label',d.label,'before',d.before_sheet-'creation','after',d.after_sheet-'creation','at',d.recorded,
    'reverses',d.reverses, 'current',exists(select 1 from public.characters c
      where c.id=d.character_id and c.owner_id=s.owner_id and c.data=d.after_sheet),
    'corrected',exists(select from circle.development x where x.reverses=d.id))
    order by d.recorded desc),'[]'::jsonb)
  from circle.development d join circle.sessions s on s.id=d.session_id where s.owner_id=auth.uid() and s.id=p_session;
$$;
revoke all on function public.session_development(uuid) from public,anon;
grant execute on function public.session_development(uuid) to authenticated;
revoke all on all functions in schema circle from public,anon,authenticated;
