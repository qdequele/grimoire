import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth'
import type { Json } from './database.types'
import { supabase } from './supabase'

export type Original<T> = { id: string; revision: number; body: T }
type Change<T> = { body: T; original?: Original<T> } | { remove: Original<T> }

/** The copy opened in an editor keeps its revision, even if another tab updates the list. */
export function useCreations<T>(kind: 'map' | 'item', parse: (raw: unknown) => T | null, enabled = true) {
  const owner = useAuth().session?.user.id
  const client = useQueryClient()
  const queryKey = ['keeper_creations', owner, kind]
  const collection = useQuery({
    queryKey,
    enabled: enabled && !!owner,
    staleTime: 0,
    queryFn: async () => {
      const { data } = await supabase.from('keeper_creations').select('id,revision,body')
        .eq('kind', kind).eq('owner_id', owner!).order('id').throwOnError()
      return data.flatMap(row => {
        const body = parse(row.body)
        return body ? [{ ...row, body }] : []
      })
    },
  })
  const change = useMutation({
    mutationFn: async (action: Change<T>) => {
      const table = supabase.from('keeper_creations')
      const previous = 'remove' in action ? action.remove : action.original
      const body = 'body' in action ? action.body as unknown as Json : null
      const request = !previous ? table.insert({ kind, body })
        : ('remove' in action ? table.delete() : table.update({ body, revision: previous.revision + 1 }))
          .eq('id', previous.id).eq('revision', previous.revision).eq('kind', kind)
      const { data } = await request.select('id,revision').single().throwOnError()
      return data
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  })
  return { entries: collection.data ?? [], error: collection.error, change }
}
