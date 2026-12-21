import { createServer } from 'node:http'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Json } from '../../src/lib/database.types'
import type { Meeting } from '../../src/campaigns/calendar'
import { table, uuid } from './table-fixture.ts'

const hook = 'https://discord.com/api/webhooks/111111111111111111/' + 'fake'.repeat(16)
const requests: Array<{ content: string; allowed_mentions: unknown; flags: number }> = []
let channel = '222222222222222222'
let status = 200
const discord = createServer((req, res) => {
  res.setHeader('content-type', 'application/json')
  if (req.method === 'GET') {
    res.end(JSON.stringify({ channel_id: channel, type: 1 }))
    return
  }
  let body = ''
  req.on('data', (part) => {
    body += part
  })
  req.on('end', () => {
    requests.push(JSON.parse(body))
    res.writeHead(status)
    res.end(JSON.stringify(status === 429 ? { retry_after: 1.75 } : { id: '1' }))
  })
})
beforeAll(() => new Promise<void>((resolve) => discord.listen(4011, '0.0.0.0', resolve)))
afterAll(() => new Promise<void>((resolve) => discord.close(() => resolve())))
beforeEach(() => {
  requests.length = 0
  channel = '222222222222222222'
  status = 200
})

type Candidate = { kind: string; proof: string; preview: string }
type Connection = {
  connected: boolean
  binding?: string
  verified?: boolean
  options: Candidate[]
  jobs: Array<{ kind: string; state: string; tries: number }>
}
async function setup() {
  const session = await table()
  const { db, game } = session
  const invoke = async (action: string, data: Record<string, unknown> = {}, client = db) => {
    const result = await client.functions.invoke('discord-bridge', {
      body: { action, game: game.id, lang: 'en', ...data },
    })
    if (result.error) throw Error('Bridge ' + result.error.context?.status)
    return result.data as Connection
  }
  const bind = () => invoke('bind', { webhook: hook, authorized: true })
  const enqueue = (view: Connection, kind: string, override = {}) => {
    const chosen = view.options.find((c) => c.kind === kind)
    expect(chosen).toBeDefined()
    return invoke('enqueue', {
      binding: view.binding,
      confirm: true,
      proof: chosen!.proof,
      preview: chosen!.preview,
      ...override,
    })
  }
  const enable = async (permissions: string[]) => {
    const tested = await enqueue(await bind(), 'test')
    expect(tested.verified).toBe(true)
    return invoke('permissions', { binding: tested.binding, permissions })
  }
  return { ...session, invoke, bind, enqueue, enable }
}

test('rejects direct, foreign and unapproved sends, binds an exact channel and disables a moved webhook', async () => {
  const { db, anon, game, id, stranger, invoke, bind, enqueue } = await setup()
  for (const caller of [anon, db]) {
    expect(
      (await caller.rpc('discord_delivery', { p_action: 'claim', p_actor: id, p_game: game.id })).error,
    ).toBeTruthy()
  }
  await expect(invoke('status', {}, stranger.db)).rejects.toThrow()
  await expect(invoke('drain')).rejects.toThrow()
  await expect(invoke('bind', { webhook: hook })).rejects.toThrow()
  await expect(
    invoke('bind', { webhook: hook.replace('discord.com', 'discord.com.example'), authorized: true }),
  ).rejects.toThrow()
  const connection = await bind()
  expect(connection.options.map((o) => o.kind)).toEqual(['test'])
  expect(JSON.stringify(connection)).not.toContain('fake')
  expect(requests).toHaveLength(0)
  await expect(enqueue(connection, 'test', { preview: 'unapproved' })).rejects.toThrow()
  const tested = await enqueue(connection, 'test')
  expect(tested.options).toEqual([])
  expect(requests).toEqual([{ content: 'Grimoire · Channel test.', allowed_mentions: { parse: [] }, flags: 4 }])
  const binding = tested.binding
  const opted = await invoke('permissions', { binding, permissions: ['invite'] })
  channel = '333333333333333333'
  const lost = await enqueue(opted, 'invite')
  expect(lost.verified).toBe(false)
  expect(requests).toHaveLength(1)
  expect((await invoke('disconnect', { binding })).connected).toBe(false)
  await expect(enqueue(opted, 'invite')).rejects.toThrow()
})

test('sends public numbers and immutable recaps once and keeps all private sources out', async () => {
  const { db, session, claim, host, begin, invoke, enable, enqueue } = await setup()
  const seat = await claim(uuid())
  await begin()
  for (const audience of ['table', 'keeper', 'seat']) {
    const asked = await host('request', {
      targets: [{ seat, goal: 55 }],
      kind: 'single',
      label: audience === 'table' ? 'Listen' : 'SECRET-GOAL',
      net: 0,
      difficulty: 1,
      audience,
      consequence: 'san',
      cost: 0,
    })
    await host('roll', { check: asked.checks![0].id, result: audience === 'table' ? 29 : 98 })
  }
  const allowed = await enable(['dice', 'recap'])
  expect(allowed.options.map((c) => c.preview)).toEqual(['Grimoire · D100 · 29 · Success'])
  await Promise.allSettled([enqueue(allowed, 'dice'), enqueue(allowed, 'dice')])
  expect(requests).toHaveLength(2)
  await host('send', { kind: 'whisper', title: 'Private', body: 'SECRET-SEAT', recipient: seat })
  await host('send', { kind: 'fact', title: 'A clue', body: 'The clock stopped.', confirmGroup: true })
  await host('end', { memo: 'SECRET-NOTES' })
  expect((await invoke('status')).options).toHaveLength(0)
  await db
    .rpc('recap_review', {
      p_session: session,
      p_action: 'approve',
      p_data: { op: uuid(), confirm: true, version: 1, preview: 'Listen · 29\n\nA clue\nThe clock stopped.' },
    })
    .throwOnError()
  const recap = await invoke('status')
  expect(recap.options[0].preview).toContain('The clock stopped.')
  await enqueue(recap, 'recap')
  expect(requests).toHaveLength(3)
  expect(JSON.stringify([requests, recap])).not.toContain('SECRET')
})

test('respects rate limits, rechecks revoked consent and cancels an obsolete meeting', async () => {
  const { db, game, invoke, enable, enqueue } = await setup()
  const campaign = uuid()
  for (const action of ['create', 'attach']) {
    await db
      .rpc('chronicle', {
        p_action: action,
        p_data: {
          op: uuid(),
          id: campaign,
          version: 1,
          name: 'Circle',
          title: 'Rails',
          game: game.id,
          confirm: true,
        },
      })
      .throwOnError()
  }
  const schedule = async (p_action: string, p_data: Record<string, unknown>) =>
    (
      await db
        .rpc('schedule_evening', {
          p_campaign: campaign,
          p_action,
          p_data: { op: uuid(), ...p_data } as Json,
        })
        .throwOnError()
    ).data as unknown as Meeting[]
  const chosen = new Date(Date.now() + 20 * 60_000).toISOString()
  const [{ id }] = await schedule('new', { label: 'SECRET-PEOPLE', zone: 'UTC', options: [chosen], minutes: 90 })
  await schedule('choose', { id, version: 1, chosen })
  const start = await enable(['invite', 'reminder'])
  expect(start.options.map((c) => c.kind)).toEqual(['invite'])
  await schedule('reminders', { id, version: 2, enabled: true })
  const meeting = await invoke('status')
  status = 429
  const delayed = await enqueue(meeting, 'reminder')
  expect(delayed.jobs[0]).toMatchObject({ kind: 'reminder', state: 'waiting', tries: 1 })
  expect(JSON.stringify(requests)).not.toContain('SECRET')
  status = 200
  await schedule('cancel', { id, version: 3 })
  await invoke('retry')
  expect(requests).toHaveLength(2)
  await new Promise((resolve) => setTimeout(resolve, 2200))
  const cancelled = await invoke('retry')
  expect(cancelled.jobs.find((x) => x.kind === 'reminder')?.state).toBe('cancelled')
  status = 503
  const failed = await enqueue(cancelled, 'invite')
  expect(failed.jobs[0]).toMatchObject({ kind: 'invite', state: 'waiting', tries: 1 })
  const optedOut = await invoke('permissions', { binding: failed.binding, permissions: [] })
  expect(optedOut.jobs.find((x) => x.kind === 'invite')?.state).toBe('cancelled')
  expect(requests).toHaveLength(3)
})
