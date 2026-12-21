import type { CharacterData } from '@/characters/character'
import type { T } from '@/i18n/t'
import { rollSchema, type KeeperStory } from '@/preparation/story'
import type { AuthoredRoll } from '@/play/legacy/adapter'
import { SKILL_BY_ID, type Characteristic } from '@/rules/d100'
import { rollText, skillOf, characteristicName } from '@/tools/scenarios/rollText'
import type { StoryRoll } from '@/tools/scenarios/stories'
import type { CheckKind, Seat } from './model'

export function checkDefaults(t: T, roll: StoryRoll) {
  const kind: CheckKind = ['group', 'opposed', 'luck', 'san'].includes(roll.type)
    ? (roll.type as CheckKind)
    : 'single'
  const first = roll.options?.[0]
  const skill = first && (roll.type === 'characteristic' ? characteristicName(t, first) : skillOf(t, first))
  // A session request can apply a fixed failure cost only. A successful
  // loss or a dice formula needs the Keeper's physical roll.
  const fixed = roll.type === 'san' && roll.san?.trim().match(/^0\s*\/\s*(\d{1,2})$/)
  return {
    cost: fixed ? Number(fixed[1]) : 0,
    manualLoss: roll.type === 'san' && !!roll.san && !fixed,
    kind,
    difficulty: roll.difficulty === 'extreme' ? 5 : roll.difficulty === 'hard' ? 2 : 1,
    net: roll.bonus && [-2, -1, 1, 2].includes(roll.bonus) ? roll.bonus : 0,
    label: (roll.label || skill || '').slice(0, 100),
  }
}

export function checkGoal(roll: StoryRoll, seat: Seat, sheet?: CharacterData, key = roll.options?.[0]) {
  if (roll.type === 'san') return seat.stats.san
  if (roll.type === 'luck') return seat.stats.chance
  if (!key) return undefined
  if (roll.type === 'characteristic') {
    if (key === 'san') return seat.stats.san
    if (key === 'luck') return seat.stats.chance
    const n = sheet?.characteristics?.[key as Characteristic]
    return typeof n === 'number' ? n : undefined
  }
  const base = SKILL_BY_ID.get(key.split(':')[0])?.base
  const fallback =
    base === 'DEX/2'
      ? Math.floor((sheet?.characteristics?.DEX ?? 0) / 2)
      : base === 'EDU'
        ? sheet?.characteristics?.EDU
        : base
  const score = seat.skills?.[key]
  return typeof score === 'number' ? score : fallback
}

export function describeCheck(t: T, roll: StoryRoll, story: KeeperStory) {
  const name = (id: string) => story.npcs.find((n) => n.id === id)?.name ?? id
  const enemy = story.npcs.find((n) => n.id === roll.against?.npc)
  const score = roll.against?.skill && enemy?.skills?.[roll.against.skill]
  return [rollText(t, roll, name), typeof score === 'number' ? score : undefined]
    .filter((x) => x != null)
    .join(' · ')
}

/** Mount beside the matching step whenever the classic renderer replaces a
 * scene. Only DOM text is inserted. A preview never calls the roll API. */
export function bindChecks(
  frame: Document,
  current: () => string | undefined,
  t: T,
  story: KeeperStory,
  preview: (entry: AuthoredRoll) => void,
) {
  const root = frame.getElementById('scene')
  const prompts = frame.defaultView?.GRIMOIRE_DATA?.AUTHORED
  if (!root || !prompts?.length) return
  const render = () => {
    const foot = root.querySelector('.scene-foot')
    if (!foot || root.querySelector('[data-authored]')) return
    const steps = root.querySelectorAll('.flw li')
    for (const prompt of prompts) {
      if (prompt.scene !== current()) continue
      const roll = rollSchema.safeParse(prompt.roll).data
      if (!roll || roll.type === 'damage') continue
      const button = frame.createElement('button')
      button.type = 'button'
      button.className = 'btn'
      button.textContent = t('Préparer le jet') + ' · ' + describeCheck(t, roll, story)
      button.style.cssText =
        'height:auto;white-space:normal;text-align:left;overflow-wrap:anywhere;max-width:100%;margin:6px 0'
      button.dataset.authored = ''
      button.addEventListener('click', () => preview({ ...prompt, roll }))
      const step = prompt.step === undefined ? undefined : steps[prompt.step]
      const line = step?.querySelector(':scope > .ft')
      if (line) line.after(button)
      else if (step) step.insertBefore(button, step.querySelector(':scope > .fb, :scope > .fe'))
      else foot.before(button)
    }
  }
  render()
  // The engine replaces #scene's direct children. Ignore the buttons added by us.
  const observer = new MutationObserver((changes) => {
    if (changes.some((c) => c.removedNodes.length)) render()
  })
  observer.observe(root, { childList: true })
  return () => {
    observer.disconnect()
    root.querySelectorAll('[data-authored]').forEach((n) => n.remove())
  }
}
