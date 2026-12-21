import { useEffect, useRef, useState } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router'
import { replaceEqualDeep, useQueryClient } from '@tanstack/react-query'
import { storyKeys } from '@/stories/api'
import { stage, workshop, writingKey, type Manuscript } from './api'
import { graphSchema, type Book } from './graph'
import { editableStory } from '@/stories/pack'
import { forgetDraft, keepDraft, readDraft } from './recovery'

export type Change = (edit: (book: Book) => void) => void
const remember = (items: Book[], more: Book) => [...items.slice(-29), more]

export function useManuscript(initial: Manuscript) {
  const qc = useQueryClient()
  const [saved, setSaved] = useState(initial)
  const [recovered] = useState(() => {
    const prior = readDraft(initial) as Book | undefined
    if (
      !prior ||
      !editableStory(prior) ||
      (prior.investigation && !graphSchema.safeParse(prior.investigation).success)
    )
      return
    if (replaceEqualDeep(initial.body, prior) === initial.body) return
    return prior
  })
  const [backup, rememberBackup] = useState<Book | false | undefined>(recovered)
  const [body, setBody] = useState(recovered ?? initial.body)
  const [past, back] = useState<Book[]>([])
  const [future, forward] = useState<Book[]>([])
  const [writing, save] = useState(false)
  const [busy, lock] = useState(false)
  const [problem, fail] = useState('')
  const [remote, setRemote] = useState<Manuscript | undefined>(recovered ? initial : undefined)
  const attempted = useRef<Book | undefined>(undefined)
  const dirty = body !== saved.body
  const change: Change = (edit) => {
    const copy = structuredClone(body)
    edit(copy)
    back(remember(past, body))
    forward([])
    setBody(copy)
  }
  const undo = () => {
    if (!past.length) return
    forward(remember(future, body))
    setBody(past.at(-1)!)
    back(past.slice(0, -1))
  }
  const redo = () => {
    if (!future.length) return
    back(remember(past, body))
    setBody(future.at(-1)!)
    forward(future.slice(0, -1))
  }
  function accept(updated: Manuscript) {
    forgetDraft(updated)
    rememberBackup(undefined)
    setSaved(updated)
    setBody(updated.body)
    setRemote(undefined)
    fail('')
    back([])
    forward([])
    attempted.current = undefined
    void qc.invalidateQueries({ queryKey: writingKey })
  }
  useEffect(() => {
    if (!dirty || writing || busy || problem || remote) return
    const timer = setTimeout(async () => {
      save(true)
      try {
        const updated = await workshop('save', { id: saved.id, version: saved.version, body })
        attempted.current = undefined
        forgetDraft(updated)
        rememberBackup(undefined)
        setSaved({ ...updated, body })
        void qc.invalidateQueries({ queryKey: writingKey })
      } catch (e) {
        if ((e as Error).message === 'draft_changed') {
          const newer = await workshop('get', { id: saved.id }).catch(() => null)
          const prev = attempted.current
          if (newer && prev && replaceEqualDeep(prev, newer.body) === prev) {
            setSaved({ ...newer, body: prev })
            attempted.current = undefined
          } else if (newer) setRemote(newer)
          else fail('save')
        } else {
          attempted.current = body
          fail('save')
        }
      } finally {
        save(false)
      }
    }, 550)
    return () => clearTimeout(timer)
  }, [body, dirty, writing, saved, problem, busy, remote, qc])

  useBeforeUnload((e) => {
    if (dirty || busy) e.preventDefault()
  })
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => (dirty || busy) && currentLocation.pathname !== nextLocation.pathname,
  )
  useEffect(() => {
    if (blocker.state === 'blocked' && !dirty && !busy) blocker.proceed()
  }, [dirty, busy, blocker])
  async function commit(revision?: string, file?: File) {
    if (dirty || busy || writing || remote) return
    lock(true)
    try {
      const updated = revision
        ? await workshop('restore', { id: saved.id, version: saved.version, revision })
        : await stage(saved, file)
      if (file) {
        setSaved({ ...updated, body })
        fail('')
      } else {
        accept(updated)
        if (!revision) void qc.invalidateQueries({ queryKey: storyKeys.all })
      }
    } catch (e) {
      const message = (e as Error).message
      if (message === 'draft_changed') {
        const latest = await workshop('get', { id: saved.id }).catch(() => null)
        if (latest) setRemote(latest)
        else fail('save')
      } else fail(file ? 'image' : message || 'save')
    } finally {
      lock(false)
    }
  }
  return {
    saved,
    body,
    change,
    dirty,
    writing,
    busy,
    problem,
    remote,
    commit,
    blocker,
    undo: past.length ? undo : undefined,
    redo: future.length ? redo : undefined,
    recovered: !!recovered && remote === initial,
    backup: backup === body ? 'stored' : backup === false ? 'unavailable' : 'none',
    keep: () => rememberBackup(keepDraft(saved, body) ? body : false),
    retry: () => fail(''),
    reload: () => {
      if (remote) accept(remote)
    },
    resolve: () => {
      if (remote) {
        setSaved(remote)
        setRemote(undefined)
        fail('')
      }
    },
  }
}
