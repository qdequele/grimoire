import { info, openKit } from './vault.js'

const el = (id) => document.getElementById(id)
const [id, lang] = location.hash.slice(1).split('/')
let owner
try {
  owner = localStorage.getItem('grimoire-account')
} catch {
  /* No access to private storage. */
}
const t = (fr, en) => (lang === 'en' ? en : fr)
if (lang === 'en') {
  document.documentElement.lang = 'en'
  for (const node of document.querySelectorAll('[data-en]')) node.textContent = node.dataset.en
}
let book,
  scenes = [],
  events = [],
  busy = false
const time = (stamp) => new Date(stamp).toLocaleString(lang === 'en' ? 'en' : 'fr')
function status(text) {
  el('status').textContent = text
}
function add(parent, kind, text) {
  const child = document.createElement(kind)
  if (text) child.textContent = text
  parent.append(child)
  return child
}
function fold(parent, title, body) {
  const panel = add(parent, 'details')
  add(panel, 'summary', title)
  if (body) add(panel, 'p', body)
  return panel
}
// Before check instructions were included in the download, some kits only
// kept the structured fields. Keep these copies legible until expiry.
function oldCheck(roll) {
  if (!roll) return ''
  return [
    roll.label,
    roll.type,
    roll.options?.join(' / '),
    roll.san,
    roll.dice,
    roll.difficulty,
    roll.bonus ? (roll.bonus > 0 ? '+' : '') + roll.bonus : '',
    roll.against?.npc,
    roll.against?.skill,
  ]
    .filter(Boolean)
    .join(' · ')
}
function destinations(parent, ids) {
  for (const id of new Set(ids ?? [])) {
    const next = scenes.find((s) => s.id === id)
    if (!next) continue
    const button = add(parent, 'button', '→ ' + next.title)
    button.type = 'button'
    button.onclick = () => {
      if (!book || busy) return
      el('scene').value = next.id
      void append('scene', next.id)
    }
  }
}
function showScene() {
  const target = el('text')
  target.replaceChildren()
  const scene = scenes.find((s) => s.id === el('scene').value)
  if (!scene) return
  add(target, 'h2', scene.title)
  if (scene.lead) add(target, 'p', scene.lead)
  for (const line of scene.readAloud) add(target, 'p', line)
  for (const step of scene.flow) {
    add(target, 'h3', step.title)
    for (const text of [
      step.text,
      step.instruction || oldCheck(step.roll),
      step.test,
      step.success,
      step.failure,
      step.pushed,
      step.extra,
      step.branch,
    ])
      if (text) add(target, 'p', text)
    destinations(target, step.goto)
  }
  for (const check of scene.instructions ?? scene.rolls?.map(oldCheck) ?? [])
    if (check) add(target, 'p', check)
  for (const note of [...scene.notes, ...scene.notesAfter])
    fold(target, note.title || t('Notes', 'Notes'), note.items.join('\n'))
  if (scene.callout) add(target, 'p', scene.callout)
  destinations(target, scene.next)
  if (book.kit.notes['scene:' + scene.id]) add(target, 'p', book.kit.notes['scene:' + scene.id])
}
function drawLog() {
  el('log').replaceChildren()
  for (const event of events) {
    const text = event.kind === 'scene' ? scenes.find((s) => s.id === event.body)?.title || event.body : event.body
    const kind = event.kind === 'scene' ? t('Scène', 'Scene') : event.kind === 'roll' ? t('Jet', 'Roll') : 'Note'
    add(el('log'), 'li', time(event.at) + ' · ' + kind + ' · ' + text)
  }
}
function draw() {
  const { kit } = book
  const story = kit.story
  events = book.events
  el('gate').hidden = true
  el('paper').hidden = false
  el('lock').hidden = false
  el('title').textContent = story.meta.title
  el('stamp').textContent =
    t('Copié le ', 'Saved ') + time(book.saved) + t(' · expire le ', ' · expires ') + time(book.until)
  el('sync').href = '/kit/' + encodeURIComponent(id)
  const brief = el('brief')
  fold(
    brief,
    t('Dossier du gardien', 'Keeper briefing'),
    [
      story.overview?.secret,
      ...(story.overview?.steps || []),
      ...(story.overview?.mustNotMiss || []),
      ...(story.overview?.ifStuck || []),
      kit.memo,
      ...Object.values(kit.notes),
    ]
      .filter(Boolean)
      .join('\n\n'),
  )
  if (kit.shared?.length) {
    const shared = add(brief, 'section')
    shared.id = 'shared'
    add(shared, 'h2', t('Déjà remis à toute la table', 'Already shared with everyone'))
    for (const card of kit.shared) {
      add(shared, 'h3', card.title)
      add(shared, 'p', card.body)
    }
  }
  const team = fold(brief, t('Investigateurs', 'Investigators'))
  for (const p of kit.party) {
    add(team, 'h3', p.name)
    add(
      team,
      'p',
      [
        p.occupation,
        t('PV ', 'HP ') + p.points.pv,
        'SAN ' + p.points.san,
        t('PM ', 'MP ') + p.points.pm,
        t('Chance ', 'Luck ') + p.points.chance,
      ]
        .filter(Boolean)
        .join(' · '),
    )
    if (Array.isArray(p.continuity))
      for (const item of p.continuity) {
        const type = {
          wound: t('Blessure', 'Injury'),
          bond: t('Lien', 'Bond'),
          possession: t('Possession', 'Possession'),
        }[item?.kind]
        if (type && typeof item.label === 'string') add(team, 'p', type + ' · ' + item.label)
      }
    add(
      team,
      'p',
      Object.entries(p.skills ?? {})
        .map(([skill, n]) => skill + ' ' + n)
        .join(' · '),
    )
  }
  scenes = story.acts.flatMap((a) => a.scenes)
  el('scene').replaceChildren()
  for (const s of scenes) add(el('scene'), 'option', s.title).value = s.id
  el('scene').value = events.filter((e) => e.kind === 'scene').at(-1)?.body || kit.scene || scenes[0]?.id
  showScene()
  drawLog()
  const more = el('etc')
  const clues = fold(more, t('Pistes et indices', 'Clues and leads'))
  if (story.clueText) add(clues, 'p', story.clueText)
  else {
    for (const k of story.knowledge) add(clues, 'p', [k.need, k.best, k.backup].filter(Boolean).join('\n'))
    for (const c of story.investigation?.clues ?? [])
      add(clues, 'p', [c.text, c.source, c.backup].filter(Boolean).join('\n'))
  }
  for (const p of story.npcs)
    fold(more, p.name, [p.role, p.description, p.personality, ...p.knows].filter(Boolean).join('\n'))
  if (story.handouts.length || kit.assets.length)
    add(more, 'h2', t('Documents du scénario · réservés au gardien', 'Source material · Keeper only'))
  for (const doc of story.handouts) fold(more, doc.title, doc.text)
  for (const asset of kit.assets) {
    const box = fold(more, asset.path)
    const image = add(box, 'img')
    image.alt = asset.path
    image.src = asset.data
  }
  if (kit.history.length)
    fold(
      more,
      t('Journal précédent', 'Previous log'),
      kit.history.map((e) => time(e.at) + ' · ' + e.body).join('\n'),
    )
}
function lock() {
  book = undefined
  scenes = []
  events = []
  el('paper').hidden = true
  el('lock').hidden = true
  el('gate').hidden = false
  for (const key of ['brief', 'scene', 'title', 'stamp', 'text', 'log', 'etc']) el(key).replaceChildren()
  el('pass').value = ''
  el('entry').value = ''
  status(t('Carnet verrouillé.', 'Notebook locked.'))
}
async function check() {
  try {
    const stamp = owner && (await info(owner, id))
    if (!stamp || (book && book.saved !== stamp.saved)) throw new Error('missing')
  } catch {
    lock()
    status(t('Copie absente, expirée ou retirée.', 'Copy missing, expired or deleted.'))
  }
}
el('unlock').onsubmit = async (e) => {
  e.preventDefault()
  if (busy) return
  busy = true
  try {
    book = await openKit(owner, id, el('pass').value)
    el('pass').value = ''
    draw()
    status(
      t(
        'Mode hors ligne. Les notes restent ici jusqu’à leur import.',
        'Offline mode. Notes stay here until you import them.',
      ),
    )
  } catch {
    lock()
    status(t('Vérifie la phrase secrète et la date de la copie.', 'Check the passphrase and copy expiry.'))
  } finally {
    busy = false
  }
}
el('lock').onclick = lock
async function append(kind, body) {
  if (!book || busy || !body.trim()) return
  const next = [...events, { kind, body, id: crypto.randomUUID(), at: new Date().toISOString() }]
  if (next.length > 500) {
    status(t('Exporte ton journal avant de continuer.', 'Export your log before continuing.'))
    return
  }
  busy = true
  for (const node of el('record').elements) node.disabled = true
  el('scene').disabled = true
  const active = book
  try {
    await active.replace(next)
    if (active !== book) return
    events = next
    drawLog()
    if (kind === 'scene') showScene()
    else el('entry').value = ''
    status(t('Enregistré sur cet appareil.', 'Saved on this device.'))
  } catch {
    if (book) el('scene').value = events.filter((e) => e.kind === 'scene').at(-1)?.body || book.kit.scene
    status(
      t(
        'Échec de l’écriture. Copie ton texte, vérifie l’espace libre et recharge le carnet.',
        'Could not save. Copy your text, check free space and reload the notebook.',
      ),
    )
  } finally {
    busy = false
    for (const node of el('record').elements) node.disabled = false
    el('scene').disabled = false
  }
}
el('record').onsubmit = (e) => {
  e.preventDefault()
  void append(e.submitter?.name || 'note', el('entry').value)
}
el('scene').onchange = (e) => void append('scene', e.target.value)
el('export').onclick = () => {
  const link = document.createElement('a')
  link.download = 'grimoire-notes.txt'
  link.href = URL.createObjectURL(new Blob([el('log').innerText], { type: 'text/plain' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}
window.addEventListener('storage', (e) => {
  if (!e.key || e.key === 'grimoire-account') lock()
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void check()
})
window.addEventListener('pagehide', lock)
window.addEventListener('pageshow', check)
window.addEventListener('hashchange', () => location.reload())
setInterval(check, 12000)
