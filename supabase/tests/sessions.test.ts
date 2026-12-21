import { describe, expect, it } from 'vitest'
import { table, uuid } from './table-fixture'

const check = (seat: string) => ({
  targets: [{ seat, goal: 55 }],
  kind: 'san',
  label: 'Reflections',
  net: 0,
  difficulty: 1,
  audience: 'seat',
  consequence: 'san',
  cost: 2,
})

describe('device grants and sessions', () => {
  it('only admits approved seats, hides private history and rotates lobby addresses', async () => {
    const { host, seat, people, stranger, game, anon, code } = await table()
    expect((await stranger.db.rpc('keeper_session', { p_game: game.id })).error).toBeTruthy()
    expect((await anon.rpc('keeper_session', { p_game: game.id })).error).toBeTruthy()
    const [a, b] = [uuid(), uuid()]
    const both = await Promise.all(
      [a, b].map((device) => seat(device, 'claim', { nickname: 'Ada', character: people[0].id })),
    )
    expect(both[0].sheet).toBeUndefined()
    const grants = await Promise.allSettled(both.map((p) => host('approve', { seat: p.me!.id })))
    expect(grants.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const winner = grants[0].status === 'fulfilled' ? a : b
    const me = await seat(winner)
    expect(me.sheet?.stats.san).toBe(55)
    expect(JSON.stringify(me)).not.toMatch(/hidden-creation|never-share/)
    await expect(seat(winner === a ? b : a)).rejects.toMatchObject({ message: 'seat_revoked' })
    await host('send', { title: 'The date', body: 'tomorrow', kind: 'vision', recipient: me.me!.id })
    const card = (await seat(winner)).cards![0]
    await seat(winner, 'read', { card: card.id })
    expect((await host()).cards![0].read).toEqual([me.me!.id])
    await expect(host('send', { title: 'No', body: 'No', kind: 'whisper' })).rejects.toMatchObject({
      message: 'invalid_audience',
    })
    expect(JSON.stringify(await seat(uuid()))).not.toContain('tomorrow')
    await host('revoke', { seat: me.me!.id })
    await expect(seat(winner)).rejects.toMatchObject({ message: 'seat_revoked' })
    const newDevice = uuid()
    const claim = await seat(newDevice, 'claim', { nickname: 'Dana', character: people[0].id })
    await host('approve', { seat: claim.me!.id })
    expect((await seat(newDevice)).cards).toEqual([])
    const next = await host('rotate')
    expect(next.code).not.toBe(code)
    await expect(seat(newDevice)).rejects.toMatchObject({ message: 'invalid_invite' })
    expect((await seat(newDevice, 'view', {}, next.code)).me?.status).toBe('active')
  })

  it('applies each loss once and preserves corrections and the original roll', async () => {
    const { host, seat, claim, begin } = await table()
    const [a, b] = [uuid(), uuid()]
    const x = await claim(a)
    await claim(b, 1)
    await begin()
    const asked = await host('request', check(x))
    const roll = asked.checks![0]
    expect((await seat(b)).checks).toEqual([])
    await expect(seat(b, 'roll', { check: roll.id, result: 90 })).rejects.toMatchObject({
      message: 'check_unavailable',
    })
    const payload = { op: uuid(), check: roll.id, result: 90 }
    const both = await Promise.all([seat(a, 'roll', payload), seat(a, 'roll', payload)])
    expect(both.every((r) => r.sheet?.stats.san === 53)).toBe(true)
    await expect(seat(a, 'roll', { check: roll.id, result: 60 })).rejects.toMatchObject({
      message: 'check_closed',
    })
    const fixed = await host('correct', {
      check: roll.id,
      reason: 'Misread tens die',
      result: 30,
      version: both[0].sheet!.stats.version,
    })
    expect(fixed.checks).toHaveLength(2)
    expect(fixed.checks![0].previous).toBe(roll.id)
    expect((await seat(a)).sheet?.stats.san).toBe(55)
  })

  it('keeps secret checks out of the player cursor, supports luck, pauses and checkpoints', async () => {
    const { host, seat, claim, begin } = await table()
    const device = uuid()
    const x = await claim(device)
    await begin()
    const old = await seat(device)
    const setup = { ...check(x), kind: 'single', cost: 0 }
    const hidden = await host('request', { ...setup, audience: 'keeper', label: 'secret-subject' })
    const player = await seat(device)
    expect(player.cursor).toBe(old.cursor)
    await expect(seat(device, 'roll', { check: hidden.checks![0].id })).rejects.toMatchObject({
      message: 'check_unavailable',
    })
    const r = await host('request', setup)
    const id = r.checks![0].id
    const res = await seat(device, 'roll', { check: id, result: 59 })
    await expect(seat(device, 'luck', { check: id, spend: 4, version: 'old' })).rejects.toMatchObject({
      message: 'points_changed',
    })
    const after = await seat(device, 'luck', { check: id, spend: 4, version: res.sheet!.stats.version })
    expect(after.sheet?.stats.chance).toBe(58)
    expect(after.checks![0].answer?.passed).toBe(true)
    await expect(seat(device, 'push', { check: id, approach: 'Listen again' })).rejects.toMatchObject({
      message: 'check_closed',
    })
    const paused = await seat(device, 'pause')
    expect(paused.phase).toBe('paused')
    await expect(host('end')).rejects.toMatchObject({ message: 'session_changed' })
    const end = await host('end', { revision: (await host()).revision, memo: 'private-ending' })
    expect(end.checkpoint?.memo).toBe('private-ending')
    expect(JSON.stringify(await seat(device))).not.toMatch(/private-ending|secret-subject/)
    const next = await host('open', { resume: end.id })
    expect(next.id).not.toBe(end.id)
    expect(next.checkpoint?.last).toBe('private-ending')
    expect((await seat(device, 'view', {}, next.code)).sheet).toBeUndefined()
  })
})

it('rechecks the close summary and keeps a former phone out of later play', async () => {
  const { claim, host, seat, begin, db, people } = await table()
  const device = uuid()
  const who = await claim(device)
  const { closeKey } = await begin()
  await host('request', check(who))
  await expect(host('end', { closeKey })).rejects.toMatchObject({ message: 'checkpoint_changed' })
  const op = uuid()
  const done = await host('end', { op, memo: 'SECRET' })
  expect((await host('end', { op })).id).toBe(done.id)
  const before = await seat(device)
  expect(before.receipt).toBe(who)
  expect(before).not.toHaveProperty('sheet')
  expect(before).not.toHaveProperty('topic')
  expect(before).not.toHaveProperty('documents')
  await host('open', { resume: done.id })
  await db
    .from('characters')
    .update({ data: { name: 'FUTURE-PLAYER' } })
    .eq('id', people[0].id)
    .throwOnError()
  const after = await seat(device)
  expect(after.cursor).toBe(before.cursor)
  expect(JSON.stringify(after)).not.toMatch(/SECRET|FUTURE-PLAYER|notes|stats/)
})

it('recovers a pending group roll, cancels an opposed pair and keeps a new approach auditable', async () => {
  const { claim, host, seat, begin } = await table()
  const a = uuid(),
    b = uuid()
  const one = await claim(a),
    two = await claim(b, 1)
  await begin()
  const request = {
    ...check(one),
    targets: [
      { seat: one, goal: 55 },
      { seat: two, goal: 44 },
    ],
    kind: 'group',
    cost: 0,
    audience: 'table',
  }
  await host('request', request)
  const phone = await seat(a)
  await seat(a, 'roll', { check: phone.checks!.find((x) => x.seat === one)!.id, result: 29 })
  const pending = (await seat(b)).checks!.find((r) => r.status === 'pending')!
  await seat(b, 'roll', { check: pending.id, result: 90 })
  const pair = await host('request', { ...request, kind: 'opposed' })
  const decline = pair.checks!.find((x) => x.kind === 'opposed' && x.seat === one)!
  const cancelled = await seat(a, 'decline', { check: decline.id })
  expect(
    cancelled
      .checks!.filter((x) => x.kind === 'opposed')
      .map((r) => r.status)
      .sort(),
  ).toEqual(['cancelled', 'declined'])
  const failed = (await host('request', { ...check(one), cost: 0, kind: 'single' })).checks![0]
  await seat(a, 'roll', { check: failed.id, result: 68 })
  const pushed = await seat(a, 'push', { check: failed.id, approach: 'Return with a lantern' })
  const result = await seat(a, 'roll', { check: pushed.checks![0].id, result: 72 })
  expect(result.checks![0].previous).toBe(failed.id)
  await expect(seat(a, 'push', { check: result.checks![0].id, approach: 'Again' })).rejects.toMatchObject({
    message: 'ineligible',
  })
})

it('sends an empty hint only to the intended inbox and stops on revocation', async () => {
  const { host, seat, claim, begin, anon } = await table()
  const a = uuid(),
    b = uuid()
  const target = await claim(a)
  await claim(b, 1)
  await begin()
  const first = await seat(a),
    second = await seat(b)
  expect(first.inbox).not.toEqual(second.inbox)
  expect((await seat(uuid())).inbox).toBeUndefined()
  const events: unknown[][] = [[], [], []]
  const channels = [first.inbox, second.inbox, first.topic].map((id, i) =>
    anon.channel('companion:' + id).on('broadcast', { event: 'sync' }, (m) => events[i].push(m.payload)),
  )
  try {
    await Promise.all(
      channels.map(
        (channel) =>
          new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('subscription_timeout')), 5000)
            channel.subscribe((status) => {
              if (status === 'SUBSCRIBED') {
                clearTimeout(timer)
                resolve()
              }
            })
          }),
      ),
    )
    // The local realtime service needs its replication slot to be ready before
    // the first database event. Warm it on the target channel only.
    for (let i = 0; i < 15 && !events[0].length; i++) {
      await host('send', { kind: 'whisper', title: 'Private', body: 'SECRET-WORD', recipient: target })
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    expect(events[0].length).toBeGreaterThan(0)
    await host('request', { ...check(target), audience: 'keeper', cost: 0 })
    await host('request', check(target))
    await new Promise((resolve) => setTimeout(resolve, 250))
    // realtime.send adds its own message UUID to the empty object.
    for (const hint of events[0]) {
      expect(hint).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/) })
      expect(JSON.stringify(hint)).not.toContain(target)
    }
    expect(events.slice(1)).toEqual([[], []])
    await host('revoke', { seat: target })
    await new Promise((resolve) => setTimeout(resolve, 250))
    const count = events[0].length
    await host('send', { kind: 'fact', title: 'After', body: 'No old grants', confirmGroup: true })
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(events[0]).toHaveLength(count)
    await expect(seat(a)).rejects.toMatchObject({ message: 'seat_revoked' })
  } finally {
    await anon.removeAllChannels()
    await anon.realtime.disconnect()
  }
})

it('keeps pacing private, freezes the beat during a pause and preserves the opening stats', async () => {
  const { claim, host, seat, begin } = await table()
  const a = uuid()
  await claim(a)
  const live = await begin()
  expect(live.seats![0].initial).toEqual(live.seats![0].stats)
  const timed = await host('beat', { minutes: 10, label: 'SECRET-BEAT' })
  expect(timed.checkpoint!.beat!.at).toBe(timed.elapsed + 600)
  const phone = await seat(a)
  expect(phone).not.toHaveProperty('budget')
  expect(JSON.stringify(phone)).not.toContain('SECRET-BEAT')
  const paused = await host('pause', { revision: timed.revision })
  expect(paused.checkpoint?.beat).toEqual(timed.checkpoint?.beat)
  const cleared = await host('beat', { revision: paused.revision, minutes: 0 })
  expect(cleared.checkpoint?.beat).toBeUndefined()
})

it('suspends requests without losing a resolved cost or reviving cancelled rolls', async () => {
  const { claim, begin, host, seat } = await table()
  const device = uuid()
  const who = await claim(device)
  const { revision } = await begin()
  const request = check(who)
  const done = (await host('request', request)).checks![0]
  await seat(device, 'roll', { check: done.id, result: 90 })
  const pending = (await host('request', request)).checks![0]
  const off = await host('requests', { enabled: false, revision })
  expect(off.requestsEnabled).toBe(false)
  const phone = await seat(device)
  expect(phone.sheet?.stats.san).toBe(53)
  expect(phone.checks!.map((c) => c.status)).toEqual(['cancelled', 'resolved'])
  await expect(seat(device, 'roll', { check: pending.id, result: 98 })).rejects.toMatchObject({
    message: 'checks_off',
  })
  await expect(host('request', request)).rejects.toMatchObject({ message: 'checks_off' })
  await expect(host('requests', { enabled: true, revision })).rejects.toMatchObject({ message: 'session_changed' })
  await host('requests', { enabled: true, revision: off.revision })
  await expect(seat(device, 'roll', { check: pending.id, result: 98 })).rejects.toMatchObject({
    message: 'check_closed',
  })
  const next = await host('request', request)
  expect(next.checks![0].status).toBe('pending')
  expect(next.seats![0].stats.san).toBe(53)
})

it('allows plain notes and preserves only an approved handout style across sessions', async () => {
  const { claim, begin, host, seat } = await table()
  const device = uuid()
  const recipient = await claim(device)
  await begin()
  const card = { kind: 'evidence', title: 'Platform 7', body: 'By midnight.', confirmGroup: true }
  await host('send', { ...card, template: 'telegram' })
  await host('send', { ...card, kind: 'whisper', recipient, body: 'Keep this document safe.' })
  await expect(host('send', { ...card, template: 'not-a-template' })).rejects.toMatchObject({ code: '23514' })
  await expect(host('send', { ...card, kind: 'whisper', template: 'report', recipient })).rejects.toMatchObject({
    code: '23514',
  })
  const cards = (await seat(device)).cards!
  expect(cards.map((c) => c.template)).toEqual([null, 'telegram'])
  const end = await host('end')
  const next = await host('open', { resume: end.id })
  expect(next.cards).toHaveLength(1)
  expect(next.cards![0]).toMatchObject({ title: card.title, template: 'telegram', recipient: null })
})

it('deduplicates an anonymous pause even if its acknowledgement arrives after the Keeper resumes', async () => {
  const { claim, begin, host, seat } = await table()
  const a = uuid()
  const b = uuid()
  await claim(a)
  await claim(b, 1)
  await begin()
  const op = uuid()
  await seat(a, 'pause', { op })
  const paused = await host()
  expect(paused.phase).toBe('paused')
  expect(paused).not.toHaveProperty('pausedBy')
  await host('resume', { revision: paused.revision })
  expect((await seat(a, 'pause', { op })).phase).toBe('live')
  expect((await seat(b, 'pause', { op })).phase).toBe('live')
  expect((await seat(b, 'pause')).phase).toBe('paused')
})

it('clears competing claims when a paper seat is chosen and projects only numeric sheet values', async () => {
  const { db, people, host, claim, seat } = await table()
  const waiting = uuid()
  await seat(waiting, 'claim', { nickname: 'Lee', character: people[0].id })
  const paper = await host('paper', { character: people[0].id })
  expect(paper.seats!.map((x) => x.status)).toEqual(['paper'])
  await expect(seat(waiting)).rejects.toMatchObject({ message: 'seat_revoked' })
  const privateValue = { note: 'KEEPER-NOTE' }
  await db
    .from('characters')
    .update({
      data: {
        name: 'Brian',
        occupation: privateValue,
        skills: { listen: 70, extra: privateValue },
        characteristics: { STR: 55, notes: 'KEEPER-NOTE' },
        progress: { skills: { Écouter: 74, other: privateValue }, hist: [privateValue] },
      },
    })
    .eq('id', people[1].id)
    .throwOnError()
  const device = uuid()
  await claim(device, 1)
  const response = await seat(device)
  expect(response.sheet).toMatchObject({
    skills: { listen: 70 },
    characteristics: { STR: 55 },
    improved: { Écouter: 74 },
  })
  expect(JSON.stringify(response)).not.toContain('KEEPER-NOTE')
})
