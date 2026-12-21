import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/native-select'
import { useT } from '@/i18n/t'
import { supabase } from '@/lib/supabase'
import { readStory } from '@/preparation/story'
import { Section } from '@/sessions/Common'
import { KeeperReader } from '@/tools/scenarios/ScenarioPage'
import { workshop, type Manuscript } from './api'
import { printText, type Paper } from './print'
import { Handout } from './Handout'

export function AudiencePreview({ draft, revision }: { draft: Manuscript; revision?: string }) {
  const t = useT()
  const [picked, select] = useState('')
  const [seat, choose] = useState(false)
  const [blocked, warn] = useState(false)
  const roles = draft.body.investigation?.roles ?? []
  const docs = draft.body.handouts ?? []
  const options = [
    ...docs.map((h) => ({ key: 'd-' + h.id, label: h.title, data: { handout: h.id } })),
    ...(seat ? roles.map((r) => ({ key: 'r-' + r.id, label: r.title, data: { role: r.id } })) : []),
  ]
  const option = options.find((o) => o.key === picked)
  const audience = seat ? 'seat' : 'table'
  const query = useQuery({
    queryKey: ['reader', draft.id, draft.version, revision, audience, picked],
    enabled: !!option,
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const { data } = await supabase
        .rpc('workshop', {
          p_action: 'rehearse',
          p_data: {
            id: draft.id,
            version: draft.version,
            revision,
            audience,
            ...option?.data,
          },
        })
        .throwOnError()
      return data as unknown as { title: string; body: string; template?: Paper }
    },
  })
  if (!docs.length && !roles.length) return null
  return (
    <Section title={t('Aperçu sur téléphone')}>
      <p>{t('Seul le texte choisi est affiché ici. Les images se joignent en séance. Aucun envoi.')}</p>
      <div className="flex flex-wrap gap-3">
        <NativeSelect
          aria-label={t('Destinataire')}
          value={audience}
          onChange={(e) => {
            select('')
            choose(e.target.value === 'seat')
            warn(false)
          }}
        >
          <option value="table">{t('Toute la table')}</option>
          <option value="seat">{t('Un seul joueur')}</option>
        </NativeSelect>
        <NativeSelect
          className="max-w-full"
          value={picked}
          aria-label={t('Texte à vérifier')}
          onChange={(e) => {
            select(e.target.value)
            warn(false)
          }}
        >
          <option value="">{seat ? t('Document ou rôle…') : t('Choisir un document…')}</option>
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      {option && query.isPending && <p role="status">{t('Chargement…')}</p>}
      {query.isError && <p role="alert">{t('Aperçu indisponible. Vérifie la dernière sauvegarde.')}</p>}
      {option && query.data && !query.error && (
        <article className="mx-auto max-w-sm space-y-3 border border-gold/35 bg-card p-5">
          <span className="eyebrow">{seat ? t('Un seul joueur') : t('Toute la table')}</span>
          <Handout {...query.data} />
          <Button
            variant="outline"
            onClick={() => warn(!printText(query.data.title, query.data.body, query.data.template))}
          >
            {t('Imprimer ce texte seul')}
          </Button>
          {blocked && <p role="alert">{t('Autorise les fenêtres pour imprimer.')}</p>}
        </article>
      )}
    </Section>
  )
}

export function EditionPreview({ id, edition }: { id: string; edition: Manuscript['editions'][number] }) {
  const t = useT()
  const [open, show] = useState(false)
  const query = useQuery({
    queryKey: ['edition', id, edition.id],
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: () => workshop('edition', { id, revision: edition.id }),
  })
  const reader = query.data && readStory(query.data.body)
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => show(true)}>
        {t('Lire la version {n}', { n: edition.num })}
      </Button>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
          <DialogTitle className="font-heading text-2xl">
            {edition.title} · v{edition.num}
          </DialogTitle>
          <DialogDescription>{t('Lecture seule. Ton brouillon reste intact.')}</DialogDescription>
          {query.isPending ? (
            <p>{t('Chargement…')}</p>
          ) : reader && query.data ? (
            <>
              <AudiencePreview draft={query.data} revision={edition.id} />
              <KeeperReader story={reader} />
            </>
          ) : (
            <p role="alert">{t('Impossible de charger le dossier.')}</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
