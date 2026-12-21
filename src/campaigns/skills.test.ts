import { expect, test } from 'vitest'
import { currentSkills, skillKeyLabel } from '@/characters/character'

test('applies improvements to IDs and specialty IDs once, independently of display language', () => {
  const photo = 'art-craft:Photographie'
  const drawing = 'art-craft:Dessin'
  const base = { listen: 65, [photo]: 35, [drawing]: 45 }
  expect(currentSkills(base, { Écouter: 72, [skillKeyLabel(photo)]: 52, 'New skill': 20, Invalid: 999 })).toEqual({
    listen: 72,
    [photo]: 52,
    [drawing]: 45,
    'New skill': 20,
  })
  expect(base.listen).toBe(65)
})
