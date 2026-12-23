// The parties kept for later ("Garder pour plus tard" on a story's page).
import { Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { useDiscardPreparation, useOpenPreparations } from '@/preparation/api'
import { useState } from 'react'

export function Prepared() {
  const t = useT()
  const open = useOpenPreparations()
  const discard = useDiscardPreparation()
  const [asked, ask] = useState<string>()
  if (!open.data?.length) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="eyebrow">{t('En préparation')}</h2>
      {open.data.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center gap-2 border-b border-gold/30 py-2">
          <Link to={`/stories/${row.story_id}`} className="min-w-0 flex-1 font-heading text-xl wrap-anywhere hover:text-gold">{row.story?.title}</Link>
          {asked === row.id ? (
            <>
              <Button size="sm" variant="destructive" disabled={discard.isPending}
                onClick={() => discard.mutate(row, { onError: () => toast.error(t('La préparation a changé ou n’est plus disponible.')) })}>{t('Supprimer')}</Button>
              <Button size="sm" variant="ghost" onClick={() => ask(undefined)}>{t('Annuler')}</Button>
            </>
          ) : (
            <Button variant="ghost" size="icon-sm" aria-label={t('Supprimer la préparation de {title}', { title: row.story?.title ?? '' })} onClick={() => ask(row.id)}><Trash2 /></Button>
          )}
        </div>
      ))}
    </section>
  )
}
