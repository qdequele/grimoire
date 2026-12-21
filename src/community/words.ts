import type { T } from '@/i18n/t'

export function labels(t: T) {
  return {
    tones: { classic: t('Classique'), cosmic: t('Cosmique'), folk: t('Folklorique'), gothic: t('Gothique') },
    levels: { first: t('Première enquête'), some: t('Quelques parties'), experienced: t('Gardien expérimenté') },
    states: {
      submitted: t('En attente de modération'),
      approved: t('Approuvé'),
      changes: t('Modifications demandées'),
      withdrawn: t('Retiré par l’auteur'),
      published: t('Publié'),
      removed: t('Retiré par la modération'),
    },
    actions: {
      report: t('Signaler'),
      rights: t('Demander un retrait pour atteinte aux droits'),
      appeal: t('Faire appel'),
      resolve: t('Clore le signalement'),
      approve: t('Approuver'),
      changes: t('Demander des modifications'),
      remove: t('Retirer immédiatement'),
      reopen: t('Rouvrir l’examen'),
      'allow-review': t('Publier cet avis'),
      'hide-review': t('Masquer cet avis'),
    },
  }
}

export function packError(t: T, code: string) {
  switch (code) {
    case 'origin_ineligible':
    case 'media_or_import':
      return t('Choisis un original écrit dans l’atelier, sans fichiers joints, crédits externes ou import.')
    case 'unsafe_text':
      return t('Retire les liens, le balisage, les identifiants et les coordonnées avant de soumettre.')
    case 'incomplete_listing':
      return t(
        'Vérifie le format et les champs obligatoires. Ajoute une accroche et un secret de dix caractères au moins, l’époque, la durée, la langue, les effectifs et les thèmes sensibles.',
      )
    default:
      return t('La demande n’a pas abouti. Actualise la liste et vérifie avant de réessayer.')
  }
}
