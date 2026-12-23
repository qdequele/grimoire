import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { characterKeys, useCharacters, type CharacterRow } from '@/characters/api'
import { photoOr } from '@/characters/photo'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { Json } from '@/lib/database.types'
import { supabase, type Tables } from '@/lib/supabase'
import { addMissingMembers, applyPoints, partyIds, pointsFromState, type PointsRow } from '@/play/companion'
import type { StoryForEngine } from '@/play/legacy/adapter'
import { engineGlobals, freshState, toLegacyCharacter, withAccountProgress } from '@/play/engineData'
import type { EngineApi, LegacyState, NotebookEntry } from '@/play/host'
import { sample } from '@/play/narrator'
import { chooseGameCopy, gameWriter, type SaveNotice } from './saves'
import { gameKeys, useGame, type GameRow, type GameState } from './api'
import { linkKeys } from './links'
import { GameGuide } from './GameGuide'
import { bindChecks, presetOf } from './authored'
import { inboxKeys } from './inbox'
import { TableLinksDialog, type TableMember, type TableOpening } from './TableLinksDialog'
import { ScreenControl, screenStory } from './screen'
import { ScreenDialog } from './ScreenDialog'
import { engineQueue, gameView, inOrder } from './live'
import { progressKey, progressWriter } from './progress'
import { keeperPatch, mergeRow, POINT_FIELDS, type PointField, type PointsWithChecks } from './points'
import { keeperRoll, rollFeed } from './rolls'
import { showRollToast } from './RollToast'
import { rollJournal } from '@/companion/rolls'
import { readStory } from '@/preparation/story'
import { parseScreen } from '@/screen/state'
import { useT } from '@/i18n/t'
import { CharacterSheetDialog } from '@/characters/CharacterSheetDialog'
import { fetchItems, itemKeys } from '@/items/api'
import { storyCards, storyDocuments, toEngineItem } from '@/items/engine'
import type { StoryItemChoice } from '@/items/GiveItemDialog'
import type { HeldItem } from '@/items/item'
import { CharacterItemsDialog, GiveStoryItemDialog } from './ItemDialogs'
import { PLACE_LABEL, PRESET_LABEL, TIME_LABEL } from '@/screen/ambiance'

const SAVE_DELAY = 800
/** How often to look for the engine API in the iframe until its script has run. */
const ENGINE_POLL = 100
const localKey = (gameId: string) => `grimoire-game-${gameId}`

function browserCopy(gameId: string): LegacyState | undefined {
  try {
    const raw = localStorage.getItem(localKey(gameId))
    return raw ? JSON.parse(raw) as LegacyState : undefined
  } catch {
    return undefined
  }
}

type Tracked = ReturnType<typeof pointsFromState>
type PointsDbRow = Tables<'game_points'>

const toPointsRow = (r: PointsDbRow): PointsRow => ({
  characterId: r.character_id,
  pv: r.pv ?? 0,
  san: r.san ?? 0,
  chance: r.chance ?? 0,
  pm: r.pm ?? 0,
  checks: r.checks,
  source: r.source === 'phone' ? 'phone' : 'keeper',
  updatedAt: r.updated_at,
})

async function fetchNotes(characterIds: string[]): Promise<Record<string, NotebookEntry[]>> {
  const out: Record<string, NotebookEntry[]> = Object.fromEntries(characterIds.map((id) => [id, []]))
  if (!characterIds.length) return out
  const { data, error } = await supabase
    .from('character_notes')
    .select('id, character_id, body, created_at')
    .in('character_id', characterIds)
    .order('created_at', { ascending: false })
  if (error) throw error
  for (const n of data) (out[n.character_id] ??= []).push({ id: n.id, body: n.body, createdAt: n.created_at })
  return out
}

/** What the live channel needs from the running game (set once the game has started). */
/**
 * Broadcasts on the game's topic are public (any link holder can send one): they are only hints.
 * Each one makes the game screen read the database under the keeper's own access rules.
 */
interface Live {
  /** Runs `fn` with the engine API, now or as soon as the engine has started. */
  withEngine: (fn: (e: EngineApi) => void) => void
  /** Re-read this investigator's game_points row. */
  onPoints: (characterId: string) => void
  onNotes: (characterId: string) => void
  /** Re-read this investigator's photo (`photo` hint). */
  onPhoto: (characterId: string) => void
  /** Re-read this investigator's item cards (`items` hint). */
  onItems: (characterId: string) => void
  /** After (re)subscribing, or a `member` hint: catch up on what happened while not listening. */
  catchUp: () => void
}

/**
 * The game screen: the legacy engine, full screen, in its own page (play.html), fed with this
 * game's story, investigators and saved state. Every change is saved to the account; players'
 * phones change points, write notebooks and join the party live (player companion).
 */
export function GamePage() {
  const t = useT()
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const game = useGame(id)
  const characters = useCharacters()
  const [notice, setNotice] = useState<SaveNotice>()
  const [ready, setReady] = useState(false)
  const [table, setTable] = useState<TableOpening | null>(null)
  const [members, setMembers] = useState<TableMember[]>([])
  const [screenOpen, setScreenOpen] = useState(false)
  const [screen, setScreen] = useState<ScreenControl | null>(null)
  // An account investigator's sheet, opened from their name on the game screen.
  const [sheetOf, setSheetOf] = useState<string | null>(null)
  // An account investigator's item cards (the items button on their card), and a story item being given.
  const [itemsOf, setItemsOf] = useState<string | null>(null)
  const [giving, setGiving] = useState<string | null>(null)
  // The current translation, for the host functions (the game doesn't restart when the language changes).
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])
  const iframe = useRef<HTMLIFrameElement>(null)
  const [gameDocument, setGameDocument] = useState<Document | null>(null)
  const live = useRef<Live | null>(null)
  // Investigators' names for the roll toasts (phones can add investigators during the game).
  const names = useRef(new Map<string, { name: string; photo: string | null }>())
  useEffect(() => {
    names.current = new Map((characters.data ?? []).map((c) => [c.id, { name: c.data.name, photo: c.photo }]))
  }, [characters.data])

  // Start once, from fresh data: a cached game could miss investigators who joined from a phone.
  // Later refetches (window focus, a revoked link) don't restart the game: the data it started from is kept.
  const [start, setStart] = useState<{ game: GameRow; characters: CharacterRow[] } | null>(null)
  if (!start && game.data?.story && characters.data && !game.isFetching && !characters.isFetching) {
    setStart({ game: game.data, characters: characters.data })
  }
  // The story's items, ready to give (the scene's items row, and "Donner un objet").
  const storyItems = useMemo<StoryItemChoice[]>(() => {
    const story = start?.game.story
    if (!story) return []
    return [...storyCards((story.content as { items?: unknown }).items), ...storyDocuments(story.content)].map((x) => ({ ...x, storyId: story.id }))
  }, [start])
  const keeperStory = useMemo(() => readStory(start?.game.story?.content), [start])
  // The rolls the story writes in a scene get a button beside them: it opens the request, filled in.
  useEffect(() => {
    if (!gameDocument || !screen || !keeperStory) return
    return bindChecks(gameDocument, () => screen.currentScene, t, keeperStory, (entry) =>
      setTable({ tab: 'rolls', preset: presetOf(entry.roll) }))
  }, [gameDocument, screen, keeperStory, t])
  const storyItemsRef = useRef(storyItems)
  useEffect(() => {
    storyItemsRef.current = storyItems
  }, [storyItems])

  useEffect(() => {
    if (!start?.game.story) return
    const { game: g, characters: all } = start
    let disposed = false
    const story = start.game.story.content as unknown as StoryForEngine
    const storyId = story.meta.id
    const party: CharacterRow[] = g.state.party
      .map((p) => all.find((c) => c.id === p.characterId))
      .filter((c): c is CharacterRow => !!c)
    const accountIds = new Set(party.map((c) => c.id))
    // Ambiance screen: follows the engine's scene, the keeper pushes handouts from the dialog.
    const screenControl = new ScreenControl(g.id, screenStory(start.game.story), g.screen ? parseScreen(g.screen) : null,
      () => {
        const t = tRef.current
        toast.error(t('Impossible de conserver ce document pour les joueurs.'))
      })
    const sceneOf = (S: LegacyState) => ((S.scen ?? {}) as Record<string, { scene?: string } | undefined>)[storyId]?.scene
    const toMember = (c: CharacterRow): TableMember => ({ id: c.id, name: c.data.name, player: c.player?.name ?? undefined, photo: c.photo })

    // What game_points is known to hold (read from it, or sent to it), per account investigator.
    // Confirmed values, excluding optimistic writes, for three-way merges on reload.
    const baseline: Tracked = new Map()
    let lastWritten: Tracked = new Map()
    const pointWrites = new Map<string, Promise<void>>()
    // Keeper writes on their way, per investigator: a row read meanwhile is older for these fields.
    const sending = new Map<string, PointField[]>()
    // updated_at (the server's) of the newest row handled per investigator: an older read is dropped.
    const seen = new Map<string, string>()
    // The engine's state at its last save (or load): where its current values are read.
    let latest: LegacyState | null = null
    let notebooks: Record<string, NotebookEntry[]> = {}
    // Account investigators' photos (the round heads), kept out of the engine's saved state.
    let photos: Record<string, string> = {}
    const setPhoto = (characterId: string, photo: string | null) => {
      const { [characterId]: _old, ...rest } = photos
      photos = photo ? { ...rest, [characterId]: photo } : rest
    }
    for (const c of party) setPhoto(c.id, photoOr(c.photo))
    // Account investigators' item cards, pushed to the engine (investigator cards, combat).
    const held = new Map<string, HeldItem[]>()
    const engineItems = () =>
      Object.fromEntries([...accountIds].map((cid) => {
        const data = party.find((c) => c.id === cid)?.data
        return [cid, (held.get(cid) ?? []).map((h) => toEngineItem(tRef.current, h, data))]
      }))

    // The engine API appears in the iframe once its script has run: calls wait until then.
    const calls = engineQueue<EngineApi>(
      () => iframe.current?.contentWindow?.GRIMOIRE_ENGINE,
      ENGINE_POLL,
      (error) => console.error('Live update failed', error),
    )
    const withEngine = calls.run

    let timer: ReturnType<typeof setTimeout> | undefined
    let pending: LegacyState | null = null
    // Last progression written per investigator, to only write what changed.
    const written = new Map(party.map((c) => [c.id, progressKey(c.data.progress)]))
    const writeProgress = progressWriter(written, async (id, value) => {
      const { error } = await supabase.rpc('save_play_progress', {
        p_game: g.id, p_character: id, p_progress: JSON.parse(value), p_before: JSON.parse(written.get(id) ?? 'null'),
      })
      if (error) throw error
      void qc.invalidateQueries({ queryKey: characterKeys.all, refetchType: 'none' })
    }, (error) => {
      console.error('Progress save failed', error)
      const t = tRef.current
      toast.error(t('Impossible de sauvegarder la progression.'))
    })
    const saveProgress = (legacy: LegacyState) => {
      const prog = (legacy.prog ?? {}) as Record<string, Record<string, unknown>>
      for (const c of party) {
        const { player: _p, owner: _o, ...progress } = prog[c.id] ?? {}
        writeProgress(c.id, progressKey(progress))
      }
    }
    /** Account investigators' points in this state (in-game investigators have no game_points row). */
    const accountPoints = (legacy: LegacyState): Tracked => {
      const ids = new Set(partyIds(legacy, storyId, accountIds))
      return new Map([...pointsFromState(legacy, storyId)].filter(([cid]) => ids.has(cid)))
    }
    // Each absolute edit is relative to the fields the Keeper actually saw.
    // Serialize writes per investigator, including a burst of repeated taps.
    const sendPoints = (cid: string, patch: NonNullable<ReturnType<typeof keeperPatch>>, before: PointsWithChecks) => {
      const fields = POINT_FIELDS.filter((f) => patch[f] !== undefined)
      sending.set(cid, [...(sending.get(cid) ?? []), ...fields])
      const previous = pointWrites.get(cid) ?? Promise.resolve()
      const next = previous.then(async () => {
        const t = tRef.current
        const { error } = await supabase.rpc('save_keeper_points', {
          p_game: g.id, p_character: cid, p_before: { ...before }, p_patch: patch,
        })
        const left = [...(sending.get(cid) ?? [])]
        for (const f of fields) left.splice(left.indexOf(f), 1)
        sending.set(cid, left)
        if (error?.message === 'points_changed') {
          // Keep the optimistic value as the comparison base until readPoints
          // applies the winning row and records the correction in the journal.
          if (!disposed) {
            toast.error(t('Les points ont changé. Vérifie les valeurs avant de recommencer.'))
            readPoints(cid)
          }
          return
        }
        if (error) {
          console.error('Points save failed', error)
          if (!disposed) toast.error(t('Impossible de sauvegarder les points.'))
          // Retry unconfirmed fields at the next save, even after a burst.
          const held = lastWritten.get(cid)
          const base = baseline.get(cid) ?? before
          if (held) {
            for (const f of fields) if (held[f] === patch[f]) held[f] = base[f]
            if (patch.checks && held.checks.join('\n') === patch.checks.join('\n')) held.checks = base.checks
          }
          return
        }
        baseline.set(cid, { ...(baseline.get(cid) ?? before), ...patch })
        if (!disposed) readPoints(cid)
      })
      pointWrites.set(cid, next)
    }
    const savePoints = (legacy: LegacyState) => {
      const now = accountPoints(legacy)
      for (const [cid, v] of now) {
        const before = lastWritten.get(cid)
        const patch = keeperPatch(v, before)
        if (before && patch) sendPoints(cid, patch, before)
        else if (!before) baseline.set(cid, v)
      }
      lastWritten = now
    }
    const writerId = crypto.randomUUID()
    const keepLocal = (legacy: LegacyState, playRevision: number) => {
      try {
        localStorage.setItem(localKey(g.id), JSON.stringify({ ...legacy, playRevision, writerId }))
      } catch {
        /* storage full or blocked: the account copy still goes through */
      }
    }
    const writer = gameWriter({
      revision: g.state.playRevision ?? 0,
      save: async ({ state, removed }, playRevision, op) => {
        const { data } = await supabase.rpc('save_game_state', {
          p_game: g.id, p_state: { ...state, playRevision } as unknown as Json, p_removed: removed, p_op: op,
        }).throwOnError()
        return data
      },
      confirmed: (revision) => {
        // A newer change may have arrived while waiting for the server.
        // Never retag another browser tab's snapshot with our acknowledgement.
        if (latest && browserCopy(g.id)?.writerId === writerId) keepLocal(latest, revision)
        if (!disposed) setNotice(undefined)
        void qc.invalidateQueries({ queryKey: gameKeys.one(g.id), refetchType: 'none' })
        void qc.invalidateQueries({ queryKey: [...gameKeys.all, 'mine'] })
      },
      failed: (local, retry) => {
        if (disposed) return
        // The Keeper may have moved again while this request was in flight.
        local = (latest && sceneOf(latest)) || local
        setNotice({ local, retry })
        if (!retry) void supabase.from('games').select('state').eq('id', g.id).single().then(({ data }) => {
          if (!disposed && data) setNotice({ local, remote: (data.state as unknown as GameState).scene })
        })
      },
    })
    const flush = () => {
      if (!pending || writer.conflicted()) return
      const legacy = pending
      pending = null
      saveProgress(legacy)
      savePoints(legacy)
      const scen = (legacy.scen as Record<string, { scene?: string; done?: Record<string, boolean> }>)[storyId] ?? {}
      const inEngine = partyIds(legacy, storyId, accountIds)
      const state: GameState = {
        ...g.state,
        scene: scen.scene ?? g.state.scene,
        done: Object.entries(scen.done ?? {}).filter(([, v]) => v).map(([k]) => k),
        party: inEngine.map((characterId) => ({ characterId })),
        legacy,
      }
      // The database keeps investigators who joined from a phone since (not yet in the engine);
      // only the ones the keeper removed in the engine leave the party.
      const removed = [...accountIds].filter((cid) => !inEngine.includes(cid))
      writer.enqueue({ state, removed })
    }

    /**
     * A game_points row (a phone's change, another keeper tab's, or our own write coming back) into
     * the engine, field by field (mergeRow): the engine takes what changed in the table and keeps its
     * own value elsewhere, which may be a keeper change still waiting for the next save. What the
     * table holds is recorded, so that save sends the keeper's change and doesn't send the row back.
     */
    const applyRow = (e: EngineApi, r: PointsRow) => {
      const cid = r.characterId
      const before = seen.get(cid)
      if (before && Date.parse(r.updatedAt) < Date.parse(before)) return
      seen.set(cid, r.updatedAt)
      const last = lastWritten.get(cid)
      const current = latest ? pointsFromState(latest, storyId).get(cid) : undefined
      const pendingFields = new Set(sending.get(cid))
      const confirmed = { ...r }
      const base = baseline.get(cid)
      if (base) for (const field of pendingFields) confirmed[field] = base[field]
      baseline.set(cid, confirmed)
      const merged = mergeRow(r, last, current, pendingFields)
      lastWritten.set(cid, { ...merged.table, checks: last?.checks ?? r.checks })
      if (merged.changed) e.setPoints(cid, merged.engine)
    }
    const newer = (a: PointsRow | undefined, b: PointsRow | undefined) =>
      !a ? b : !b ? a : Date.parse(b.updatedAt) > Date.parse(a.updatedAt) ? b : a
    // Points for an investigator still joining: kept until the engine has them.
    const early = new Map<string, PointsRow>()
    const onPointsRow = (r: PointsRow) => {
      withEngine((e) => {
        if (accountIds.has(r.characterId)) applyRow(e, r)
        else if (joining.has(r.characterId)) early.set(r.characterId, newer(early.get(r.characterId), r)!)
      })
    }
    const refreshNotes = (characterId: string) => {
      fetchNotes([characterId])
        .then((n) => {
          if (disposed) return
          notebooks = { ...notebooks, ...n }
          withEngine((e) => e.setNotebooks(notebooks))
        })
        .catch((error) => console.error('Notebook load failed', error))
    }
    // Investigators joining (or joined): accountIds only gets them once the engine has them,
    // so a save in between doesn't count them as removed.
    const joining = new Set<string>()
    const addMember = async (characterId: string) => {
      if (accountIds.has(characterId) || joining.has(characterId)) return
      joining.add(characterId)
      try {
        const [c, p] = await Promise.all([
          supabase.from('characters').select('*, player:players(id, name)').eq('id', characterId).single(),
          supabase.from('game_points').select('*').eq('game_id', g.id).eq('character_id', characterId).maybeSingle(),
        ])
        if (c.error) throw c.error
        if (disposed) return
        const row = c.data as unknown as CharacterRow
        setMembers((m) => [...m, toMember(row)])
        setPhoto(row.id, photoOr(row.photo))
        withEngine((e) => {
          if (accountIds.has(row.id)) return
          const legacy = toLegacyCharacter(row.id, row.data)
          party.push(row)
          accountIds.add(row.id)
          written.set(row.id, progressKey(row.data.progress))
          e.addMember(legacy, row.player?.name ?? '', row.data.progress)
          e.setPhotos(photos)
          const r = newer(p.data ? toPointsRow(p.data) : undefined, early.get(row.id))
          early.delete(row.id)
          if (r) applyRow(e, r)
        })
        refreshNotes(characterId)
        readItems([characterId])
      } catch (error) {
        joining.delete(characterId)
        console.error('New investigator load failed', error)
      }
    }
    // One read at a time per investigator, so rows are handled in the order they were read.
    const pointsReads = new Map<string, Promise<void>>()
    const readPhoto = (characterId: string) => {
      void supabase.from('characters').select('photo').eq('id', characterId).single().then(({ data, error }) => {
        if (error) return console.error('Photo load failed', error)
        if (disposed) return
        const photo = photoOr(data.photo)
        setPhoto(characterId, photo)
        setMembers((m) => m.map((x) => (x.id === characterId ? { ...x, photo } : x)))
        withEngine((e) => e.setPhotos(photos))
        void qc.invalidateQueries({ queryKey: characterKeys.all })
      })
    }
    // One read at a time, in the order of the hints: a slow early answer can't replace a later one
    // (three shots in a row are three hints, and the last count must win).
    const itemReads = inOrder((error) => console.error('Items load failed', error))
    const readItems = (ids: string[]) => {
      itemReads(async () => {
        const list = await fetchItems(ids)
        if (disposed) return
        for (const cid of ids) held.set(cid, list.filter((h) => h.characterId === cid))
        withEngine((e) => e.setItems(engineItems()))
      })
    }
    const readPoints = (characterId: string) => {
      const next = (pointsReads.get(characterId) ?? Promise.resolve()).then(async () => {
        const { data, error } = await supabase
          .from('game_points').select('*').eq('game_id', g.id).eq('character_id', characterId).maybeSingle()
        if (error) throw error
        if (!disposed && data) onPointsRow(toPointsRow(data))
      }).catch((error) => console.error('Points load failed', error))
      pointsReads.set(characterId, next)
    }
    const catchUp = async () => {
      const [gs, ps] = await Promise.all([
        supabase.from('games').select('state').eq('id', g.id).single(),
        supabase.from('game_points').select('*').eq('game_id', g.id),
      ])
      if (disposed) return
      const ids = ((gs.data?.state as unknown as GameState | undefined)?.party ?? []).map((m) => m.characterId)
      for (const cid of ids) if (!accountIds.has(cid)) void addMember(cid)
      // Every row, whoever wrote last (a keeper write to one field leaves a phone's other fields in
      // the row): applying a row twice changes nothing.
      for (const r of (ps.data ?? []).map(toPointsRow)) if (accountIds.has(r.characterId)) onPointsRow(r)
    }

    const onHide = () => {
      clearTimeout(timer)
      flush()
    }

    void (async () => {
      const ids = party.map((c) => c.id)
      const [points, notes] = await Promise.all([
        supabase.from('game_points').select('*').eq('game_id', g.id),
        fetchNotes(ids).catch((error) => {
          console.error('Notebook load failed', error)
          return {}
        }),
      ])
      if (disposed) return
      if (points.error) console.error('Points load failed', points.error)
      const rows = (points.data ?? []).map(toPointsRow)
      for (const r of rows) {
        seen.set(r.characterId, r.updatedAt)
      }
      // Phone rows written after the keeper's last account save are newer than the saved state.
      // Both times are the server's (save_game_state stamps serverSavedAt).
      const since = Number(g.state.serverSavedAt) || Date.parse(g.updated_at) || 0
      notebooks = notes
      withEngine((e) => e.setNotebooks(notebooks))
      withEngine((e) => e.setPhotos(photos))
      readItems(ids)

      window.__grimoirePlay = {
        data: engineGlobals(story),
        loadState: (f) => {
          const list = party.map((c) => ({ id: c.id, data: c.data, player: c.player?.name }))
          const saved = chooseGameCopy(g.state, browserCopy(g.id))
          // An unconfirmed change survives reopening when the account still has its baseline.
          const bases = saved?.progressBase as Record<string, string> | undefined
          const toRefresh = list.filter((c) => bases?.[c.id] !== written.get(c.id))
          let S = saved ? withAccountProgress(saved, toRefresh) : freshState(f, {
            storyId, party: list, scene: g.state.scene, done: g.state.done,
          })
          S = addMissingMembers(S, f, storyId, list)
          S = applyPoints(S, storyId, rows, saved ? since : 0)
          // What game_points holds, so keeper changes that never reached it (tab closed before the
          // write) go out with the first save. Investigators without a row: the state, nothing to send.
          const db = new Map(rows.map((r) => [r.characterId, r]))
          lastWritten = new Map([...accountPoints(S)].map(([cid, v]) => {
            const r = db.get(cid)
            baseline.set(cid, r ?? v)
            return [cid, r ? { pv: r.pv, san: r.san, chance: r.chance, pm: r.pm, checks: [...r.checks] } : v]
          }))
          screenControl.sceneChanged(sceneOf(S))
          latest = S
          return S
        },
        save: (s) => {
          // Never overwrite another tab's newer browser copy after a conflict.
        if (writer.conflicted()) return
        const copy = JSON.parse(JSON.stringify(s)) as LegacyState
          copy.pointsBase = Object.fromEntries(baseline)
          copy.progressBase = Object.fromEntries(written)
          keepLocal(copy, writer.revision())
          pending = copy
          latest = copy
          screenControl.sceneChanged(sceneOf(copy))
          clearTimeout(timer)
          timer = setTimeout(flush, SAVE_DELAY)
        },
        quit: () => {
          clearTimeout(timer)
          flush()
          navigate('/')
        },
        openTable: () => setTable({ tab: 'links' }),
        openScreen: () => setScreenOpen(true),
        screenPreview: async (sceneId) => {
          const p = await screenControl.preview(sceneId)
          if (!p) return null
          // The language of now, not of when the game started. Named t: the i18n test reads t calls.
          const t = tRef.current
          const what = [p.scene.image ? t('Image de la scène') : p.scene.place && t(PLACE_LABEL[p.scene.place]), t(PRESET_LABEL[p.scene.preset]), p.scene.time && t(TIME_LABEL[p.scene.time])]
          return { src: p.src, label: t('Écran : {what}', { what: what.filter(Boolean).join(' · ') }) }
        },
        handoutImage: (handoutId) => screenControl.handoutImage(handoutId),
        showHandout: (handoutId) => screenControl.showHandout(handoutId),
        openSheet: (characterId) => {
          if (!names.current.has(characterId)) return false
          setSheetOf(characterId)
          return true
        },
        openItems: (characterId) => {
          if (!accountIds.has(characterId)) return false
          setItemsOf(characterId)
          return true
        },
        useItem: (itemId, delta) => {
          void supabase.rpc('use_item', { p_item: itemId, p_delta: delta }).then(({ error }) => error && console.error('Item use failed', error))
        },
        giveItem: (storyItemId) => {
          if (!storyItemsRef.current.some((x) => x.itemId === storyItemId)) {
            // Listed in the scene but not a card Grimoire can make (the story's item is incomplete):
            // say so rather than doing nothing. Named t: the i18n test reads t calls.
            const t = tRef.current
            toast.error(t('Cet objet de l’histoire ne peut pas être donné : sa fiche est incomplète.'))
            return false
          }
          setGiving(storyItemId)
          return true
        },
        rolled: (characterId, roll) => {
          if (!accountIds.has(characterId)) return
          const row = keeperRoll(g.id, g.owner_id, characterId, roll)
          if (row) void supabase.from('game_rolls').insert(row).then(({ error }) => error && console.error('Roll not shown to the table', error))
        },
        sample,
      }
      live.current = {
        withEngine,
        onPoints: readPoints,
        onNotes: (cid) => accountIds.has(cid) && refreshNotes(cid),
        onPhoto: (cid) => accountIds.has(cid) && readPhoto(cid),
        onItems: (cid) => {
          if (!accountIds.has(cid)) return
          readItems([cid])
          void qc.invalidateQueries({ queryKey: itemKeys.character(cid) })
        },
        catchUp: () => void catchUp().catch((error) => console.error('Catch-up failed', error)),
      }
      setMembers(party.map(toMember))
      setScreen(screenControl)
      window.addEventListener('pagehide', onHide)
      window.addEventListener('online', writer.retry)
      setReady(true)
    })()

    return () => {
      disposed = true
      calls.stop()
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('online', writer.retry)
      onHide()
      live.current = null
      screenControl.dispose()
      setScreen(null)
      delete window.__grimoirePlay
      setReady(false)
    }
  }, [start, navigate, qc])

  // Live changes from the players' phones. The channel changes when a link is revoked (`rotate`:
  // refetch the game, the new channel resubscribes). Payloads are hints: see Live.
  const channel = game.data?.channel
  useEffect(() => {
    if (!ready || !channel || !id) return
    const characterIdOf = (payload: unknown) => {
      const cid = (payload as Record<string, unknown> | null)?.characterId
      return typeof cid === 'string' ? cid : null
    }
    // Players' dice rolls: a toast at the top of the game screen, and a line in the engine's Journal.
    const rolls = rollFeed(id, (roll) => {
      const known = names.current.get(roll.characterId)
      if (!known) void qc.invalidateQueries({ queryKey: characterKeys.all })
      const name = known?.name ?? t('Un investigateur')
      showRollToast(t, roll, name, known?.photo)
      const line = rollJournal(t, roll, name)
      live.current?.withEngine((e) => e.logRoll(line.text, line.kind))
    })
    const ch = supabase
      .channel(`companion:${channel}`)
      .on('broadcast', { event: 'points' }, ({ payload }) => {
        const cid = characterIdOf(payload)
        if (cid) live.current?.onPoints(cid)
      })
      .on('broadcast', { event: 'notes' }, ({ payload }) => {
        const cid = characterIdOf(payload)
        if (cid) live.current?.onNotes(cid)
      })
      .on('broadcast', { event: 'photo' }, ({ payload }) => {
        const cid = characterIdOf(payload)
        if (cid) live.current?.onPhoto(cid)
      })
      .on('broadcast', { event: 'items' }, ({ payload }) => {
        const cid = characterIdOf(payload)
        if (cid) live.current?.onItems(cid)
      })
      // Only investigators listed in the game's party in the database join (catchUp reads it).
      .on('broadcast', { event: 'member' }, () => {
        live.current?.catchUp()
        void qc.invalidateQueries({ queryKey: linkKeys.game(id) })
      })
      // A message was read, a roll asked for was made.
      .on('broadcast', { event: 'inbox' }, () => void qc.invalidateQueries({ queryKey: inboxKeys.game(id) }))
      .on('broadcast', { event: 'rotate' }, () => {
        void qc.invalidateQueries({ queryKey: linkKeys.game(id) })
        void qc.invalidateQueries({ queryKey: gameKeys.one(id) })
      })
      .on('broadcast', { event: 'roll' }, () => rolls())
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return
        live.current?.catchUp()
        rolls()
      })
    return () => {
      void supabase.removeChannel(ch)
    }
  }, [ready, channel, id, qc, t])

  // A running game stays on screen whatever a background refetch of the game answers (gameView).
  const view = gameView({ error: !!game.error, noStory: !!game.data && !game.data.story, started: !!start, ready })
  if (view === 'missing') {
    return (
      <Alert variant="destructive" className="m-8 w-auto">
        <AlertDescription>{t('Partie introuvable.')}</AlertDescription>
      </Alert>
    )
  }
  if (view === 'no-story') {
    return (
      <Alert variant="destructive" className="m-8 w-auto">
        <AlertDescription>{t("L'histoire de cette partie n'est plus disponible.")}</AlertDescription>
      </Alert>
    )
  }
  if (view === 'loading' || !id) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Spinner />
      </div>
    )
  }
  const sceneName = (scene: string) =>
    start?.game.story?.content.acts.flatMap((act) => act.scenes).find((s) => s.id === scene)?.title || scene
  return (
    <>
      <div className="fixed inset-0 flex h-svh flex-col">
        <iframe ref={iframe} src="/play.html" title={t('Partie')} className="min-h-0 w-full flex-1 border-0"
          onLoad={(event) => setGameDocument(event.currentTarget.contentDocument)} />
        {notice && (
          <div role="alert" className="max-h-[40svh] shrink-0 overflow-y-auto border-t border-gold bg-background">
            <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 p-3">
              {notice.retry ? (
                <>
                  <span>{t('Sauvegarde impossible. Tes modifications sont encore visibles ici.')}</span>
                  <Button onClick={notice.retry}>{t('Réessayer')}</Button>
                </>
              ) : (
                <>
                  <span>{t('La partie a changé ailleurs. Les sauvegardes sont suspendues.')}</span>
                  <p className="w-full break-words">{t('Ici · {local} / Compte · {remote}', {
                    local: sceneName(notice.local), remote: notice.remote ? sceneName(notice.remote) : '…',
                  })}</p>
                  <Button onClick={() => window.location.reload()}>{t('Charger la version distante')}</Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {gameDocument && screen && start?.game.story && (
        <GameGuide frame={gameDocument} control={screen} gameId={id} content={start.game.story.content}
          party={members} items={storyItems} showSheet={setSheetOf} />
      )}
      <TableLinksDialog gameId={id} party={members} story={keeperStory} opening={table} onOpenChange={setTable} />
      <CharacterSheetDialog characterId={sheetOf} storyItems={storyItems} onOpenChange={(open) => !open && setSheetOf(null)} />
      <CharacterItemsDialog member={members.find((m) => m.id === itemsOf) ?? null} storyItems={storyItems} onOpenChange={(open) => !open && setItemsOf(null)} />
      <GiveStoryItemDialog item={storyItems.find((x) => x.itemId === giving) ?? null} party={members} onOpenChange={(open) => !open && setGiving(null)} />
      {screen && start?.game.story && (
        <ScreenDialog gameId={id} control={screen} story={screenStory(start.game.story)} open={screenOpen} onOpenChange={setScreenOpen} />
      )}
    </>
  )
}
