import { labels, packError } from './words'
import { useState } from 'react'
import { Link } from 'react-router'
import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { Section } from '@/sessions/Common'
import { KeeperReader } from '@/tools/scenarios/ScenarioPage'
import { readStory } from '@/preparation/story'
import { Choice, Text, Toggle } from '@/writing/Fields'
import { community, type Preview, type Shelf } from './api'
import { Reason } from './Labels'

export function PackPreview({ body }: Pick<Preview, 'body'>) {
  const t = useT()
  const story = readStory(body)
  return (
    <div className="space-y-3">
      <details className="space-y-4">
        <summary className="cursor-pointer text-gold">{t('Lire en tant que gardien')}</summary>
        {story && <KeeperReader story={story} />}
      </details>
      <details className="space-y-4">
        <summary className="cursor-pointer text-gold">{t('Fichier intégral soumis à la modération')}</summary>
        <pre className="max-h-96 overflow-auto text-xs whitespace-pre-wrap">{JSON.stringify(body, null, 2)}</pre>
      </details>
    </div>
  )
}

function Submit({ shelf, selected }: { shelf: Shelf; selected: string }) {
  const t = useT()
  const { tones, levels } = labels(t)
  const [form, set] = useState({
    edition: selected,
    credit: '',
    license: '',
    tone: '',
    level: '',
    access: '',
  })
  const [rights, attest] = useState(false)
  const [privacy, check] = useState(false)
  const preview = useMutation({ mutationFn: () => community<Preview>('preview', form) })
  const eligible = shelf.value!.eligible
  const field = (key: keyof typeof form) => ({
    value: form[key],
    set: (value: string) => {
      preview.reset()
      attest(false)
      check(false)
      set({ ...form, [key]: value })
    },
  })
  if (!eligible.length)
    return (
      <Link className="text-gold underline" to="/write">
        {t('Crée d’abord une version jouable dans l’atelier.')}
      </Link>
    )
  return (
    <Section title={t('Une édition à partager')}>
      <p>
        {t(
          'Seuls les originaux en texte seul sont admis. Toute nouvelle version passe par une nouvelle lecture. Une copie privée reste jouable après le retrait.',
        )}
      </p>
      <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2" disabled={shelf.busy || preview.isPending}>
        <Choice
          label={t('Version originale')}
          {...field('edition')}
          options={eligible.map((e) => [e.id, e.title + ' · v' + e.num])}
        />
        <Text label={t('Nom de plume public')} {...field('credit')} />
        <Choice
          label={t('Licence')}
          {...field('license')}
          options={[
            ['personal-play', t('Jeu privé uniquement')],
            ['CC-BY-4.0', 'CC BY 4.0'],
            ['CC-BY-SA-4.0', 'CC BY-SA 4.0'],
          ]}
        />
        <Choice label={t('Ambiance')} {...field('tone')} options={Object.entries(tones)} />
        <Choice label={t('Expérience')} {...field('level')} options={Object.entries(levels)} />
        <Text label={t('Accessibilité et adaptations')} {...field('access')} />
      </fieldset>
      {preview.error && <p role="alert">{packError(t, preview.error.message)}</p>}
      {preview.data ? (
        <div className="space-y-4 border border-gold/40 p-4">
          <h4 className="font-heading text-xl">{t('Aperçu de la copie distribuée')}</h4>
          <p>
            {form.credit} · {form.license} · {form.access}
          </p>
          <PackPreview body={preview.data.body} />
          <Toggle
            label={t('J’ai créé cette œuvre originale et je peux la partager sous la licence choisie.')}
            checked={rights}
            set={attest}
          />
          <Toggle
            label={t('J’ai relu cette version. Elle ne contient aucune donnée privée ou issue de mes parties.')}
            checked={privacy}
            set={check}
          />
          <Button
            disabled={!rights || !privacy || shelf.busy}
            onClick={async () => {
              if (await shelf.run('submit', { ...form, rights, privacy, proof: preview.data.proof })) {
                field('edition').set('')
              }
            }}
          >
            {t('Soumettre à la modération')}
          </Button>
        </div>
      ) : (
        <Button
          disabled={
            shelf.busy ||
            preview.isPending ||
            !Object.values(form).every((x) => x.trim()) ||
            !eligible.some((e) => e.id === form.edition)
          }
          onClick={() => preview.mutate()}
        >
          {t('Vérifier et prévisualiser')}
        </Button>
      )}
    </Section>
  )
}

export function Submissions({ shelf, selected }: { shelf: Shelf; selected: string }) {
  const t = useT()
  const catalog = shelf.value!
  const [withdraw, set] = useState('')
  const { states } = labels(t)
  return (
    <div className="max-w-3xl space-y-8">
      {catalog.open && (
        <Submit shelf={shelf} selected={catalog.eligible.some((e) => e.id === selected) ? selected : ''} />
      )}
      <Section title={t('Mes éditions proposées')}>
        {!catalog.mine.length && <p>{t('Tes versions restent privées tant que tu ne les proposes pas.')}</p>}
        {catalog.mine.map((l) => (
          <div key={l.id} className="space-y-3 border-l border-gold/30 pl-4">
            <h4 className="font-heading text-xl">
              {l.title} · {states[l.state]}
            </h4>
            <p>{l.credit}</p>
            {l.decision && <p className="whitespace-pre-wrap">{l.decision}</p>}
            {['removed', 'changes'].includes(l.state) && <Reason shelf={shelf} id={l.id} actions={['appeal']} />}
            <div className="flex flex-wrap gap-2">
              {l.state === 'approved' && catalog.open && (
                <Button disabled={shelf.busy} onClick={() => shelf.run('publish', { id: l.id })}>
                  {t('Publier dans le catalogue')}
                </Button>
              )}
              {l.state !== 'removed' &&
                l.state !== 'withdrawn' &&
                (withdraw === l.id ? (
                  <>
                    <Button
                      disabled={shelf.busy}
                      variant="destructive"
                      onClick={() => shelf.run('withdraw', { id: l.id })}
                    >
                      {t('Confirmer le retrait')}
                    </Button>
                    <Button variant="outline" onClick={() => set('')}>
                      {t('Annuler')}
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" onClick={() => set(l.id)}>
                    {t('Retirer cette édition')}
                  </Button>
                ))}
            </div>
          </div>
        ))}
        <Link to="/write" className="inline-block text-gold underline">
          {t('Atelier d’écriture')} →
        </Link>
      </Section>
    </div>
  )
}
