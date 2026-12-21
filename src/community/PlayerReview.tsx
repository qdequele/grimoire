import { useState } from 'react'
import { useT } from '@/i18n/t'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { deviceFor } from '@/sessions/api'
import { Section } from '@/sessions/Common'
import { Toggle } from '@/writing/Fields'
import { usePlayedReview } from './api'

export function PlayerReview({
  session,
  seat,
  code,
  device,
}: {
  session: string
  seat: string
  code: string
  device: string
}) {
  const t = useT()
  const { value, run, busy, error } = usePlayedReview(session, seat, code, device)
  const [body, type] = useState('')
  const [spoiler, hide] = useState(true)
  const [editing, edit] = useState(false)
  const [confirm, approve] = useState(false)
  if (!value) return null
  return (
    <Section title={t('Ton avis sur cette enquête')}>
      {error && <p role="alert">{t('Vérifie ton avis. Les liens et les coordonnées sont refusés.')}</p>}
      {value.state === 'new' || editing ? (
        <>
          <p>
            {t(
              'Un avis anonyme par version jouée. La modération le relira avant sa publication. Évite les noms et les détails personnels.',
            )}
          </p>
          <label>
            {t('Qu’as-tu aimé à la table ?')}
            <Textarea
              maxLength={1800}
              value={body}
              onChange={(e) => {
                type(e.target.value)
                approve(false)
              }}
            />
          </label>
          <Toggle
            label={t('Mon avis révèle des éléments de l’intrigue')}
            checked={spoiler}
            set={(v) => {
              hide(v)
              approve(false)
            }}
          />
          <Toggle label={t('J’accepte la publication de cet avis')} checked={confirm} set={approve} />
          <Button
            disabled={busy || !confirm || body.trim().length < 8}
            onClick={async () => {
              const data = { body: body.trim(), spoiler, confirm }
              const result = editing
                ? await run('edit', { ...data, version: value.version })
                : await run('send', { ...data, browser: value.scope && deviceFor('feedback-' + value.scope) })
              if (result) {
                edit(false)
                approve(false)
              }
            }}
          >
            {editing ? t('Soumettre la modification') : t('Proposer mon avis')}
          </Button>
          {editing && (
            <Button variant="outline" disabled={busy} onClick={() => edit(false)}>
              {t('Annuler')}
            </Button>
          )}
        </>
      ) : value.state === 'withdrawn' || value.state === 'removed' ? (
        <p>{t('Avis retiré')}</p>
      ) : (
        <>
          <p>{value.state === 'submitted' ? t('En attente de modération') : t('Avis publié')}</p>
          {value.body && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                type(value.body!)
                hide(value.spoiler ?? true)
                approve(false)
                edit(true)
              }}
            >
              {t('Modifier mon avis')}
            </Button>
          )}
          <Button variant="outline" disabled={busy} onClick={() => run('withdraw')}>
            {t('Retirer mon avis')}
          </Button>
        </>
      )}
    </Section>
  )
}
