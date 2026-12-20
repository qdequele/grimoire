import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router'
import { preparationKeys, saveDraft, type Preparation } from './api'
import type { Draft } from './model'

export type Edit = (patch: Partial<Draft>) => void

/** Keep an in-progress edit separate from query data. Serialize saves so typing
 * while a request is in flight always schedules another write at its new revision. */
export function useDraftEditor(initial: Preparation) {
  const client = useQueryClient()
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial.draft)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<'failed' | 'conflict' | null>(null)
  const unconfirmed = useRef<Draft | undefined>(undefined)
  const dirty = saved.draft !== draft
  const edit: Edit = (patch) => setDraft((old) => ({ ...old, ...patch }))

  useEffect(() => {
    if (!dirty || saving || problem) return
    const timeout = window.setTimeout(async () => {
      setSaving(true)
      try {
        const result = await saveDraft(saved.id, saved.revision, draft, unconfirmed.current)
        if (result === null) {
          setProblem('conflict')
        } else {
          unconfirmed.current = undefined
          const updated = { ...saved, ...result }
          setSaved(updated)
          client.setQueryData(preparationKeys.one('id', saved.owner_id, saved.id), updated)
          void client.invalidateQueries({ queryKey: preparationKeys.open })
        }
      } catch {
        unconfirmed.current = draft
        setProblem('failed')
      } finally {
        setSaving(false)
      }
    }, 350)
    return () => window.clearTimeout(timeout)
  }, [client, dirty, draft, problem, saved, saving])

  useBeforeUnload((event) => {
    if (dirty) event.preventDefault()
  })
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (blocker.state === 'blocked' && !dirty) blocker.proceed()
  }, [blocker, dirty])

  return { draft, edit, saved, dirty, problem, retry: () => setProblem(null), blocker }
}
