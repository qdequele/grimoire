import { useCreations } from '@/lib/creations'
import { parseCard } from './item'

export function useItemCollection(enabled = true) {
  return useCreations('item', raw => parseCard(raw).card, enabled)
}
