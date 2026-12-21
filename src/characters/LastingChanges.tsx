import { useT } from '@/i18n/t'
import { lastingChanges, type CharacterData } from './character'

export function LastingChanges({ data }: { data?: CharacterData }) {
  const t = useT()
  const labels = { wound: t('Blessure persistante'), possession: t('Possession'), bond: t('Lien personnel') }
  const changes = lastingChanges(data)
  if (!changes.length) return null
  return (
    <ul className="space-y-1 text-sm wrap-anywhere">
      {changes.map((row) => (
        <li key={row.id}>
          <span className="text-gold">{labels[row.kind]}</span> · {row.label}
        </li>
      ))}
    </ul>
  )
}
