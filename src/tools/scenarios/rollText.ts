import { netLabel } from '@/companion/rolls'
import { skillName, type T } from '@/i18n/t'
import { CHARACTERISTIC_INFO, type Characteristic } from '@/rules/d100'
import type { StoryRoll } from './stories'

export function characteristicName(t: T, code: string): string {
  if (code === 'luck') return t('Chance')
  if (code === 'san') return 'SAN'
  const info = CHARACTERISTIC_INFO[code as Characteristic]
  return info ? t(info.short) : code
}

export function skillOf(t: T, key: string): string {
  const [id, specialty] = key.split(/:(.*)/)
  return skillName(t, id, specialty)
}

/** A roll in words: "Écouter ou Trouver Objet Caché · difficulté majeure". */
export function rollText(t: T, r: StoryRoll, npcName: (id: string) => string): string {
  const options = (r.options ?? []).map((o) =>
    r.type === 'characteristic' ? characteristicName(t, o) : skillOf(t, o),
  )
  const or = options.join(t(' ou '))
  let text: string
  switch (r.type) {
    case 'luck':
      text = t('Chance')
      break
    case 'san':
      text = `SAN ${r.san ?? ''}`.trim()
      break
    case 'damage':
      text = t('Dégâts {dice}', { dice: r.dice ?? '' })
      break
    case 'group':
      text = t('Tout le groupe : {skills}', { skills: or })
      break
    case 'opposed':
      text = r.against?.npc
        ? t('{skills} contre {npc}', {
            skills: or,
            npc: npcName(r.against.npc) + (r.against.skill ? ` (${skillOf(t, r.against.skill)})` : ''),
          })
        : [t('Opposition'), or].filter(Boolean).join(' · ')
      break
    default:
      text = or
  }
  const extras = [
    r.difficulty === 'hard' && t('difficulté majeure'),
    r.difficulty === 'extreme' && t('difficulté extrême'),
    r.bonus && netLabel(t, r.bonus),
  ].filter(Boolean)
  return [r.label, text, ...extras].filter(Boolean).join(' · ')
}
