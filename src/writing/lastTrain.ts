import type { T } from '@/i18n/t'
import type { Book } from './graph'

/** A private, editable continuation of the first practice scene. */
export function lastTrain(t: T): Book {
  const title = t('Le dernier train')
  const office = t('Le guichet verrouillé')
  const platform = t('Le quai sept')
  const box = t('Le poste d’aiguillage')
  const conductor = t('La contrôleuse')
  const ticket = t('Billet de troisième classe')
  const destination = t('Le train va à Sainte-Orme, une gare engloutie depuis vingt ans.')
  const name = t('Sur le billet de demain, une place est réservée à l’un des investigateurs.')
  const backup = t('Au bruit du verre brisé, Jeanne entre et tend le double du billet.')
  const stop = t('Aiguiller le train vers la voie morte')
  const board = t('Monter pour retrouver les disparus')
  return {
    format: 'grimoire-story/1',
    meta: {
      id: 'last-train-' + t.lang,
      title,
      lang: t.lang,
      players: { min: 1, max: 4 },
      era: '1926',
      duration: '45 min',
      setting: t('Une petite gare de montagne'),
      summary: t(
        'À minuit, la cloche sonne pour la première fois depuis la fermeture de la ligne. Votre ami devait vous attendre sous l’horloge.',
      ),
      contentWarnings: [t('Disparition, noyade évoquée, reflets inquiétants')],
    },
    overview: {
      secret: t(
        'Le lac rend les voyageurs disparus si quelqu’un prend leur place. Jeanne a imprimé vos noms pour faire revenir son frère.',
      ),
      steps: [office, platform, box],
      mustNotMiss: [name, destination],
      branches: [stop, board],
      ifStuck: [backup, t('Un télégraphe imprime le nom de la gare sous les eaux.')],
      keeperTips: [t('À un joueur, laisse Jeanne tenir la lampe et suivre les décisions de l’investigateur.')],
    },
    acts: [
      {
        id: 'midnight',
        title: t('Une minute avant minuit'),
        scenes: [
          {
            id: 'office',
            title: office,
            npcs: ['jeanne'],
            handouts: ['ticket'],
            ambience: ['rain-window', 'clock'],
            next: ['platform', 'signal'],
            lead: t(
              'Un ami disparu a laissé un message demandant de venir seul. Décidez ensemble pourquoi le groupe est là.',
            ),
            readAloud: [
              t(
                'Dans le guichet fermé, une machine frappe des lettres une à une. À chaque frappe, une goutte d’eau tombe de la serrure.',
              ),
            ],
            flow: [
              {
                title: t('Récupérer le billet sans bruit'),
                roll: { type: 'skill', options: ['spot-hidden'] },
                text: t('Le risque est de réveiller la gare.'),
                success: t('Le billet glisse sous la porte. La gare reste silencieuse.'),
                failure: backup,
              },
            ],
          },
          {
            id: 'platform',
            title: platform,
            npcs: ['jeanne'],
            next: ['signal', 'board'],
            ambience: ['wind'],
            optional: true,
            readAloud: [
              t(
                'Votre reflet monte dans le wagon avant que la porte s’ouvre. Une voix familière appelle depuis la dernière voiture.',
              ),
            ],
            flow: [
              {
                title: t('Voir le reflet agir seul'),
                roll: { type: 'san', san: '0/2' },
                failure: t('La lampe tombe. Demande à la personne ce qu’elle fait ensuite.'),
              },
            ],
            callout: t('Jeanne finit par avouer le prix du passage. Laisse les joueurs décider qui appeler.'),
          },
          {
            id: 'signal',
            title: box,
            next: ['stop', 'board'],
            optional: true,
            ambience: ['rain'],
            readAloud: [
              t('Sous un registre détrempé, deux leviers vibrent. Celui de gauche porte le nom de votre ami.'),
            ],
            callout: destination + ' ' + t('Le levier droit mène au dépôt désaffecté.'),
          },
          {
            id: 'stop',
            title: stop,
            next: [],
            readAloud: [
              t(
                'Le convoi se défait en pluie. Une valise reste sur les rails. Elle contient vos manteaux, encore chauds.',
              ),
            ],
          },
          {
            id: 'board',
            title: board,
            next: [],
            readAloud: [
              t(
                'Votre ami descend du train. Le receveur attend une réponse. Qui lui rend son billet et qui reste à bord ?',
              ),
            ],
          },
        ],
      },
    ],
    npcs: [
      {
        id: 'jeanne',
        name: 'Jeanne Ravel',
        kind: 'person',
        role: conductor,
        knows: [destination, t('Un voyageur doit monter pour qu’un autre puisse descendre.')],
      },
    ],
    handouts: [
      {
        id: 'ticket',
        title: ticket,
        scene: 'office',
        text: t('18 octobre 1926 · Minuit · Quai 7') + '\n' + t('Un aller simple. Valable demain seulement.'),
      },
    ],
    investigation: {
      conclusions: [
        { id: 'named', title: t('Nos noms figurent sur le billet') },
        { id: 'lake', title: destination },
        { id: 'save', title: stop, ending: true },
        { id: 'cross', title: board, ending: true },
      ],
      clues: [
        {
          id: 'ink',
          scene: 'office',
          text: name,
          source: ticket,
          conclusion: 'named',
          gated: true,
          backup,
          requires: [],
        },
        {
          id: 'witness',
          scene: 'platform',
          text: t('Jeanne reconnaît le nom de la gare.'),
          source: conductor,
          conclusion: 'lake',
          requires: [],
        },
        {
          id: 'ledger',
          scene: 'signal',
          text: t('Le registre donne la destination du convoi.'),
          source: box,
          conclusion: 'lake',
          requires: [],
        },
        {
          id: 'lever',
          scene: 'signal',
          text: t('Le second levier dévie le convoi.'),
          conclusion: 'save',
          requires: ['lake'],
        },
        {
          id: 'exchange',
          scene: 'platform',
          text: t('Les billets permettent un échange.'),
          conclusion: 'cross',
          requires: ['named', 'lake'],
        },
      ],
      places: [
        {
          id: 'valley',
          title: platform,
          scene: 'platform',
          danger: t('Eau noire entre les traverses'),
          playerView: {
            title: t('Le guichet verrouillé'),
            note: t('Une petite clef de cuivre pend près du volet.'),
            tiles: [
              '###w####w###',
              '#..........#',
              'w.:::..##..w',
              '#.::...##..#',
              '#......##..#',
              '###dw##ww###',
              '............',
              '============',
            ],
          },
        },
      ],
      roles: [
        {
          id: 'relative',
          title: t('Un air de famille'),
          connection: t('Jeanne est ta cousine.'),
          secret: t('Tu as déjà emprunté cette ligne en rêve.'),
          goal: t('Ramène Jeanne avant le dernier coup de minuit.'),
        },
      ],
      props: [{ handout: 'ticket', style: 'letter', interpretation: name }],
    },
  }
}
