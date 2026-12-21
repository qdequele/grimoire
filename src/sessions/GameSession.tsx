import { useEffect, useMemo, useState } from 'react'
import { Link, useBeforeUnload, useBlocker } from 'react-router'
import { createPortal } from 'react-dom'
import { UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import type { GameRow } from '@/games/api'
import type { ScreenControl } from '@/games/screen'
import { Points } from './Points'
import { readStory, type KeeperStory } from '@/preparation/story'
import { usePreparation } from '@/preparation/api'
import { useSession, type Room } from './api'
import { ClockBar, Notice, Section, Tabs } from './Common'
import { Lobby, OpenRoom } from './Lobby'
import type { AuthoredRoll } from '@/play/legacy/adapter'
import { bindChecks, describeCheck } from './authored'
import { Checks } from './Checks'
import { Discoveries } from './Discoveries'
import { Board } from './Board'
import { Director, Listener } from './Broadcast'
import { Cartography } from './Reveals'
import { Discord, discordEnabled } from './Discord'
import { Messages } from './Messages'

function Checkpoint({
  room,
  scene,
  story,
  memo,
  set,
}: {
  room: Room
  scene?: string
  story?: KeeperStory
  memo: string
  set: (memo: string) => void
}) {
  const t = useT()
  const [present, mark] = useState<string[]>([])
  const [confirm, ask] = useState<{ action: 'end' | 'finish'; closeKey?: string; scene?: string }>()
  const s = room.session
  const seats = s.seats?.filter((a) => a.status !== 'waiting') ?? []
  const all = story?.acts.flatMap((a) => a.scenes) ?? []
  const current = all.find((c) => c.id === scene)
  const pending = s.checks?.filter((c) => c.status === 'pending') ?? []
  const unfinished = all.filter((c) => !s.completed?.includes(c.id))
  const clues =
    story?.investigation?.clues.filter((c) => !s.discoveries?.[c.id] || s.discoveries[c.id] === 'hidden') ?? []
  const changed = confirm && (confirm.closeKey !== s.closeKey || confirm.scene !== scene)
  return (
    <Section title={t('Enregistrer une étape')}>
      <div className="space-y-2 font-serif text-lg">
        {current && <p className="font-heading text-2xl">{current.title}</p>}
        <p>{t('{n} places attribuées', { n: seats.length })}</p>
        {seats.map((a) => (
          <div
            key={a.id}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/20 pb-2"
          >
            <strong>{a.name}</strong>
            <Points initial={a.initial} stats={a.stats} />
            <label className="flex w-full items-center gap-2 text-sm">
              <input
                type="checkbox"
                disabled={!!confirm}
                checked={present.includes(a.id)}
                onChange={(e) =>
                  mark(e.target.checked ? [...present, a.id] : present.filter((id) => id !== a.id))
                }
              />
              {t('Confirmer la participation sur papier de {name}', { name: a.name })}
            </label>
          </div>
        ))}
        <p>{t('{n} messages remis', { n: s.cards?.length ?? 0 })}</p>
        <p>{t('{n} jets en attente seront annulés.', { n: pending.length })}</p>
        {pending.map((row) => (
          <p key={row.id} className="text-sm">
            {row.name} · {row.label}
          </p>
        ))}
        {!!unfinished.length && (
          <details>
            <summary className="cursor-pointer text-gold">
              {t('Scènes à terminer')} · {unfinished.length}
            </summary>
            <ul className="list-inside list-disc">
              {unfinished.map((c) => (
                <li key={c.id}>{c.title}</li>
              ))}
            </ul>
          </details>
        )}
        {!!clues.length && (
          <details>
            <summary className="cursor-pointer text-gold">
              {t('Indices à découvrir')} · {clues.length}
            </summary>
            <ul className="list-inside list-disc">
              {clues.map((c) => (
                <li key={c.id}>{c.text}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <label className="block">
        {t('Pistes à reprendre · notes privées')}
        <Textarea value={memo} disabled={room.busy} onChange={(e) => set(e.target.value)} maxLength={4000} />
      </label>
      {confirm ? (
        <>
          {changed && (
            <p role="alert">{t('La table a changé. Annule et vérifie le nouveau bilan avant de confirmer.')}</p>
          )}
          <p>
            {confirm.action === 'end'
              ? t('La prochaine séance reprendra cette enquête. Les joueurs devront confirmer leurs places.')
              : t('L’enquête quittera les parties en cours. Son historique sera conservé.')}
          </p>
          <Button
            disabled={room.busy || changed}
            onClick={async () => {
              const attended = seats.filter((a) => present.includes(a.id)).map((a) => a.id)
              if (await room.act(confirm.action, { memo, scene, closeKey: confirm.closeKey, attended }))
                set('')
            }}
          >
            {t('Confirmer la clôture')}
          </Button>
          <Button variant="ghost" onClick={() => ask(undefined)}>
            {t('Annuler')}
          </Button>
        </>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => ask({ action: 'end', closeKey: s.closeKey, scene })}>
            {t('Terminer la séance')}
          </Button>
          <Button variant="outline" onClick={() => ask({ action: 'finish', closeKey: s.closeKey, scene })}>
            {t('Conclure l’enquête')}
          </Button>
        </div>
      )}
    </Section>
  )
}

type Tab = 'discord' | 'leads' | 'board' | 'stage' | 'map' | 'lobby' | 'checks' | 'inbox' | 'close'

export function GameSession({
  frame,
  game,
  control,
  open,
  onOpen,
}: {
  frame: Document
  game: GameRow
  control: ScreenControl
  open: boolean
  onOpen: (open: boolean) => void
}) {
  const t = useT()
  const state = useSession({ game: game.id }, open)
  const { room, act, busy } = state
  const story = useMemo(() => readStory(game.story?.content) ?? undefined, [game.story])
  const prep = usePreparation('game_id', game.id)
  const s = room?.session
  const [tab, set] = useState<Tab>('lobby')
  const [preview, showCheck] = useState<AuthoredRoll>()
  useEffect(() => {
    if (!story) return
    return bindChecks(
      frame,
      () => control.currentScene,
      t,
      story,
      (entry) => {
        showCheck(entry)
        set('checks')
        onOpen(true)
      },
    )
  }, [frame, control, t, story, onOpen])
  // This component is scoped to one Keeper and game. Another tab can
  // close the evening while we type, so retain every unconfirmed draft
  // until its own confirmation or an explicit discard.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const pendingNotes = Object.entries(drafts)
  const dirty = pendingNotes.length > 0
  function edit(session: string, text: string) {
    setDrafts((old) => {
      const next = { ...old }
      if (text) next[session] = text
      else delete next[session]
      return next
    })
  }
  const blocker = useBlocker(dirty)
  useBeforeUnload((event) => {
    if (dirty) event.preventDefault()
  })
  const target = frame.querySelector('#qa .qa-tools')
  const waiting = s?.seats?.filter((a) => a.status === 'waiting').length ?? 0
  const pending = s?.checks?.filter((r) => r.status === 'pending').length ?? 0
  const closed = s?.phase === 'ended' || s?.phase === 'finished'
  const label = t('Séance')
  return (
    <>
      {target &&
        createPortal(
          <button
            type="button"
            className="btn ico"
            id="qaSession"
            onClick={() => onOpen(true)}
            aria-label={label}
            aria-haspopup="dialog"
            title={label}
          >
            <UsersRound aria-hidden="true" /> {s?.phase === 'paused' ? t('Pause') : label}
            {waiting ? ` (${waiting})` : ''}
          </button>,
          target,
        )}
      {s?.phase === 'paused' && !open && (
        <Button className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2" onClick={() => onOpen(true)}>
          {t('Pause pour la table')}
        </Button>
      )}
      <Dialog open={open} onOpenChange={onOpen}>
        <DialogContent className="flex max-h-[92svh] flex-col gap-4 overflow-y-auto p-5 sm:max-w-4xl sm:p-8">
          <header className="space-y-1 pr-6">
            <DialogDescription className="eyebrow">
              {label} · {t('Réservé au gardien')}
            </DialogDescription>
            <DialogTitle className="font-heading text-3xl">{story?.meta.title ?? label}</DialogTitle>
          </header>
          <div className="flex flex-wrap gap-4 text-sm text-gold underline underline-offset-4">
            <Link to={'/kit/' + game.id} target="_blank" rel="noreferrer">
              {t('Télécharger pour ce soir')} ↗
            </Link>
          </div>
          {preview && story && tab === 'checks' && (
            <section className="space-y-2 border border-gold/40 p-3">
              <strong>{describeCheck(t, preview.roll, story)}</strong>
              <p>
                {t(
                  'Vérifie les seuils et les destinataires avant l’envoi. Tu peux aussi jouer avec des dés physiques.',
                )}
              </p>
              <Button variant="ghost" size="sm" onClick={() => showCheck(undefined)}>
                {t('Annuler')}
              </Button>
            </section>
          )}
          <Notice {...state} />
          {pendingNotes.map(([id, text]) => (
            <div key={id} className="space-y-2 border border-gold/40 p-3 text-sm">
              <p role="status">
                {t('Pistes à reprendre · notes privées')} · {t('Modifications non enregistrées')}
              </p>
              {(closed || id !== s?.id) && (
                <Textarea readOnly aria-label={t('Brouillon')} value={text} />
              )}
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => edit(id, '')}>
                {t('Supprimer le brouillon')}
              </Button>
            </div>
          ))}
          {state.loading ? (
            <p>{t('Ouverture de la séance…')}</p>
          ) : !room || !s ? (
            !state.stale && (
              <OpenRoom act={act} busy={busy} story={story} hours={prep.data?.draft.settings.hours} />
            )
          ) : (
            <>
              <ClockBar key={s?.id} {...room} />
              {!closed && s.stage && <Listener view={s} />}
              {closed ? (
                <Section title={t('À la prochaine séance')}>
                  <p className="font-serif text-xl whitespace-pre-wrap">{s.checkpoint?.memo}</p>
                  <div className="flex flex-wrap gap-4 text-gold underline underline-offset-4">
                    <Link to={'/evening/' + s.id}>{t('Revoir la séance')} →</Link>
                    <Link to="/campaigns">{t('Campagnes et séances')}</Link>
                  </div>
                  {s.phase === 'ended' && (
                    <Button
                      disabled={busy}
                      onClick={async () => {
                        if (await act('open', { resume: s.id })) set('lobby')
                      }}
                    >
                      {t('Ouvrir la séance suivante')}
                    </Button>
                  )}
                </Section>
              ) : (
                <>
                  <Tabs<Tab>
                    choices={[
                      ['lobby', t('Places') + (waiting ? ` · ${waiting}` : '')],
                      ['checks', t('Jets') + (pending ? ` · ${pending}` : '')],
                      ['inbox', t('Messages')],
                      ...(story?.investigation?.clues.length ? [['leads', t('Indices')] as [Tab, string]] : []),
                      ...(s.stage
                        ? ([
                            ['board', t('Tableau')],
                            ['stage', t('Projection')],
                            ['map', t('Plans')],
                          ] as [Tab, string][])
                        : []),
                      ...(discordEnabled ? [['discord', 'Discord'] as [Tab, string]] : []),
                      ...(s.phase === 'lobby' ? [] : [['close', t('Fin de séance')] as [Tab, string]]),
                    ]}
                    value={tab}
                    set={set}
                  />
                  {tab === 'discord' && discordEnabled && <Discord game={game.id} />}
                  {tab === 'lobby' && <Lobby {...room} />}
                  {tab === 'checks' && (
                    <Checks
                      {...room}
                      key={s.id + JSON.stringify(preview)}
                      preset={preview?.roll}
                      clearPreset={() => showCheck(undefined)}
                    />
                  )}
                  {tab === 'inbox' && (
                    <Messages
                      {...room}
                      story={story}
                      draft={prep.data?.draft}
                      party={game.state.party}
                      pack={game.story ?? undefined}
                    />
                  )}
                  {tab === 'leads' && story?.investigation && (
                    <Discoveries room={room} story={story} scene={control.currentScene} />
                  )}
                  {tab === 'board' && s.stage && <Board rows={s.stage.board} room={room} />}
                  {tab === 'stage' && <Director room={room} story={story} scene={control.currentScene} />}
                  {tab === 'map' && <Cartography room={room} places={story?.investigation?.places} />}
                  {tab === 'close' && (
                    <Checkpoint
                      key={s.id}
                      room={room}
                      scene={control.currentScene ?? game.state.scene}
                      story={story}
                      memo={drafts[s.id] ?? ''}
                      set={(text) => edit(s.id, text)}
                    />
                  )}
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={blocker.state === 'blocked'}
        onOpenChange={(visible) => {
          if (!visible && blocker.state === 'blocked') blocker.reset()
        }}
      >
        <DialogContent>
          <DialogTitle>{t('Modifications non enregistrées')}</DialogTitle>
          <DialogDescription>{t('Pistes à reprendre · notes privées')}</DialogDescription>
          <Button
            onClick={() => {
              blocker.reset?.()
              onOpen(true)
              set('close')
            }}
          >
            {t('Rester')}
          </Button>
          <Button variant="ghost" onClick={() => blocker.proceed?.()}>
            {t('Quitter sans enregistrer')}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  )
}
