import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { ArrowRight, Feather } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { deletePack } from '@/stories/packStorage'
import { useMyStories } from '@/stories/api'
import { useT } from '@/i18n/t'
import { Section } from '@/sessions/Common'
import { lastTrain } from './lastTrain'
import { asPack, useOutlines, workshop, writingKey } from './api'

export function DeskPage() {
  const t = useT()
  const items = useOutlines()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const stories = useMyStories()
  const [title, type] = useState('')
  const [remove, set] = useState<string>()
  const open = useMutation({
    mutationFn: async (story?: string) =>
      story === 'example'
        ? workshop('example', { id: crypto.randomUUID(), body: lastTrain(t) })
        : story
          ? workshop('edit', { story })
          : workshop('new', {
              id: crypto.randomUUID(),
              title: title.trim(),
              lang: t.lang,
              act: t('Premier acte'),
              scene: t('Ouverture'),
            }),
    onSuccess: (m) => {
      void qc.invalidateQueries({ queryKey: writingKey })
      void navigate(`/write/${m.id}`)
    },
  })
  const discard = useMutation({
    mutationFn: async (id: string) => {
      const m = await workshop('get', { id })
      await workshop('discard', { id, version: m.version })
      if (m.pack_revision) await deletePack(asPack(m)).catch(() => {})
    },
    onSuccess: () => {
      set(undefined)
      void items.refetch()
    },
  })
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="eyebrow">{t('Réservé au gardien')}</p>
        <h1 className="font-heading text-4xl sm:text-5xl">{t('Atelier d’écriture')}</h1>
        <p className="max-w-2xl font-serif text-xl text-muted-foreground">
          {t(
            'Pars d’un détail inquiétant. Écris la vérité, puis cherche comment tes amis pourraient la découvrir.',
          )}
        </p>
        <Link to="/community" className="inline-block text-gold underline">
          {t('Catalogue et soumissions')} →
        </Link>
      </header>
      {(open.error || items.error || stories.error || discard.error) && (
        <p role="alert">{t('Impossible de charger le dossier.')}</p>
      )}
      <div className="grid gap-8 md:grid-cols-[1fr_1.2fr] md:gap-14">
        <div className="space-y-7">
          <form
            className="space-y-4 border border-gold/40 bg-card p-6"
            onSubmit={(e) => {
              e.preventDefault()
              open.mutate(undefined)
            }}
          >
            <Feather className="size-6 text-gold" />
            <label className="block space-y-3">
              <span className="font-heading text-2xl">{t('Nouvelle enquête')}</span>
              <Input
                placeholder={t('Titre de l’enquête')}
                maxLength={140}
                className="h-11"
                value={title}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <Button type="submit" disabled={!title.trim() || open.isPending}>
              {t('Commencer à écrire')} <ArrowRight />
            </Button>
          </form>
          <Section title={t('Le dernier train')}>
            <p className="font-serif text-lg">
              {t(
                'Reprends le billet de la répétition. Essaie deux pistes, fais échouer une fouille et découvre deux fins possibles.',
              )}
            </p>
            <p className="text-sm text-muted-foreground">
              {t('Exemple modifiable · 45 min · 1 à 4 joueurs · copie privée')}
            </p>
            <Button variant="outline" disabled={open.isPending} onClick={() => open.mutate('example')}>
              {t('Ouvrir mon exemplaire')}
            </Button>
          </Section>
          <Section title={t('Partir d’une histoire')}>
            <div className="flex flex-wrap gap-4 text-sm text-gold underline">
              <Link to="/stories">{t('Bibliothèque')}</Link>
              <Link to="/stories/create">{t('Créer')}</Link>
              <Link to="/stories/import">{t('Importer')}</Link>
            </div>
            <p className="text-sm">
              {t(
                'Copie une histoire de la bibliothèque ou choisis une de tes histoires privées. Les imports restent privés.',
              )}
            </p>
            {stories.data?.map((row) => (
              <button
                type="button"
                className="block min-h-10 cursor-pointer text-left font-serif text-xl hover:text-gold"
                key={row.id}
                disabled={open.isPending}
                onClick={() => open.mutate(row.id)}
              >
                {row.title} →
              </button>
            ))}
          </Section>
        </div>
        <Section title={t('Mes manuscrits')}>
          {items.data?.length === 0 && <p>{t('Ton premier brouillon apparaîtra ici.')}</p>}
          {items.data?.map((row) => (
            <div key={row.id} className="border-b border-gold/30 pb-4">
              <Link className="block space-y-1 hover:text-gold" to={`/write/${row.id}`}>
                <p className="eyebrow">
                  {t.date(row.updated)} · {row.story ? t('Dans mes histoires') : t('Brouillon')}
                </p>
                <h3 className="font-heading text-2xl">{row.title || t('Nouvelle enquête')} →</h3>
              </Link>
              {!row.story &&
                (remove === row.id ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      variant="destructive"
                      disabled={discard.isPending}
                      onClick={() => discard.mutate(row.id)}
                    >
                      {t('Supprimer le brouillon')}
                    </Button>
                    <Button variant="ghost" onClick={() => set(undefined)}>
                      {t('Annuler')}
                    </Button>
                  </div>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => set(row.id)}>
                    {t('Supprimer')}
                  </Button>
                ))}
            </div>
          ))}
        </Section>
      </div>
    </div>
  )
}
