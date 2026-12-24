import { Prepared } from './Prepared'
import { ArrowRight, Dices, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { useProfile } from '@/auth/auth'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useMyGames } from '@/games/api'
import { useT } from '@/i18n/t'

export function HomePage() {
  const t = useT()
  const name = useProfile().data?.display_name
  const games = useMyGames()
  return (
    <div className="space-y-9">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="space-y-2">
          <p className="eyebrow">{name ? t('Bonsoir, {name}', { name }) : t('Bonsoir')}</p>
          <h1 className="font-heading text-5xl">{t('Parties')}</h1>
        </div>
        <Button size="lg" render={<Link to="/stories" />} nativeButton={false}>
          <Plus />{t('Nouvelle partie')}
        </Button>
      </header>
      {games.isPending && <Skeleton className="h-32" />}
      {games.error && <p role="alert">{t('Impossible de charger le dossier.')}</p>}
      {games.data?.length === 0 && (
        <div className="flex flex-col items-center gap-4 border-y border-gold/30 bg-card/60 px-6 py-12 text-center">
          <Dices className="size-9 text-gold" />
          <h2 className="font-heading text-3xl">{t('Ma première partie')}</h2>
          <p className="max-w-md font-serif text-xl text-muted-foreground">
            {t("choisir l'histoire puis les investigateurs")}
          </p>
        </div>
      )}
      {!!games.data?.length && (
        <section className="space-y-3">
          <h2 className="eyebrow">{t('Parties en cours')}</h2>
          {games.data.map(g => (
            <Link key={g.id} to={`/games/${g.id}`} className="flex flex-wrap items-center justify-between gap-4 border border-gold/30 bg-card p-5 hover:border-gold">
              <div>
                <h3 className="font-heading text-2xl">{g.title ?? t('Histoire supprimée')}</h3>
                <p className="text-sm text-muted-foreground">
                  {t.date(g.updated_at)} · {t.n(g.investigators, '{n} investigateur', '{n} investigateurs')}
                </p>
              </div>
              <span className="flex items-center gap-2 text-sm text-gold">{t('Reprendre la partie')} <ArrowRight className="size-4" /></span>
            </Link>
          ))}
        </section>
      )}
      <Prepared />
      <section className="space-y-4">
        <Link to="/campaigns" className="flex items-center justify-between border-t border-gold/30 pt-5 hover:text-gold">
          <div>
            <h2 className="font-heading text-2xl">{t('Campagnes')}</h2>
            <p className="text-sm text-muted-foreground">{t('tes parties et leurs résumés')}</p>
          </div>
          <ArrowRight className="size-5 text-gold" />
        </Link>
      </section>
    </div>
  )
}
