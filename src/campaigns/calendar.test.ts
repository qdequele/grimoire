import { expect, test } from 'vitest'
import { calendarFile, instant, when, type Meeting } from './calendar'

const m: Meeting = {
  id: 'fixed-id',
  created: '2026-03-01T10:00:00Z',
  label: 'Séance\nà Paris, à 19h; ' + 'é'.repeat(65),
  chosen: '2026-03-29T00:30:00Z',
  minutes: 120,
  zone: 'Europe/Paris',
  version: 3,
  counts: [2],
  options: [],
  cancelled: false,
}
test('uses absolute time across DST, escapes user text and keeps a stable calendar UID when cancelled', () => {
  const text = calendarFile(m)
  expect(text).toContain('DTSTART:20260329T003000Z')
  expect(text).toContain('DTEND:20260329T023000Z')
  expect(when(m.chosen!, 'fr', 'Europe/Paris')).toContain('01:30')
  expect(when('2026-03-29T02:30:00Z', 'fr', 'Europe/Paris')).toContain('04:30')
  expect(text).toContain('Séance\\nà Paris\\, à 19h\\;')
  expect(text.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true)
  const cancelled = calendarFile({ ...m, cancelled: true, version: 4 })
  expect(cancelled).toContain('STATUS:CANCELLED')
  expect(cancelled).toContain('UID:fixed-id@grimoire')
  expect(cancelled).toContain('SEQUENCE:4')
  expect(instant('2026-02-31T12:00')).toBeNull()
})
