export interface Vote {
  name: string
  choices: string[]
}
export interface Meeting {
  id: string
  label: string
  zone: string
  minutes: number
  version: number
  chosen: string | null
  cancelled: boolean
  created: string
  options: string[]
  counts: number[]
  token?: string
  votes?: Vote[]
  mine?: Vote | null
  reminders?: boolean
}

export function localInput(date: Date) {
  const shift = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - shift).toISOString().slice(0, 16)
}
export function instant(input: string) {
  const date = new Date(input)
  // Reject a local time swallowed by the spring clock change.
  return Number.isNaN(date.getTime()) || localInput(date) !== input ? null : date.toISOString()
}
export function when(value: string, lang: string, zone?: string) {
  return new Intl.DateTimeFormat(lang, {
    timeZone: zone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(value))
}

const utc = (date: Date) => date.toISOString().replaceAll(/[-:]/g, '').slice(0, 15) + 'Z'
const escape = (s: string) =>
  s
    .replaceAll('\\', '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replaceAll(/[;,]/g, '\\$&')
function fold(line: string) {
  const utf8 = new TextEncoder()
  let part = '',
    text = ''
  for (const c of line) {
    if (utf8.encode(part + c).length > 75) {
      text += part + '\r\n'
      part = ' '
    }
    part += c
  }
  return text + part
}
export function calendarFile(m: Meeting) {
  if (!m.chosen) return ''
  const date = new Date(m.chosen)
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Grimoire//Game Night//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + m.id + '@grimoire',
    'DTSTAMP:' + utc(new Date(m.created)),
    'SEQUENCE:' + m.version,
    'DTSTART:' + utc(date),
    'DTEND:' + utc(new Date(date.getTime() + m.minutes * 60_000)),
    'SUMMARY:' + escape(m.label),
    'STATUS:' + (m.cancelled ? 'CANCELLED' : 'CONFIRMED'),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}
export function downloadCalendar(m: Meeting) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([calendarFile(m)], { type: 'text/calendar;charset=utf-8' }))
  a.download = 'grimoire.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
