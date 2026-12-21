import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { Maximize } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { refreshView, type Snapshot } from './sync'
import { useStageHints } from './api'
import type { Projection } from './stage'
import { Board } from './Board'
import { Listener } from './Broadcast'
import { Reveals } from './Reveals'

export function WatchPage() {
  const { display = '' } = useParams()
  const t = useT()
  const qc = useQueryClient()
  const key = ['display', display]
  const query = useQuery({
    queryKey: key,
    retry: false,
    gcTime: 0,
    refetchInterval: 1600,
    refetchOnWindowFocus: 'always',
    queryFn: ({ signal }) =>
      refreshView<Projection>({ display }, qc.getQueryData<Snapshot<Projection>>(key), signal),
  })
  const view = query.data
  useStageHints(view?.topic, query.refetch)
  return (
    <main className="mx-auto min-h-svh max-w-6xl space-y-8 px-5 py-7 wrap-anywhere sm:px-12">
      <header className="flex items-center justify-between gap-3">
        <h1 className="eyebrow">Grimoire · {t('Écran commun')}</h1>
        {document.fullscreenEnabled && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Plein écran')}
            onClick={() =>
              document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
            }
          >
            <Maximize />
          </Button>
        )}
      </header>
      {query.isPaused || query.isError ? (
        <p role="alert">{t('Connexion interrompue. Les informations peuvent être anciennes.')}</p>
      ) : view ? (
        <>
          {view.phase === 'paused' && (
            <p role="status" className="font-heading text-4xl">
              {t('Pause pour la table')}
            </p>
          )}
          <Listener view={view} screen />
          <Reveals stage={view.stage} />
          <Board rows={view.stage.board} />
        </>
      ) : (
        <p>{query.isPending ? t('Ouverture de la séance…') : t('Cet écran n’est plus relié à la table.')}</p>
      )}
    </main>
  )
}
