// `/atelier`: everything a keeper can make, in one place. Each block shows what they already have
// and the ways to start something new.
import { ImageUp, Map as MapIcon, ScrollText, Sparkles, SwatchBook, UserPlus, Users, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useCharacters } from '@/characters/api'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { useMyStories } from '@/stories/api'
import { useOutlines } from '@/writing/api'
import { NewStory } from '@/writing/NewStory'

function Craft({ icon: Icon, title, to, meta, text, children }: {
  icon: LucideIcon; title: string; to: string; meta?: string; text: string; children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-4 border border-gold/40 bg-card p-5 sm:p-6">
      <header className="flex items-start gap-3">
        <Icon aria-hidden="true" className="mt-1 size-6 shrink-0 text-gold" />
        <div>
          <h2 className="font-heading text-3xl"><Link to={to} className="hover:text-gold">{title}</Link></h2>
          {meta && <p className="text-sm text-muted-foreground">{meta}</p>}
        </div>
      </header>
      <p className="font-serif text-lg">{text}</p>
      <div className="mt-auto flex flex-wrap gap-2">{children}</div>
    </section>
  )
}

const Go = ({ to, icon: Icon, children, main }: { to: string; icon: LucideIcon; children: string; main?: boolean }) => (
  <Button variant={main ? 'default' : 'outline'} render={<Link to={to} />} nativeButton={false}>
    <Icon data-icon="inline-start" />
    {children}
  </Button>
)

export function AtelierPage() {
  const t = useT()
  const stories = useMyStories()
  const drafts = useOutlines()
  const characters = useCharacters()
  const unpublished = drafts.data?.filter((d) => !d.story).length ?? 0
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-2xl font-serif text-xl text-muted-foreground">
        {t('Tout ce que tu crées pour ta table : tes histoires, tes personnages, tes plans et tes objets.')}
      </p>
      <div className="grid gap-5 lg:grid-cols-2">
        <Craft icon={ScrollText} title={t('Histoires')} to="/stories/mine"
          meta={stories.data && [t.n(stories.data.length, '{n} histoire', '{n} histoires'), unpublished > 0 && t.n(unpublished, '{n} brouillon', '{n} brouillons')].filter(Boolean).join(' · ')}
          text={t('Réponds à quelques questions et l’IA écrit avec toi, ou écris chaque scène toi-même.')}>
          <Go to="/stories/create" icon={Sparkles} main>{t('Créer avec l’IA')}</Go>
          <NewStory />
          <Go to="/stories/import" icon={ImageUp}>{t('Importer')}</Go>
        </Craft>
        <Craft icon={Users} title={t('Investigateurs')} to="/characters/mine"
          meta={characters.data && t.n(characters.data.length, '{n} investigateur', '{n} investigateurs')}
          text={t('Crée un personnage étape par étape, ou pars d’un investigateur prêt à jouer.')}>
          <Go to="/characters/new" icon={UserPlus} main>{t('Nouvel investigateur')}</Go>
          <Go to="/characters" icon={Users}>{t('Investigateurs prêts à jouer')}</Go>
        </Craft>
        <Craft icon={MapIcon} title={t('Plans')} to="/stories/maps"
          text={t('Décris une maison, une crypte ou un village : le plan se dessine, puis tu le retouches.')}>
          <Go to="/stories/maps" icon={MapIcon} main>{t('Dessiner un plan')}</Go>
        </Craft>
        <Craft icon={SwatchBook} title={t('Objets')} to="/characters/objets"
          text={t('Armes, livres, clés et lettres en cartes, à donner aux investigateurs.')}>
          <Go to="/characters/objets" icon={SwatchBook} main>{t('Voir les cartes')}</Go>
        </Craft>
      </div>
    </div>
  )
}

