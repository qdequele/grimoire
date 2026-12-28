import { publicAction } from '@/lib/analytics'
import { useMemo, useState } from 'react'
import { useT } from '@/i18n/t'
import { randomMap } from '@/maps/kit/random'
import { renderMap, type Audience } from '@/maps/kit/render'
import { Chip } from './parts'

export default function MapDemo() {
  const t = useT()
  const [audience, setAudience] = useState<Audience>('keeper')
  // This crypt has a hidden shrine in the upper right.
  const src = useMemo(() => {
    const svg = renderMap(randomMap('underground', 7, t.lang), { audience, lang: t.lang })
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  }, [audience, t.lang])

  return (
    <figure className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Chip on={audience === 'keeper'} onClick={() => setAudience('keeper')}>{t('Vue du gardien')}</Chip>
        <Chip on={audience === 'players'} onClick={() => { publicAction('map_preview'); setAudience('players') }}>{t('Vue des joueurs')}</Chip>
      </div>
      <img className="w-full" src={src} alt={t('Plan de la crypte')} />
      <figcaption className="text-sm text-muted-foreground" aria-live="polite">
        {audience === 'keeper' ? t('En haut à droite, le sanctuaire et son passage secret.') : t('Le sanctuaire et son accès disparaissent du plan des joueurs.')}
      </figcaption>
    </figure>
  )
}
