import { packError } from './words'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { Tabs } from '@/sessions/Common'
import { useCatalog } from './api'
import { Discovery } from './Browse'
import { Submissions } from './Submissions'
import { Moderation } from './Moderation'

type Tab = 'read' | 'submit' | 'moderate'
export function CommunityPage() {
  const t = useT()
  const [params] = useSearchParams()
  const edition = params.get('edition') ?? ''
  const [tab, set] = useState<Tab>(edition ? 'submit' : 'read')
  const shelf = useCatalog()
  const { value, error, refresh } = shelf
  const choices: [Tab, string][] = [
    ['read', t('Explorer')],
    ['submit', t('Mes soumissions')],
  ]
  if (value?.admin) choices.push(['moderate', t('Modération')])
  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <Link to="/stories" className="eyebrow text-gold">
          ← {t('Bibliothèque')}
        </Link>
        <h1 className="font-heading text-4xl sm:text-5xl">{t('La prochaine enquête')}</h1>
        {value &&
          (value.open ? (
            <details>
              <summary className="cursor-pointer text-gold">{t('Politique de modération')}</summary>
              <p className="whitespace-pre-wrap wrap-anywhere">{value.policy}</p>
            </details>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t('Les soumissions communautaires sont fermées. La sélection Grimoire reste disponible.')}
            </p>
          ))}
      </header>
      <Tabs choices={choices} value={tab} set={set} />
      {error && (
        <div role="alert" className="space-y-2">
          <p>{packError(t, error)}</p>
          <Button variant="outline" onClick={refresh}>
            {t('Actualiser')}
          </Button>
        </div>
      )}
      {tab === 'read' && <Discovery shelf={shelf} />}
      {value && tab === 'submit' && <Submissions shelf={shelf} selected={edition} />}
      {value?.queue && tab === 'moderate' && <Moderation shelf={shelf} />}
    </div>
  )
}
