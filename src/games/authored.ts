// The rolls a story writes into its scenes, turned into requests the keeper can send to the phones.
import type { CharacterData } from '@/characters/character'
import { skillRows } from '@/companion/sheet'
import type { T } from '@/i18n/t'
import { rollSchema, type KeeperStory } from '@/preparation/story'
import type { AuthoredRoll } from '@/play/legacy/adapter'
import { isLoss, parseSubject, subjectKey } from '@/companion/rolls'
import { CHARACTERISTICS, SKILL_BY_ID, type Characteristic } from '@/rules/d100'
import { rollText } from '@/tools/scenarios/rollText'
import type { StoryRoll } from '@/tools/scenarios/stories'

export type Difficulty = 1 | 2 | 5

/** What the request form starts from. */
export interface RollPreset {
  /** `game_rolls.subject` keys the keeper chooses from ("skill:listen", "char:DEX", "san", "luck"). */
  subjects: string[]
  difficulty: Difficulty
  net: number
  lossOk: string
  lossFail: string
  /** Every investigator rolls. */
  group: boolean
}

function subjectOf(type: StoryRoll['type'], option: string): string | null {
  if (option === 'san' || option === 'luck') return option
  if ((CHARACTERISTICS as readonly string[]).includes(option)) return subjectKey({ kind: 'char', id: option as Characteristic })
  if (type === 'characteristic') return null
  return SKILL_BY_ID.has(option.split(':')[0]) ? subjectKey({ kind: 'skill', key: option }) : null
}

export function presetOf(roll: StoryRoll): RollPreset {
  const [ok, fail] = (roll.san ?? '').split('/').map((x) => x.trim())
  const losses = isLoss(ok ?? '') && isLoss(fail ?? '')
  return {
    subjects: roll.type === 'san' || roll.type === 'luck'
      ? [roll.type]
      : (roll.options ?? []).map((o) => subjectOf(roll.type, o)).filter((s) => s !== null),
    difficulty: roll.difficulty === 'extreme' ? 5 : roll.difficulty === 'hard' ? 2 : 1,
    net: Math.max(-2, Math.min(2, Math.trunc(roll.bonus ?? 0))),
    lossOk: losses ? ok : '0',
    lossFail: losses ? fail : '1D6',
    group: roll.type === 'group',
  }
}

/**
 * What an investigator rolls a subject against: the sheet's value with what play improved, else the
 * skill's base. SAN and Luck are 0 here: the server rolls against the live value.
 */
export function targetOf(data: CharacterData | undefined, subject: string): number {
  const s = parseSubject(subject)
  if (!s || !data) return 0
  if (s.kind === 'char') return data.characteristics?.[s.id] ?? 0
  if (s.kind !== 'skill') return 0
  const known = skillRows(data).find((r) => r.key === s.key)
  if (known) return known.value
  const base = SKILL_BY_ID.get(s.key.split(':')[0])?.base
  if (base === 'DEX/2') return Math.floor((data.characteristics?.DEX ?? 0) / 2)
  if (base === 'EDU') return data.characteristics?.EDU ?? 0
  return typeof base === 'number' ? base : 0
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
      if (!roll || !presetOf(roll).subjects.length) continue
      const button = frame.createElement('button')
      button.type = 'button'
      button.className = 'btn'
      button.textContent = t('Demander le jet') + ' · ' + describeCheck(t, roll, story)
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
