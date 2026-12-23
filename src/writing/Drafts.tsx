// The stories being written that aren't playable yet, above "Mes histoires".
import { useMutation } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { deletePack } from '@/stories/packStorage'
import { asPack, useOutlines, workshop } from './api'

export function Drafts() {
  const t = useT()
  const outlines = useOutlines()
  const [asked, ask] = useState<string>()
  const discard = useMutation({
    mutationFn: async (id: string) => {
      const m = await workshop('get', { id })
      await workshop('discard', { id, version: m.version })
      if (m.pack_revision) await deletePack(asPack(m)).catch(() => {})
    },
    onSuccess: () => ask(undefined),
    onError: () => toast.error(t('Impossible de supprimer le brouillon. Réessaie.')),
    onSettled: () => outlines.refetch(),
  })
  const drafts = outlines.data?.filter((d) => !d.story) ?? []
  if (!drafts.length) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="eyebrow">{t('Brouillons')}</h2>
      <ul>
        {drafts.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-2 border-b border-gold/30 py-2">
            <Link to={`/write/${d.id}`} className="min-w-0 flex-1 hover:text-gold">
              <span className="font-heading text-xl wrap-anywhere">{d.title || t('Sans titre')}</span>
              <span className="text-sm text-muted-foreground"> · {t.date(d.updated)}</span>
            </Link>
            {asked === d.id ? (
              <>
                <Button size="sm" variant="destructive" disabled={discard.isPending} onClick={() => discard.mutate(d.id)}>{t('Supprimer le brouillon')}</Button>
                <Button size="sm" variant="ghost" onClick={() => ask(undefined)}>{t('Annuler')}</Button>
              </>
            ) : (
              <Button size="icon-sm" variant="ghost" aria-label={t('Supprimer le brouillon « {title} »', { title: d.title || t('Sans titre') })} onClick={() => ask(d.id)}><Trash2 /></Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
