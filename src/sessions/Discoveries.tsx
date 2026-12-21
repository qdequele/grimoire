import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { useT } from '@/i18n/t'
import type { KeeperStory } from '@/preparation/story'
import type { Room } from './api'
import { Section } from './Common'
import { leads, sceneRoutes } from './leads'

export function Discoveries({ room, story, scene }: { room: Room; story: KeeperStory; scene?: string }) {
  const t = useT()
  const graph = story.investigation!
  const states = leads(graph, room.session.discoveries, sceneRoutes(story))
  const [picked, select] = useState('')
  const [body, edit] = useState('')
  const [to, set] = useState('')
  const [preview, ask] = useState(false)
  const labels = {
    hidden: t('Pas encore accessible'),
    detached: t('Hors parcours · à improviser'),
    available: t('Disponible'),
    found: t('Découvert'),
    shared: t('Partagé'),
  }
  const seats = room.session.seats?.filter((a) => a.status === 'active') ?? []
  const all = to === 'all'
  const name = all ? t('Toute la table') : seats.find((s) => s.id === to)?.name
  const title = t('Nouvel indice')
  return (
    <Section title={t('Pistes de la séance')}>
      <p>
        {t(
          'Marquer une découverte ne révèle rien aux joueurs. Vérifie le texte et choisis le destinataire pour le partager.',
        )}
      </p>
      {states
        .sort((a, b) => Number(b.clue.scene === scene) - Number(a.clue.scene === scene))
        .map(({ clue, status }) => {
          const discovered = status === 'found' || status === 'shared'
          return (
            <article key={clue.id} className="space-y-3 border-l-2 border-gold/35 pl-4">
              <p className="eyebrow">
                {labels[status]} · {story.acts.flatMap((a) => a.scenes).find((s) => s.id === clue.scene)?.title}
              </p>
              <h4 className="font-heading text-xl">
                {graph.conclusions.find((c) => c.id === clue.conclusion)?.title}
              </h4>
              <p className="font-serif text-lg whitespace-pre-wrap">{clue.text}</p>
              {clue.source && <p className="text-sm">{t('Source principale')} · {clue.source}</p>}
              {clue.backup && <p className="text-sm text-gold">{clue.backup}</p>}
              <div className="flex flex-wrap gap-2">
                {status !== 'shared' && (
                  <Button
                    variant="outline"
                    disabled={room.busy}
                    onClick={() =>
                      room.act('discovery', { clue: clue.id, action: discovered ? 'hidden' : 'found' })
                    }
                  >
                    {discovered ? t('Annuler la découverte') : t('Marquer comme découvert')}
                  </Button>
                )}
                {picked !== clue.id && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      select(clue.id)
                      set('')
                      edit(clue.text)
                      ask(false)
                    }}
                  >
                    {t('Remettre un indice')}
                  </Button>
                )}
              </div>
              {picked === clue.id && (
                <div className="space-y-3 border border-gold/40 p-4">
                  {preview ? (
                    <>
                      <p>
                        {name ?? t('Place indisponible')} · {title}
                      </p>
                      <p className="whitespace-pre-wrap">{body}</p>
                    </>
                  ) : (
                    <>
                      <NativeSelect
                        className="w-full"
                        aria-label={t('Destinataire')}
                        value={to}
                        onChange={(e) => set(e.target.value)}
                      >
                        <option value="">{t('Choisir qui peut lire')}</option>
                        {seats.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} · {s.nickname}
                          </option>
                        ))}
                        <option value="all">{t('Toute la table')}</option>
                      </NativeSelect>
                      <Textarea
                        value={body}
                        maxLength={20000}
                        aria-label={t('Texte à montrer')}
                        onChange={(e) => edit(e.target.value)}
                      />
                    </>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={!body.trim() || !name || room.busy}
                      onClick={async () => {
                        if (!preview) ask(true)
                        else if (
                          await room.act('discovery', {
                            clue: clue.id,
                            action: 'share',
                            title,
                            body,
                            recipient: all ? null : to,
                            confirmGroup: all,
                          })
                        )
                          select('')
                      }}
                    >
                      {preview
                        ? all
                          ? t('Envoyer à tout le monde')
                          : t('Envoyer en privé')
                        : t('Vérifier avant l’envoi')}
                    </Button>
                    <Button variant="outline" onClick={() => (preview ? ask(false) : select(''))}>
                      {preview ? t('Modifier') : t('Annuler')}
                    </Button>
                  </div>
                </div>
              )}
            </article>
          )
        })}
    </Section>
  )
}
