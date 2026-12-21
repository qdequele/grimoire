import { createServer } from 'node:http'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { keeper, service } from './table-fixture.ts'

const received: string[] = []
let status = 200
let suggestion: unknown = { text: 'Look in the ticket office.', reason: 'Another way in.' }
const provider = createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
  })
  req.on('end', () => {
    received.push(raw)
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify(
        status !== 200
          ? { type: 'error', error: { type: 'invalid_request_error', message: 'refused' } }
          : {
              id: 'msg_test',
              type: 'message',
              role: 'assistant',
              content: [{ type: 'text', text: JSON.stringify(suggestion) }],
              stop_reason: 'end_turn',
              usage: { input_tokens: 10, output_tokens: 22 },
            },
      ),
    )
  })
})
beforeAll(
  () =>
    new Promise<void>((resolve) =>
      provider.listen(Number(process.env.MOCK_ANTHROPIC_PORT ?? 4010), '0.0.0.0', resolve),
    ),
)
afterAll(() => new Promise<void>((resolve) => provider.close(() => resolve())))

test('requires permission, sends only the selected text and accounts for failures and quota', async () => {
  const { db, id } = await keeper()
  const call = async (overrides = {}) => {
    const { data, error } = await db.functions.invoke('writing-assist', {
      body: {
        consent: true,
        job: 'fallback',
        lang: 'en',
        excerpt: 'A train leaves at midnight.',
        notes: 'KEEP-OUT',
        ...overrides,
      },
    })
    return error ? error.context?.status : data
  }
  expect(await call({ consent: false })).toBe(400)
  expect(await call({ excerpt: 'a'.repeat(4001) })).toBe(400)
  expect(received).toHaveLength(0)
  expect(await call()).toEqual(suggestion)
  expect(received[0]).toContain('A train leaves at midnight.')
  expect(received[0]).not.toContain('KEEP-OUT')
  suggestion = { text: 35 }
  expect(await call()).toBe(502)
  status = 400
  expect(await call()).toBe(502)
  const { data } = await service.from('ai_usage').select('kind').eq('owner_id', id).throwOnError()
  expect(data).toEqual([{ kind: 'story-ideas' }, { kind: 'story-ideas' }])
  await service
    .from('ai_usage')
    .insert(Array.from({ length: 48 }, () => ({ owner_id: id, kind: 'story-ideas' })))
    .throwOnError()
  expect(await call()).toBe(429)
  expect(received).toHaveLength(3)
})
