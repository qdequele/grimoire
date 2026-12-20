import { ArrowRight, BookOpen, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { useDiscardPreparation, useOpenPreparations } from './api'

/** Preparations stay separate from the list of games actually in progress. */
export function HomePreparation({ returning }: { returning: boolean }) {
  const t = useT()
  const open = useOpenPreparations()
  const discard = useDiscardPreparation()
  const [confirm, setConfirm] = useState<string>()
  const started = Boolean(open.data?.length)
  return (
    <section className="flex flex-col gap-4">
      {started && (
        <div className="flex flex-col gap-2">
          <h2 className="eyebrow">{t('En préparation')}</h2>
          {open.data?.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center gap-2 border-b border-gold/30 py-2">
              <Link to={`/prepare/${row.id}`} className="group min-w-0 flex-1">
                <h3 className="font-heading text-xl wrap-anywhere group-hover:text-gold">{row.story?.title}</h3>
                <span className="text-sm text-gold">{t('Reprendre la préparation')} →</span>
              </Link>
              <Button variant="ghost" size="icon" aria-label={t('Supprimer la préparation de {title}', { title: row.story?.title ?? '' })}
                onClick={() => { discard.reset(); setConfirm(row.id) }}><Trash2 /></Button>
              {confirm === row.id && (
                <div className="flex w-full flex-wrap gap-2">
                  <p className="w-full text-sm">{t('Supprimer cette préparation et ses notes privées ?')}</p>
                  <Button size="sm" variant="destructive" disabled={discard.isPending}
                    onClick={() => discard.mutate(row, { onSuccess: () => setConfirm(undefined) })}>{t('Supprimer')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(undefined)}>{t('Annuler')}</Button>
                  {discard.error && <p role="alert">{t('La préparation a changé ou n’est plus disponible.')}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {returning || started ? (
        <Link to="/first-game" className="flex items-center gap-2 text-sm text-gold hover:underline">
          <BookOpen className="size-4" /> {t('Préparer une partie guidée')}
        </Link>
      ) : (
        <Link to="/first-game" className="group flex flex-col gap-3 border border-gold/50 bg-card p-5 hover:border-gold sm:p-7">
          <p className="eyebrow">{t('Guide du gardien')}</p>
          <h2 className="font-heading text-3xl">{t('Ma première partie')}</h2>
          <p className="font-serif text-xl leading-snug">{t('Trouve une histoire pour ton groupe, réunis tes investigateurs et répète une scène avant le grand soir.')}</p>
          <span className="flex items-center gap-2 text-gold group-hover:underline">
            {t('Commencer la préparation')} <ArrowRight className="size-4" />
          </span>
        </Link>
      )}
    </section>
  )
}
