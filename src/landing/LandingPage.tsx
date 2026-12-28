import { BookOpen, Dices, FolderOpen, Users } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { Link } from 'react-router'
import { PageLang, useT } from '@/i18n/t'
import { LegalLinks } from '@/legal/LegalPage'
import { LANG_LABEL, useLang, type Lang } from '@/settings/lang'
import { Epigraph, Masthead, SkinToggle } from '@/theme/Masthead'
import { AmbianceDemo } from './AmbianceDemo'
import { CombatDemo } from './CombatDemo'
import { CreatorDemo } from './CreatorDemo'
import { KeeperPreview } from './KeeperPreview'
import { DiceDemo } from './DiceDemo'
import { Feature, LinkButton, SectionTitle, Showcase } from './parts'
import { ProgressDemo } from './ProgressDemo'
import { SoundDemo } from './SoundDemo'
import { usePublicHead } from '@/tools/usePublicHead'
import { HOME, TOOL_PATHS, type ToolKind } from '@/tools/pages'

const MapDemo = lazy(() => import('./MapDemo'))

const SIGN_UP = '/login?mode=signup'

function LangSwitch() {
  const { lang } = useT()
  const other = lang === 'fr' ? 'en' : 'fr'
  return (
    <Link
      to={HOME[other]}
      hrefLang={other}
      lang={other}
      aria-label={LANG_LABEL[other]}
      className="text-xs tracking-[0.14em] text-muted-foreground uppercase hover:text-gold"
    >
      {/* "EN" on phones: the header has no room for "English" next to the sign-in button. */}
      <span className="sm:hidden">{other}</span>
      <span className="hidden sm:inline">{LANG_LABEL[other]}</span>
    </Link>
  )
}

/** One way to get a story: a title, a few lines, and the steps it goes through. */
function StoryPath({ title, text, steps }: { title: string; text: string; steps: string[] }) {
  return (
    <li className="flex flex-col gap-3 border border-border bg-card p-5">
      <h3 className="flex items-baseline gap-3 font-heading text-2xl leading-tight">
        <span aria-hidden="true" className="diamond" />
        {title}
      </h3>
      <p className="font-serif text-lg leading-relaxed text-muted-foreground">{text}</p>
      <ol className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-3 text-[0.6875rem] tracking-[0.12em] text-muted-foreground uppercase">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true" className="text-gold">→</span>}
            {s}
          </li>
        ))}
      </ol>
    </li>
  )
}

export function LandingPage({ lang }: { lang: Lang }) {
  usePublicHead()
  // Keep the sign-in flow in the same language when arriving from a search result.
  const setLang = useLang((s) => s.setLang)
  useEffect(() => setLang(lang), [lang, setLang])
  return <PageLang value={lang}><LandingContent /></PageLang>
}

function LandingContent() {
  const t = useT()

  const sections = [
    { id: 'deroulement', icon: Dices, label: t('Parties') },
    { id: 'histoires', icon: BookOpen, label: t('Histoires') },
    { id: 'investigateurs', icon: Users, label: t('Investigateurs') },
    { id: 'ressources', icon: FolderOpen, label: t('Ressources') },
  ]

  const steps: [string, string][] = [
    [t('Choisis une histoire'), t('Pars d’un scénario de la bibliothèque ou écris le tien. Ajoute tes notes privées avant la séance.')],
    [t('Réunis les investigateurs'), t('Choisis des prétirés, crée de nouvelles fiches ou retrouve les investigateurs de ta campagne.')],
    [t('Invite la table'), t('Chaque joueur ouvre sa fiche sur son téléphone ou son ordinateur avec un lien ou un QR code, sans compte.')],
    [t('Reprends la partie'), t('Le journal garde les jets et les notes. À la prochaine séance, retrouve la scène où vous vous êtes arrêtés.')],
  ]

  const tools: [ToolKind, string, string][] = [
    ['map', t('Générateur de plans'), t('Dessine un bâtiment, un souterrain ou un paysage et imprime tes plans.')],
    ['dice', t('Lanceur de dés'), t('Un d100 avec dés bonus et de pénalité, et tous les dés du D3 au D100.')],
    ['investigator', t('Créer un investigateur'), t('Pas à pas ou au hasard, avec la fiche prête à imprimer.')],
    ['sheet', t('Fiche d’investigateur vierge'), t('Deux pages A4 à remplir au crayon.')],
    ['cards', t('Cartes d’objets'), t('Près de cent objets illustrés, à imprimer ou télécharger.')],
    ['scenarios', t('Scénarios gratuits'), t('Des histoires originales complètes, à lire, imprimer ou jouer.')],
  ]

  return (
    <div lang={t.lang} className="flex min-h-svh flex-col">
      <header className="app-header sticky top-0 z-20 bg-background/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:gap-4 sm:px-10">
          <Link to={HOME[t.lang]} className="font-heading text-2xl text-gold">Grimoire</Link>
          <nav aria-label={t('Navigation principale')} className="order-last flex w-full justify-between lg:order-none lg:ml-8 lg:w-auto lg:gap-6">
            {sections.map(({ id, icon: Icon, label }) => (
              <a key={id} href={`#${id}`} className="flex flex-col items-center gap-1 text-[0.6875rem] text-muted-foreground hover:text-gold sm:flex-row sm:gap-2 sm:text-sm">
                <Icon size={16} aria-hidden="true" />
                {label}
              </a>
            ))}
          </nav>
          <span className="flex-1" />
          <LangSwitch />
          <LinkButton variant="outline" size="sm" to="/login">{t('Se connecter')}</LinkButton>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-16 px-4 py-8 sm:px-10 lg:gap-24 lg:py-14">
        <section className="grid items-center gap-4 sm:gap-7 lg:grid-cols-[2fr_3fr] lg:gap-10">
          <div className="flex flex-col gap-3 sm:gap-5">
            <Masthead eyebrow={t('Enquête et horreur au d100')} title="Grimoire" />
            <p className="font-serif text-lg leading-relaxed text-pretty sm:text-xl">
              {t('Prépare ton enquête, dessine les lieux et invite tes joueurs. Pendant la partie, tu gardes les indices sous les yeux et tu choisis ce que la table découvre à l’écran.')}
            </p>
            <div className="flex flex-wrap items-center gap-2 max-sm:[&>a]:tracking-[0.055em]! sm:gap-3">
              <LinkButton size="lg" to={SIGN_UP}>{t('Créer un compte')}</LinkButton>
              <LinkButton variant="outline" size="lg" to={TOOL_PATHS.hub[t.lang]}>{t('Outils gratuits')}</LinkButton>
            </div>
            <p className="text-sm text-muted-foreground">{t('Dans le navigateur : ordinateur, tablette ou téléphone. Rien à installer.')}</p>
          </div>
          <KeeperPreview />
        </section>

        <section aria-labelledby="deroulement" className="flex scroll-mt-24 flex-col gap-6">
          <SectionTitle id="deroulement" eyebrow={t('Parties')} title={t('Ta première partie')} />
          <ol className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([title, text], i) => (
              <li key={title} className="flex flex-col gap-2 border-t border-gold/40 pt-4">
                <span className="font-heading text-4xl text-gold" aria-hidden="true">{i + 1}</span>
                <h3 className="font-heading text-xl">{title}</h3>
                <p className="font-serif text-lg leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-gold">
            <a className="hover:underline" href="#des">{t('Les dés')} ↓</a>
            <a className="hover:underline" href="#combat">{t('Le combat')} ↓</a>
            <a className="hover:underline" href="#sons">{t('Les sons')} ↓</a>
          </div>
        </section>

        <section aria-labelledby="histoires" className="flex scroll-mt-24 flex-col gap-6">
          <SectionTitle id="histoires" eyebrow={t('Histoires')} title={t('Ton histoire, comme tu veux l’écrire')} />
          <p className="max-w-3xl font-serif text-lg leading-relaxed text-muted-foreground">
            {t('Écris tes scènes à la main, place les indices et prépare les répliques des personnages. Tu peux aussi partir d’un scénario prêt à jouer ou te faire aider.')}
          </p>
          <ul className="grid gap-6 lg:grid-cols-3">
            <StoryPath
              title={t('Avec le créateur')}
              text={t('Choisis une époque, un lieu et une menace. L’IA propose un plan que tu peux modifier avant de générer les scènes.')}
              steps={[t('Questions'), t('Plan'), t('Scènes')]}
            />
            <StoryPath
              title={t('À partir de tes notes')}
              text={t('Photographie tes notes. L’IA en extrait les scènes, les personnages et les documents à montrer aux joueurs.')}
              steps={[t('Photos'), t('Lecture par l’IA'), t('Histoire')]}
            />
            <StoryPath
              title={t('Avec ton agent')}
              text={t('Relie ChatGPT ou Claude à ta bibliothèque pour écrire une enquête ou retravailler une scène avec ton assistant.')}
              steps={[t('ChatGPT ou Claude'), t('Vérification'), t('Bibliothèque')]}
            />
          </ul>
          <div className="flex flex-wrap items-center gap-4">
            <LinkButton variant="outline" to={TOOL_PATHS.scenarios[t.lang]}>{t('Scénarios gratuits')}</LinkButton>
            <p className="text-sm text-muted-foreground">
              {t('Chaque histoire est aussi un pack que tu peux télécharger, partager et réimporter.')}
            </p>
          </div>
        </section>

        <Showcase
          id="investigateurs"
          eyebrow={t('Investigateurs')}
          title={t('Un investigateur en quelques minutes')}
          text={t('Un assistant pas à pas, au gardien ou sur le téléphone du joueur : il tire les caractéristiques, calcule les valeurs dérivées et répartit les points de compétence.')}
          points={[
            t('Les occupations, leurs compétences et les points à répartir, vérifiés à chaque étape.'),
            t('Un générateur de noms et une aide IA pour le profil : idéologie, personne importante, lieu significatif, traits.'),
            t('Une photo pour chaque investigateur, chez le gardien et sur les téléphones.'),
          ]}
          demo={<CreatorDemo />}
        />

        <section aria-labelledby="ressources" className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div className="flex flex-col items-start gap-5">
            <SectionTitle id="ressources" eyebrow={t('Ressources')} title={t('Une crypte, deux plans')} />
            <p className="font-serif text-lg leading-relaxed text-muted-foreground">
              {t('Dessine les murs, place les objets et marque les passages secrets. Passe à la vue des joueurs pour vérifier ce que tu leur montres avant d’imprimer le plan.')}
            </p>
            <p className="font-serif text-lg leading-relaxed text-muted-foreground">
              {t('Dans ton compte, retrouve tes plans et tes objets pour les réutiliser d’une enquête à l’autre.')}
            </p>
            <LinkButton variant="outline" to={TOOL_PATHS.map[t.lang]}>{t('Dessiner un plan')}</LinkButton>
          </div>
          <Suspense fallback={<div className="aspect-square bg-card" />}>
            {!import.meta.env.SSR && <MapDemo />}
          </Suspense>
        </section>

        <section aria-labelledby="outils" className="flex scroll-mt-24 flex-col gap-10">
          <SectionTitle id="outils" eyebrow={t('Gratuit, sans compte')} title={t('Des outils pour ta prochaine partie')} />
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map(([kind, title, text]) => (
              <li key={kind} className="flex">
                <Link to={TOOL_PATHS[kind][t.lang]} className="group flex w-full flex-col gap-2 border border-border bg-card p-5 hover:border-gold/60">
                  <h3 className="font-heading text-xl leading-tight group-hover:text-gold">{title}</h3>
                  <p className="font-serif text-lg leading-relaxed text-muted-foreground">{text}</p>
                  <span className="mt-auto text-sm text-gold">{t('Ouvrir')} →</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="table" className="flex scroll-mt-24 flex-col gap-12">
          <SectionTitle id="table" eyebrow={t('À la table')} title={t('Tu racontes, Grimoire tient les fils')} />
          <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
            <AmbianceDemo />
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
              <Feature title={t('Le fil de la scène')}>
                {t('Chaque scène avec son texte à lire, ses PNJ, ses indices et ses tests. Jets, combats et santé mentale suivent les règles ; le journal garde tout.')}
              </Feature>
              <Feature title={t("L'écran d'ambiance")}>
                {t('Une télé ou une tablette au milieu de la table : le décor de la scène, la pluie, le brouillard, le feu, et les documents à montrer aux joueurs.')}
              </Feature>
              <Feature title={t('Le narrateur')}>
                {t('Une IA qui connaît la scène en cours t’aide à décrire un lieu, improviser une réplique ou relancer les joueurs.')}
              </Feature>
              <Feature title={t('Le journal de la partie')}>
                {t('Chaque jet, chaque point perdu, chaque note. La partie est gardée dans ton compte et reprend où tu l’as laissée, sur n’importe quel appareil.')}
              </Feature>
            </ul>
          </div>
        </section>

        <Showcase
          id="des"
          eyebrow={t('Les dés')}
          title={t('Les joueurs lancent, le gardien voit tout')}
          text={t('Un lien ou un QR code suffit : pas de compte, pas d’application. Chaque joueur lance ses dés sur son téléphone ; le résultat s’affiche chez le gardien et s’inscrit au journal de la partie.')}
          points={[
            t('Tests de compétence, de caractéristique, de santé mentale et de chance, avec leur niveau de réussite.'),
            t('Dés bonus et de pénalité, et tous les dés du D3 au D100 pour les dégâts.'),
            t('Côté gardien, un jet pour plusieurs investigateurs d’un coup.'),
          ]}
          demo={<DiceDemo />}
          flip
        />

        <Showcase
          id="combat"
          eyebrow={t('Le combat')}
          title={t('Un combat sans calculette')}
          text={t('Choisis les adversaires et les investigateurs engagés : Grimoire les range par DEX, compte les rounds et applique les dégâts selon les règles.')}
          points={[
            t('Blessure grave, inconscience, agonie et mort : l’état suit les points de vie.'),
            t('Les attaques et la protection de chaque créature, prêtes à lancer.'),
            t('Tout s’écrit au journal, round par round.'),
          ]}
          demo={<CombatDemo />}
        />

        <Showcase
          id="sons"
          eyebrow={t('Les sons')}
          title={t('Une table de mixage pour l’angoisse')}
          text={t('Chaque scène propose ses ambiances. Mélange la pluie, le vent et une horloge, puis lâche un coup de tonnerre au bon moment.')}
          points={[
            t('Des ambiances en boucle qui se fondent l’une dans l’autre, un volume pour chacune.'),
            t('Des bruitages à déclencher d’un geste : portes, pas, loups, orage.'),
            t('Le son peut aussi passer par l’écran d’ambiance.'),
          ]}
          demo={<SoundDemo />}
          flip
        />

        <Showcase
          id="progression"
          eyebrow={t('Au long cours')}
          title={t('Tes investigateurs grandissent d’une partie à l’autre')}
          text={t('Les investigateurs vivent dans ton compte, pas dans une partie. Coche les compétences réussies pendant le jeu ; la phase d’amélioration les fait progresser, et ils arrivent plus forts à la partie suivante.')}
          points={[
            t('Compétences, santé mentale et historique suivent l’investigateur dans chaque nouvelle partie.'),
            t('Chaque joueur retrouve les siens : la page Joueurs résume leurs investigateurs et leurs progrès.'),
          ]}
          demo={<ProgressDemo />}
          flip
        />

        <section className="grid items-center gap-10 border-t border-gold/40 pt-12 lg:grid-cols-2 lg:gap-16">
          <Epigraph quote={t("La lampe du phare s'est éteinte il y a trois nuits. Quelqu'un doit aller voir.")} />
          <div className="flex flex-col gap-4 lg:items-start">
            <p className="font-serif text-xl">{t('Ta prochaine partie commence ici.')}</p>
            <div className="flex flex-wrap gap-3">
              <LinkButton size="lg" to={SIGN_UP}>{t('Créer un compte')}</LinkButton>
              <LinkButton variant="ghost" size="lg" to="/login">{t('Se connecter')}</LinkButton>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 pb-6 sm:px-10">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <LegalLinks t={t} />
          <Link to={TOOL_PATHS.hub[t.lang]} className="text-xs tracking-[0.14em] text-muted-foreground uppercase hover:text-gold">{t('Outils gratuits')}</Link>
        </div>
        <SkinToggle />
      </footer>
    </div>
  )
}
