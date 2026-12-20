import { ArrowRight, Check, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '@/characters/Avatar'
import { portraitUrl } from '@/characters/pregens/portrait'
import { Button } from '@/components/ui/button'
import { successLevel } from '@/engine/dice'
import { useT, type T } from '@/i18n/t'
import { PREGENS } from '@/characters/pregens/pregens'

/** A self-contained practice case with fixed examples. No host, game or network access. */
function beats(t: T, a: string, b: string) {
  return [
    {
      speaker: a,
      line: t('Je fouille le guichet. Quelqu’un a dû laisser une trace.'),
      context: t('Un billet doit les conduire au quai 7. Le billet est indispensable. Le risque, c’est de faire du bruit.'),
      roll: { label: t('Fouille'), value: 60, result: 74 },
      choices: [
        [t('Donner le billet, avec une complication'), t('« Tu trouves le billet. La vitre se brise et des pas résonnent dans le hall. » L’échec crée un danger et l’enquête avance.')],
        [t('Garder le billet caché'), t('Ils perdent cette piste. Pour éviter une impasse, la contrôleuse entend le bruit, entre et leur tend le billet en demandant des explications.')],
      ],
    },
    {
      speaker: b,
      line: t('Je regarde le billet à la lumière de ma lampe.'),
      context: t('Montre ce que les deux investigateurs peuvent lire. Garde la cause du phénomène pour toi.'),
      handout: true,
      choices: [
        [t('Demander ce qui les trouble'), t('Ils repèrent la date de demain et leurs propres noms. Laisse un silence avant de décrire le prochain bruit.')],
        [t('Décrire la date qui change'), t('Les chiffres bougent sous leurs yeux. En montrant un détail impossible, tu leur laisses le plaisir de formuler leur théorie.')],
      ],
    },
    {
      speaker: a,
      line: t('Sur le quai, mon reflet dans la vitre du train me tourne le dos…'),
      context: t('Pour cet exemple, la perte de santé mentale est de 0 en cas de réussite et de 2 en cas d’échec.'),
      roll: { label: 'SAN', value: 55, result: 68 },
      choices: [
        [t('Retirer 2 points et décrire un réflexe'), t('La santé mentale passe de 55 à 53. « Ta lampe tombe. » Rends aussitôt la main au joueur pour décider de la suite.')],
        [t('Demander au joueur de choisir sa réaction'), t('Le jet a échoué. Compte les 2 points perdus, puis propose un réflexe bref au joueur. Laisse-le choisir comment il reprend ses esprits.')],
      ],
    },
    {
      speaker: b,
      line: t('Je refuse de monter. Je cours au poste d’aiguillage pour arrêter le train.'),
      context: t('Tu avais préparé l’intérieur du train. Le poste d’aiguillage ne figure pas dans tes notes.'),
      choices: [
        [t('Déplacer la découverte au poste'), t('Le registre du poste donne la destination du train. La décision des joueurs change le lieu et la suite de l’enquête reste jouable.')],
        [t('Demander comment arrêter le train'), t('Écoute leur idée, annonce ce qu’ils risquent et ne demande un jet que si l’issue est incertaine. Le train peut s’arrêter ou passer en laissant derrière lui une valise.')],
      ],
    },
  ] as const
}

export function Rehearsal({ finish }: { finish: () => void }) {
  const t = useT()
  const [step, setStep] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [answer, setAnswer] = useState<number>()
  const [a, b] = PREGENS
  const scene = beats(t, a.name, b.name)
  const beat = scene[step]
  const speaker = beat.speaker === a.name ? a : b
  const roll = 'roll' in beat ? beat.roll : null
  function go(to: number) {
    setStep(to)
    setAnswer(undefined)
    setRevealed(false)
  }
  return (
    <section className="flex min-w-0 flex-col gap-5">
      <div>
        <p className="eyebrow">{t('Répétition · 5 min')} · {step + 1} / {scene.length}</p>
        <h2 className="mt-2 font-heading text-3xl">{t('Le dernier train')}</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('Deux joueurs fictifs, des jets préparés et une gare déserte à minuit. Rien ne sera envoyé à la table ou inscrit dans une vraie partie.')}
      </p>
      <div className="flex items-center gap-4 border-y border-gold/40 py-5">
        <Avatar className="size-16" name={speaker.name} url={portraitUrl(speaker.id)} />
        <div>
          <p className="text-sm text-gold">{speaker.name}</p>
          <blockquote className="font-serif text-2xl leading-snug italic">{t('« {quote} »', { quote: beat.line })}</blockquote>
        </div>
      </div>
      <p>{beat.context}</p>
      {!revealed && (roll || 'handout' in beat) ? (
        <Button className="h-auto min-h-11 w-fit whitespace-normal" onClick={() => setRevealed(true)}>
          {roll ? t('Simuler le jet · {skill} {score}%', { skill: roll.label, score: roll.value }) : t('Montrer le billet fictif')}
        </Button>
      ) : (
        <>
          {roll && (
            <p role="status" className="font-heading text-2xl text-gold">
              {roll.result} / {roll.value} · {successLevel(roll.result, roll.value) === 'failure' ? t('Échec') : t('Réussite')}
            </p>
          )}
          {'handout' in beat && (
            <figure className="space-y-2 border-y-2 border-dashed border-stone-700 bg-[#efe6cf] p-5 text-center text-[#2b2416]">
              <figcaption className="font-heading text-xl">{t('Quai 7 · Aller simple')}</figcaption>
              <p className="font-serif text-lg">{a.name} · {b.name}</p>
              <p className="text-sm tracking-widest uppercase">{t('Départ demain à 00 h 07')}</p>
            </figure>
          )}
          <div className="space-y-2" role="group" aria-label={t('Que fais-tu ?')}>
            {beat.choices.map(([choice], i) => (
              <Button key={i} aria-pressed={answer === i} className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal"
                variant={answer === i ? 'default' : 'outline'} onClick={() => setAnswer(i)}>{choice}</Button>
            ))}
          </div>
          {answer !== undefined && (
            <div className="space-y-4">
              <p role="status" className="border-l-2 border-gold pl-4 font-serif text-xl">{beat.choices[answer][1]}</p>
              {step < scene.length - 1
                ? <Button onClick={() => go(step + 1)}>{t('Continuer')} <ArrowRight /></Button>
                : <Button onClick={finish}><Check /> {t('Terminer la répétition')}</Button>}
            </div>
          )}
        </>
      )}
      <Button variant="ghost" className="w-fit" onClick={() => go(0)}><RotateCcw /> {t('Recommencer')}</Button>
    </section>
  )
}
