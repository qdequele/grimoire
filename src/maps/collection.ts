import { useAuth } from '@/auth/auth'
import { useCreations } from '@/lib/creations'
import { parseMapDoc } from './kit/model'

export function useMapCollection() {
  const owner = useAuth().session?.user.id
  const collection = useCreations('map', raw => {
    const { doc, problems } = parseMapDoc(raw)
    return problems.length ? null : doc
  })
  return { ...collection, storageKey: 'grimoire-map-app:' + owner }
}
