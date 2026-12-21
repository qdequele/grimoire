import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { LEGAL_PATHS } from '@/legal/paths'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { PlayerSheet } from './PlayerSheet'
import { useT } from '@/i18n/t'
import { deviceFor, useSession, type Room } from './api'
import { ClockBar, Notice, Section, Tabs } from './Common'
import { Checks } from './Checks'
import { Notebook, ClosingNotes, type LocalNotes } from './Notebook'
import { Board } from './Board'
import { Listener } from './Broadcast'
import { Reveals } from './Reveals'
import { PlayerReview } from '@/community/PlayerReview'
import { Messages } from './Messages'

function Claim({ session: s, busy, act }: Room) {
  const t = useT()
  const [name, type] = useState('')
  const [choice, choose] = useState('')
  const available = s.party.filter((a) => !a.occupied)
  if (s.me?.status === 'waiting')
    return (
      <Section title={t('En attente du gardien')}>
        <p>
          {t(
            'Indique au gardien que ta demande porte le nom de {name}. Cette page se mettra à jour automatiquement.',
            { name: s.me.nickname },
          )}
        </p>
      </Section>
    )
  return (
    <Section title={t('Prends place')}>
      {s.agreement && <p className="font-serif text-xl whitespace-pre-wrap">{s.agreement}</p>}
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          void act('claim', { nickname: name.trim(), character: choice })
        }}
      >
        <p className="text-sm text-muted-foreground">
          {t('Ce navigateur garde une clé pour retrouver ta place. Le gardien voit ton pseudonyme.')}{' '}
          <a className="text-gold underline" href={LEGAL_PATHS.privacy[t.lang]} target="_blank" rel="noreferrer">
            {t('Confidentialité')} ↗
          </a>
        </p>
        <label className="block">
          {t('Ton prénom ou pseudonyme')}
          <Input autoComplete="nickname" value={name} onChange={(e) => type(e.target.value)} maxLength={42} />
        </label>
        <label className="block">
          {t('Ton investigateur')}
          <NativeSelect className="w-full [&>select]:h-11" value={choice} onChange={(e) => choose(e.target.value)}>
            <option value="">{t('Choisir une place')}</option>
            {available.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <Button
          type="submit"
          className="min-h-11 w-full"
          disabled={busy || !name.trim() || !available.some((a) => a.id === choice)}
        >
          {t('Demander cette place')}
        </Button>
        {!available.length && (
          <p>{t('Toutes les places sont prises. Demande au gardien de libérer la tienne.')}</p>
        )}
      </form>
    </Section>
  )
}

type Mode = 'notes' | 'board' | 'quiet' | 'messages' | 'rolls' | 'sheet'

function Player({ room, split, retain }: { room: Room; split: boolean; retain: (copy?: LocalNotes) => void }) {
  const t = useT()
  const { session: s, busy, act } = room
  const [selected, set] = useState<Mode>('quiet')
  const mode = split && selected === 'board' ? 'quiet' : selected
  const stats = s.sheet!.stats
  const ready = s.me!.ready
  const unread = s.cards?.filter((c) => !c.read.includes(s.me!.id)).length ?? 0
  return (
    <div className={split ? 'grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-8' : 'space-y-5'}>
      <div
        className={split ? 'sticky top-3 max-h-[calc(100svh-1.5rem)] space-y-3 overflow-y-auto pe-2' : 'space-y-3'}
      >
        <div className="sticky top-0 z-10 space-y-2 border-y border-gold/25 bg-background py-2">
          <ClockBar {...room} />
          <dl className="grid grid-cols-4 divide-x divide-gold/30">
            {[
              [t('PV'), stats.pv],
              [t('SAN'), stats.san],
              [t('Chance'), stats.chance],
              [t('PM'), stats.pm],
            ].map(([label, n]) => (
              <div className="text-center" key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-heading text-xl text-gold">{n}</dd>
              </div>
            ))}
          </dl>
        </div>
        {!!s.stage && <Listener view={s} compact={mode === 'quiet' && s.phase !== 'lobby'} />}
        {s.phase === 'lobby' && (
          <>
            <p className="whitespace-pre-wrap">{s.agreement}</p>
            <p className="text-sm">{t('Pendant la séance, tu peux demander une pause sans donner de raison.')}</p>
            <Button
              variant={ready ? 'outline' : 'default'}
              disabled={busy}
              onClick={() => act('ready', { ready: !ready })}
            >
              {ready ? t('Prêt · annuler') : t('Je suis prêt')}
            </Button>
          </>
        )}
        <>
          <Tabs<Mode>
            compact
            choices={[
              ['quiet', t('Discret')],
              ['messages', t('Messages') + (unread ? ` · ${unread}` : '')],
              ...(split ? [] : [['board', t('Tableau')] as [Mode, string]]),
              ['rolls', t('Jets')],
              ['sheet', t('Fiche')],
              ['notes', t('Carnet')],
            ]}
            value={mode}
            set={set}
          />
          {s.requestsEnabled === false && (mode === 'quiet' || mode === 'rolls') && (
            <p className="text-sm text-gold">{t('Jouez avec vos dés. Les demandes de jet sont suspendues.')}</p>
          )}
          {(mode === 'quiet' || mode === 'rolls') && <Checks {...room} quiet={mode === 'quiet'} />}
          {(mode === 'quiet' || mode === 'messages') && <Messages {...room} quiet={mode === 'quiet'} />}
          {s.journal && (
            <div hidden={mode !== 'notes'} className="space-y-4">
              <Notebook room={room} retain={retain} />
            </div>
          )}
          {mode === 'sheet' && <PlayerSheet sheet={s.sheet!} />}
        </>
      </div>
      {s.stage && (split || mode === 'board') && (
        <div className="min-w-0 space-y-6">
          <Reveals stage={s.stage} room={room} />
          <Board rows={s.stage.board} room={room} />
        </div>
      )}
    </div>
  )
}

// QR rotation changes the invitation, not an already approved device.
// The previous credential stays local and is looked up only after the
// server has confirmed the session ID for the new invitation.
function Remember({ room, restore }: { room: Room; restore: (value: string) => void }) {
  const t = useT()
  const key = 'grimoire-approved-' + room.session.id
  const device = 'device' in room.identity ? room.identity.device : ''
  const active = room.session.me?.status === 'active'
  const [previous] = useState(() => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  })
  useEffect(() => {
    if (active)
      try {
        localStorage.setItem(key, device)
      } catch {
        /* in-memory grant */
      }
  }, [active, key, device])
  if (!previous || previous === device || room.session.me) return null
  return <Button onClick={() => restore(previous)}>{t('Reprendre ma place sur cet appareil')}</Button>
}

function Device({
  code,
  device,
  reset,
  restore,
}: {
  code: string
  device: string
  reset: () => void
  restore: (value: string) => void
}) {
  const t = useT()
  const state = useSession({ code, device }, true)
  const { room, denied } = state
  const sheet = room?.session.sheet
  const [viewport] = useState(() => window.matchMedia('(min-width: 70rem)'))
  const [wide, resize] = useState(viewport.matches)
  const [together, pin] = useState(false)
  const [notes, retain] = useState<LocalNotes>()
  useEffect(() => {
    const sync = () => resize(viewport.matches)
    viewport.addEventListener('change', sync)
    return () => viewport.removeEventListener('change', sync)
  }, [viewport])
  const canSplit = wide && room?.session.stage && room.session.phase !== 'lobby'
  const split = !!canSplit && together
  return (
    <main
      className={
        sheet
          ? split
            ? 'mx-auto max-w-7xl space-y-4 px-6 py-6 wrap-anywhere'
            : 'mx-auto max-w-2xl space-y-3 px-4 py-4 wrap-anywhere'
          : 'mx-auto max-w-2xl space-y-6 px-5 py-7 wrap-anywhere'
      }
    >
      {sheet ? (
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="eyebrow truncate">{room.session.title}</p>
            <h1 className="font-heading text-2xl">{sheet.name}</h1>
          </div>
          {canSplit && (
            <Button variant="outline" aria-pressed={split} onClick={() => pin(!together)}>
              {split ? t('Revenir à une colonne') : t('Garder le tableau à côté')}
            </Button>
          )}
        </header>
      ) : (
        <header className="space-y-1">
          <p className="eyebrow">Grimoire · {t('Séance')}</p>
          <h1 className="font-heading text-3xl text-gold">{room?.session.title}</h1>
        </header>
      )}
      {denied ? (
        <>
          <p role="alert">
            {t('Ce lien ou cette place n’est plus disponible. Demande au gardien de vérifier ton invitation.')}
          </p>
          <Button onClick={reset}>{t('Faire une nouvelle demande')}</Button>
        </>
      ) : (
        <>
          <Notice {...state} />
          {room ? (
            ['ended', 'finished'].includes(room.session.phase) ? (
              <>
                <p>{room.session.phase === 'finished' ? t('Enquête terminée') : t('Séance terminée')}</p>
                <p>{t('Retrouve le groupe avec le prochain lien du gardien.')}</p>
                {notes && notes.seat === room.session.receipt && (
                  <ClosingNotes notes={notes} clear={() => retain(undefined)} />
                )}
                {room.session.receipt && (
                  <PlayerReview
                    session={room.session.id}
                    seat={room.session.receipt}
                    code={code}
                    device={device}
                  />
                )}
              </>
            ) : (
              <>
                <Remember room={room} restore={restore} />
                {room.session.sheet ? <Player room={room} split={split} retain={retain} /> : <Claim {...room} />}
              </>
            )
          ) : (
            state.loading && <p>{t('Ouverture de la séance…')}</p>
          )}
        </>
      )}
    </main>
  )
}

function Join({ code }: { code: string }) {
  const [device, set] = useState(() => deviceFor(code))
  return (
    <Device
      key={device}
      code={code}
      device={device}
      reset={() => set(deviceFor(code, true))}
      restore={(value) => {
        try {
          localStorage.setItem('grimoire-device-' + code, value)
        } catch {
          /* in-memory grant */
        }
        set(value)
      }}
    />
  )
}

export function JoinPage() {
  const { code = '' } = useParams()
  return <Join key={code} code={code} />
}
