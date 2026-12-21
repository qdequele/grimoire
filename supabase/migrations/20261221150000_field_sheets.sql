-- Only the eight numeric characteristics are required for a printable
-- sheet. The profile, character creation draft and private history stay out.
create or replace function circle.field_status(g public.games) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  kit jsonb;
begin
  select jsonb_build_object(
    'scene',g.state->>'scene','edition',e.pack_revision,'pinned',e.game_id is not null,
    'notes',coalesce((select draft->'notes' from public.keeper_preparations where game_id=g.id),'{}'::jsonb),
    'memo',(select checkpoint->>'memo' from circle.sessions where game_id=g.id and ended_at is not null order by ended_at desc limit 1),
    'party',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'occupation',c.data->>'occupation',
        'characteristics',(select jsonb_object_agg(k,v) from jsonb_each(
          case when jsonb_typeof(c.data->'characteristics')='object' then c.data->'characteristics' else '{}' end
        ) as stat(k,v) where k in ('STR','CON','SIZ','DEX','APP','INT','POW','EDU') and jsonb_typeof(v)='number'),
        'skills',c.data->'skills','improved',circle.improvements(c.data),'continuity',c.data->'continuity',
        'points',circle.stats(g.id,c.id)) order by c.id)
        from public.characters c where c.id in (select public.companion_party(g.id)) and c.owner_id=g.owner_id),'[]'::jsonb),
    'shared',coalesce((select jsonb_agg(jsonb_build_object('title',c.title,'body',c.body) order by c.sent_at)
      from circle.cards c where c.session_id=(select id from circle.sessions where game_id=g.id order by created_at desc limit 1)
        and c.recipient is null and not c.removed),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'body',n.body,'at',n.recorded)
        order by n.position) from circle.field_notes n where n.game_id=g.id),'[]'::jsonb)
  ) into kit from (select 1) base left join circle.game_editions e on e.game_id=g.id;
  return kit||jsonb_build_object('version',encode(extensions.digest(kit::text||g.state::text||
    coalesce((select content::text from circle.game_editions where game_id=g.id),''),'sha256'),'hex'));
end $$;
