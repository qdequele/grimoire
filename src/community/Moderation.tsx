import { labels, packError } from './words'
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import { Section } from '@/sessions/Common'
import { Toggle } from '@/writing/Fields'
import { community, type Preview, type Shelf } from './api'
import { Reason } from './Labels'
import { PackPreview } from './Submissions'

function ReadSubmission({ id }: { id: string }) {
  const t = useT()
  const read = useMutation({ mutationFn: () => community<Pick<Preview, 'body'>>('moderator-preview', { id }) })
  return read.data ? (
    <PackPreview {...read.data} />
  ) : (
    <>
      {read.error && <p role="alert">{packError(t, read.error.message)}</p>}
      <Button disabled={read.isPending} variant="outline" onClick={() => read.mutate()}>
        {t('Ouvrir la copie proposée')}
      </Button>
    </>
  )
}

export function Moderation({ shelf }: { shelf: Shelf }) {
  const t = useT()
  const { states, actions } = labels(t)
  const { policy, open, queue, staff } = shelf.value!
  const [accept, set] = useState(false)
  const [text, type] = useState(policy)
  if (!queue) return null
  const title = (listing: string) => queue.works.find((l) => l.id === listing)?.title ?? t('Édition retirée')
  return (
    <div className="max-w-3xl space-y-8">
      <Section title={t('Responsabilité de modération')}>
        {open && (
          <Button
            variant="destructive"
            disabled={shelf.busy}
            onClick={() => shelf.run('configure', { enabled: false })}
          >
            {t('Suspendre le catalogue communautaire')}
          </Button>
        )}
        {staff && open && <p>{t('Tu es responsable de la modération.')}</p>}
        <label className="block">
          {t('Politique publique de réponse et délais')}
          <Textarea
            maxLength={2000}
            value={text}
            onChange={(e) => {
              type(e.target.value)
              set(false)
            }}
          />
        </label>
        <Toggle
          label={t('Je prends en charge les lectures, signalements, demandes de retrait et appels.')}
          checked={accept}
          set={set}
        />
        <Button
          disabled={shelf.busy || !accept || text.trim().length < 20}
          onClick={async () => {
            if (await shelf.run('configure', { enabled: true, policy: text, accept })) set(false)
          }}
        >
          {open ? t('Prendre la permanence') : t('Ouvrir les soumissions')}
        </Button>
      </Section>
      <Section title={t('Signalements ouverts') + ' · ' + queue.reports.length}>
        {queue.reports.map((r) => (
          <article key={r.id} className="space-y-2 border-l border-gold/40 pl-4">
            <h4>
              {title(r.listing)} · {actions[r.kind]} · {t.date(r.created)}
            </h4>
            <p>{r.reason}</p>
            {r.review && (
              <blockquote className="whitespace-pre-wrap">
                {queue.reviews.find((x) => x.id === r.review)?.body}
              </blockquote>
            )}
            <Reason shelf={shelf} id={r.listing} report={r.id} actions={['resolve']} />
          </article>
        ))}
      </Section>
      <Section title={t('Éditions à suivre') + ' · ' + queue.works.length}>
        {queue.works.map((l) => (
          <article key={l.id} className="space-y-3 border-l border-gold/40 pl-4">
            <h4 className="font-heading text-xl">
              {l.title} · {states[l.state]}
            </h4>
            <p>
              {l.credit} · {l.license} · {t.date(l.attested)} · {l.access}
            </p>
            <ReadSubmission id={l.id} />
            {l.state === 'submitted' && !l.mine && (
              <Reason shelf={shelf} id={l.id} actions={open ? ['approve', 'changes'] : ['changes']} />
            )}
            {['removed', 'changes'].includes(l.state) ? (
              !l.mine && <Reason shelf={shelf} id={l.id} actions={['reopen']} />
            ) : (
              <Reason shelf={shelf} id={l.id} actions={['remove']} />
            )}
          </article>
        ))}
      </Section>
      <Section title={t('Avis des joueurs') + ' · ' + queue.reviews.length}>
        {queue.reviews.map((r) => (
          <article key={r.id} className="space-y-2 border-l border-gold/40 pl-4">
            <h4>
              {title(r.listing)} · {r.state === 'submitted' ? states.submitted : states.published}{' '}
              {r.spoiler && t('· avec révélations')}
            </h4>
            <p className="whitespace-pre-wrap">{r.body}</p>
            <Reason
              key={r.state + r.version}
              shelf={shelf}
              id={r.listing}
              review={r.id}
              version={r.version}
              actions={
                open &&
                r.state === 'submitted' &&
                queue.works.some((l) => l.id === r.listing && !l.mine && l.state === 'published')
                  ? ['allow-review', 'hide-review']
                  : ['hide-review']
              }
            />
          </article>
        ))}
      </Section>
    </div>
  )
}
