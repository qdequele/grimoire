// Editorial notes for Grimoire's original library, written in the language
// of each story. Never infer these secrets for a private copy or import.
import type { Settings } from './model'

export interface LibraryBrief {
  tones: Settings['tone'][]
  truth: string
  stakes: string
}

export const libraryBriefs = new Map<string, LibraryBrief>([
  ['la-dame-de-trois-heures-dix', {
    tones: ['gothic', 'classic'],
    truth: 'Adélaïde a caché les lettres d’Étienne à sa sœur Clémence. Depuis la mort d’Adélaïde, les horloges se sont arrêtées et le fantôme de Clémence cherche son courrier.',
    stakes: 'La nuit de l’anniversaire, Clémence entraînera quelqu’un vers la mer. Rendre les lettres à la crique peut l’apaiser.',
  }],
  ['la-derniere-seance', {
    tones: ['cosmic', 'classic'],
    truth: 'À chaque projection, le film prend un spectateur. Ce soir il lui manque une dernière personne. Une fois le film complet, les copies partiront dans d’autres villes.',
    stakes: 'Tout se joue dans la cabine. Brûler la bobine condamne les disparus. La passer à rebours en ramène cinq au prix d’un volontaire.',
  }],
  ['le-choeur-du-givre', {
    tones: ['gothic'],
    truth: 'Un lichen sous le sanatorium guérit les malades, puis les attire dans la mine. Le directeur cache ces disparitions derrière de faux transferts en Suisse.',
    stakes: 'Julien va rejoindre les chanteurs. La chaleur lui rend ses esprits, mais détruire la colonie fera rechuter les patients guéris.',
  }],
  ['le-livre-de-l-envers', {
    tones: ['gothic', 'classic'],
    truth: 'Quatre familles de Lyon ont bâti leur fortune en faisant passer leurs malheurs de l’autre côté du miroir. Le premier nom brodé sur la garde du livre paie le prix.',
    stakes: 'Le 8 décembre à 21 h, Lucie doit passer dans la glace. On peut découdre un nom. Brûler le livre pendant le passage défait tous les échanges.',
  }],
  ['le-miel-de-saint-fiacre', {
    tones: ['folk', 'classic'],
    truth: 'Dans la chapelle de l’ermitage, Baptistin protège une Reine dont le miel efface le chagrin. Ceux qui en mangent perdent aussi leur libre arbitre et rejoignent l’essaim.',
    stakes: 'À minuit, le gâteau de la fête étendra l’emprise de la Reine. La fumée donne une heure de répit. Le feu libère le village, mais le retour brutal du chagrin tuera les plus fragiles.',
  }],
  ['le-puits-sainte-barbe', {
    tones: ['cosmic', 'classic'],
    truth: 'Les sept mineurs revenus à la surface sont des copies. Les vrais sont encore vivants, prisonniers du verre au fond du Creux. Le Répondant se réveille au bruit.',
    stakes: 'Un souvenir personnel peut libérer un mineur et défaire sa copie. Sceller le Creux élimine les copies, mais tue aussi les hommes encore prisonniers.',
  }],
  ['les-feux-de-la-margeride', {
    tones: ['folk'],
    truth: 'Tous les sept ans, un étranger est sacrifié pour fermer la draille au Mange-Temps. Cette année, Émile attend au Mas-Haut.',
    stakes: 'Sauver Émile sans finir le chant laisse passer la créature. La vraie fin du chant ferme le passage au prix de la voix de la personne qui chante.',
  }],
  ['the-silent-light', {
    tones: ['classic', 'cosmic'],
    truth: 'Elias extinguished the lighthouse after something in the sea promised to return his drowned son. It wears the faces of the dead and comes ashore in darkness.',
    stakes: 'At midnight it will lead Elias into the sea. The investigators need oil and a way to relight the lamp. Only light can drive the thing back.',
  }],
])
