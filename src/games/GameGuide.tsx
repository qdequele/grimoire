import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth'
import type { Session } from '@/sessions/model'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '@/i18n/t'
import type { StoryItemChoice } from '@/items/GiveItemDialog'
import { usePreparation } from '@/preparation/api'
import type { Mode } from '@/preparation/model'
import type { StoryContent } from '@/stories/api'
import type { ScreenControl } from './screen'
import type { TableMember } from './TableLinksDialog'
import { GuideDialog } from './GuideDialog'

/** Own the control in the actual game toolbar. The private guide stays in
 * the host app. It has no path to the ambient screen or companion state. */
export function GameGuide({ frame, control, content, gameId, party, items, showSheet }: {
  frame: Document
  control: ScreenControl
  content: StoryContent
  gameId: string
  party: TableMember[]
  items: StoryItemChoice[]
  showSheet: (id: string) => void
}) {
  const t = useT()
  const { session } = useAuth()
  const cache = useQueryClient()
  const preparation = usePreparation('game_id', gameId)
  const [mode, setMode] = useState<Mode>()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const toolbar = frame.querySelector('#qa .qa-tools')
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k'
        || event.isComposing || event.defaultPrevented || document.querySelector('[role="dialog"]')) return
      const target = event.target as HTMLElement | null
      if (target?.isContentEditable || target?.matches?.('input,textarea,select')) return
      event.preventDefault()
      event.stopPropagation()
      setOpen(true)
    }
    const engine = frame.defaultView
    engine?.addEventListener('keydown', shortcut, true)
    window.addEventListener('keydown', shortcut, true)
    return () => {
      engine?.removeEventListener('keydown', shortcut, true)
      window.removeEventListener('keydown', shortcut, true)
    }
  }, [frame])

  return (
    <>
      {toolbar && createPortal(
        <button ref={trigger} id="qaGuide" type="button" className="btn ico" title={t('Guide du gardien · Ctrl / ⌘ K')}
          aria-label={t('Guide du gardien')} aria-keyshortcuts="Control+k Meta+k" aria-haspopup="dialog"
          onClick={() => setOpen(true)}>
          <Search aria-hidden="true" /> {t('Guide')}
        </button>, toolbar,
      )}
      {open && (
        <GuideDialog seen={cache.getQueryData<Session>(['evening',session?.user.id,gameId])?.discoveries} content={content} sceneId={control.currentScene} draft={preparation.data?.draft}
          unavailable={preparation.isError} party={party} items={items} showSheet={showSheet}
          mode={mode ?? preparation.data?.draft.mode ?? 'standard'} setMode={setMode}
          close={() => {
            setOpen(false)
            requestAnimationFrame(() => trigger.current?.focus())
          }} />
      )}
    </>
  )
}
