-- Step two of the December 2026 simplification: drops the tables and functions of the features removed
-- by 20261223090000_simple_table.sql. NOT a migration on purpose. Before turning it into one:
--   1. the simplified site has been live for a while (the old one still called these functions);
--   2. the counts below have been read on production, and nothing in them needs saving.
-- Campaign titles, their games, recaps and private notes were already copied to public.campaigns/games.
--
-- What stays in the `circle` schema, still used: manuscripts, editions, game_editions (writing desk and
-- the version a game started with), and the helpers of points and links (lock_points, set_points, stats,
-- read_link, can_create, improvements, companion_sheet_int…).

-- 1. Read first.
select 'sessions' as what, count(*) from circle.sessions
union all select 'seats', count(*) from circle.seats
union all select 'messages sent in a session', count(*) from circle.cards
union all select 'player notebooks', count(*) from circle.journals
union all select 'board items', count(*) from circle.board
union all select 'campaign threads', count(*) from circle.threads
union all select 'group members', count(*) from circle.members
union all select 'reviewed sheet changes', count(*) from circle.development
union all select 'date polls', count(*) from circle.meetings
union all select 'offline notes', count(*) from circle.field_notes
union all select 'catalogue submissions', count(*) from circle.distributions
union all select 'discord bindings', count(*) from circle.channels;

-- 2. Then write the drops as a migration, on a copy of production first. `drop table … cascade` also
-- removes the triggers; the functions that name these tables have to be dropped by hand.
