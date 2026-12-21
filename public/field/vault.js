// Shared by the authenticated app and the small offline reader. The passphrase
// and derived key never enter storage. A saved copy is bound to this account,
// game and expiry. Each operation batch has an independent revision and nonce.
const utf8 = new TextEncoder()
const decode = new TextDecoder()
const random = (n) => crypto.getRandomValues(new Uint8Array(n))
const eligible = (owner) => owner && localStorage.getItem('grimoire-account') === owner

function database(owner) {
  if (!eligible(owner)) throw new Error('account_changed')
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('grimoire-field-' + owner, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('kits')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}

async function change(owner, id, process) {
  const db = await database(owner)
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('kits', 'readwrite')
      const store = tx.objectStore('kits')
      const req = store.get(id)
      let result
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error ?? new Error('stale_copy'))
      req.onsuccess = () => {
        if (!eligible(owner)) {
          tx.abort()
          return
        }
        let current = req.result
        if (current && current.until <= Date.now()) {
          store.delete(id)
          current = undefined
        }
        try {
          result = process(current, store)
        } catch (e) {
          tx.abort()
          reject(e)
        }
      }
    })
  } finally {
    db.close()
  }
}

async function derive(secret, salt) {
  const base = await crypto.subtle.importKey('raw', utf8.encode(secret), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
function associated(owner, id, until, part) {
  return utf8.encode([owner, id, until, part].join('/'))
}
async function seal(key, data, additionalData) {
  const iv = random(12)
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData },
    key,
    utf8.encode(JSON.stringify(data)),
  )
  return { iv, cipher }
}
async function unseal(key, { iv, cipher }, additionalData) {
  return JSON.parse(
    decode.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, cipher)),
  )
}

// Count encrypted records only. Deliberate sign-out can warn about data
// loss without opening a single notebook or asking for a passphrase.
export async function hasKits(owner) {
  if (
    indexedDB.databases &&
    !(await indexedDB.databases()).some((db) => db.name === 'grimoire-field-' + owner)
  )
    return false
  const db = await database(owner)
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction('kits').objectStore('kits').count()
      req.onsuccess = () => resolve(req.result > 0)
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}

export function info(owner, id) {
  return change(owner, id, (r) => (r ? { until: r.until, saved: r.saved, revision: r.revision } : null))
}

export async function save(owner, id, secret, kit) {
  if (secret.length < 10) throw new Error('passphrase')
  const salt = random(16)
  const key = await derive(secret, salt)
  const saved = Date.now(),
    until = saved + 7 * 86400000
  const pack = await seal(key, kit, associated(owner, id, until, 'pack'))
  const log = await seal(key, [], associated(owner, id, until, 0))
  const record = { pack, log, revision: 0, until, saved, salt }
  await change(owner, id, (current, store) => {
    if (current) throw new Error('already_saved')
    store.put(record, id)
  })
  // Read back and authenticate the complete copy before declaring success.
  const verified = await openKit(owner, id, secret)
  if (verified.kit.version !== kit.version || verified.kit.assets.length !== kit.assets.length)
    throw new Error('incomplete')
}

export async function openKit(owner, id, secret) {
  const saved = await change(owner, id, (r) => r)
  if (!saved) throw new Error('missing_copy')
  const key = await derive(secret, saved.salt)
  const aad = (part) => associated(owner, id, saved.until, part)
  const kit = await unseal(key, saved.pack, aad('pack'))
  let revision = saved.revision
  const events = await unseal(key, saved.log, aad(revision))
  if (!eligible(owner) || saved.until <= Date.now()) throw new Error('account_changed')
  return {
    kit,
    events,
    saved: saved.saved,
    until: saved.until,
    async replace(next) {
      const expected = revision
      const log = await seal(key, next, aad(expected + 1))
      await change(owner, id, (r, store) => {
        if (!r || r.saved !== saved.saved || r.revision !== expected) throw new Error('stale_copy')
        store.put({ ...r, revision: expected + 1, log }, id)
      })
      revision++
    },
  }
}

export function remove(owner, id, stamp) {
  return change(owner, id, (r, store) => {
    if (r && (r.revision !== stamp.revision || r.saved !== stamp.saved)) throw new Error('stale_copy')
    store.delete(id)
  })
}

export async function expire(owner) {
  const db = await database(owner)
  try {
    const tx = db.transaction('kits', 'readwrite')
    const req = tx.objectStore('kits').openCursor()
    req.onsuccess = () => {
      const cursor = req.result
      if (!cursor) return
      if (cursor.value.until <= Date.now()) cursor.delete()
      cursor.continue()
    }
  } finally {
    db.close()
  }
}
