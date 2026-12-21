import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { DoorOpen, QrCode } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { useT } from '@/i18n/t'
import type { KeeperStory } from '@/preparation/story'
import type { Room } from './api'
import { CopyText, Section } from './Common'

export function OpenRoom({
  act,
  busy,
  story,
  hours,
}: Pick<Room, 'act' | 'busy'> & { story?: KeeperStory; hours?: number }) {
  const t = useT()
  const [budget, set] = useState((hours ?? 3) * 60)
  const [agreement, type] = useState(story?.meta.contentWarnings.join(', ').slice(0, 1200) ?? '')
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      <Section title={t('Une place pour chacun')}>
        <p className="font-serif text-xl leading-relaxed">
          {t(
            'Montre le QR code de la séance et approuve chaque appareil. Les joueurs sur papier peuvent participer sans téléphone.',
          )}
        </p>
        <p className="text-muted-foreground">
          {t('Le lien de table montre les documents et les jets publics. Attribuer une place révoque le lien personnel de cet investigateur.')}
        </p>
        <p>{t('Convenez d’un signal de pause à voix haute. Le bouton de pause ne montre aucun nom.')}</p>
      </Section>
      <Section title={t('Avant d’inviter le groupe')}>
        <label className="block">
          {t('Durée en minutes · 0 pour une durée libre')}
          <Input type="number" value={budget} min={0} max={1440} onChange={(e) => set(Number(e.target.value))} />
        </label>
        <label className="block">
          {t('Thèmes et consignes visibles dès l’invitation')}
          <Textarea maxLength={1200} value={agreement} onChange={(e) => type(e.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">
          {t('Gardez les limites personnelles hors de ce texte public.')}
        </p>
        <Button
          disabled={busy || budget < 0 || budget > 1440 || !Number.isInteger(budget)}
          onClick={() => act('open', { budget, agreement })}
        >
          <DoorOpen />
          {t('Ouvrir l’accueil')}
        </Button>
      </Section>
    </div>
  )
}

export function Lobby({ session: s, busy, act }: Room) {
  const t = useT()
  const [confirm, set] = useState<string>()
  const [qr, display] = useState(s.phase === 'lobby')
  const seats = s.seats ?? []
  const url = `${window.location.origin}/join/${s.code}`
  const invitation = t('Rejoins la séance de {title} et choisis ton investigateur. {url}', { title: s.title, url })
  return (
    <div className="grid items-start gap-8 md:grid-cols-[1.4fr_1fr]">
      <Section title={t('Investigateurs')}>
        {s.checkpoint?.last && <p className="font-serif text-lg whitespace-pre-wrap">{s.checkpoint.last}</p>}
        {s.party.map((c) => {
          const people = seats.filter((a) => a.character === c.id)
          return (
            <section className="space-y-2 border-b border-gold/25 pb-4" key={c.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-heading text-xl">{c.name}</h4>
                {s.checkpoint?.returning?.includes(c.id) && !c.occupied && (
                  <span className="text-xs text-muted-foreground">{t('Séance précédente · à confirmer')}</span>
                )}
                {!c.occupied && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => act('paper', { character: c.id })}
                  >
                    {t('Sur papier')}
                  </Button>
                )}
              </div>
              {people.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-2">
                  <span className="flex-1">{a.status === 'paper' ? t('Sur papier') : a.nickname}</span>
                  {a.status === 'waiting' ? (
                    <Button size="sm" disabled={busy || c.occupied} onClick={() => act('approve', { seat: a.id })}>
                      {t('Accepter')}
                    </Button>
                  ) : (
                    a.status === 'active' && (
                      <span className="text-sm text-gold">
                        {!a.online ? t('Hors ligne') : a.ready ? t('Prêt') : t('Connecté')}
                      </span>
                    )
                  )}
                  {confirm === a.id ? (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        variant="destructive"
                        onClick={() => act('revoke', { seat: a.id })}
                      >
                        {t('Confirmer la révocation')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => set(undefined)}>
                        {t('Annuler')}
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => (a.status === 'waiting' ? act('revoke', { seat: a.id }) : set(a.id))}
                    >
                      {a.status === 'waiting' ? t('Refuser') : t('Libérer la place')}
                    </Button>
                  )}
                </div>
              ))}
            </section>
          )
        })}
        <p className="text-sm text-muted-foreground">
          {t(
            'Vérifie le prénom avec le joueur avant de l’accepter. Pour changer d’appareil, libère sa place puis approuve sa nouvelle demande. Les apartés restent sur l’ancienne place.',
          )}
        </p>
      </Section>
      <Section title={t('Inviter des amis')}>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => display(!qr)}>
            <QrCode />
            {t('QR code')}
          </Button>
          <CopyText value={url} label={t('Copier le lien')} />
        </div>
        {qr && (
          <div className="space-y-3">
            <QRCodeSVG value={url} size={184} marginSize={3} className="mx-auto max-w-full" />
            <code className="block text-xs break-all">{url}</code>
          </div>
        )}
        <p className="whitespace-pre-wrap">{s.agreement}</p>
        <details className="text-sm">
          <summary className="cursor-pointer text-gold">{t('Aperçu de l’invitation Discord')}</summary>
          <p className="mt-2 wrap-anywhere">{invitation}</p>
        </details>
        <CopyText value={invitation} label={t('Copier pour Discord')} />
        {confirm === 'rotate' ? (
          <>
            <p>
              {t(
                'L’ancien lien cessera de fonctionner. Renvoie le nouveau lien aux joueurs, y compris ceux déjà installés.',
              )}
            </p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                if (await act('rotate')) set(undefined)
              }}
            >
              {t('Renouveler le lien')}
            </Button>
            <Button variant="ghost" onClick={() => set(undefined)}>
              {t('Annuler')}
            </Button>
          </>
        ) : (
          <Button className="block" variant="ghost" onClick={() => set('rotate')}>
            {t('Renouveler le lien')}
          </Button>
        )}
      </Section>
    </div>
  )
}
