import { describe, expect, it } from 'vitest'
import { emptyMap, mapProblems, playersMap } from '../kit/model'
import { drawArea, paintTile } from './grid'

describe('mixed terrain grids', () => {
  it('cuts a quarter door through a whole-square wall without mutating the original room', () => {
    const room = drawArea(emptyMap('building', 8, 8), 1, 1, 6, 6, 1)
    const opened = paintTile(room, 13, 5, 4, 'd')
    expect(opened.ground[5].slice(12, 16)).toBe('#d##')
    expect(opened.ground[4].slice(12, 16)).toBe('....')
    expect(mapProblems(opened)).toEqual([])
    expect(room.ground[1]).toBe(' ###### ')
    expect(room.resolution).toBeUndefined()
  })

  it('paints coarser terrain without losing detail in the adjacent square', () => {
    const pond = paintTile(emptyMap('outdoor'), 3, 0, 4, '~')
    const map = paintTile(pond, 1, 0, 1, ':')
    expect(map.ground[0].slice(0, 8)).toBe('   ~::::')
    expect(map.ground[3].slice(0, 8)).toBe('    ::::')
    expect(map.ground[4].trim()).toBe('')
  })

  it('hides and restores just one quarter tile', () => {
    const cave = drawArea(emptyMap('underground'), 3, 3, 0, 0, 4)
    const hidden = drawArea(cave, 1, 2, 1, 2, 4, 'x')
    expect(playersMap(hidden).ground[2].slice(0, 4)).toBe('. ..')
    expect(drawArea(hidden, 1, 2, 1, 2, 4, '.').secret).toBeUndefined()
  })
})
