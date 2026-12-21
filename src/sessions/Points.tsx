import { useT } from '@/i18n/t'
import type { Stats } from './model'

export function Points({ initial, stats }: { initial?: Stats; stats: Stats }) {
  const t = useT()
  const labels = { pv: t('PV'), san: t('SAN'), chance: t('Chance'), pm: t('PM') }
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {(Object.keys(labels) as Array<keyof typeof labels>).map((id) => {
        const changed = initial && initial[id] !== stats[id]
        return (
          <div key={id} className={changed ? 'text-gold' : ''}>
            <dt className="inline">{labels[id]} </dt>
            <dd className="inline font-mono">
              {changed ? initial[id] + ' → ' : ''}
              {stats[id]}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
