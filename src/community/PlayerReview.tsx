import { useState } from 'react'
import { useT } from '@/i18n/t'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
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
  const [confirm, approve] = useState(false)
  if (!value) return null
  return (
    <Section title={t('Ton avis sur cette enquête')}>
      {error && <p role="alert">{t('Vérifie ton avis. Les liens et les coordonnées sont refusés.')}</p>}
      {value.state === 'new' ? (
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
          <Toggle label={t('Mon avis révèle des éléments de l’intrigue')} checked={spoiler} set={hide} />
          <Toggle label={t('J’accepte la publication de cet avis')} checked={confirm} set={approve} />
          <Button
            disabled={busy || !confirm || body.trim().length < 8}
            onClick={() => run('send', { body: body.trim(), spoiler, confirm })}
          >
            {t('Proposer mon avis')}
          </Button>
        </>
      ) : value.state === 'withdrawn' || value.state === 'removed' ? (
        <p>{t('Avis retiré')}</p>
      ) : (
        <>
          <p>{value.state === 'submitted' ? t('En attente de modération') : t('Avis publié')}</p>
          <Button variant="outline" disabled={busy} onClick={() => run('withdraw')}>
            {t('Retirer mon avis')}
          </Button>
        </>
      )}
    </Section>
  )
}
