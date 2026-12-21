import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useT } from '@/i18n/t'
import type { Identity } from './api'

/** An explicit fetch, in memory only. Discard the blob when the session,
 * recipient or card is no longer visible. */
export function Picture({ identity, card, alt }: { identity: Identity; card: string; alt: string }) {
  const t = useT()
  const [url, set] = useState<string>()
  const [open, view] = useState(false)
  const [error, warn] = useState(false)
  const code = 'code' in identity ? identity.code : undefined
  const device = 'device' in identity ? identity.device : undefined
  useEffect(() => {
    if (!open) return
    let current: string | undefined
    const controller = new AbortController()
    async function read() {
      const { data } = await supabase.functions.invoke<Blob>('session-image', {
        body: { code, device, card },
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!(data instanceof Blob)) {
        warn(true)
        return
      }
      current = URL.createObjectURL(data)
      set(current)
    }
    void read().catch(() => {
      if (!controller.signal.aborted) warn(true)
    })
    return () => {
      controller.abort()
      if (current) URL.revokeObjectURL(current)
    }
  }, [card, code, device, open])
  return (
    <figure className="space-y-2">
      {url && <img className="max-h-[70svh] max-w-full object-contain" src={url} alt={alt} />}
      <figcaption className="text-sm">{alt}</figcaption>
      {error && <p role="alert">{t('Image indisponible.')}</p>}
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          view(!open)
          warn(false)
          set(undefined)
        }}
      >
        {open ? t('Fermer l’image') : t('Voir l’image')}
      </Button>
    </figure>
  )
}
