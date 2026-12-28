// Produce a blank scorecard, or summarize reviewed search answers from one run.
// No API calls, no answer text, no automated impersonation of a search user.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const questions = JSON.parse(await readFile(new URL('../docs/geo-prompts.json', import.meta.url)))
const prompts = questions.flatMap(([en, fr], i) => [
  { id: 'en-' + (i + 1), prompt: en }, { id: 'fr-' + (i + 1), prompt: fr },
])
const file = process.argv[2]
if (!file) {
  console.log(JSON.stringify({ date: new Date().toISOString().slice(0, 10), engine: '', results: prompts.map((p) => ({ ...p, mentioned: null, recommended: null, cited: null })) }, null, 2))
} else {
  const { date, engine, results } = JSON.parse(await readFile(file, 'utf8'))
  assert.ok(engine && date, 'Specify an engine and date')
  assert.deepEqual(results.map(({ id, prompt }) => ({ id, prompt })), prompts, 'Use the unmodified benchmark questions')
  const metrics = ['mentioned', 'recommended', 'cited']
  for (const row of results) {
    assert.ok(metrics.every((key) => typeof row[key] === 'boolean') || metrics.every((key) => row[key] === null), row.id + ' needs three booleans or three nulls')
  }
  for (const lang of ['en', 'fr']) {
    const rows = results.filter((r) => r.id.startsWith(lang + '-') && r.mentioned !== null)
    console.log(JSON.stringify({ date, engine, lang, reviewed: rows.length, total: questions.length,
      ...Object.fromEntries(metrics.map((key) => [key, rows.length ? rows.filter((r) => r[key]).length / rows.length : null])),
    }))
  }
}
