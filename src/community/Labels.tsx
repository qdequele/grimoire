import { labels } from './words'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import type { Shelf } from './api'

export function Reason({
  shelf,
  id,
  review,
  version,
  report,
  actions,
}: {
  shelf: Shelf
  id: string
  review?: string
  version?: number
  report?: string
  actions: Array<keyof ReturnType<typeof labels>['actions']>
}) {
  const t = useT()
  const [reason, type] = useState('')
  const [done, set] = useState(false)
  const { actions: names } = labels(t)
  return (
    <details className="space-y-2 text-sm">
      <summary className="cursor-pointer text-gold">{names[actions[0]]}</summary>
      {done ? (
        <p role="status">{t('Demande enregistrée.')}</p>
      ) : (
        <>
          <label>
            {t('Motif · au moins cinq caractères')}
            <Textarea value={reason} maxLength={2000} onChange={(e) => type(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <Button
                key={a}
                variant={a === 'remove' ? 'destructive' : 'outline'}
                disabled={shelf.busy || reason.trim().length < 5}
                onClick={async () => {
                  if (await shelf.run(a, { id, review, version, reason, report })) set(true)
                }}
              >
                {names[a]}
              </Button>
            ))}
          </div>
        </>
      )}
    </details>
  )
}
