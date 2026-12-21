import { Plus } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { Masthead } from '@/theme/Masthead'
import { SharedTable } from './TableView'
import { useCompanionContext } from './CompanionLayout'

/** Shared links never select a sheet. Personal links resolve to their own one. */
export function PickPage() {
  const t = useT()
  const { token, view, live } = useCompanionContext()
  if (view.focus) return <Navigate to={`c/${view.focus}`} replace />

  return (
    <>
      <Masthead compact eyebrow={t('À la table')} title="Grimoire" subtitle={view.game.title || undefined} />
      <span className="double-rule" />
      <p className="font-serif text-lg">{t('Pour ta fiche, demande au gardien une invitation à la séance ou un lien personnel.')}</p>
      {live && <p className="text-center text-xs text-muted-foreground">{t('En direct avec le gardien')}</p>}
      <SharedTable token={token} />
      {view.canCreate && (
        <Button
          variant="outline"
          size="lg"
          className="border-gold text-gold hover:text-gold"
          render={<Link to={`/t/${token}/nouveau`} />}
          nativeButton={false}
        >
          <Plus data-icon="inline-start" />
          {t('Créer mon investigateur')}
        </Button>
      )}
    </>
  )
}
